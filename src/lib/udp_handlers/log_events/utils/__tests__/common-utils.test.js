import { describe, test, expect, jest } from '@jest/globals';

// Mock globals before importing the module under test
jest.unstable_mockModule('../../../../../globals.js', () => ({
    default: {
        logger: {
            verbose: jest.fn(),
            debug: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        },
    },
}));

const commonUtils = await import('../common-utils.js');

describe('Log Events Common Utils', () => {
    describe('formatUserFields', () => {
        test('should combine directory and id into user_full', () => {
            const msg = {
                user_directory: 'DIR',
                user_id: 'USER',
            };
            commonUtils.formatUserFields(msg);
            expect(msg.user_full).toBe('DIR\\USER');
        });

        test('should split user_full into directory and id', () => {
            const msg = {
                user_full: 'DIR\\USER',
                user_directory: '',
                user_id: '',
            };
            commonUtils.formatUserFields(msg);
            expect(msg.user_directory).toBe('DIR');
            expect(msg.user_id).toBe('USER');
        });

        test('should set user_full to empty if no info available', () => {
            const msg = {
                user_directory: '',
                user_id: '',
            };
            commonUtils.formatUserFields(msg);
            expect(msg.user_full).toBe('');
        });

        test('should handle user_full without backslash', () => {
            const msg = {
                user_full: 'USER_ONLY',
                user_directory: '',
                user_id: '',
            };
            commonUtils.formatUserFields(msg);
            expect(msg.user_full).toBe('');
        });
    });

    describe('Regex', () => {
        test('isoDateRegex should match valid ISO dates', () => {
            expect(commonUtils.isoDateRegex.test('2021-11-09T15:37:26.028+0200')).toBe(true);
            expect(commonUtils.isoDateRegex.test('2021-11-09T15:37:26x028+0200')).toBe(false);
            expect(commonUtils.isoDateRegex.test('invalid')).toBe(false);
        });

        test('uuidRegex should match valid UUIDs', () => {
            expect(commonUtils.uuidRegex.test('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
            expect(commonUtils.uuidRegex.test('invalid')).toBe(false);
        });
    });

    describe('processGenericLogEvent', () => {
        /**
         * Build a standard 16-element proxy message array, optionally overriding individual fields.
         *
         * @param {Array<[number, string]>} overrides - Pairs of [fieldIndex, value] to override
         * @returns {Array<string>} The message array
         */
        const makeMsg = (overrides = []) => {
            const base = [
                'qseow-proxy',
                '42',
                '2021-11-09T15:37:26.028+0200',
                '2021-11-09 15:37:26,028',
                'ERROR',
                'hostname.example.com',
                'Service.Proxy',
                'DOMAIN\\svc_user',
                'Something went wrong',
                'NullPointerException',
                'INTERNAL',
                'sa_scheduler',
                'OpenApp',
                '0',
                'Browser',
                '/qlik/sense',
            ];
            overrides.forEach(([idx, val]) => {
                base[idx] = val;
            });
            return base;
        };

        test('should return an object with all 16 standard fields', () => {
            const result = commonUtils.processGenericLogEvent(makeMsg());
            expect(result).toMatchObject({
                source: 'qseow-proxy',
                log_row: 42,
                ts_iso: '2021-11-09T15:37:26.028+0200',
                ts_local: '2021-11-09 15:37:26,028',
                level: 'ERROR',
                host: 'hostname.example.com',
                subsystem: 'Service.Proxy',
                windows_user: 'DOMAIN\\svc_user',
                message: 'Something went wrong',
                exception_message: 'NullPointerException',
                user_directory: 'INTERNAL',
                user_id: 'sa_scheduler',
                command: 'OpenApp',
                result_code: '0',
                origin: 'Browser',
                context: '/qlik/sense',
            });
        });

        test('should set log_row to -1 when field is not a valid integer', () => {
            const result = commonUtils.processGenericLogEvent(makeMsg([[1, 'not-a-number']]));
            expect(result.log_row).toBe(-1);
        });

        test('should set ts_iso to empty string when timestamp is invalid', () => {
            const result = commonUtils.processGenericLogEvent(makeMsg([[2, 'invalid-date']]));
            expect(result.ts_iso).toBe('');
        });

        test('should accept compact ISO timestamp in ts_iso field', () => {
            const result = commonUtils.processGenericLogEvent(
                makeMsg([[2, '20211109T153726.028+0200']])
            );
            expect(result.ts_iso).toBe('20211109T153726.028+0200');
        });

        test('should set ts_local to empty string when timestamp is invalid', () => {
            const result = commonUtils.processGenericLogEvent(makeMsg([[3, 'invalid']]));
            expect(result.ts_local).toBe('');
        });

        test('should populate user_full by combining user_directory and user_id', () => {
            const result = commonUtils.processGenericLogEvent(makeMsg());
            expect(result.user_full).toBe('INTERNAL\\sa_scheduler');
        });

        test('should call globals.logger.verbose', async () => {
            const globals = (await import('../../../../../globals.js')).default;
            globals.logger.verbose.mockClear();
            commonUtils.processGenericLogEvent(makeMsg());
            expect(globals.logger.verbose).toHaveBeenCalledTimes(1);
        });
    });

    describe('session IDs in raw events', () => {
        // Made-up ID, and its hash computed with `shasum -a 256`
        const ID = 'aaaaaaaa-1111-4222-8333-444444444444';
        const HASH = '5ef00c0fb4d39eda';

        /**
         * An engine event in which only the parts that matter here have a value.
         *
         * @param {string} text - The message text
         * @param {string} proxySession - The proxy session ID
         * @param {string} [user] - The user ID
         * @returns {string} The event
         */
        const engineEvent = (text, proxySession, user = 'anna') =>
            `/qseow-engine/;1;;;WARN;host;Engine;;${text};${proxySession};CORP;${user};;;;;;engine-session;app`;

        test.each([
            ['no semicolon', 'text'],
            ['one semicolon', 'text;more'],
            ['several semicolons', 'a;b;c;d;e;f;g;h;i;j;k;l'],
        ])('hashes the ID of an engine event whose text has %s', (_, text) => {
            expect(commonUtils.hashSessionIdsInRawEvent(engineEvent(text, ID))).toBe(
                engineEvent(text, HASH)
            );
        });

        test('hashes an ID that is not a GUID when the text holds a GUID between semicolons', () => {
            const text = 'Closed;dddddddd-1111-4222-8333-777777777777';
            const hashed = commonUtils.hashSessionIdsInRawEvent(
                engineEvent(text, 'made-up-session-id')
            );

            expect(hashed).not.toContain('made-up-session-id');
            expect(hashed).toContain(';fc5617793cbd9b89;CORP;anna;');
        });

        test.each([
            ['no semicolon', 'Closed the connection'],
            ['one semicolon', 'Closed the connection;for good'],
            ['several semicolons', 'Closed;the connection;for good;code=12'],
        ])(
            'hashes an ID that is not a GUID when the user ID holds a semicolon and the text holds %s',
            (_, text) => {
                const hashed = commonUtils.hashSessionIdsInRawEvent(
                    engineEvent(text, 'made-up-session-id', 'an;na')
                );

                expect(hashed).not.toContain('made-up-session-id');
                expect(hashed).toContain(`;${text};fc5617793cbd9b89;`);
            }
        );

        test('hashes only what is surely an ID in the parts that fields are read from', () => {
            // The user directory is read from part 10, which holds a word of the text here
            const parts = engineEvent('Closed;a-long-word-in-the-text;more', ID).split(';');

            expect(commonUtils.hashProxySessionIdPart(parts)).toEqual(
                parts.map((part) => (part === ID ? HASH : part))
            );
            expect(commonUtils.hashProxySessionIdPart(parts, { forLogLine: true })[9]).toMatch(
                /^[0-9a-f]{16}$/
            );
        });

        test('hashes the ID of a QIX performance event, and no other GUID', () => {
            const other = 'cccccccc-1111-4222-8333-666666666666';
            const event = (id) => `/qseow-qix-perf/;1;;;INFO;host;Qix;;${id};CORP;anna;;${other}`;

            expect(commonUtils.hashSessionIdsInRawEvent(event(ID))).toBe(event(HASH));
        });

        test('leaves the parts of other events as they are', () => {
            const event = `/qseow-scheduler/;1;;;INFO;host;Scheduler;;text;${ID};more`;

            expect(commonUtils.hashSessionIdsInRawEvent(event)).toBe(event);
        });

        test('does not make an event that was cut short longer', () => {
            expect(commonUtils.hashSessionIdsInRawEvent('/qseow-engine/;1;2')).toBe(
                '/qseow-engine/;1;2'
            );
            expect(commonUtils.hashSessionIdsInRawEvent('')).toBe('');
        });

        test('returns a copy of the parts and leaves the ones it was given', () => {
            const parts = engineEvent('text', ID).split(';');
            const hashed = commonUtils.hashProxySessionIdPart(parts);

            expect(hashed[9]).toBe(HASH);
            expect(parts[9]).toBe(ID);
        });
    });
});

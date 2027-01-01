import { describe, test, expect, beforeEach, afterAll, jest } from '@jest/globals';

// Mock process.exit
const mockExit = jest.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit called');
});
const mockConsoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
const mockConsoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
const mockConsoleInfo = jest.spyOn(console, 'info').mockImplementation(() => {});
const mockVerifyHost = jest.fn();
const mockHostnamePattern =
    /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/u;

jest.unstable_mockModule('fs/promises', () => ({
    default: {
        readFile: jest.fn(),
    },
}));

jest.unstable_mockModule('js-yaml', () => ({
    load: jest.fn(),
}));

jest.unstable_mockModule('../host-utils.js', () => ({
    hostnamePattern: mockHostnamePattern,
    verifyHost: mockVerifyHost,
}));

const fs = (await import('fs/promises')).default;
const { load } = await import('js-yaml');
const { verifyConfigFileSchema, verifyAppConfig } = await import('../config-file-verify.js');
const { renderConfigReport } = await import('../config-error-format.js');

describe('config-file-verify', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockVerifyHost.mockReset();
    });

    afterAll(() => {
        mockExit.mockRestore();
        mockConsoleError.mockRestore();
        mockConsoleWarn.mockRestore();
    });

    describe('verifyConfigFileSchema', () => {
        test('reports a YAML parse error once, with its line and column', async () => {
            // A YAML parse error used to print js-yaml's message, then return false so the caller
            // printed a second, vaguer line on top. It is now one problem in one report.
            fs.readFile.mockResolvedValue('invalid yaml');
            const parseError = new Error('Parse error');
            parseError.reason = 'bad indentation of a mapping entry';
            parseError.mark = { line: 2, column: 1, snippet: ' 3 |  c: 2' };
            load.mockImplementation(() => {
                throw parseError;
            });

            const result = await verifyConfigFileSchema('config.yaml');
            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0]).toMatchObject({ path: null, line: 3, column: 2 });
            // The check prints nothing: what to do with the problems is the caller's call.
            expect(mockConsoleError).not.toHaveBeenCalled();
            const report = renderConfigReport('config.yaml', result.errors);
            expect(report).toContain('Config file config.yaml has 1 problem:');
            expect(report).toContain(
                'line 3, col 2  The file is not valid YAML: bad indentation of a mapping entry.'
            );
            expect(report).toContain('Fix this and start Butler SOS again.');
        });

        test('returns the problems of a schema violation, without printing or exiting', async () => {
            // The exit belongs to the caller, so that a check can report its result instead of
            // ending the process.
            fs.readFile.mockResolvedValue('Butler-SOS: {}\n');
            load.mockReturnValue({ 'Butler-SOS': {} });

            // This will fail because it tries to validate against the real schema
            // which has many required fields.
            const result = await verifyConfigFileSchema('config.yaml');
            expect(result.valid).toBe(false);
            expect(mockExit).not.toHaveBeenCalled();
            expect(mockConsoleError).not.toHaveBeenCalled();
            expect(result.errors).toContainEqual(
                expect.objectContaining({ path: 'Butler-SOS.logLevel' })
            );
            const report = renderConfigReport('config.yaml', result.errors);
            expect(report).toMatch(/^Config file config\.yaml has \d+ problems:/);
            expect(report).toContain('Butler-SOS.logLevel');
            expect(report).toContain('is missing. Add it under Butler-SOS.');
            expect(report).not.toContain('VERIFY CONFIG FILE ERROR');
        });

        test('reports a file that cannot be read as one problem', async () => {
            fs.readFile.mockRejectedValue(new Error('ENOENT: no such file or directory'));

            const result = await verifyConfigFileSchema('config.yaml');
            expect(result.valid).toBe(false);
            expect(result.errors).toEqual([
                {
                    path: null,
                    line: null,
                    column: null,
                    message: 'The file could not be read: ENOENT: no such file or directory',
                },
            ]);
        });
    });

    describe('verifyAppConfig', () => {
        let mockCfg;

        beforeEach(() => {
            mockCfg = {
                get: jest.fn(),
                // node-config returns true from has() for any configured key, including one
                // whose value is explicitly null — only a completely absent path gives false.
                // Each test's get() mock answers every key (falling through to null), so the
                // faithful stand-in is a has() that always agrees.
                has: jest.fn(() => true),
                set: jest.fn(),
            };
        });

        test('returns true for valid app config', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [];
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(true);
        });

        test('validates InfluxDB version', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return true;
                if (key === 'Butler-SOS.influxdbConfig.version') return 4; // Invalid
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(false);
        });

        test('warns when server polling is on but no servers are configured', async () => {
            // A null/empty servers list used to stop startup by throwing. Now it is read as an
            // empty list, so Butler SOS starts and monitors nothing — this warning is the only
            // thing telling the administrator why no data appears.
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.userSessions.enableSessionExtract') return true;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return null;
                if (key === 'Butler-SOS.serversToMonitor.servers') return null;
                return null;
            });

            const result = await verifyAppConfig(mockCfg);

            expect(result.valid).toBe(true);
            expect(mockConsoleWarn).toHaveBeenCalledWith(
                expect.stringContaining('Butler-SOS.serversToMonitor.servers is empty')
            );
        });

        test('does not warn about empty servers on a UDP-only deployment', async () => {
            // Butler SOS used purely as a sink for Qlik Sense log/user events has no servers to
            // poll. Warning there would train operators to ignore warnings — an info line is
            // enough for the administrator wondering where their server data went.
            //
            // influxdbConfig.enable is TRUE here on purpose: a UDP-only deployment normally
            // stores its events in InfluxDB. An earlier gate keyed the warning to that flag
            // (its pollingInterval clause was vacuous — the schema requires the key), so this
            // exact configuration warned on every startup.
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return true;
                if (key === 'Butler-SOS.influxdbConfig.version') return 2;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.userSessions.enableSessionExtract') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return null;
                if (key === 'Butler-SOS.serversToMonitor.servers') return null;
                return null;
            });

            await verifyAppConfig(mockCfg);

            expect(mockConsoleWarn).not.toHaveBeenCalledWith(
                expect.stringContaining('Butler-SOS.serversToMonitor.servers is empty')
            );
            expect(mockConsoleInfo).toHaveBeenCalledWith(
                expect.stringContaining('Butler-SOS.serversToMonitor.servers is empty')
            );
        });

        // #1539: health metrics and proxy sessions are sent to the metrics' own accounts, or to the
        // user events' accounts while the metrics' own list is empty.
        describe('the New Relic accounts for health metrics and proxy sessions', () => {
            const METRIC_LIST = 'Butler-SOS.newRelic.metric.destinationAccount';
            const USER_EVENT_LIST = 'Butler-SOS.userEvents.sendToNewRelic.destinationAccount';

            /**
             * Checks a config and returns the warnings about New Relic.
             *
             * @param {Record<string, unknown>} settings - The New Relic settings, by path.
             * @returns {Promise<string[]>} The warnings.
             */
            const newRelicWarnings = async (settings) => {
                const config = {
                    'Butler-SOS.appNames.enableAppNameExtract': false,
                    'Butler-SOS.influxdbConfig.enable': false,
                    'Butler-SOS.anonTelemetry': false,
                    'Butler-SOS.systemInfo.enable': false,
                    'Butler-SOS.serversToMonitor.serverTagsDefinition': [],
                    'Butler-SOS.serversToMonitor.servers': [{ serverName: 'S1' }],
                    ...settings,
                };
                mockCfg.get.mockImplementation((key) => config[key] ?? null);

                const result = await verifyAppConfig(mockCfg);

                expect(result.valid).toBe(true);
                return mockConsoleWarn.mock.calls
                    .map(([message]) => message)
                    .filter((message) => message.includes('New Relic'));
            };

            test('warns when neither list has an account', async () => {
                const warnings = await newRelicWarnings({
                    'Butler-SOS.newRelic.enable': true,
                    [METRIC_LIST]: null,
                    [USER_EVENT_LIST]: null,
                });

                expect(warnings).toEqual([
                    `VERIFY CONFIG FILE WARNING: Health metrics and/or proxy sessions are set to be sent to New Relic, but ${METRIC_LIST} is empty. No data will be sent to New Relic.`,
                ]);
            });

            test("warns when the user events' list is used instead of the metrics' own", async () => {
                const warnings = await newRelicWarnings({
                    'Butler-SOS.newRelic.enable': true,
                    [METRIC_LIST]: [],
                    [USER_EVENT_LIST]: ['account1'],
                });

                expect(warnings).toEqual([
                    `VERIFY CONFIG FILE WARNING: ${METRIC_LIST} is empty, so health metrics and/or proxy sessions are sent to the New Relic accounts in ${USER_EVENT_LIST}. This is deprecated. Add the accounts to ${METRIC_LIST}.`,
                ]);
            });

            test.each([
                ['other accounts', ['account1'], ['account2']],
                ['one account more', ['account1', 'account2'], ['account1']],
                ['one account less', ['account1'], ['account1', 'account2']],
            ])(
                "warns when the metrics' own list has %s than the user events' list",
                async (_name, metricAccounts, userEventAccounts) => {
                    const warnings = await newRelicWarnings({
                        'Butler-SOS.newRelic.enable': true,
                        [METRIC_LIST]: metricAccounts,
                        [USER_EVENT_LIST]: userEventAccounts,
                    });

                    expect(warnings).toEqual([
                        `VERIFY CONFIG FILE WARNING: Health metrics and/or proxy sessions are sent to the New Relic accounts in ${METRIC_LIST}. Butler SOS 15.9.2 and earlier sent them to the accounts in ${USER_EVENT_LIST}, which are not the same. Check that ${METRIC_LIST} has the right accounts.`,
                    ]);
                }
            );

            test.each([
                ['the same accounts in another order', true, ['a', 'b'], ['b', 'a']],
                ["no account in the user events' list", true, ['a'], null],
                ['New Relic turned off for metrics', false, null, ['a']],
            ])('gives no warning with %s', async (_name, enable, metricAccounts, eventAccounts) => {
                const warnings = await newRelicWarnings({
                    'Butler-SOS.newRelic.enable': enable,
                    [METRIC_LIST]: metricAccounts,
                    [USER_EVENT_LIST]: eventAccounts,
                });

                expect(warnings).toEqual([]);
            });

            test('warns about user events alone when only their own list is empty', async () => {
                const warnings = await newRelicWarnings({
                    'Butler-SOS.newRelic.enable': true,
                    'Butler-SOS.userEvents.sendToNewRelic.enable': true,
                    [METRIC_LIST]: ['account1'],
                    [USER_EVENT_LIST]: null,
                });

                expect(warnings).toEqual([
                    `VERIFY CONFIG FILE WARNING: User events are set to be sent to New Relic, but ${USER_EVENT_LIST} is empty. No data will be sent to New Relic.`,
                ]);
            });
        });

        test.each([
            ['userEvents', 'Butler-SOS.userEvents.sendToNewRelic'],
            ['logEvents', 'Butler-SOS.logEvents.sendToNewRelic'],
            ['uptimeMonitor', 'Butler-SOS.uptimeMonitor.storeNewRelic'],
        ])('warns when %s New Relic is enabled with no destination account', async (_l, prefix) => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [{ serverName: 'S1' }];
                if (key === `${prefix}.enable`) return true;
                // The template ships every destinationAccount commented out, i.e. null.
                if (key === `${prefix}.destinationAccount`) return null;
                return null;
            });

            const result = await verifyAppConfig(mockCfg);

            expect(result.valid).toBe(true);
            expect(mockConsoleWarn).toHaveBeenCalledWith(
                expect.stringContaining(`${prefix}.destinationAccount is empty`)
            );
        });

        test('does not warn about New Relic when the feature is disabled', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [{ serverName: 'S1' }];
                if (key === 'Butler-SOS.userEvents.sendToNewRelic.enable') return false;
                return null;
            });

            await verifyAppConfig(mockCfg);

            expect(mockConsoleWarn).not.toHaveBeenCalledWith(
                expect.stringContaining('destinationAccount is empty')
            );
        });

        test('accepts an out-of-range maxBatchSize without writing to config', async () => {
            // maxBatchSize defaulting moved to config-loader.js, because it means writing to
            // the config object: node-config has no set() method, and freezes properties on
            // first read anyway. This test used to assert `mockCfg.set` was called — a method
            // the real config object does not have — which is what hid the bug.
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return true;
                if (key === 'Butler-SOS.influxdbConfig.version') return 1;
                if (key === 'Butler-SOS.influxdbConfig.maxBatchSize') return 20000; // Too large
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [];
                return null;
            });
            mockCfg.has.mockReturnValue(true);

            const result = await verifyAppConfig(mockCfg);

            expect(result.valid).toBe(true);
            expect(mockCfg.set).not.toHaveBeenCalled();
        });

        test('validates telemetry vs system info', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return true;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(false);
        });

        test('validates server tags - missing tag on server', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return ['tag1'];
                if (key === 'Butler-SOS.serversToMonitor.servers')
                    return [{ serverName: 'S1', serverTags: {} }];
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(false);
            expect(renderConfigReport(null, result.errors)).toEqual(
                expect.stringMatching(
                    /Butler-SOS\.serversToMonitor\.servers\[0\]\.serverTags\n\s+has no tag "tag1" \(server "S1"\)\./
                )
            );
        });

        test('validates server tags - extra tag on server', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return ['tag1'];
                if (key === 'Butler-SOS.serversToMonitor.servers')
                    return [{ serverName: 'S1', serverTags: { tag1: 'v1', tag2: 'v2' } }];
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(false);
            expect(renderConfigReport(null, result.errors)).toEqual(
                expect.stringMatching(
                    /Butler-SOS\.serversToMonitor\.servers\[0\]\.serverTags\.tag2\n\s+is not listed in Butler-SOS\.serversToMonitor\.serverTagsDefinition \(server "S1"\)\./
                )
            );
        });

        test('reports every problem in one report, with lines from the config file', async () => {
            // These checks used to stop at the first failure, so fixing one only revealed the
            // next. All of them now go into one report, in the same format as the schema check.
            fs.readFile.mockResolvedValue(
                [
                    'Butler-SOS:',
                    '  anonTelemetry: true',
                    '  influxdbConfig:',
                    '    enable: true',
                    '    version: 4',
                    '  serversToMonitor:',
                    '    serverTagsDefinition:',
                    '      - tag1',
                    '    servers:',
                    '      - serverName: S1',
                    '        serverTags:',
                    '          tag1: null',
                    '          tag2: v2',
                    '',
                ].join('\n')
            );
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return true;
                if (key === 'Butler-SOS.influxdbConfig.version') return 4;
                if (key === 'Butler-SOS.anonTelemetry') return true;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return ['tag1'];
                if (key === 'Butler-SOS.serversToMonitor.servers')
                    return [{ serverName: 'S1', serverTags: { tag1: null, tag2: 'v2' } }];
                return null;
            });

            const result = await verifyAppConfig(mockCfg, { configFile: 'production.yaml' });
            expect(result.valid).toBe(false);
            expect(fs.readFile).toHaveBeenCalledWith('production.yaml', 'utf8');
            expect(mockConsoleError).not.toHaveBeenCalled();
            expect(result.errors).toHaveLength(4);
            expect(result.errors[0]).toEqual({
                path: 'Butler-SOS.anonTelemetry',
                line: 2,
                column: 3,
                message: expect.any(String),
            });

            const report = renderConfigReport('production.yaml', result.errors);
            expect(report).toContain('Config file production.yaml has 4 problems:');
            expect(report).toMatch(/line 2, col 3 +Butler-SOS\.anonTelemetry\n/);
            expect(report).toMatch(/line 5, col 5 +Butler-SOS\.influxdbConfig\.version\n/);
            expect(report).toContain('is 4, but must be 1, 2 or 3.');
            expect(report).toMatch(
                /line 12, col 11 +Butler-SOS\.serversToMonitor\.servers\[0\]\.serverTags\.tag1\n/
            );
            expect(report).toMatch(
                /line 13, col 11 +Butler-SOS\.serversToMonitor\.servers\[0\]\.serverTags\.tag2\n/
            );
            // Sorted by line, as in the file.
            expect(report.indexOf('anonTelemetry')).toBeLessThan(report.indexOf('version'));
            expect(report.indexOf('tag1\n')).toBeLessThan(report.indexOf('tag2\n'));
        });

        test('handles error in server tags verification', async () => {
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return false;
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') {
                    throw new Error('Unexpected error');
                }
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(false);
        });

        test('accepts app name host values that resolve to an IP address', async () => {
            mockVerifyHost.mockResolvedValueOnce({ resolvesToIp: true, tcpReachable: true });
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return true;
                if (key === 'Butler-SOS.appNames.hostIP') return '127.0.0.1';
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [];
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(true);
            expect(mockVerifyHost).toHaveBeenCalledWith('127.0.0.1', 4242, undefined, {});
            // Scoped to the appNames warning this test is about. A blanket "no warnings at
            // all" assertion also covered every unrelated warning verifyAppConfig may emit —
            // this config has an empty servers list, which is now reported separately.
            expect(mockConsoleWarn).not.toHaveBeenCalledWith(
                expect.stringContaining('Butler-SOS.appNames.hostIP')
            );
        });

        test('rejects app name host values that cannot resolve to an IP address', async () => {
            mockVerifyHost.mockResolvedValueOnce({ resolvesToIp: false, tcpReachable: null });
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return true;
                if (key === 'Butler-SOS.appNames.hostIP') return 'invalid host name';
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(false);
            expect(mockVerifyHost).toHaveBeenCalledTimes(1);
            expect(renderConfigReport(null, result.errors)).toEqual(
                expect.stringMatching(
                    /Butler-SOS\.appNames\.hostIP\n\s+is "invalid host name", which is not an IPv4 address and does not resolve to one\./
                )
            );
        });

        test('only warns about an app name host that does not resolve, when asked to', async () => {
            // --check-config may run in CI, where an internal Qlik Sense host cannot be looked up.
            mockVerifyHost.mockResolvedValueOnce({ resolvesToIp: false, tcpReachable: null });
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return true;
                if (key === 'Butler-SOS.appNames.hostIP') return 'qlik.corp.local';
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                return null;
            });

            const result = await verifyAppConfig(mockCfg, { unresolvedHostIsWarning: true });
            expect(result).toEqual({ valid: true, errors: [] });
            expect(mockConsoleWarn).toHaveBeenCalledWith(
                expect.stringContaining(
                    'Butler-SOS.appNames.hostIP="qlik.corp.local" does not resolve to an IPv4 address from here.'
                )
            );
        });

        test('warns when app name host resolves to IPv4 but is not reachable during startup', async () => {
            mockVerifyHost.mockResolvedValueOnce({ resolvesToIp: true, tcpReachable: false });
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return true;
                if (key === 'Butler-SOS.appNames.hostIP') return '127.0.0.1';
                if (key === 'Butler-SOS.influxdbConfig.enable') return false;
                if (key === 'Butler-SOS.anonTelemetry') return false;
                if (key === 'Butler-SOS.systemInfo.enable') return false;
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [];
                return null;
            });

            const result = await verifyAppConfig(mockCfg);
            expect(result.valid).toBe(true);
            expect(mockVerifyHost).toHaveBeenCalledWith('127.0.0.1', 4242, undefined, {});
            expect(mockConsoleWarn).toHaveBeenCalledWith(
                expect.stringContaining('could not reach 127.0.0.1:4242 during startup')
            );
        });

        describe('what it says about the app names host', () => {
            const PREFIX = 'VERIFY CONFIG FILE WARNING: Butler-SOS.appNames.hostIP=';
            const NOT_COUNTED =
                'That is not counted as a problem in a config check, but Butler SOS will not start if it does not resolve on the server it runs on.';
            const HIDDEN = 'a value that may have a password in it (not shown)';
            const lookupTimedOut = {
                resolvesToIp: false,
                tcpReachable: null,
                lookupTimedOut: true,
            };
            const unresolved = { resolvesToIp: false, tcpReachable: null };
            const unreachable = { resolvesToIp: true, tcpReachable: false };
            const configCheck = {
                unresolvedHostIsWarning: true,
                hostLookup: { lookupTimeoutMs: 5000 },
            };

            /**
             * Checks a config with this app names host.
             *
             * @param {unknown} host - The value of `hostIP`.
             * @param {object} found - What the lookup of the host gives.
             * @param {object} [options] - Options for the check.
             * @returns {Promise<string[]>} The warnings and problems about the host.
             */
            async function saidAbout(host, found, options = {}) {
                mockVerifyHost.mockResolvedValueOnce(found);
                mockCfg.get.mockImplementation((key) => {
                    if (key === 'Butler-SOS.appNames.enableAppNameExtract') return true;
                    if (key === 'Butler-SOS.appNames.hostIP') return host;
                    if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                    if (key === 'Butler-SOS.serversToMonitor.servers') return [];
                    return null;
                });
                const log = { warn: jest.fn(), info: jest.fn() };
                const { errors } = await verifyAppConfig(mockCfg, { log, ...options });

                expect(mockVerifyHost).toHaveBeenCalledTimes(1);
                expect(mockVerifyHost.mock.calls[0][0]).toBe(host);
                return [
                    ...log.warn.mock.calls.map(([text]) => text),
                    ...errors.map((error) => error.message),
                ].filter((text) => /hostIP|IPv4/.test(text));
            }

            /**
             * The four messages, each with what the lookup gives and the options that lead to it.
             *
             * @param {string} shown - The host as the messages show it.
             * @param {string} hostAndPort - The host and port as the last one shows them.
             * @returns {Array<[object, object, string]>} The lookup's result, options and message.
             */
            const messages = (shown, hostAndPort) => [
                [
                    lookupTimedOut,
                    configCheck,
                    `${PREFIX}${shown} could not be looked up within 5 seconds. ${NOT_COUNTED}`,
                ],
                [
                    unresolved,
                    configCheck,
                    `${PREFIX}${shown} does not resolve to an IPv4 address from here. ${NOT_COUNTED}`,
                ],
                [
                    unresolved,
                    {},
                    `is ${shown}, which is not an IPv4 address and does not resolve to one. Use an IPv4 address, or a host name that resolves to one.`,
                ],
                [
                    unreachable,
                    {},
                    `${PREFIX}${shown} resolves to an IPv4 address, but Butler SOS could not reach ${hostAndPort} during startup. Continuing startup anyway.`,
                ],
            ];

            test.each(['qlik.corp.local', '192.0.2.10', '2001:db8::10', 'invalid host name', ''])(
                'shows a host that is only a name or an IP address: "%s"',
                async (host) => {
                    for (const [found, options, text] of messages(`"${host}"`, `${host}:4242`)) {
                        mockVerifyHost.mockClear();
                        expect(await saidAbout(host, found, options)).toEqual([text]);
                    }
                }
            );

            test.each([
                'http://admin:hunter2secret@qlik.invalid',
                'admin:hunter2secret@qlik.invalid',
                'hunter2secret@qlik.invalid',
                'qlik.invalid?token=hunter2secret',
                'qlik.invalid/hunter2secret',
                'qlik.invalid#hunter2secret',
                'qlik.invalid:hunter2secret',
            ])('leaves out an address that may have a password in it: %s', async (host) => {
                for (const [found, options, text] of messages(HIDDEN, 'it on port 4242')) {
                    mockVerifyHost.mockClear();
                    expect(await saidAbout(host, found, options)).toEqual([text]);
                }
            });
        });

        test('sends its warnings and information to the log it is given, as a config reload does', async () => {
            mockVerifyHost.mockResolvedValueOnce({ resolvesToIp: true, tcpReachable: false });
            mockCfg.get.mockImplementation((key) => {
                if (key === 'Butler-SOS.appNames.enableAppNameExtract') return true;
                if (key === 'Butler-SOS.appNames.hostIP') return '127.0.0.1';
                if (key === 'Butler-SOS.serversToMonitor.serverTagsDefinition') return [];
                if (key === 'Butler-SOS.serversToMonitor.servers') return [];
                return null;
            });
            const log = { warn: jest.fn(), info: jest.fn() };

            await verifyAppConfig(mockCfg, { log });

            expect(log.warn).toHaveBeenCalledWith(
                expect.stringContaining('could not reach 127.0.0.1:4242')
            );
            expect(log.info).toHaveBeenCalledWith(
                expect.stringContaining('Butler-SOS.serversToMonitor.servers is empty')
            );
            expect(mockConsoleWarn).not.toHaveBeenCalled();
        });
    });
});

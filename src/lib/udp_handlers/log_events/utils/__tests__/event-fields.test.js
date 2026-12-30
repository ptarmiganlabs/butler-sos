import { readFileSync } from 'node:fs';
import { jest, describe, test, expect } from '@jest/globals';

jest.unstable_mockModule('../../../../../globals.js', () => ({
    default: { logger: { debug: jest.fn() } },
}));

const { readEventFields, FIELDS_IN_EVENT } = await import('../event-fields.js');

/**
 * Log events whose text holds semicolons, the character that separates the fields.
 *
 * The events are made from the log appender files that come with Butler SOS, so that they have the
 * fields that Qlik Sense sends.
 */

// Made-up IDs. The hashes were computed with `shasum -a 256`, not with the code under test.
const PROXY_SESSION = 'aaaaaaaa-1111-4222-8333-444444444444';
const HASH = '5ef00c0fb4d39eda';
const OTHER_SESSION = 'made-up-session-id';
const OTHER_HASH = 'fc5617793cbd9b89';
const GUID = 'dddddddd-1111-4222-8333-777777777777';

const VALUES = {
    rownum: '14',
    longIso8601date: '20261230T080000.123+0100',
    date: '2026-12-30 08:00:00,123',
    level: 'WARN',
    hostname: 'sense1',
    logger: 'System.Something',
    user: 'CORP\\service',
    encodedmessage: 'Request failed',
    encodedexception: 'Something broke',
    ProxySessionId: PROXY_SESSION,
    ActiveUserDirectory: 'CORP',
    ActiveUserId: 'anna',
    EngineTimestamp: '20261230T080000.100+0100',
    ProcessId: '4711',
    'Exe Version': '12.2300.1',
    'Server Started': '20261229T070000.000+0100',
    'Entry Type': 'Warning',
    SessionId: GUID,
    AppId: GUID,
    UserDirectory: 'CORP',
    UserId: 'anna',
    Command: 'Open app',
    Result: '500',
    Origin: 'AppAccess',
    Context: '/app/',
    User: 'CORP\\anna',
    TaskName: 'Reload of Sales',
    AppName: 'Sales',
    TaskId: GUID,
    ExecutionId: GUID,
    DocId: GUID,
    RequestId: '42',
    Method: 'Doc::GetLayout',
    ProcessTime: '120',
    WorkTime: '110',
    LockTime: '1',
    ValidateTime: '2',
    TraverseTime: '3',
    Handle: '5',
    ObjectId: 'abc',
    NetRAM: '1024',
    PeakRAM: '2048',
    ObjectType: 'barchart',
};

/** The names of each source's fields, in order, from its log appender file. */
const NAMES = Object.fromEntries(
    ['engine', 'proxy', 'repository', 'scheduler', 'qix-perf'].map((service) => {
        const folder = service === 'qix-perf' ? 'engine' : service;
        const xml = readFileSync(
            new URL(
                `../../../../../config/log_appender_xml/${folder}/LocalLogConfig.xml`,
                import.meta.url
            ),
            'utf8'
        );
        const [, pattern] = new RegExp(`"/qseow-${service}/;([^"]*)"`).exec(xml);
        const names = pattern
            .split(';')
            .map((field) => /^%(?:property\{(.+)\}|(\w+))/.exec(field).slice(1).find(Boolean));
        return [`qseow-${service}`, names];
    })
);

/**
 * Makes the fields of an event.
 *
 * @param {string} source - The source of the event
 * @param {object} [values] - The fields that don't have their usual value
 * @returns {Array<string>} The fields, in order
 */
function fieldsOf(source, values = {}) {
    for (const name of Object.keys(values)) expect(NAMES[source]).toContain(name);
    return [`/${source}/`, ...NAMES[source].map((name) => ({ ...VALUES, ...values })[name])];
}

/**
 * Sends fields the way Qlik Sense does, and reads them.
 *
 * @param {string} source - The source of the event
 * @param {Array<string>} fields - The fields
 * @returns {Array<string>} The fields as they are read
 */
const sendAndRead = (source, fields) => readEventFields(fields.join(';').split(';'), source);

const ALL_SOURCES = Object.keys(NAMES);
const SOURCES = ALL_SOURCES.filter((source) => source !== 'qseow-qix-perf');
const WITH_EXCEPTION = SOURCES.filter((source) => source !== 'qseow-engine');

/** The fields that are empty in an event that has nothing to do with a user, a task or an app. */
const NO_USER = Object.fromEntries(
    [
        ...['UserDirectory', 'UserId', 'Command', 'Result', 'Origin', 'Context'],
        ...['User', 'TaskName', 'AppName', 'TaskId', 'AppId', 'ExecutionId'],
    ].map((name) => [name, ''])
);

/**
 * Makes the fields of an event that names no user, task or app.
 *
 * @param {string} source - The source of the event
 * @param {object} [values] - The fields that hold something
 * @returns {Array<string>} The fields, in order
 */
function fieldsWithoutUser(source, values = {}) {
    const empty = Object.entries(NO_USER).filter(([name]) => NAMES[source].includes(name));
    return fieldsOf(source, { ...Object.fromEntries(empty), ...values });
}

describe('the number of fields', () => {
    test.each(ALL_SOURCES)('is the one in the log appender file for %s', (source) => {
        expect(fieldsOf(source)).toHaveLength(FIELDS_IN_EVENT[source]);
    });
});

describe('semicolons followed by a space, as in the logs of Qlik Sense', () => {
    const USER = 'userdirectory=corp; userid=anna';

    test.each([
        ['qseow-engine', { encodedmessage: 'Request failed; retry in 5 s' }],
        ['qseow-proxy', { encodedmessage: 'Request failed; retry in 5 s' }],
        ['qseow-repository', { encodedmessage: 'Request failed; retry in 5 s' }],
        ['qseow-scheduler', { encodedmessage: 'Request failed; retry in 5 s' }],
        ['qseow-scheduler', { encodedmessage: 'a; b; c; d; e; f; g; h; i; j; k; l; m; n; o; p' }],
        ['qseow-scheduler', { encodedmessage: 'Request failed; retry', encodedexception: '' }],
        ['qseow-scheduler', { encodedexception: 'Something broke; try again' }],
        ['qseow-scheduler', { encodedmessage: 'One; two', encodedexception: 'Three; four; five' }],
        ['qseow-scheduler', { TaskName: 'Reload; daily' }],
        ['qseow-scheduler', { TaskName: 'Reload of A; B', AppName: 'A; B' }],
        ['qseow-scheduler', { UserId: 'an; na', User: 'CORP\\an; na', encodedmessage: 'One; two' }],
        ['qseow-engine', { ActiveUserId: USER }],
        ['qseow-engine', { ActiveUserId: USER, encodedmessage: `Refused CORP\\${USER} for now` }],
        [
            'qseow-proxy',
            {
                encodedmessage: `Refused CORP\\${USER} for now`,
                UserId: USER,
                Context: `/users/${USER}`,
            },
        ],
        ['qseow-qix-perf', { ActiveUserId: USER }],
        ['qseow-qix-perf', { ActiveUserId: 'a; b; c; d; e; f; g; h; i; j; k; l; m; n; o; p; q' }],
        ['qseow-repository', { encodedmessage: `Refused ${USER}`, encodedexception: `No ${USER}` }],
    ])('stay in their own field: %s %j', (source, values) => {
        const fields = fieldsOf(source, values);

        expect(sendAndRead(source, fields)).toEqual(fields);
    });

    test.each(WITH_EXCEPTION)('stay in the text when the event names no user: %s', (source) => {
        for (const encodedexception of ['', 'Something broke; try again']) {
            const fields = fieldsWithoutUser(source, {
                encodedmessage: 'One; two; three',
                encodedexception,
            });

            expect(sendAndRead(source, fields)).toEqual(fields);
        }
    });

    test.each(SOURCES)('stay in a message that starts with a space: %s', (source) => {
        const fields = fieldsOf(source, { encodedmessage: ' One; two' });

        expect(sendAndRead(source, fields)).toEqual(fields);
    });

    test('leave a later field that starts with a space in its place', () => {
        for (const [source, name] of [
            ['qseow-engine', 'Entry Type'],
            ['qseow-proxy', 'Context'],
            ['qseow-scheduler', 'AppName'],
            ['qseow-qix-perf', 'ObjectType'],
        ]) {
            const withText = source === 'qseow-qix-perf' ? 'ActiveUserId' : 'encodedmessage';
            const fields = fieldsOf(source, { [withText]: 'One; two', [name]: ' Starts so' });

            expect(sendAndRead(source, fields)).toEqual(fields);
        }
    });

    test('stay in the text when another semicolon in it has no space', () => {
        const fields = fieldsOf('qseow-scheduler', {
            encodedmessage: 'code=12; retry;now',
            encodedexception: 'Something broke; try again',
        });

        expect(sendAndRead('qseow-scheduler', fields)).toEqual(fields);
    });
});

describe('semicolons without a space', () => {
    test.each([
        ['qseow-engine', 'Command=Login;Result=500;ResultText=Something'],
        ['qseow-proxy', 'Command=Login;Result=500;ResultText=Something'],
        ['qseow-repository', 'a;b;c;d;e;f;g;h;i;j;k;l;m;n;o;p;q;r;s'],
        ['qseow-engine', 'Ends with one;'],
        ['qseow-proxy', 'Ends with one;'],
        ['qseow-scheduler', 'Ends with one;'],
        ['qseow-scheduler', ';;;'],
        ['qseow-scheduler', ' Starts with a space;and has one'],
        // The engine timestamp then stands where the start time of the engine is expected
        ['qseow-engine', 'Ends with three;;;'],
        // And here, a time from the text stands where the engine timestamp is expected
        ['qseow-engine', 'Stopped at;;;;20261230T080000.000+0100'],
    ])('stay in the message: %s %s', (source, encodedmessage) => {
        const fields = fieldsOf(source, { encodedmessage });

        expect(sendAndRead(source, fields)).toEqual(fields);
    });

    test('stay in the message when only the user shows where the fields are', () => {
        const fields = fieldsWithoutUser('qseow-repository', {
            encodedmessage: 'Request failed;badly',
            encodedexception: '',
            UserDirectory: 'CORP',
            UserId: 'anna',
        });

        expect(sendAndRead('qseow-repository', fields)).toEqual(fields);
    });

    test.each(WITH_EXCEPTION)(
        'go to the message when they are in the exception text of a %s event',
        (source) => {
            const fields = fieldsOf(source, { encodedexception: 'Something broke;badly' });

            expect(sendAndRead(source, fields)).toEqual(
                fieldsOf(source, {
                    encodedmessage: 'Request failed;Something broke',
                    encodedexception: 'badly',
                })
            );
        }
    );

    test.each([
        ['qseow-scheduler', { TaskName: 'Reload;daily' }],
        ['qseow-scheduler', { TaskName: 'CORP\\Sales;North' }],
        ['qseow-scheduler', { TaskName: 'Reload;daily', UserDirectory: '', UserId: '' }],
        ['qseow-scheduler', { TaskName: 'Reload;daily', UserDirectory: '', UserId: '', User: '' }],
        ['qseow-engine', { ActiveUserId: 'an;na', ProxySessionId: '0' }],
    ])('stay in a later name when the other fields only fit then: %s %j', (source, values) => {
        const fields = fieldsOf(source, values);
        const read = sendAndRead(source, fields);

        // In an engine event, the part where the proxy session ID could be is hashed
        const user = source === 'qseow-engine' ? [10] : [];
        const others = (list) => list.filter((_, i) => !user.includes(i));
        expect(others(read)).toEqual(others(fields));
    });
});

describe('events from another log appender file', () => {
    test.each(ALL_SOURCES)('with more fields at the end are read as before: %s', (source) => {
        const events = [
            fieldsOf(source),
            fieldsWithoutUser(source),
            ...(WITH_EXCEPTION.includes(source)
                ? [
                      fieldsOf(source, { encodedexception: '' }),
                      fieldsWithoutUser(source, { encodedexception: '' }),
                  ]
                : []),
            // Some events name a user, but no command, result, origin or context
            ...(['qseow-proxy', 'qseow-repository'].includes(source)
                ? [fieldsWithoutUser(source, { UserDirectory: 'CORP', UserId: 'anna' })]
                : []),
        ];
        for (const fields of events) {
            for (const last of [['Extra'], [''], ['42'], [GUID], ['Extra', '', 'CORP\\anna']]) {
                const read = sendAndRead(source, [...fields, ...last]);
                // As before, the part after the usual place of the proxy session ID is hashed
                if (source === 'qseow-engine') read[9 + last.length] = fields[9 + last.length];

                expect(read).toEqual(fields);
            }
        }
    });

    test('with more fields at the end keep the user when the session ID is no GUID', () => {
        const fields = fieldsOf('qseow-engine', {
            ActiveUserDirectory: 'research-and-development',
            ProxySessionId: 'made-up-session-id',
        });

        // As before, the part after the ones in which the ID could be is hashed
        expect(sendAndRead('qseow-engine', [...fields, 'x', 'y', 'z']).toSpliced(12, 1)).toEqual(
            fields.toSpliced(12, 1)
        );
    });

    test.each(SOURCES)('with more fields at the end keep a text with semicolons: %s', (source) => {
        const fields = fieldsOf(source, { encodedmessage: 'One; two; three' });

        const read = sendAndRead(source, [...fields, 'Extra', 'More']);
        if (source === 'qseow-engine') read[11] = fields[11];

        expect(read).toEqual(fields);
    });

    test.each(SOURCES)('with fewer fields are returned as they are: %s', (source) => {
        const parts = fieldsOf(source, { encodedmessage: 'One; two' }).slice(0, 10);

        expect(readEventFields(parts, source)).toBe(parts);
    });

    test.each(SOURCES)('with the right number of fields are returned as they are: %s', (source) => {
        const parts = fieldsOf(source, { encodedmessage: ' starts with a space' });

        expect(readEventFields(parts, source)).toBe(parts);
    });

    test('about engine performance are read as before when a semicolon has no space', () => {
        const parts = fieldsOf('qseow-qix-perf', { ActiveUserId: 'an;na' }).join(';').split(';');

        expect(readEventFields(parts, 'qseow-qix-perf')).toEqual(parts.slice(0, 26));
    });
});

describe('an event that fills a whole UDP packet with semicolons', () => {
    test.each(ALL_SOURCES)('is read in one go: %s', (source) => {
        for (const text of [';x'.repeat(30_000), '; '.repeat(30_000)]) {
            const name = source === 'qseow-qix-perf' ? 'ActiveUserId' : 'encodedmessage';
            const fields = fieldsOf(source, { [name]: `Text${text}end` });
            // Without a space, the user ID of an engine performance event is cut off, as before
            if (source === 'qseow-qix-perf' && text[1] === 'x') fields[10] = 'Text';

            const read = sendAndRead(source, fields);

            expect(read).toHaveLength(FIELDS_IN_EVENT[source]);
            expect(read.slice(0, 11)).toEqual(fields.slice(0, 11));
        }
    });
});

describe('the proxy session ID of an engine event', () => {
    const send = (values) => sendAndRead('qseow-engine', fieldsOf('qseow-engine', values));

    test('is in its own field, for the handler to hash', () => {
        expect(send({ encodedmessage: 'One; two;three' })[9]).toBe(PROXY_SESSION);
        expect(send({ encodedmessage: 'One; two', ProxySessionId: OTHER_SESSION })[9]).toBe(
            OTHER_SESSION
        );
    });

    test('of any kind leaves the text and the user as they are when spaces show the fields', () => {
        for (const id of [PROXY_SESSION, OTHER_SESSION, 'short', '0', '']) {
            const values = {
                encodedmessage: 'One; two-three-four-five-six; seven',
                ActiveUserDirectory: 'research-and-development',
                ActiveUserId: 'userdirectory=corp; userid=anna',
                ProxySessionId: id,
            };

            expect(send(values)).toEqual(fieldsOf('qseow-engine', values));
        }
    });

    test.each([
        ['in the user ID', { ActiveUserId: 'an;na' }],
        ['in the message and the user ID', { encodedmessage: 'One;two', ActiveUserId: 'an;na' }],
        [
            'in the user ID of a user whose directory looks like an ID',
            { ActiveUserId: 'an;na', ActiveUserDirectory: 'research-and-development' },
        ],
    ])('is not in another field when there are semicolons %s', (_, values) => {
        for (const id of [PROXY_SESSION, OTHER_SESSION]) {
            // Its own field is hashed by the handler
            const others = send({ ...values, ProxySessionId: id }).toSpliced(9, 1);

            expect(others.join('\n')).not.toContain(id);
        }
    });

    test('is not in another field when it is short and the user ID has semicolons', () => {
        const others = send({ ActiveUserId: 'an;na', ProxySessionId: 'short' }).toSpliced(9, 1);

        expect(others.join('\n')).not.toContain('short');
    });

    test.each(['Refused;', 'a;b', 'a;b; c;d'])(
        'leaves the user as it is with "%s" as the message, and a user ID with semicolons',
        (encodedmessage) => {
            for (const id of [PROXY_SESSION, '0', '', '(null)']) {
                const values = {
                    encodedmessage,
                    ActiveUserId: 'userdirectory=corp; userid=anna',
                    ProxySessionId: id,
                };
                const [message, ...others] = send(values).slice(8);

                expect(others).toEqual(fieldsOf('qseow-engine', values).slice(9));
                if ([PROXY_SESSION, '0'].includes(id)) expect(message).toBe(encodedmessage);
            }
        }
    );

    test.each([
        ['x;', 'CORP', 'userdirectory=corp; userid=anna'],
        ['Refused', '', 'an;na'],
        ['One;two;three;four;five;six;seven', 'CORP', 'anna'],
        ['One;two;three;four;five;six;seven', 'CORP', 'an;na'],
        [`Closed;${GUID};CORP;`, 'CORP', 'an;na'],
        [`Closed;${GUID};0;retry`, 'CORP', 'an;n;a'],
        ['Closed; one; 0; two', '', 'an;na'],
        [`Closed; one;${GUID}`, 'CORP', 'an;na'],
    ])(
        'of another kind is in no other field with "%s" as the message, and user "%s", "%s"',
        (encodedmessage, ActiveUserDirectory, ActiveUserId) => {
            for (const id of [OTHER_SESSION, 'short']) {
                const others = send({
                    encodedmessage,
                    ActiveUserDirectory,
                    ActiveUserId,
                    ProxySessionId: id,
                }).toSpliced(9, 1);

                expect(others.join('\n')).not.toContain(id);
            }
        }
    );

    test('makes a word of the message a hash only when it could be the ID', () => {
        const encodedmessage = 'Command=Login;ResultText=Something';

        for (const id of [PROXY_SESSION, '0']) {
            expect(send({ encodedmessage, ProxySessionId: id })[8]).toBe(encodedmessage);
        }
        expect(send({ encodedmessage, ProxySessionId: '' })[8]).toMatch(
            /^Command=Login;[0-9a-f]{16}$/
        );
        expect(send({ encodedmessage: 'Command=Login; ResultText=Something' })[8]).toBe(
            'Command=Login; ResultText=Something'
        );
    });

    test('of another kind is hashed when the file sends an extra field at the end', () => {
        const values = { ProxySessionId: OTHER_SESSION, ActiveUserDirectory: 'CORP' };
        const read = sendAndRead('qseow-engine', [...fieldsOf('qseow-engine', values), 'Extra']);

        // Its own field is hashed by the handler
        expect(read[9]).toBe(OTHER_SESSION);
        expect(read.toSpliced(9, 1).join('\n')).not.toContain(OTHER_SESSION);
    });

    test('of another kind is hashed in an event from a file with a field less', () => {
        const parts = fieldsOf('qseow-engine', {
            encodedmessage: 'One;two;three',
            ActiveUserId: 'an; na',
            ProxySessionId: OTHER_SESSION,
        }).slice(0, -1);

        expect(sendAndRead('qseow-engine', parts).join('\n')).not.toContain(OTHER_SESSION);
    });

    test('that is a GUID is hashed when it stands alone in the message', () => {
        const [message, id] = send({ encodedmessage: `Closed;${PROXY_SESSION};twice` }).slice(8);

        expect(message).toBe(`Closed;${HASH};twice`);
        expect(id).toBe(PROXY_SESSION);
    });

    test('that is no GUID is hashed when the event is read wrongly', () => {
        // The directory looks like an ID, and the ID like a part of the message
        const [message] = send({
            ActiveUserDirectory: 'research-and-development',
            ActiveUserId: 'an;na',
            ProxySessionId: OTHER_SESSION,
        }).slice(8);

        expect(message).toBe(`Request failed;${OTHER_HASH}`);
    });
});

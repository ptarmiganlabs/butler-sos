import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * No proxy session ID leaves Butler SOS as it is (issue #1696).
 *
 * A proxy session's ID works as the user's session cookie while the session lasts, so Butler SOS
 * replaces it with a hash wherever it stores, sends or logs it.
 *
 * These tests run the real code from the proxy's reply, or from the UDP message, to the clients
 * that send the data: all three InfluxDB writers, MQTT and New Relic. Only those clients, axios
 * and the logger are stand-ins. Everything they are given is searched for the raw IDs, at every
 * log level and also when a request, a publish or a write fails.
 */

// Made-up IDs. The hashes were computed with `shasum -a 256`, not with the code under test.
const ID_A = 'aaaaaaaa-1111-4222-8333-444444444444';
const HASH_A = '5ef00c0fb4d39eda';
const ID_B = 'bbbbbbbb-1111-4222-8333-555555555555';
const HASH_B = '0e4fb01b96bf7880';
const ENGINE_SESSION = 'cccccccc-1111-4222-8333-666666666666';
const HASH_ENGINE_SESSION = 'd7db0396a22c5a5c';
const APP = 'dddddddd-1111-4222-8333-777777777777';
const PROCESS = 'eeeeeeee-1111-4222-8333-888888888888';

const LEVELS = ['error', 'warn', 'info', 'verbose', 'debug', 'silly'];

/** Everything the code under test logged, stored or sent, as text. */
let logged;
let influxWrites;
let mqttMessages;
let newRelicPosts;
let trackedErrors;

let settings;
let influxError;
let mqttError;
let logLevel;

/**
 * Text of anything, error objects included, for searching.
 *
 * @param {unknown} value - The value
 * @returns {string} The text
 */
function textOf(value) {
    if (value instanceof Error) return `${value.message} ${value.stack}`;
    return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * Takes a write to InfluxDB, and fails it with a message that repeats what was written when the
 * test asked for that.
 *
 * @param {string} written - What was written, as text
 * @returns {void}
 */
function takeInfluxWrite(written) {
    influxWrites.push(written);
    if (influxError) {
        throw Object.assign(new Error(`${influxError}: ${written}`), {
            statusCode: 400,
            body: written,
        });
    }
}

const influxClients = {
    1: {
        writePoints: async (points) => takeInfluxWrite(JSON.stringify(points)),
    },
    2: {
        getWriteApi: () => {
            const lines = [];
            return {
                writePoints: (points) => lines.push(...points.map((p) => p.toLineProtocol())),
                writePoint: (point) => lines.push(point.toLineProtocol()),
                close: async () => takeInfluxWrite(lines.join('\n')),
                dispose: () => 0,
            };
        },
    },
    3: {
        write: async (lines) => takeInfluxWrite(lines),
    },
};

const isLevelEnabled = (level) => LEVELS.indexOf(level) <= LEVELS.indexOf(logLevel);

const mockGlobals = {
    logger: {
        ...Object.fromEntries(
            LEVELS.map((level) => [
                level,
                (...args) => {
                    if (isLevelEnabled(level)) {
                        logged.push(`${level}: ${args.map(textOf).join(' ')}`);
                    }
                },
            ])
        ),
        isLevelEnabled,
    },
    errorTracker: {
        incrementError: async (...args) => {
            trackedErrors.push(args.map(textOf).join(' '));
        },
    },
    udpEvents: { addLogEvent: async () => {}, addUserEvent: async () => {} },
    rejectedEvents: { addRejectedLogEvent: async () => {} },
    appNames: [{ id: APP, name: 'Sales' }],
    appVersion: '0.0.0',
    config: {
        get: (path) => settings[path],
        has: (path) => settings[path] !== undefined,
    },
    mqttClient: {
        publish: (topic, message, done) => {
            mqttMessages.push({ topic, message });
            done(mqttError ? new Error(mqttError) : null);
        },
    },
    getErrorMessage: (err) => err?.message || String(err),
};
jest.unstable_mockModule('../../globals.js', () => ({ default: mockGlobals }));

const mockRequest = jest.fn();
const mockPost = jest.fn();
jest.unstable_mockModule('axios', () => ({
    default: { request: mockRequest, post: mockPost, isAxiosError: () => false },
}));
const mockPrometheus = jest.fn();
jest.unstable_mockModule('../prom-client.js', () => ({
    saveUserSessionMetricsToPrometheus: mockPrometheus,
}));
jest.unstable_mockModule('../cert-utils.js', () => ({
    createCertificateOptions: () => ({}),
    getCertificates: () => ({ cert: 'cert', key: 'key', ca: 'ca' }),
}));

// A write nobody waits for ends as an unhandled rejection when it fails. Butler SOS's safety net logs
// that, but jest fails the test. So the error is kept as a log line here, and searched like the rest.
let pendingWrites;
const waitForPendingWrites = async () => {
    while (pendingWrites.length > 0) await pendingWrites.shift();
};
jest.unstable_mockModule('../util/pending-writes.js', () => ({
    trackWrite: (write) => {
        const kept = Promise.resolve(write).catch((err) => logged.push(`error: ${textOf(err)}`));
        pendingWrites.push(kept);
    },
    waitForPendingWrites,
    describePendingWrites: () => '',
}));

const { getProxySessionStatsFromSense } = await import('../proxysessionmetrics.js');
const { messageEventHandler } = await import('../udp_handlers/log_events/message-event.js');
const { messageEventHandler: userEventHandler } =
    await import('../udp_handlers/user_events/message-event.js');

beforeEach(() => {
    logged = [];
    pendingWrites = [];
    influxWrites = [];
    mqttMessages = [];
    newRelicPosts = [];
    trackedErrors = [];
    influxError = undefined;
    mqttError = undefined;
    logLevel = 'silly';
    mockPost.mockImplementation(async (url, body) => {
        newRelicPosts.push(JSON.stringify(body));
        return { status: 202, statusText: 'Accepted' };
    });

    settings = {
        'Butler-SOS.influxdbConfig.enable': true,
        'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
        'Butler-SOS.influxdbConfig.v2Config.org': 'org',
        'Butler-SOS.influxdbConfig.v2Config.bucket': 'bucket',
        'Butler-SOS.influxdbConfig.v3Config.database': 'db',
        'Butler-SOS.mqttConfig.enable': true,
        'Butler-SOS.mqttConfig.baseTopic': 'butler-sos/',
        'Butler-SOS.newRelic.enable': true,
        'Butler-SOS.newRelic.metric.dynamic.proxy.sessions.enable': true,
        'Butler-SOS.newRelic.metric.url': 'https://metric-api.example.com/metric/v1',
        'Butler-SOS.newRelic.event.url': 'https://events.example.com/',
        'Butler-SOS.userEvents.sendToNewRelic.destinationAccount': ['account1'],
        'Butler-SOS.logEvents.sendToNewRelic.destinationAccount': ['account1'],
        'Butler-SOS.thirdPartyToolsCredentials.newRelic': [
            { accountName: 'account1', accountId: 1, insertApiKey: 'key' },
        ],
        'Butler-SOS.prometheus.enable': true,
        'Butler-SOS.userSessions.excludeUser': [],
        'Butler-SOS.userEvents.excludeUser': [],
        'Butler-SOS.userEvents.sendToMQTT.enable': true,
        'Butler-SOS.userEvents.sendToMQTT.postTo.everythingTopic.enable': true,
        'Butler-SOS.userEvents.sendToMQTT.postTo.everythingTopic.topic': 'butler-sos/userevent',
        'Butler-SOS.userEvents.sendToInfluxdb.enable': true,
        'Butler-SOS.userEvents.sendToNewRelic.enable': true,
        'Butler-SOS.logEvents.source.engine.enable': true,
        'Butler-SOS.logEvents.source.repository.enable': true,
        'Butler-SOS.logEvents.source.proxy.enable': true,
        'Butler-SOS.logEvents.source.qixPerf.enable': true,
        'Butler-SOS.logEvents.sendToMQTT.enable': true,
        'Butler-SOS.logEvents.sendToMQTT.baseTopic': 'butler-sos/logevent',
        'Butler-SOS.logEvents.sendToMQTT.postTo.baseTopic': true,
        'Butler-SOS.logEvents.sendToMQTT.postTo.subsystemTopics': true,
        'Butler-SOS.logEvents.sendToInfluxdb.enable': true,
        'Butler-SOS.logEvents.sendToNewRelic.enable': true,
        'Butler-SOS.logEvents.sendToNewRelic.source.engine.enable': true,
        'Butler-SOS.logEvents.sendToNewRelic.source.engine.logLevel.warn': true,
        'Butler-SOS.logEvents.sendToNewRelic.source.repository.enable': true,
        'Butler-SOS.logEvents.sendToNewRelic.source.repository.logLevel.warn': true,
        'Butler-SOS.logEvents.enginePerformanceMonitor.enable': true,
        'Butler-SOS.logEvents.enginePerformanceMonitor.appNameLookup.enable': true,
        'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable': true,
        'Butler-SOS.logEvents.enginePerformanceMonitor.monitorFilter': {
            appSpecific: { enable: false },
            allApps: {
                enable: true,
                appExclude: [],
                objectType: { allObjectTypes: true, someObjectTypes: [] },
                method: { allMethods: true, someMethods: [] },
            },
        },
    };
});

/**
 * Selects the InfluxDB version Butler SOS writes to.
 *
 * @param {number} version - 1, 2 or 3
 * @returns {void}
 */
function useInfluxDb(version) {
    settings['Butler-SOS.influxdbConfig.version'] = version;
    mockGlobals.influx = influxClients[version];
    mockGlobals.influxWriteApi = [{ serverName: 'central' }];
}

/**
 * Checks that the raw IDs are in nothing that was logged, stored, sent or counted as an error.
 *
 * @returns {void}
 */
function expectNoRawIds() {
    const everything = {
        logged,
        influxWrites,
        mqttMessages: mqttMessages.map(({ topic, message }) => `${topic} ${message}`),
        newRelicPosts,
        trackedErrors,
        prometheus: mockPrometheus.mock.calls.map(textOf),
    };
    for (const [where, texts] of Object.entries(everything)) {
        const leaks = texts.filter((text) => text.includes(ID_A) || text.includes(ID_B));
        expect({ where, leaks }).toEqual({ where, leaks: [] });
    }
}

const SESSIONS = [
    { UserDirectory: 'CORP', UserId: 'anna', Attributes: [{ group: 'x' }], SessionId: ID_A },
    { UserDirectory: 'CORP', UserId: 'bo', Attributes: [], SessionId: ID_B },
];

/**
 * Polls one virtual proxy that answers with the given body, and waits for the writes.
 *
 * @param {unknown} [data] - The proxy's reply
 * @returns {Promise<void>}
 */
async function pollSessions(data = SESSIONS) {
    mockRequest.mockResolvedValueOnce({
        status: 200,
        config: { url: 'https://sense1.example.com/qps/session' },
        data,
    });
    await getProxySessionStatsFromSense('central', 'sense1.example.com:4243', '/sales', {
        host: 'sense1',
    });
    await waitForPendingWrites();
}

/**
 * Sends one UDP log event through the handler, and waits for the writes.
 *
 * @param {string} message - The message
 * @returns {Promise<void>}
 */
async function receive(message) {
    await messageEventHandler(Buffer.from(message), {});
    await waitForPendingWrites();
}

/**
 * Sends one UDP user event through the handler, and waits for the writes.
 *
 * @param {string} message - The message
 * @returns {Promise<void>}
 */
async function receiveUserEvent(message) {
    await userEventHandler(Buffer.from(message), {});
    await waitForPendingWrites();
}

/**
 * A user event as the log appender Butler SOS ships sends it.
 *
 * @param {string} [text] - The message text
 * @param {string} [source] - The kind of event
 * @returns {string} The UDP message
 */
function userEvent(
    text = `connection Opened for session '${ID_A}'; from there on`,
    source = 'qseow-proxy-connection'
) {
    return `/${source}/;sense1;Open connection;CORP;anna;AppAccess;/app/${APP}?reloadUri=x;${text}`;
}

/**
 * An engine log event as the log appender Butler SOS ships sends it.
 *
 * @param {object} [parts] - What differs from the usual event
 * @param {string} [parts.message] - The message text
 * @param {string} [parts.proxySession] - The proxy session ID
 * @returns {string} The UDP message
 */
function engineEvent({ message = 'Something failed', proxySession = ID_A } = {}) {
    return `/qseow-engine/;14;20261227T081500.028+0100;2026-12-27 08:15:00,028;WARN;sense1;System.Engine.Engine;CORP\\svc;${message};${proxySession};CORP;anna;20261227T081500.000+0100;${PROCESS};14.254.10.0;20261220T010000.000+0100;Info;${ENGINE_SESSION};${APP}`;
}

/**
 * A QIX performance log event as the log appender Butler SOS ships sends it.
 *
 * @param {string} [proxySession] - The proxy session ID
 * @returns {string} The UDP message
 */
function qixPerfEvent(proxySession = ID_A) {
    return `/qseow-qix-perf/;15;20261227T081500.331+0100;2026-12-27 08:15:00,331;INFO;sense1;QixPerformance.Engine.Engine;CORP\\svc;${proxySession};CORP;anna;2026-12-27T08:15:00.331+01:00;${ENGINE_SESSION};${APP};7;GenericObject::GetLayout;12.5;10;0;1;1.5;3;rwPjBk;1024;2048;barchart`;
}

/**
 * The tags and fields named in the only InfluxDB write of a kind.
 *
 * @param {string} measurement - The measurement to look for
 * @returns {string[]} The matching points, as text
 */
function pointsOf(measurement) {
    return influxWrites
        .flatMap((written) =>
            written.startsWith('[')
                ? JSON.parse(written).map((point) => JSON.stringify(point))
                : written.split('\n')
        )
        .filter((point) => point.includes(measurement));
}

describe.each([1, 2, 3])('with InfluxDB v%i', (version) => {
    beforeEach(() => useInfluxDb(version));

    describe('proxy sessions', () => {
        test('InfluxDB gets the hash as tag user_session_id and field session_id', async () => {
            await pollSessions();

            const details = pointsOf('user_session_details');
            expect(details).toHaveLength(2);
            const [tag, field] =
                version === 1
                    ? [`"user_session_id":"${HASH_A}"`, `"session_id":"${HASH_A}"`]
                    : [`user_session_id=${HASH_A}`, `session_id="${HASH_A}"`];
            expect(details[0]).toContain(tag);
            expect(details[0]).toContain(field);
            expect(details[1]).toContain(HASH_B);
            expectNoRawIds();
        });

        test('MQTT gets the session list as the proxy sent it, with the IDs hashed', async () => {
            await pollSessions();

            expect(mqttMessages).toEqual([
                {
                    topic: 'butler-sos/sense1.example.com/usersession/sales',
                    message: JSON.stringify(
                        [
                            { ...SESSIONS[0], SessionId: HASH_A },
                            { ...SESSIONS[1], SessionId: HASH_B },
                        ],
                        null,
                        2
                    ),
                },
            ]);
        });

        test('the debug lines that print sessions print the hash', async () => {
            await pollSessions();

            const lines = logged.filter((line) => line.startsWith('debug: PROXY SESSIONS: '));
            const body = lines.find((line) => line.includes('Body from'));
            const item = lines.find((line) => line.includes('Body item'));
            expect(body).toContain(`"SessionId": "${HASH_A}"`);
            expect(item).toContain(`"SessionId":"${HASH_A}"`);
            expectNoRawIds();
        });

        test('no raw ID gets out when InfluxDB refuses the write', async () => {
            influxError = 'unable to parse';
            await pollSessions().catch(() => {});

            expect(trackedErrors.length).toBeGreaterThan(0);
            expectNoRawIds();
        });

        test('no raw ID gets out when the MQTT publish fails', async () => {
            mqttError = 'not connected';
            await pollSessions();

            expect(trackedErrors.join()).toContain('not connected');
            expectNoRawIds();
        });

        test('no raw ID gets out when the reply is not a session list', async () => {
            await pollSessions(`[{"UserId":"anna","SessionId":"${ID_A}"},{"UserId`);
            await pollSessions({ sessions: SESSIONS });

            expectNoRawIds();
        });
    });

    describe('log events', () => {
        test('an engine event carries the hash of its proxy session ID', async () => {
            await receive(engineEvent());

            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                source: 'qseow-engine',
                proxy_session_id: HASH_A,
                session_id: ENGINE_SESSION,
                process_id: PROCESS,
                app_id: APP,
                user_directory: 'CORP',
                user_id: 'anna',
            });
            expect(JSON.parse(newRelicPosts[0]).qs_proxy_session_id).toBe(HASH_A);
            expect(pointsOf('log_event')).toHaveLength(1);
            expect(pointsOf('log_event')[0]).toContain(HASH_A);
            expectNoRawIds();
        });

        test('a long user directory stays as it is when semicolons follow the ID', async () => {
            // Two semicolons in the user ID: the event has 21 parts, and the directory is in part 10
            await receive(
                engineEvent().replace(';CORP;anna;', ';research-and-development;an;n;a;')
            );

            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                proxy_session_id: HASH_A,
                user_directory: 'research-and-development',
            });
            expect(pointsOf('log_event')).toHaveLength(1);
            expect(pointsOf('log_event')[0]).toContain('research-and-development');
            expectNoRawIds();
        });

        test('a QIX performance event carries the hash of its proxy session ID', async () => {
            await receive(qixPerfEvent());

            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                source: 'qseow-qix-perf',
                proxy_session_id: HASH_A,
                session_id: ENGINE_SESSION,
                event_activity_source: 'user',
            });
            const point = pointsOf('log_event')[0];
            expect(point).toContain(
                version === 1 ? `"proxy_session_id":"${HASH_A}"` : `proxy_session_id=${HASH_A}`
            );
            expectNoRawIds();
        });

        test("a proxy session ID of '0' still means non-user activity", async () => {
            await receive(qixPerfEvent('0'));

            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                proxy_session_id: '',
                event_activity_source: 'non-user',
            });
            // The writers use -1 for a missing ID; v2 leaves the empty tag out
            const point = pointsOf('log_event')[0];
            if (version === 1) expect(point).toContain('"proxy_session_id":"-1"');
            if (version === 3) expect(point).toContain('proxy_session_id=-1');
            if (version === 2) expect(point).not.toContain('proxy_session_id=');
        });

        test('the same session has the same value in proxy sessions and log events', async () => {
            await pollSessions();
            await receive(engineEvent());
            await receive(qixPerfEvent());

            expect(pointsOf('user_session_details')[0]).toContain(HASH_A);
            expect(pointsOf('log_event').every((point) => point.includes(HASH_A))).toBe(true);
        });

        test.each([1, 2, 5])(
            'no raw ID gets out when the message text has %i semicolon(s)',
            async (count) => {
                await receive(
                    engineEvent({
                        message: Array(count + 1)
                            .fill('part of the text')
                            .join(';'),
                    })
                );

                expect(influxWrites).toHaveLength(1);
                expectNoRawIds();
            }
        );

        test.each([
            ['a message with semicolons', 'Refused; try; again', 'anna'],
            ['a user ID with semicolons', 'Refused', 'userdirectory=corp; userid=anna'],
            ['semicolons in both', 'Refused; try; again', 'userdirectory=corp; userid=anna'],
        ])('every field of an engine event is right with %s', async (_, message, user) => {
            for (const [proxySession, hash] of [
                [ID_A, HASH_A],
                ['made-up-session-id', ''],
            ]) {
                mqttMessages.length = 0;
                await receive(
                    engineEvent({ message, proxySession }).replace(';anna;', `;${user};`)
                );

                expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                    message,
                    proxy_session_id: hash,
                    user_directory: 'CORP',
                    user_id: user,
                    session_id: ENGINE_SESSION,
                    process_id: PROCESS,
                    app_id: APP,
                });
            }
            expect(influxWrites).toHaveLength(2);
            expectNoRawIds();
            expect(
                [logged, influxWrites, newRelicPosts, textOf(mqttMessages)].flat().join('\n')
            ).not.toContain('made-up-session-id');
        });

        test.each([
            ['with a space, in the message', 'Refused; try; again', 'anna', ''],
            ['with a space, in the user ID', 'Refused', 'an; na', ''],
            ['without a space, in the message', 'Refused;try;again', 'anna', ''],
            ['without a space, in the user ID', 'Refused', 'an;na', ''],
            ['without a space, in both', 'Refused;again', 'an;na', ''],
            ['of both kinds, in both', 'Refused;try; again', 'an; n;a', ''],
            ['without a space at the end of the message', 'x;', 'userdirectory=x; userid=y', ''],
            ['before an extra field at the end', 'Refused', 'anna', ';Extra'],
            ['in the message, and an extra field', 'Refused; try;again', 'anna', ';Extra'],
        ])(
            'no session ID of any kind gets out with semicolons %s',
            async (_, message, user, end) => {
                for (const id of [ID_A, 'made-up-session-id', 'made_up+id/of.another=kind']) {
                    await receive(
                        engineEvent({ message, proxySession: id }).replace(';anna;', `;${user};`) +
                            end
                    );

                    expect(influxWrites).not.toHaveLength(0);
                    expect(mqttMessages).not.toHaveLength(0);
                    expect(logged.some((line) => line.startsWith('silly: LOG EVENT (raw)'))).toBe(
                        true
                    );
                    expect(
                        [logged, influxWrites, newRelicPosts, textOf(mqttMessages)]
                            .flat()
                            .join('\n')
                    ).not.toContain(id);
                }
            }
        );

        test('a user ID with semicolons leaves a QIX performance event right', async () => {
            const user = 'userdirectory=corp; userid=anna';
            await receive(qixPerfEvent());
            await receive(qixPerfEvent().replace(';anna;', `;${user};`));

            // Each event can go to more than one topic
            const events = mqttMessages.map(({ message }) => JSON.parse(message));
            const [usual, withSemicolons] = [events[0], events.at(-1)];
            expect(usual.user_id).toBe('anna');
            expect(withSemicolons).toEqual({
                ...usual,
                user_id: user,
                user_full: `${usual.user_directory}\\${user}`,
            });
            expect(pointsOf('log_event')).toHaveLength(2);
            expectNoRawIds();
        });

        test('a session ID in the message text is hashed, the rest of the text is kept', async () => {
            const repositoryEvent = `/qseow-repository/;3;20261227T081500.028+0100;2026-12-27 08:15:00,028;WARN;sense1;System.Repository;CORP\\svc;UsageDenied SessionId: ${ID_B}, SessionCount: 5;Refused session '${ID_A}';CORP;anna;;;;`;
            await receive(repositoryEvent);

            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                message: `UsageDenied SessionId: ${HASH_B}, SessionCount: 5`,
                exception_message: `Refused session '${HASH_A}'`,
            });
            expectNoRawIds();
        });

        test('an ID after a label in the message text is hashed when it is not a GUID', async () => {
            await receive(
                `/qseow-repository/;3;20261227T081500.028+0100;2026-12-27 08:15:00,028;WARN;sense1;System.Repository;CORP\\svc;UsageDenied SessionId: made-up-session-id, SessionCount: 5;;CORP;anna;;;;`
            );

            expect(JSON.parse(mqttMessages[0].message).message).toBe(
                'UsageDenied SessionId: fc5617793cbd9b89, SessionCount: 5'
            );
            expect(influxWrites).toHaveLength(1);
            expect(newRelicPosts).toHaveLength(1);
            expect(
                [logged, influxWrites, newRelicPosts, textOf(mqttMessages)].flat().join('\n')
            ).not.toContain('made-up-session-id');
        });

        test("the engine's own session ID is hashed in a text, and stays as it is in its field", async () => {
            // A text doesn't say which kind of session it means, so every session in it is hashed
            await receive(engineEvent({ message: `Closed session ${ENGINE_SESSION}` }));

            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                message: `Closed session ${HASH_ENGINE_SESSION}`,
                session_id: ENGINE_SESSION,
            });
        });

        test('no raw ID gets out when InfluxDB refuses the write or MQTT fails', async () => {
            influxError = 'unable to parse';
            mqttError = 'not connected';
            await receive(engineEvent()).catch(() => {});
            await receive(qixPerfEvent()).catch(() => {});

            expect(trackedErrors.length).toBeGreaterThan(2);
            expectNoRawIds();
        });
    });

    describe('user events', () => {
        test('an ID that is not a GUID is hashed in the message text as well', async () => {
            await receiveUserEvent(userEvent("connection Closed for session 'made-up-session-id'"));

            expect(JSON.parse(mqttMessages[0].message).message).toBe(
                "connection Closed for session 'fc5617793cbd9b89'"
            );
            const everything = [logged, influxWrites, newRelicPosts].flat().join('\n');
            expect(everything).not.toContain('made-up-session-id');
        });

        test('the session ID in the message text is hashed, the rest is kept', async () => {
            await receiveUserEvent(userEvent());

            expect(mqttMessages.length).toBeGreaterThan(0);
            expect(JSON.parse(mqttMessages[0].message)).toMatchObject({
                message: `connection Opened for session '${HASH_A}'; from there on`,
                context: `/app/${APP}?reloadUri=x`,
                appId: APP,
            });
            expect(influxWrites).toHaveLength(1);
            expect(newRelicPosts).toHaveLength(1);
            expectNoRawIds();
        });

        test('no raw ID gets out when InfluxDB refuses the write or MQTT fails', async () => {
            influxError = 'unable to parse';
            mqttError = 'not connected';
            await receiveUserEvent(userEvent());

            expect(trackedErrors.length).toBeGreaterThan(1);
            expectNoRawIds();
        });
    });
});

describe('without a destination', () => {
    beforeEach(() => useInfluxDb(1));

    test('no raw ID gets out when the request to the proxy fails', async () => {
        mockRequest.mockRejectedValueOnce(
            Object.assign(new Error('Request failed with status code 500'), {
                response: { status: 500, data: SESSIONS },
            })
        );
        await getProxySessionStatsFromSense('central', 'sense1.example.com', '/sales', {});

        expect(trackedErrors).toHaveLength(1);
        expectNoRawIds();
    });

    test.each([
        ['an engine event with a GUID', engineEvent(), HASH_A],
        ['a QIX performance event with a GUID', qixPerfEvent(), HASH_A],
        [
            'an engine event with another kind of ID',
            engineEvent({ proxySession: 'made-up-session-id' }),
            'fc5617793cbd9b89',
        ],
        [
            'a QIX performance event with another kind of ID',
            qixPerfEvent('made-up-session-id'),
            'fc5617793cbd9b89',
        ],
    ])('the raw UDP line shows the hash for %s', async (_, message, hash) => {
        // The line is written for sources that are turned off too
        settings['Butler-SOS.logEvents.source.engine.enable'] = false;
        settings['Butler-SOS.logEvents.source.qixPerf.enable'] = false;
        await receive(message);

        const raw = logged.find((line) => line.startsWith('silly: LOG EVENT (raw): '));
        expect(raw).toBe(
            `silly: LOG EVENT (raw): ${message.replace(ID_A, hash).replace('made-up-session-id', hash)}`
        );
        expect(logged.join('\n')).not.toContain('made-up-session-id');
        expectNoRawIds();
    });

    test('the raw UDP line hashes an ID that is not a GUID when the user ID holds a semicolon', async () => {
        await receive(
            engineEvent({ proxySession: 'made-up-session-id' }).replace(';anna;', ';an;na;')
        );

        const raw = logged.find((line) => line.startsWith('silly: LOG EVENT (raw): '));
        expect(raw).toContain(';Something failed;fc5617793cbd9b89;');
        expect([logged, influxWrites, newRelicPosts].flat().join('\n')).not.toContain(
            'made-up-session-id'
        );
    });

    test('the raw UDP line is not made when the log level is above silly', async () => {
        const join = jest.spyOn(Array.prototype, 'join');
        const joinedEvents = async (level) => {
            logLevel = level;
            join.mockClear();
            await receive(qixPerfEvent());
            return join.mock.contexts.filter((parts) => parts[0] === '/qseow-qix-perf/').length;
        };

        const atSilly = await joinedEvents('silly');
        const atDebug = await joinedEvents('debug');
        join.mockRestore();

        expect([atSilly, atDebug]).toEqual([1, 0]);
    });

    test.each([['/qseow-engine/;1;2'], ['/qseow-qix-perf/;1;2'], ['/qseow-engine/'], ['']])(
        'the raw UDP line shows the event %p, which was cut short, as it came',
        async (message) => {
            await receive(message);

            expect(logged).toContain(`silly: LOG EVENT (raw): ${message}`);
        }
    );

    test.each([['0'], [''], ['(null)']])(
        'the raw UDP line keeps %p, which is not a session ID',
        async (value) => {
            const message = qixPerfEvent(value);
            await receive(message);

            expect(logged).toContain(`silly: LOG EVENT (raw): ${message}`);
        }
    );

    test('the raw line and the warning show the hash for a user event of an unknown kind', async () => {
        await receiveUserEvent(userEvent(undefined, 'something-else'));

        const text = `connection Opened for session '${HASH_A}'; from there on`;
        const about = (level) => logged.filter((line) => line.startsWith(`${level}: USER EVENT`));
        expect(about('silly')[0]).toContain(text);
        expect(about('warn')[0]).toContain(text);
        expectNoRawIds();
    });
});

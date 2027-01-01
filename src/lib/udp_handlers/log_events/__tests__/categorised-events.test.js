import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * Log events that go through the categorisation rules, from the UDP message to what is sent on.
 *
 * The categoriser is the real one: what matters here is what the event handler does with its answer.
 */

const RULES = 'Butler-SOS.logEvents.categorise.rules';
const PERF_MONITOR = 'Butler-SOS.logEvents.enginePerformanceMonitor';
const settings = {
    'Butler-SOS.logEvents.source.engine.enable': true,
    'Butler-SOS.logEvents.source.proxy.enable': true,
    'Butler-SOS.logEvents.source.repository.enable': true,
    'Butler-SOS.logEvents.source.scheduler.enable': true,
    'Butler-SOS.logEvents.source.qixPerf.enable': true,
    'Butler-SOS.logEvents.categorise.enable': true,
    'Butler-SOS.logEvents.categorise.ruleDefault.enable': true,
    'Butler-SOS.logEvents.categorise.ruleDefault.category': [{ name: 'kind', value: 'default' }],
    [`${PERF_MONITOR}.enable`]: true,
    [`${PERF_MONITOR}.appNameLookup.enable`]: false,
    [`${PERF_MONITOR}.monitorFilter`]: {
        appSpecific: { enable: false },
        allApps: {
            enable: true,
            appExclude: [],
            objectType: { allObjectTypes: true, allObjectTypesExclude: [] },
            method: { allMethods: true, allMethodsExclude: [] },
        },
    },
};

const mockGlobals = {
    logger: {
        verbose: jest.fn(),
        debug: jest.fn(),
        silly: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        isLevelEnabled: jest.fn(() => false),
    },
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    udpEvents: { addLogEvent: jest.fn() },
    rejectedEvents: { addRejectedLogEvent: jest.fn() },
    errorTracker: { incrementError: jest.fn() },
    appNames: [],
};

jest.unstable_mockModule('../../../../globals.js', () => ({ default: mockGlobals }));
jest.unstable_mockModule('../../../influxdb/index.js', () => ({
    postLogEventToInfluxdb: jest.fn(),
}));
jest.unstable_mockModule('../../../post-to-new-relic.js', () => ({
    postLogEventToNewRelic: jest.fn(),
}));
jest.unstable_mockModule('../../../post-to-mqtt.js', () => ({ postLogEventToMQTT: jest.fn() }));

const publishToDestinations = jest.fn();
jest.unstable_mockModule('../../utils/event-publisher.js', () => ({ publishToDestinations }));

const logError = jest.fn();
jest.unstable_mockModule('../../../log-error.js', () => ({ logError }));

const { addRejectedLogEvent } = mockGlobals.rejectedEvents;
const { messageEventHandler } = await import('../message-event.js');

const UUID = '3b3b3b3b-3b3b-4b3b-8b3b-3b3b3b3b3b3b';
const ISO = '20211109T153726.028+0200';
const START = `14;${ISO};2021-11-09 15:37:26,028;WARN;sense1;Some.Subsystem;LAB\\service`;
const MESSAGE = 'Known noise from a health check';

/** An event with a message from each source that has one. */
const EVENTS_WITH_MESSAGE = [
    [
        'qseow-engine',
        `/qseow-engine/;${START};${MESSAGE};${UUID};LAB;goran;${ISO};${UUID};14.1;${ISO};Entry;${UUID};${UUID}`,
    ],
    ['qseow-proxy', `/qseow-proxy/;${START};${MESSAGE};Exc;LAB;goran;Command;403;Origin;Context`],
    [
        'qseow-repository',
        `/qseow-repository/;${START};${MESSAGE};Exc;LAB;goran;Command;403;Origin;Context`,
    ],
    [
        'qseow-scheduler',
        `/qseow-scheduler/;${START};${MESSAGE};Exc;LAB;goran;LAB\\goran;Task;App;${UUID};${UUID};${UUID}`,
    ],
];

/** QIX performance events have no message. */
const PERF_EVENT = `/qseow-qix-perf/;${START.replace('WARN', 'INFO')};${UUID};LAB;goran;${ISO};${UUID};${UUID};42;Doc::GetLayout;1;2;3;4;5;6;obj;7;8;barchart`;

const rule = (action, filter, logLevel = ['WARN']) => ({
    description: 'A rule',
    logLevel,
    action,
    category: [{ name: 'kind', value: 'noise' }],
    filter: [filter],
});

const handle = (text) => messageEventHandler(Buffer.from(text), {});
const sentOn = () => publishToDestinations.mock.calls.map(([event]) => event);

beforeEach(() => {
    jest.clearAllMocks();
    settings[RULES] = [];
    mockGlobals.rejectedEvents = { addRejectedLogEvent };
});

describe.each(EVENTS_WITH_MESSAGE)('%s events', (source, text) => {
    test.each([
        ['starts with', { type: 'sw', value: 'Known noise' }],
        ['ends with', { type: 'ew', value: 'health check' }],
        ['contains', { type: 'so', value: 'noise from' }],
    ])('are not sent on when a drop rule matches: %s', async (_, filter) => {
        settings[RULES] = [rule('drop', filter)];

        await handle(text);

        expect(sentOn()).toEqual([]);
        expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
    });

    test('are counted as received and as rejected when they are dropped', async () => {
        settings[RULES] = [rule('drop', { type: 'sw', value: 'Known noise' })];

        await handle(text);

        expect(mockGlobals.udpEvents.addLogEvent.mock.calls).toEqual([
            [{ source, host: 'sense1', subsystem: 'Some.Subsystem' }],
        ]);
        expect(addRejectedLogEvent.mock.calls).toEqual([[{ source }]]);
    });

    test('are dropped also when rejected events are not counted', async () => {
        settings[RULES] = [rule('drop', { type: 'sw', value: 'Known noise' })];
        mockGlobals.rejectedEvents = null;

        await handle(text);

        expect(sentOn()).toEqual([]);
        expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
    });

    test('are sent on when no drop rule matches', async () => {
        settings[RULES] = [
            rule('drop', { type: 'sw', value: 'Something else' }),
            rule('drop', { type: 'sw', value: 'Known noise' }, ['ERROR']),
        ];

        await handle(text);

        expect(sentOn()).toHaveLength(1);
        expect(sentOn()[0].category).toEqual([{ name: 'kind', value: 'default' }]);
        expect(addRejectedLogEvent).not.toHaveBeenCalled();
    });

    test.each([
        ['starts with', 'sw'],
        ['ends with', 'ew'],
    ])('are sent on when the text of a "%s" filter is only inside the message', async (_, type) => {
        settings[RULES] = [rule('drop', { type, value: 'noise from' })];

        await handle(text);

        expect(sentOn()).toHaveLength(1);
        expect(addRejectedLogEvent).not.toHaveBeenCalled();
    });

    test('are sent on with their category when another action matches', async () => {
        settings[RULES] = [rule('categorise', { type: 'sw', value: 'Known noise' })];

        await handle(text);

        expect(sentOn()).toHaveLength(1);
        expect(sentOn()[0].category).toEqual([{ name: 'kind', value: 'noise' }]);
    });
});

test.each([
    ['before', ['drop', 'categorise']],
    ['after', ['categorise', 'drop']],
])('a matching drop rule wins when it stands %s one that categorises', async (_, actions) => {
    settings[RULES] = actions.map((action) => rule(action, { type: 'so', value: 'noise' }));

    await handle(EVENTS_WITH_MESSAGE[0][1]);

    expect(sentOn()).toEqual([]);
});

describe('a rule is followed however its words are written, as the configuration check accepts it', () => {
    test.each([
        ['Drop', 'sw', 'WARN'],
        ['DROP', 'sw', 'WARN'],
        [' drop ', 'sw', 'WARN'],
        ['drop', 'SW', 'WARN'],
        ['drop', ' sw ', 'WARN'],
        ['drop', 'sw', 'warn'],
        ['drop', 'sw', ' Warn '],
    ])('action "%s", filter type "%s", log level "%s"', async (action, type, level) => {
        settings[RULES] = [rule(action, { type, value: 'Known noise' }, [level])];

        await handle(EVENTS_WITH_MESSAGE[0][1]);

        expect(sentOn()).toEqual([]);
        expect(mockGlobals.logger.warn).not.toHaveBeenCalled();
    });

    test('but the text to look for is case sensitive', async () => {
        settings[RULES] = [rule('drop', { type: 'sw', value: 'known noise' })];

        await handle(EVENTS_WITH_MESSAGE[0][1]);

        expect(sentOn()).toHaveLength(1);
    });
});

describe('QIX performance events, which have no message', () => {
    test.each([
        ['categorise', 'sw'],
        ['categorise', 'ew'],
        ['categorise', 'so'],
        ['drop', 'sw'],
        ['drop', 'ew'],
        ['drop', 'so'],
    ])('are sent on when a rule covers their log level: %s, %s', async (action, type) => {
        // "undefined" is not a match either: a message that is missing is an empty text
        settings[RULES] = ['noise', 'undefined'].map((value) =>
            rule(action, { type, value }, ['INFO'])
        );

        await handle(PERF_EVENT);

        expect(sentOn()).toHaveLength(1);
        expect(sentOn()[0]).toMatchObject({
            source: 'qseow-qix-perf',
            category: [{ name: 'kind', value: 'default' }],
        });
        expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
        expect(logError).not.toHaveBeenCalled();
    });
});

test('a performance event that is dropped is not counted as rejected by the performance monitor', async () => {
    // Every text contains the empty text, also that of an event without a message
    settings[RULES] = [rule('drop', { type: 'so', value: '' }, ['INFO'])];

    await handle(PERF_EVENT);

    expect(sentOn()).toEqual([]);
    expect(mockGlobals.udpEvents.addLogEvent).toHaveBeenCalledTimes(1);
    expect(addRejectedLogEvent).not.toHaveBeenCalled();
});

// The configuration check refuses these rules, but it can be skipped
describe('a rule with a part missing does not stop the other rules', () => {
    test('a filter without a type is warned about, and a later drop rule still applies', async () => {
        settings[RULES] = [
            rule('categorise', { value: 'Known noise' }),
            rule('drop', { type: 'sw', value: 'Known noise' }),
        ];

        await handle(EVENTS_WITH_MESSAGE[0][1]);

        expect(sentOn()).toEqual([]);
        expect(logError).not.toHaveBeenCalled();
        expect(mockGlobals.logger.warn.mock.calls).toEqual([
            ["LOG EVENT CATEGORISATION: Filter type 'undefined' is not recognised"],
        ]);
    });

    test('a rule without an action categorises', async () => {
        settings[RULES] = [rule(undefined, { type: 'sw', value: 'Known noise' })];

        await handle(EVENTS_WITH_MESSAGE[0][1]);

        expect(sentOn()).toHaveLength(1);
        expect(sentOn()[0].category).toEqual([{ name: 'kind', value: 'noise' }]);
        expect(logError).not.toHaveBeenCalled();
    });
});

test('an event is sent on without a category when it cannot be categorised', async () => {
    // Something the configuration check would refuse, to make the categoriser fail
    settings[RULES] = [{ ...rule('categorise', { type: 'sw', value: 'x' }), logLevel: null }];

    await handle(EVENTS_WITH_MESSAGE[0][1]);

    expect(logError).toHaveBeenCalledTimes(1);
    expect(sentOn()).toHaveLength(1);
    expect(sentOn()[0].category).toEqual([]);
    expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
});

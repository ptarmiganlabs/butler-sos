import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';

/**
 * Event counts, with every combination of the settings that turn them on.
 *
 * The code is the real one from start to stop: the counters made at start-up, the timer, the event
 * handlers and the writers for InfluxDB v1, v2 and v3. Only the network is replaced.
 */

const WRITE_FREQUENCY = 20_000;
const PERF_MONITOR = 'Butler-SOS.logEvents.enginePerformanceMonitor';
const EVENTS = 'Butler-SOS.qlikSenseEvents';

let settings = {};

const mockGlobals = {
    logger: {
        info: jest.fn(),
        verbose: jest.fn(),
        debug: jest.fn(),
        silly: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        isLevelEnabled: () => false,
    },
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    getErrorMessage: (err) => err.message,
    options: { instanceTag: 'test' },
    appNames: [],
};

jest.unstable_mockModule('../../globals.js', () => ({ default: mockGlobals }));
jest.unstable_mockModule('dgram', () => ({
    default: { createSocket: () => ({ bind: jest.fn() }) },
}));
jest.unstable_mockModule('../udp_handlers_user_activity.js', () => ({
    udpInitUserActivityServer: jest.fn(),
}));
jest.unstable_mockModule('../udp_handlers_log_events.js', () => ({
    udpInitLogEventServer: jest.fn(),
}));
jest.unstable_mockModule('../healthmetrics.js', () => ({ setupHealthMetricsTimer: jest.fn() }));
jest.unstable_mockModule('../config-reload.js', () => ({ startConfigFileWatch: jest.fn() }));
jest.unstable_mockModule('../extension-after-start.js', () => ({
    runExtensionAfterStart: jest.fn(),
}));

const { initUdp } = await import('../globals/udp-servers.js');
const { startServices } = await import('../start-services.js');
const { stopUdpEventsStorage } = await import('../udp-event.js');
const { messageEventHandler: receiveLogEvent } =
    await import('../udp_handlers/log_events/message-event.js');
const { messageEventHandler: receiveUserEvent } =
    await import('../udp_handlers/user_events/message-event.js');

/** What was sent to InfluxDB, as lines that start with the measurement and the tags. */
let written = [];

/** The network clients of the three InfluxDB versions, which keep what they are given. */
const INFLUX_CLIENTS = {
    1: {
        writePoints: async (points) => {
            for (const { measurement, tags, fields } of points) {
                const tagText = Object.entries(tags).map(([name, value]) => `${name}=${value}`);
                written.push(`${[measurement, ...tagText].join(',')} counter=${fields.counter}i`);
            }
        },
    },
    2: {
        getWriteApi: () => ({
            writePoints: (points) => written.push(...points.map((p) => p.toLineProtocol())),
            close: async () => {},
        }),
    },
    3: { write: async (lines) => written.push(...lines.split('\n')) },
};

/**
 * Adds up the counters that were stored.
 *
 * @returns {{log: number, user: number, rejected: number}} The sums, by kind of event
 */
function storedCounts() {
    const sums = { log: 0, user: 0, rejected: 0 };
    for (const line of written) {
        const counter = Number(/[ ,]counter=(\d+)i/.exec(line)[1]);
        if (line.startsWith('rejected_event_count')) sums.rejected += counter;
        else if (line.includes('event_type=user')) sums.user += counter;
        else if (line.includes('event_type=log')) sums.log += counter;
    }
    return sums;
}

const LOG_EVENT =
    '/qseow-proxy/;14;20261228T120000.123+0100;2026-12-28 12:00:00,123;WARN;sense1;System.Proxy;LAB\\service;Text;;LAB;goran;Command;403;Origin;Context';
const USER_EVENT = '/qseow-proxy-session/;sense1;Start session;LAB;goran;AppAccess;/app/x;Text';
// Rejected, as no filter below lets a performance event through
const PERF_EVENT =
    '/qseow-qix-perf/;14;20261228T120000.123+0100;2026-12-28 12:00:00,123;INFO;sense1;QixPerformance.Engine.Engine;LAB\\service;0;LAB;goran;2026-12-28T12:00:00.123+0100;;11111111-1111-4111-8111-111111111111;42;Doc::GetAppLayout;120.5;110.25;1.5;0;3.5;-1;objAbc;123456;234567;barchart';

/**
 * Receives three log events, two user events and four performance events that are rejected.
 *
 * @returns {Promise<void>} Resolves when they have been handled
 */
async function receiveEvents() {
    for (let i = 0; i < 3; i++) await receiveLogEvent(Buffer.from(LOG_EVENT), {});
    for (let i = 0; i < 2; i++) await receiveUserEvent(Buffer.from(USER_EVENT), {});
    for (let i = 0; i < 4; i++) await receiveLogEvent(Buffer.from(PERF_EVENT), {});
}

/**
 * Starts the services with these settings.
 *
 * @param {object} overrides - Settings that differ from: InfluxDB on, all counting off
 * @returns {Promise<void>} Resolves when they have started
 */
async function start(overrides) {
    const queue = { maxConcurrent: 10, maxSize: 200, backpressureThreshold: 80 };
    settings = {
        'Butler-SOS.influxdbConfig.enable': true,
        'Butler-SOS.influxdbConfig.version': 1,
        'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
        'Butler-SOS.influxdbConfig.v2Config.org': 'org',
        'Butler-SOS.influxdbConfig.v2Config.bucket': 'bucket',
        'Butler-SOS.influxdbConfig.v3Config.database': 'database',
        'Butler-SOS.userEvents.enable': true,
        'Butler-SOS.userEvents.udpServerConfig.messageQueue': queue,
        'Butler-SOS.userEvents.udpServerConfig.rateLimit': { enable: false },
        'Butler-SOS.logEvents.udpServerConfig.messageQueue': queue,
        'Butler-SOS.logEvents.udpServerConfig.rateLimit': { enable: false },
        'Butler-SOS.logEvents.source.proxy.enable': true,
        'Butler-SOS.logEvents.source.qixPerf.enable': true,
        [`${PERF_MONITOR}.enable`]: true,
        [`${PERF_MONITOR}.trackRejectedEvents.enable`]: false,
        [`${PERF_MONITOR}.monitorFilter`]: {
            appSpecific: { enable: false },
            allApps: { enable: false },
        },
        [`${EVENTS}.influxdb.enable`]: true,
        [`${EVENTS}.influxdb.writeFrequency`]: WRITE_FREQUENCY,
        [`${EVENTS}.eventCount.enable`]: false,
        [`${EVENTS}.eventCount.influxdb.measurementName`]: 'event_count',
        [`${EVENTS}.rejectedEventCount.enable`]: false,
        [`${EVENTS}.rejectedEventCount.influxdb.measurementName`]: 'rejected_event_count',
        ...overrides,
    };
    mockGlobals.influx = INFLUX_CLIENTS[settings['Butler-SOS.influxdbConfig.version']];
    initUdp(mockGlobals);
    mockGlobals.errorTracker = { incrementError: jest.fn() };
    // As after a config reload, which leaves out the start-up banner and its host details
    await startServices(mockGlobals, { reload: { changedSettings: [] } });
}

const unhandled = [];
const keepUnhandled = (err) => unhandled.push(err);

/**
 * Checks that nothing went wrong unseen: no error in the log, and no promise left to fail.
 *
 * @returns {Promise<void>} Resolves when promises that failed have been reported
 */
async function expectNoErrors() {
    await new Promise((resolve) => setImmediate(resolve));
    expect(unhandled).toEqual([]);
    expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
}

beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    jest.clearAllMocks();
    written = [];
    unhandled.length = 0;
    process.on('unhandledRejection', keepUnhandled);
});

afterEach(async () => {
    await stopUdpEventsStorage().catch(() => {});
    process.off('unhandledRejection', keepUnhandled);
    jest.useRealTimers();
});

const onOff = [true, false];
const combinations = [1, 2, 3].flatMap((version) =>
    onOff.flatMap((eventCount) =>
        onOff.flatMap((rejectedEventCount) =>
            onOff.map((tracking) => ({ version, eventCount, rejectedEventCount, tracking }))
        )
    )
);

describe.each(combinations)(
    'InfluxDB $version, eventCount $eventCount, rejectedEventCount $rejectedEventCount, trackRejectedEvents $tracking',
    ({ version, eventCount, rejectedEventCount, tracking }) => {
        const expected = {
            log: eventCount ? 3 : 0,
            user: eventCount ? 2 : 0,
            rejected: rejectedEventCount && tracking ? 4 : 0,
        };

        beforeEach(async () => {
            await start({
                'Butler-SOS.influxdbConfig.version': version,
                [`${EVENTS}.eventCount.enable`]: eventCount,
                [`${EVENTS}.rejectedEventCount.enable`]: rejectedEventCount,
                [`${PERF_MONITOR}.trackRejectedEvents.enable`]: tracking,
            });
        });

        test('the timer stores what is counted, and starts again from zero', async () => {
            await receiveEvents();
            await jest.advanceTimersByTimeAsync(WRITE_FREQUENCY);
            expect(storedCounts()).toEqual(expected);

            await jest.advanceTimersByTimeAsync(WRITE_FREQUENCY);
            expect(storedCounts()).toEqual(expected);

            await expectNoErrors();
        });

        test('a stop stores what was counted since the last write', async () => {
            await receiveEvents();
            await expect(stopUdpEventsStorage()).resolves.toBeUndefined();

            expect(storedCounts()).toEqual(expected);
            await expectNoErrors();
        });
    }
);

test('a config reload turns the counts on and off', async () => {
    const eventCount = `${EVENTS}.eventCount.enable`;

    await start({ [eventCount]: false });
    await receiveEvents();
    await stopUdpEventsStorage();
    expect(storedCounts()).toEqual({ log: 0, user: 0, rejected: 0 });

    // On: counts from here, and stores what it has counted when it is stopped for the next reload
    await start({ [eventCount]: true });
    await receiveEvents();
    await stopUdpEventsStorage();
    expect(storedCounts()).toEqual({ log: 3, user: 2, rejected: 0 });

    // Off: nothing more is counted, and the timer is gone
    await start({ [eventCount]: false });
    await receiveEvents();
    await jest.advanceTimersByTimeAsync(WRITE_FREQUENCY);
    await stopUdpEventsStorage();
    expect(storedCounts()).toEqual({ log: 3, user: 2, rejected: 0 });
    await expectNoErrors();
});

test.each(['Butler-SOS.influxdbConfig.enable', `${EVENTS}.influxdb.enable`])(
    'nothing is counted or stored when %s is off',
    async (setting) => {
        await start({
            [setting]: false,
            [`${EVENTS}.eventCount.enable`]: true,
            [`${EVENTS}.rejectedEventCount.enable`]: true,
            [`${PERF_MONITOR}.trackRejectedEvents.enable`]: true,
        });
        // Counts that are never stored would never be cleared either
        expect([mockGlobals.udpEvents, mockGlobals.rejectedEvents]).toEqual([null, null]);

        await receiveEvents();
        await jest.advanceTimersByTimeAsync(WRITE_FREQUENCY);
        await stopUdpEventsStorage();
        expect(written).toEqual([]);
        await expectNoErrors();
    }
);

test.each([1, 2, 3])('InfluxDB %i stores what each event is counted by', async (version) => {
    await start({
        'Butler-SOS.influxdbConfig.version': version,
        'Butler-SOS.logEvents.source.engine.enable': false,
        [`${EVENTS}.eventCount.enable`]: true,
        [`${EVENTS}.rejectedEventCount.enable`]: true,
    });
    // A source that is turned off: part 1 is the row number, and the host and subsystem are where
    // they are in an event that is stored
    await receiveLogEvent(Buffer.from(LOG_EVENT.replace('qseow-proxy', 'qseow-engine')), {});
    await receiveLogEvent(Buffer.from(LOG_EVENT.replace(';sense1;', ';;')), {});
    await receiveUserEvent(Buffer.from(USER_EVENT.replace(';AppAccess;', ';;')), {});
    await stopUdpEventsStorage();

    const counted = written.map((line) =>
        ['event_type', 'source', 'host', 'subsystem'].map(
            (tag) => new RegExp(`,${tag}=([^, ]*)`).exec(line)?.[1]
        )
    );
    expect(counted.sort()).toEqual([
        ['log', 'qseow-engine', 'sense1', 'System.Proxy'],
        ['log', 'qseow-proxy', 'Unknown', 'System.Proxy'],
        ['user', 'qseow-proxy-session', 'sense1', 'Unknown'],
    ]);
    await expectNoErrors();
});

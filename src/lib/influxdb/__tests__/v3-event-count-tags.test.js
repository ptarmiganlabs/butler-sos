import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * The tags that InfluxDB 3 gets for event counts and rejected event counts.
 *
 * InfluxDB 3 refuses a whole request when a tag in it has a backslash right before a space or a comma, so
 * one such text would lose the other counts too. The writers, the shared code and the client are the real
 * ones. Only the network is replaced.
 */

const EVENTS = 'Butler-SOS.qlikSenseEvents';
const PERF_TAGS = 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags';

const settings = {
    'Butler-SOS.influxdbConfig.enable': true,
    'Butler-SOS.influxdbConfig.version': 3,
    'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
    'Butler-SOS.influxdbConfig.v3Config.database': 'database',
    [`${EVENTS}.eventCount.influxdb.measurementName`]: 'event_count',
    [`${EVENTS}.eventCount.influxdb.tags`]: [{ name: 'env', value: 'LAB\\ <1>' }],
    [`${EVENTS}.rejectedEventCount.influxdb.measurementName`]: 'rejected_event_count',
    [PERF_TAGS]: [{ name: 'env', value: 'LAB\\ <1>' }],
};

let written = [];
const counters = { log: [], user: [], rejected: [] };

const mockGlobals = {
    logger: Object.fromEntries(
        ['info', 'verbose', 'debug', 'silly', 'warn', 'error'].map((level) => [level, jest.fn()])
    ),
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    options: { instanceTag: 'instance\\ 1' },
    errorTracker: { incrementError: jest.fn() },
    getErrorMessage: (err) => err.message,
    influx: { write: async (lines) => written.push(...lines.split('\n')) },
    udpEvents: {
        takeEventCounts: async () =>
            ['log', 'user'].flatMap((eventType) =>
                counters[eventType].map((counted) => ({ eventType, ...counted }))
            ),
    },
    rejectedEvents: { takeRejectedEventCounts: async () => counters.rejected },
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { storeEventCountInfluxDBV3, storeRejectedEventCountInfluxDBV3 } =
    await import('../v3/event-counts.js');

/**
 * The tags of each line that was written.
 *
 * @returns {object[]} The tags by name, as InfluxDB reads them
 */
function writtenTags() {
    return written.map((line) => {
        const [series] = line.split(/(?<!\\) /);
        const [, ...tags] = series.split(/(?<!\\),/);
        return Object.fromEntries(
            tags.map((tag) => tag.split(/(?<!\\)=/).map((text) => text.replace(/\\([ ,=])/g, '$1')))
        );
    });
}

beforeEach(() => {
    jest.clearAllMocks();
    written = [];
    Object.assign(counters, { log: [], user: [], rejected: [] });
});

/** Texts as they are counted, and as InfluxDB 3 gets them. */
const TEXTS = [
    ['a\\ x', 'a x'],
    ['a\\,x', 'a,x'],
    ['LAB\\goran', 'LABgoran'],
    ['a\\\\x', 'ax'],
    // Dashboards leave out this object type by name
    ['<Unknown>', '<Unknown>'],
    ['<>', '<>'],
];

describe('the tags for InfluxDB 3', () => {
    test.each(['log', 'user'])('of %s event counts have no backslashes', async (type) => {
        counters[type] = TEXTS.map(([text]) => ({
            source: text,
            host: text,
            subsystem: text,
            counter: 1,
        }));

        await storeEventCountInfluxDBV3();

        expect(writtenTags()).toEqual(
            TEXTS.map(([, stored]) => ({
                butler_sos_instance: 'instance 1',
                env: 'LAB <1>',
                event_type: type,
                source: stored,
                host: stored,
                subsystem: stored,
            }))
        );
        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    });

    test('of rejected performance events have no backslashes', async () => {
        counters.rejected = TEXTS.map(([text]) => ({
            source: 'qseow-qix-perf',
            appId: text,
            appName: text,
            method: text,
            objectType: text,
            counter: 1,
            processTime: null,
        }));

        await storeRejectedEventCountInfluxDBV3();

        expect(writtenTags()).toEqual(
            TEXTS.map(([, stored]) => ({
                env: 'LAB <1>',
                source: 'qseow-qix-perf',
                app_id: stored,
                app_name: stored,
                app_name_set: 'true',
                method: stored,
                object_type: stored,
            }))
        );
        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    });
});

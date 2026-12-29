import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * The points for event counts and rejected event counts, as they are sent to InfluxDB v1, v2 and v3.
 *
 * Only the counters and the network client are replaced. What happens when a write is slow or goes wrong
 * is tested in counts-kept-until-stored.test.js.
 */

const EVENTS = 'Butler-SOS.qlikSenseEvents';
const PERF_TAGS = 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags';

let settings = {};

const mockGlobals = {
    logger: Object.fromEntries(
        ['info', 'verbose', 'debug', 'silly', 'warn', 'error'].map((level) => [level, jest.fn()])
    ),
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    options: { instanceTag: 'prod' },
    errorTracker: { incrementError: jest.fn(async () => {}) },
    getErrorMessage: (err) => err.message,
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { storeEventCountV1, storeRejectedEventCountV1 } = await import('../v1/event-counts.js');
const { storeEventCountV2, storeRejectedEventCountV2 } = await import('../v2/event-counts.js');
const { storeEventCountInfluxDBV3, storeRejectedEventCountInfluxDBV3 } =
    await import('../v3/event-counts.js');

/** What is sent to InfluxDB. Is replaced by the tests that need a write to fail. */
let send;
let requests = [];

/** The clients for InfluxDB v1, v2 and v3. Each request is kept as lines, without the timestamps. */
const CLIENTS = {
    1: {
        writePoints: (points) =>
            send(
                points.map(({ measurement, tags, fields }) => {
                    const text = (values) =>
                        Object.entries(values).map(([name, value]) => `${name}=${value}`);
                    return `${[measurement, ...text(tags).sort()].join(',')} ${text(fields)}`;
                })
            ),
    },
    2: {
        getWriteApi: () => {
            let lines = [];
            return {
                writePoints: (points) => {
                    lines = points.map((p) => p.toLineProtocol().replace(/ \d+$/, ''));
                },
                close: async () => {
                    const toSend = lines;
                    lines = [];
                    if (toSend.length > 0) await send(toSend);
                },
            };
        },
    },
    3: { write: (text) => send(text.split('\n').map((line) => line.replace(/ \d+$/, ''))) },
};

/** The counters are read and set to zero in one step. */
const counters = { events: [], rejected: [] };
const take = (name) => async () => counters[name].splice(0);

beforeEach(() => {
    jest.clearAllMocks();
    requests = [];
    send = async (lines) => {
        requests.push(lines);
    };
    Object.assign(counters, { events: [], rejected: [] });
    // New ones each time, as what could not be stored is kept for as long as the counters are there
    mockGlobals.udpEvents = { takeEventCounts: take('events') };
    mockGlobals.rejectedEvents = { takeRejectedEventCounts: take('rejected') };
});

describe.each([
    { version: 1, store: storeEventCountV1, storeRejected: storeRejectedEventCountV1 },
    { version: 2, store: storeEventCountV2, storeRejected: storeRejectedEventCountV2 },
    {
        version: 3,
        store: storeEventCountInfluxDBV3,
        storeRejected: storeRejectedEventCountInfluxDBV3,
    },
])('InfluxDB $version', ({ version, store, storeRejected }) => {
    // Integers end with an i in line protocol. The client for version 1 sends all numbers as they are.
    const i = version === 1 ? '' : 'i';
    // Only version 3 has a tag for the Butler SOS instance
    const instance = version === 3 ? 'butler_sos_instance=prod,' : '';

    beforeEach(() => {
        settings = {
            'Butler-SOS.influxdbConfig.enable': true,
            'Butler-SOS.influxdbConfig.version': version,
            'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
            [`${EVENTS}.eventCount.influxdb.measurementName`]: 'event_count',
            [`${EVENTS}.eventCount.influxdb.tags`]: [{ name: 'env', value: 'lab' }],
            [`${EVENTS}.rejectedEventCount.influxdb.measurementName`]: 'rejected_event_count',
            [PERF_TAGS]: [{ name: 'env', value: 'perf' }],
        };
        mockGlobals.influx = CLIENTS[version];
    });

    const logEvents = {
        eventType: 'log',
        source: 'qseow-engine',
        host: 'sense1',
        subsystem: 'System.Engine',
        counter: 5,
    };
    const userEvents = {
        eventType: 'user',
        source: 'qseow-proxy',
        host: 'sense2',
        subsystem: 'Proxy.Session',
        counter: 3,
    };
    const perfEvents = {
        source: 'qseow-qix-perf',
        appId: 'app1',
        appName: 'Sales',
        method: 'GetLayout',
        objectType: 'sheet',
        counter: 2,
        processTime: 1.5,
    };

    test('log events and user events are stored in one request', async () => {
        counters.events = [logEvents, userEvents];
        await store();

        expect(requests).toEqual([
            [
                `event_count,${instance}env=lab,event_type=log,host=sense1,source=qseow-engine,subsystem=System.Engine counter=5${i}`,
                `event_count,${instance}env=lab,event_type=user,host=sense2,source=qseow-proxy,subsystem=Proxy.Session counter=3${i}`,
            ],
        ]);
        expect(mockGlobals.logger.verbose).toHaveBeenCalledWith(
            expect.stringContaining('Stored 2 of 2 point(s)')
        );
        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    });

    test('rejected events are stored with what is known of them', async () => {
        counters.rejected = [
            perfEvents,
            { ...perfEvents, appName: '' },
            { source: 'qseow-engine', counter: 4 },
        ];
        await storeRejected();

        const rest = 'env=perf,method=GetLayout,object_type=sheet,source=qseow-qix-perf';
        const fields = `counter=2${i},process_time=1.5`;
        expect(requests).toEqual([
            [
                `rejected_event_count,app_id=app1,app_name=Sales,app_name_set=true,${rest} ${fields}`,
                `rejected_event_count,app_id=app1,app_name_set=false,${rest} ${fields}`,
                `rejected_event_count,source=qseow-engine counter=4${i}`,
            ],
        ]);
    });

    test('tags in the config file can be left out', async () => {
        settings[`${EVENTS}.eventCount.influxdb.tags`] = null;
        delete settings[PERF_TAGS];
        counters.events = [logEvents];
        counters.rejected = [perfEvents];
        await store();
        await storeRejected();

        expect(requests.flat()).toHaveLength(2);
        expect(requests.flat().join()).not.toContain('env=');
    });

    test('nothing is sent when nothing has been counted', async () => {
        await store();
        await storeRejected();
        expect(requests).toEqual([]);
        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    });

    test('nothing is sent, and nothing taken, when InfluxDB is not in use', async () => {
        mockGlobals.influx = undefined;
        counters.events = [logEvents];
        counters.rejected = [perfEvents];
        await store();
        await storeRejected();
        expect(requests).toEqual([]);
        expect(counters.events).toHaveLength(1);
        expect(counters.rejected).toHaveLength(1);
    });

    test('a write that fails is logged and counted, and never thrown', async () => {
        send = async () => {
            throw Object.assign(new Error('not allowed'), { statusCode: 401 });
        };
        counters.events = [logEvents];
        counters.rejected = [perfEvents];
        await store();
        await storeRejected();

        expect(mockGlobals.logger.error.mock.calls).toEqual([
            [expect.stringMatching(/^EVENT COUNT .*V\d: Error saving data: .*not allowed/)],
            [
                expect.stringMatching(
                    /^REJECTED EVENT COUNT .*V\d: Error saving data: .*not allowed/
                ),
            ],
        ]);
        expect(mockGlobals.errorTracker.incrementError.mock.calls).toEqual([
            [`INFLUXDB_V${version}_WRITE`, '', { module: 'EVENT_COUNTS' }, expect.any(Error)],
            [
                `INFLUXDB_V${version}_WRITE`,
                '',
                { module: 'REJECTED_EVENT_COUNTS' },
                expect.any(Error),
            ],
        ]);
    });
});

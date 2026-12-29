import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * The points for queue metrics, as they are sent to InfluxDB v1, v2 and v3, with the counts of dropped
 * audit events in those for the audit event queue.
 *
 * Only the network client is replaced. What happens when a write is slow or goes wrong is tested in
 * counts-kept-until-stored.test.js.
 */

const QUEUES = {
    user_events: 'Butler-SOS.userEvents.udpServerConfig.queueMetrics.influxdb',
    log_events: 'Butler-SOS.logEvents.udpServerConfig.queueMetrics.influxdb',
    audit_events: 'Butler-SOS.auditEvents.queue.queueMetrics.influxdb',
};
const MANAGERS = {
    user_events: 'udpQueueManagerUserActivity',
    log_events: 'udpQueueManagerLogEvents',
    audit_events: 'auditEventsQueueManager',
};

let settings = {};

const mockGlobals = {
    logger: Object.fromEntries(
        ['info', 'verbose', 'debug', 'silly', 'warn', 'error'].map((level) => [level, jest.fn()])
    ),
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    hostInfo: { hostname: 'butler-host' },
    errorTracker: { incrementError: jest.fn(async () => {}) },
    getErrorMessage: (err) => err.message,
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { UdpQueueManager } = await import('../../udp-queue-manager.js');
const { countDroppedEvents, takeDroppedEvents } =
    await import('../../audit-destinations/shared/dropped-events.js');
const v1 = await import('../v1/queue-metrics.js');
const v2 = await import('../v2/queue-metrics.js');
const v3 = await import('../v3/queue-metrics.js');

/** What is sent to InfluxDB: the points of each request. */
let send;
let requests = [];

const CLIENTS = {
    1: { writePoints: (points) => send(points) },
    2: {
        getWriteApi: () => {
            let toSend = [];
            return {
                writePoints: (points) => (toSend = points),
                close: async () => {
                    const points = toSend;
                    toSend = [];
                    if (points.length > 0) await send(points.map((p) => p.toLineProtocol()));
                },
            };
        },
    },
    3: { write: (text) => send(text.split('\n')) },
};

/**
 * Reads a point as it was sent.
 *
 * @param {object|string} point - A point for the version 1 client, or a line
 * @returns {{measurement: string, tags: object, fields: object, integers: string[]|undefined}} What is
 *     in it. The integer fields are known for lines only.
 */
function read(point) {
    if (typeof point === 'object') {
        const { measurement, tags, fields } = point;
        return { measurement, tags, fields };
    }
    const [series, values] = point.split(' ');
    const [measurement, ...tags] = series.split(',');
    const pairs = (texts) => texts.map((text) => text.split('='));
    const fields = pairs(values.split(','));
    return {
        measurement,
        tags: Object.fromEntries(pairs(tags)),
        fields: Object.fromEntries(
            fields.map(([name, value]) => [name, Number(value.replace(/i$/, ''))])
        ),
        integers: fields.filter(([, value]) => value.endsWith('i')).map(([name]) => name),
    };
}

const FLOATS = [
    'queue_utilization_pct',
    'processing_time_avg_ms',
    'processing_time_p95_ms',
    'processing_time_max_ms',
];

const NOT_DROPPED = {
    events_dropped_influxdb_buffer_full: 0,
    events_dropped_influxdb_config_changed: 0,
    events_dropped_influxdb_refused: 0,
    events_dropped_json_write_failed: 0,
    events_dropped_parquet_buffer_full: 0,
    events_dropped_qvd_buffer_full: 0,
};

/**
 * Makes a queue whose metrics are known.
 *
 * @returns {UdpQueueManager} The queue
 */
function newQueue() {
    const queue = new UdpQueueManager(
        {
            messageQueue: { maxConcurrent: 10, maxSize: 200, backpressureThreshold: 80 },
            rateLimit: { enable: false },
        },
        mockGlobals.logger,
        'test'
    );
    Object.assign(queue.metrics, {
        messagesReceived: 100,
        messagesQueued: 95,
        messagesProcessed: 90,
        messagesFailed: 2,
        messagesDroppedTotal: 6,
        messagesDroppedRateLimit: 1,
        messagesDroppedQueueFull: 2,
        messagesDroppedSize: 3,
    });
    for (const ms of [1.5, 2.5]) queue.processingTimeBuffer.add(ms);
    return queue;
}

const COUNTED = {
    messages_received: 100,
    messages_queued: 95,
    messages_processed: 90,
    messages_failed: 2,
    messages_dropped_total: 6,
    messages_dropped_rate_limit: 1,
    messages_dropped_queue_full: 2,
    messages_dropped_size: 3,
    processing_time_avg_ms: 2,
    processing_time_p95_ms: 2.5,
    processing_time_max_ms: 2.5,
};
const NOT_COUNTED = {
    queue_size: 0,
    queue_max_size: 200,
    queue_utilization_pct: 0,
    queue_running: 0,
    rate_limit_current: 0,
    backpressure_active: 0,
};

describe.each([
    {
        version: 1,
        stores: {
            user_events: v1.storeUserEventQueueMetricsV1,
            log_events: v1.storeLogEventQueueMetricsV1,
            audit_events: v1.storeAuditEventQueueMetricsV1,
        },
    },
    {
        version: 2,
        stores: {
            user_events: v2.storeUserEventQueueMetricsV2,
            log_events: v2.storeLogEventQueueMetricsV2,
            audit_events: v2.storeAuditEventQueueMetricsV2,
        },
    },
    {
        version: 3,
        stores: {
            user_events: v3.postUserEventQueueMetricsToInfluxdbV3,
            log_events: v3.postLogEventQueueMetricsToInfluxdbV3,
            audit_events: v3.postAuditEventQueueMetricsToInfluxdbV3,
        },
    },
])('InfluxDB $version', ({ version, stores }) => {
    beforeEach(() => {
        jest.clearAllMocks();
        takeDroppedEvents();
        requests = [];
        send = async (points) => {
            requests.push(points.map(read));
        };
        settings = {
            'Butler-SOS.influxdbConfig.enable': true,
            'Butler-SOS.influxdbConfig.version': version,
            'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
        };
        for (const [queue, path] of Object.entries(QUEUES)) {
            settings[`${path}.enable`] = true;
            settings[`${path}.measurementName`] = `${queue}_queue`;
            settings[`${path}.tags`] = [{ name: 'env', value: queue }];
            mockGlobals[MANAGERS[queue]] = newQueue();
        }
        mockGlobals.influx = CLIENTS[version];
    });

    describe.each(Object.keys(QUEUES))('%s', (queue) => {
        const dropped = queue === 'audit_events' ? NOT_DROPPED : {};

        test('are stored with every field, and start again from zero', async () => {
            await stores[queue]();
            await stores[queue]();

            const point = {
                measurement: `${queue}_queue`,
                tags: { queue_type: queue, host: 'butler-host', env: queue },
            };
            const zeros = Object.fromEntries(Object.keys(COUNTED).map((name) => [name, 0]));
            expect(requests).toEqual([
                [
                    expect.objectContaining({
                        ...point,
                        fields: { ...NOT_COUNTED, ...COUNTED, ...dropped },
                    }),
                ],
                [
                    expect.objectContaining({
                        ...point,
                        fields: { ...NOT_COUNTED, ...zeros, ...dropped },
                    }),
                ],
            ]);
            const [{ fields, integers }] = requests[0];
            if (version > 1) {
                expect(integers.sort()).toEqual(
                    Object.keys(fields)
                        .filter((name) => !FLOATS.includes(name))
                        .sort()
                );
            }
            expect(mockGlobals.logger.error).not.toHaveBeenCalled();
        });

        test('are stored without tags from the config file when there are none', async () => {
            settings[`${QUEUES[queue]}.tags`] = null;
            await stores[queue]();
            expect(requests[0][0].tags).toEqual({ queue_type: queue, host: 'butler-host' });
        });

        test.each([
            ['they are turned off', () => (settings[`${QUEUES[queue]}.enable`] = false)],
            ['InfluxDB is not in use', () => (mockGlobals.influx = undefined)],
        ])('stay where they are when %s', async (_, turnOff) => {
            countDroppedEvents('influxdbRefused', 2);
            turnOff();
            await stores[queue]();

            expect(requests).toEqual([]);
            expect(mockGlobals[MANAGERS[queue]].metrics.messagesReceived).toBe(100);
            expect(takeDroppedEvents().influxdbRefused).toBe(2);
        });

        test('are not stored when there is no queue, with a warning', async () => {
            mockGlobals[MANAGERS[queue]] = null;
            await stores[queue]();

            expect(requests).toEqual([]);
            expect(mockGlobals.logger.warn.mock.calls).toEqual([
                [
                    expect.stringMatching(
                        /^[A-Z ]+ QUEUE METRICS.* V\d: Queue manager not initialized$/
                    ),
                ],
            ]);
        });

        test('that cannot be written are logged and counted, and never thrown', async () => {
            send = async () => {
                throw Object.assign(new Error('not allowed'), { statusCode: 401 });
            };
            await stores[queue]();

            expect(mockGlobals.logger.error.mock.calls).toEqual([
                [expect.stringMatching(/ QUEUE METRICS.* V\d: Error saving data: .*not allowed/)],
            ]);
            expect(mockGlobals.errorTracker.incrementError.mock.calls).toEqual([
                [
                    `INFLUXDB_V${version}_WRITE`,
                    version === 2 ? 'butler-host' : '',
                    { module: 'QUEUE_METRICS' },
                    expect.any(Error),
                ],
            ]);
        });
    });

    test('dropped audit events are in the metrics of the audit event queue, once', async () => {
        countDroppedEvents('influxdbBufferFull', 7);
        countDroppedEvents('influxdbRefused', 1);
        countDroppedEvents('jsonWriteFailed', 2);
        // The other queues leave them where they are
        await stores.user_events();
        await stores.log_events();
        await stores.audit_events();
        await stores.audit_events();

        const droppedIn = ([{ fields }]) =>
            Object.fromEntries(
                Object.entries(fields).filter(([name]) => name.startsWith('events_dropped_'))
            );
        expect(requests.map(droppedIn)).toEqual([
            {},
            {},
            {
                ...NOT_DROPPED,
                events_dropped_influxdb_buffer_full: 7,
                events_dropped_influxdb_refused: 1,
                events_dropped_json_write_failed: 2,
            },
            NOT_DROPPED,
        ]);
    });
});

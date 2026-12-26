import { jest, describe, test, expect, beforeEach } from '@jest/globals';
import path from 'node:path';
import { UdpQueueManager } from '../../udp-queue-manager.js';

/**
 * The counts of dropped audit events in the audit queue metrics, with the real point builders for
 * InfluxDB v1, v2 and v3. Only the write itself is replaced.
 */

const logger = { info: jest.fn(), verbose: jest.fn(), error: jest.fn(), warn: jest.fn() };
const queueManager = new UdpQueueManager(
    {
        messageQueue: { maxConcurrent: 10, maxSize: 200, backpressureThreshold: 80 },
        rateLimit: { enable: false },
    },
    logger,
    'test'
);

const globals = {
    logger,
    config: {
        has: () => true,
        get: (key) => {
            if (key.endsWith('.enable')) return true;
            if (key.endsWith('.measurementName')) return 'queue_metrics';
            if (key.endsWith('.tags')) return [{ name: 'env', value: 'test' }];
            return 'x';
        },
    },
    hostInfo: { hostname: 'test-host' },
    errorTracker: { incrementError: jest.fn(async () => {}) },
    getErrorMessage: (err) => err.message,
    auditEventsQueueManager: queueManager,
    udpQueueManagerUserActivity: queueManager,
    udpQueueManagerLogEvents: queueManager,
};

/** The points of each write that was tried. */
let writes = [];
/** Settles the writes. Is replaced by the tests that need a write to fail or wait. */
let answerWrite = async () => {};
const write = async ([point]) => {
    writes.push(point);
    await answerWrite();
};

jest.unstable_mockModule(path.resolve('src/globals.js'), () => ({ default: globals }));
jest.unstable_mockModule(path.resolve('src/lib/influxdb/shared/utils.js'), () => ({
    isInfluxDbEnabled: () => true,
    writeBatchToInfluxV1: write,
    writeBatchToInfluxV2: write,
    writeBatchToInfluxV3: write,
}));

const { countDroppedEvents, takeDroppedEvents } =
    await import('../../audit-destinations/shared/dropped-events.js');
const v1 = await import('../v1/queue-metrics.js');
const v2 = await import('../v2/queue-metrics.js');
const v3 = await import('../v3/queue-metrics.js');

/**
 * Reads the counts of dropped events from a point, whichever client it is for.
 *
 * @param {object} point - The point, as given to the write
 *
 * @returns {Record<string, number>} The counts, by field name without `events_dropped_`
 */
function droppedIn(point) {
    if (point.fields && !point.toLineProtocol) {
        return Object.fromEntries(
            Object.entries(point.fields)
                .filter(([name]) => name.startsWith('events_dropped_'))
                .map(([name, value]) => [name.replace('events_dropped_', ''), value])
        );
    }
    // Integers end with an i
    const fields = point.toLineProtocol().matchAll(/events_dropped_(\w+)=(\d+)i/g);
    return Object.fromEntries([...fields].map(([, name, value]) => [name, Number(value)]));
}

const NONE = {
    influxdb_buffer_full: 0,
    influxdb_config_changed: 0,
    influxdb_refused: 0,
    json_write_failed: 0,
    parquet_buffer_full: 0,
    qvd_buffer_full: 0,
};

describe.each([
    [
        1,
        v1.storeAuditEventQueueMetricsV1,
        [v1.storeUserEventQueueMetricsV1, v1.storeLogEventQueueMetricsV1],
    ],
    [
        2,
        v2.storeAuditEventQueueMetricsV2,
        [v2.storeUserEventQueueMetricsV2, v2.storeLogEventQueueMetricsV2],
    ],
    [
        3,
        v3.postAuditEventQueueMetricsToInfluxdbV3,
        [v3.postUserEventQueueMetricsToInfluxdbV3, v3.postLogEventQueueMetricsToInfluxdbV3],
    ],
])(
    'dropped audit events in the queue metrics, InfluxDB v%i',
    (version, storeAudit, storeOthers) => {
        // The v1 writer passes a failed write on to its caller, the others do not
        const store = () => storeAudit().catch(() => {});

        beforeEach(() => {
            jest.clearAllMocks();
            takeDroppedEvents();
            writes = [];
            answerWrite = async () => {};
        });

        test('are written once, and are zero from then on', async () => {
            countDroppedEvents('influxdbBufferFull', 7);
            countDroppedEvents('influxdbRefused', 1);
            countDroppedEvents('jsonWriteFailed', 2);
            await store();
            await store();

            expect(writes.map(droppedIn)).toEqual([
                { ...NONE, influxdb_buffer_full: 7, influxdb_refused: 1, json_write_failed: 2 },
                NONE,
            ]);
        });

        test('are kept when a write fails, and written with those dropped since', async () => {
            answerWrite = async () => {
                throw new Error('InfluxDB is down');
            };
            countDroppedEvents('parquetBufferFull', 3);
            await store();
            countDroppedEvents('parquetBufferFull', 2);
            await store();
            expect(logger.error).toHaveBeenCalledTimes(2);

            answerWrite = async () => {};
            await store();
            expect(droppedIn(writes.at(-1))).toEqual({ ...NONE, parquet_buffer_full: 5 });
        });

        test('are in one write only when two are under way at once', async () => {
            // The timer does not wait for a write that takes long, as during an outage
            const { promise: firstAnswer, resolve: answerFirst } = Promise.withResolvers();
            answerWrite = () => (writes.length === 1 ? firstAnswer : Promise.resolve());

            countDroppedEvents('qvdBufferFull', 10);
            const first = store();
            await new Promise((resolve) => {
                setImmediate(resolve);
            });
            countDroppedEvents('qvdBufferFull', 4);
            await store();
            countDroppedEvents('qvdBufferFull', 1);
            answerFirst();
            await first;
            await store();

            expect(writes.map((point) => droppedIn(point).qvd_buffer_full)).toEqual([10, 4, 1]);
        });

        test('are not in the metrics of the other queues, which leave them where they are', async () => {
            countDroppedEvents('influxdbBufferFull', 7);
            for (const storeOther of storeOthers) await storeOther();
            expect(writes.map(droppedIn)).toEqual([{}, {}]);

            await store();
            expect(droppedIn(writes.at(-1)).influxdb_buffer_full).toBe(7);
        });
    }
);

import { jest, describe, test, expect, beforeEach } from '@jest/globals';

const mockGlobals = {
    logger: {
        info: jest.fn(),
        verbose: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
    },
    config: { get: jest.fn(), has: jest.fn() },
    hostInfo: { hostname: 'test-host' },
    udpQueueManagerUserActivity: null,
    udpQueueManagerLogEvents: null,
    auditEventsQueueManager: null,
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { DROPPED_EVENT_FIELDS, countDroppedEvents, takeDroppedEvents } =
    await import('../../audit-destinations/shared/dropped-events.js');

describe('shared/queue-metrics-builder', () => {
    let prepareQueueMetricData;
    let QUEUE_METRIC_FIELDS;
    let QUEUE_TYPE_CONFIGS;
    let mockQueueManager;

    beforeEach(async () => {
        jest.clearAllMocks();

        const builder = await import('../shared/queue-metrics-builder.js');
        prepareQueueMetricData = builder.prepareQueueMetricData;
        QUEUE_METRIC_FIELDS = builder.QUEUE_METRIC_FIELDS;
        QUEUE_TYPE_CONFIGS = builder.QUEUE_TYPE_CONFIGS;

        mockQueueManager = {
            takeMetrics: jest.fn().mockResolvedValue({
                queueSize: 1,
                queueMaxSize: 10,
                queueUtilizationPct: 10.0,
                queuePending: 0,
                messagesReceived: 5,
                messagesQueued: 5,
                messagesProcessed: 4,
                messagesFailed: 0,
                messagesDroppedTotal: 1,
                messagesDroppedRateLimit: 0,
                messagesDroppedQueueFull: 1,
                messagesDroppedSize: 0,
                processingTimeAvgMs: 1.5,
                processingTimeP95Ms: 2.5,
                processingTimeMaxMs: 3.5,
                rateLimitCurrent: 50,
                backpressureActive: 0,
            }),
        };

        mockGlobals.config.get.mockImplementation((path) => {
            if (path.includes('measurementName')) return 'queue_metrics_test';
            if (path.includes('tags')) return [{ name: 'env', value: 'unit' }];
            if (path.includes('enable')) return true;
            return undefined;
        });
        mockGlobals.config.has.mockReturnValue(true);
        mockGlobals.udpQueueManagerUserActivity = mockQueueManager;
        mockGlobals.udpQueueManagerLogEvents = mockQueueManager;
        mockGlobals.auditEventsQueueManager = mockQueueManager;
    });

    describe('QUEUE_METRIC_FIELDS', () => {
        test('exposes a stable set of fields with name/source/type', () => {
            expect(Array.isArray(QUEUE_METRIC_FIELDS)).toBe(true);
            expect(QUEUE_METRIC_FIELDS.length).toBe(17);
            for (const field of QUEUE_METRIC_FIELDS) {
                expect(typeof field.name).toBe('string');
                expect(typeof field.source).toBe('string');
                expect(['int', 'float']).toContain(field.type);
            }
        });

        test('includes the canonical queue metric field names', () => {
            const names = QUEUE_METRIC_FIELDS.map((f) => f.name);
            expect(names).toEqual(
                expect.arrayContaining([
                    'queue_size',
                    'queue_max_size',
                    'queue_utilization_pct',
                    'queue_running',
                    'messages_received',
                    'messages_queued',
                    'messages_processed',
                    'messages_failed',
                    'messages_dropped_total',
                    'messages_dropped_rate_limit',
                    'messages_dropped_queue_full',
                    'messages_dropped_size',
                    'processing_time_avg_ms',
                    'processing_time_p95_ms',
                    'processing_time_max_ms',
                    'rate_limit_current',
                    'backpressure_active',
                ])
            );
        });
    });

    describe('QUEUE_TYPE_CONFIGS', () => {
        test('defines the three known queue types', () => {
            expect(Object.keys(QUEUE_TYPE_CONFIGS).sort()).toEqual([
                'audit_events',
                'log_events',
                'user_events',
            ]);
        });

        test('only audit_events has fields for the events that a destination dropped', () => {
            expect(QUEUE_TYPE_CONFIGS.user_events.fields).toEqual(QUEUE_METRIC_FIELDS);
            expect(QUEUE_TYPE_CONFIGS.log_events.fields).toEqual(QUEUE_METRIC_FIELDS);
            expect(QUEUE_TYPE_CONFIGS.audit_events.fields).toEqual([
                ...QUEUE_METRIC_FIELDS,
                ...DROPPED_EVENT_FIELDS,
            ]);
        });

        test('audit_events uses config.has() guard', () => {
            expect(QUEUE_TYPE_CONFIGS.audit_events.useConfigHas).toBe(true);
            expect(QUEUE_TYPE_CONFIGS.user_events.useConfigHas).toBe(false);
            expect(QUEUE_TYPE_CONFIGS.log_events.useConfigHas).toBe(false);
        });
    });

    describe('prepareQueueMetricData', () => {
        test('throws when queue type is unknown', () => {
            expect(() => prepareQueueMetricData('unknown_queue', 'TEST PREFIX')).toThrow(
                'Unknown queue type: unknown_queue'
            );
        });

        test('returns null when feature is disabled', () => {
            mockGlobals.config.get.mockImplementation((path) => {
                if (path.includes('enable')) return false;
                return undefined;
            });
            expect(prepareQueueMetricData('user_events', 'TEST PREFIX')).toBeNull();
        });

        test('returns null when audit events config has no enable key', () => {
            mockGlobals.config.has.mockReturnValue(false);
            expect(prepareQueueMetricData('audit_events', 'AUDIT TEST')).toBeNull();
        });

        test('warns and returns null when queue manager is not initialised', () => {
            mockGlobals.udpQueueManagerUserActivity = null;
            expect(prepareQueueMetricData('user_events', 'USER TEST')).toBeNull();
            expect(mockGlobals.logger.warn).toHaveBeenCalledWith(
                'USER TEST: Queue manager not initialized'
            );
        });

        test('returns what is needed to store the metrics, and takes none yet', () => {
            const { queueManager, kind } = prepareQueueMetricData('log_events', 'LOG TEST');
            const { measurementConfigPath, tagsConfigPath } = QUEUE_TYPE_CONFIGS.log_events;
            expect(queueManager).toBe(mockQueueManager);
            expect(kind).toEqual({
                logPrefix: 'LOG TEST',
                context: 'Log event queue metrics',
                module: 'QUEUE_METRICS',
                measurementSetting: measurementConfigPath,
                tagsSetting: tagsConfigPath,
                letGo: expect.any(Function),
            });
            expect(mockQueueManager.takeMetrics).not.toHaveBeenCalled();
        });

        test('takes the metrics in the order and with the types of the fields', async () => {
            const { take } = prepareQueueMetricData('log_events', 'LOG TEST');
            const [{ queueType, fields }, ...rest] = await take();
            expect(rest).toEqual([]);
            expect(queueType).toBe('log_events');
            expect(fields.map(({ name, type }) => ({ name, type }))).toEqual(
                QUEUE_METRIC_FIELDS.map(({ name, type }) => ({ name, type }))
            );
            expect(fields[0]).toEqual({ name: 'queue_size', type: 'int', value: 1 });
            expect(mockQueueManager.takeMetrics).toHaveBeenCalledTimes(1);
        });

        test('takes the counts of dropped audit events, and gives them back when let go', async () => {
            countDroppedEvents('influxdbRefused', 2);
            const { take, kind } = prepareQueueMetricData('audit_events', 'AUDIT TEST');
            const [values] = await take();
            expect(values.fields).toContainEqual({
                name: 'events_dropped_influxdb_refused',
                type: 'int',
                value: 2,
            });
            expect(takeDroppedEvents().influxdbRefused).toBe(0);

            // Those dropped since are not lost either
            countDroppedEvents('influxdbRefused', 3);
            kind.letGo(values);
            expect(takeDroppedEvents().influxdbRefused).toBe(5);
        });

        test('leaves the counts of dropped audit events when another queue is stored', async () => {
            countDroppedEvents('influxdbRefused', 2);
            const { take, kind } = prepareQueueMetricData('user_events', 'USER TEST');
            const [values] = await take();
            kind.letGo(values);
            expect(takeDroppedEvents().influxdbRefused).toBe(2);
        });
    });
});

import { jest } from '@jest/globals';
import path from 'path';

const mockLogger = {
    debug: jest.fn(),
    verbose: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
};

const mockConfig = {
    has: jest.fn(),
    get: jest.fn(),
};

const mockErrorTracker = { incrementError: jest.fn() };

const mockMapping = {
    buildAuditInfluxPointModel: jest.fn((envelope) => {
        if (envelope.failMapping) return null;
        return {
            measurementName: 'audit',
            tags: { id: envelope.id },
            fields: { value: 1 },
        };
    }),
    buildAuditInfluxPoint: jest.fn((model, version) => {
        if (version === 1) {
            return {
                measurement: model.measurementName,
                tags: model.tags,
                fields: model.fields,
            };
        }
        if (version === 2) return model;
        if (version === 3) return { toLineProtocol: () => 'audit value=1' };
        return null;
    }),
};

const mockClient = {
    getAuditInfluxClient: jest.fn(),
};

const mockOrgsAPI = jest.fn().mockImplementation(() => ({
    getOrgs: jest.fn().mockResolvedValue({ orgs: [{ id: 'org-id' }] }),
}));

const mockBucketsAPI = jest.fn().mockImplementation(() => ({
    getBuckets: jest.fn().mockResolvedValue({ buckets: [{ id: 'bucket-id' }] }),
    postBuckets: jest.fn().mockResolvedValue({}),
}));

const runInQueue = (fn) => {
    if (mockQueueManager.shouldFail) {
        return Promise.reject(new Error('Queue Full'));
    }
    return Promise.resolve(fn());
};

const mockQueueManager = {
    addToQueue: jest.fn().mockImplementation(runInQueue),
    shouldFail: false,
};

// Use absolute paths for ESM mocking
const globalsPath = path.resolve('src/globals.js');
const mappingPath = path.resolve('src/lib/audit-destinations/influxdb/shared/mapping.js');
const clientPath = path.resolve('src/lib/audit-destinations/influxdb/shared/client.js');

jest.unstable_mockModule(globalsPath, () => ({
    default: {
        logger: mockLogger,
        config: mockConfig,
        getErrorMessage: (err) => err.message,
        auditEventsQueueManager: mockQueueManager,
        errorTracker: mockErrorTracker,
    },
}));

jest.unstable_mockModule(mappingPath, () => mockMapping);
jest.unstable_mockModule(clientPath, () => mockClient);

jest.unstable_mockModule('@influxdata/influxdb-client-apis', () => ({
    OrgsAPI: mockOrgsAPI,
    BucketsAPI: mockBucketsAPI,
}));

const buffer = await import('../buffer.js');

describe('InfluxDB Audit Buffer', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.useFakeTimers();
        buffer._resetState();
        mockQueueManager.shouldFail = false;
        mockQueueManager.addToQueue.mockImplementation(runInQueue);

        mockConfig.has.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            return false;
        });
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 1,
                    maxBatchSize: 3,
                    writeFrequency: 5000,
                    host: 'localhost',
                };
            }
            return null;
        });

        mockClient.getAuditInfluxClient.mockReturnValue({
            client: {
                writePoints: jest.fn().mockResolvedValue(undefined),
            },
        });
    });

    afterEach(async () => {
        buffer._resetState();
        jest.useRealTimers();
    });

    test('should buffer events and flush when maxBatchSize is reached', async () => {
        const event = { id: '1', action: 'test' };
        buffer.bufferAuditInfluxEvent(event);
        buffer.bufferAuditInfluxEvent(event);
        expect(mockLogger.verbose).not.toHaveBeenCalledWith(expect.stringContaining('Flushed'));

        buffer.bufferAuditInfluxEvent(event);

        // Allow the async flush to run.
        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(mockLogger.verbose).toHaveBeenCalledWith(
            expect.stringContaining('Flushed 3 point(s)')
        );
    });

    test('should handle queue manager failure', async () => {
        mockQueueManager.shouldFail = true;
        buffer.bufferAuditInfluxEvent({ id: 'q-fail' });
        buffer.bufferAuditInfluxEvent({ id: 'q-fail' });
        buffer.bufferAuditInfluxEvent({ id: 'q-fail' });

        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(mockLogger.error).toHaveBeenCalledWith(
            expect.stringContaining('Failed to enqueue flush: Queue Full')
        );
    });

    test('should handle flush failures and retry', async () => {
        mockClient.getAuditInfluxClient.mockReturnValue({
            client: {
                writePoints: jest.fn().mockRejectedValue(new Error('Influx Down')),
            },
        });

        buffer.bufferAuditInfluxEvent({ id: 'fail' });
        buffer.bufferAuditInfluxEvent({ id: 'fail' });
        buffer.bufferAuditInfluxEvent({ id: 'fail' });

        // Allow all progressive retries to run
        await jest.runOnlyPendingTimersAsync();
        // Progressive retries might schedule more timers/microtasks
        for (let i = 0; i < 10; i++) {
            await jest.runOnlyPendingTimersAsync();
            await Promise.resolve();
        }

        expect(mockLogger.error).toHaveBeenCalledWith(
            expect.stringContaining('Flush failed; will retry 3 of 3 point(s) later')
        );

        mockClient.getAuditInfluxClient.mockReturnValue({
            client: { writePoints: jest.fn().mockResolvedValue(undefined) },
        });
        await buffer.flushNow();
        expect(mockLogger.verbose).toHaveBeenCalledWith(
            expect.stringContaining('Flushed 3 point(s)')
        );
    });

    test('should handle InfluxDB v2 with bucket creation and close error', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 2,
                    maxBatchSize: 1,
                    writeFrequency: 0,
                    v2Config: { org: 'my-org', bucket: 'new-bucket', retentionDuration: '1d' },
                };
            }
            return null;
        });

        const mockWriteApi = {
            writePoints: jest.fn().mockResolvedValue(undefined),
            close: jest
                .fn()
                .mockRejectedValueOnce(new Error('Close Error'))
                .mockResolvedValue(undefined),
        };
        const mockV2Client = {
            getWriteApi: jest.fn().mockReturnValue(mockWriteApi),
        };
        mockClient.getAuditInfluxClient.mockReturnValue({
            client: mockV2Client,
            org: 'my-org',
            bucket: 'new-bucket',
        });

        // Mock bucket not found (empty list)
        const bucketsAPIInstance = {
            getBuckets: jest.fn().mockResolvedValue({ buckets: [] }),
            postBuckets: jest.fn().mockResolvedValue({}),
        };
        mockBucketsAPI.mockReturnValue(bucketsAPIInstance);

        buffer.bufferAuditInfluxEvent({ id: 'v2-new' });

        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(bucketsAPIInstance.postBuckets).toHaveBeenCalled();
        // The close error is caught and ignored in the code
    });

    test('should handle InfluxDB v3 progressive sizes', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 3,
                    maxBatchSize: 10,
                    writeFrequency: 5000,
                    v3Config: { database: 'my-db' },
                };
            }
            return null;
        });

        const mockV3Client = {
            write: jest.fn().mockRejectedValue(new Error('V3 Error')),
        };
        mockClient.getAuditInfluxClient.mockReturnValue({
            client: mockV3Client,
            database: 'my-db',
        });

        for (let i = 0; i < 10; i++) buffer.bufferAuditInfluxEvent({ id: `v3-fail-${i}` });

        await jest.runOnlyPendingTimersAsync();
        for (let i = 0; i < 10; i++) {
            await jest.runOnlyPendingTimersAsync();
            await Promise.resolve();
        }

        expect(mockLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining(
                'Writing 10 point(s) from failed chunks again, with batch size 1'
            )
        );
    });

    test.each([
        ['cannot be reached', Object.assign(new Error('refused'), { code: 'ECONNREFUSED' })],
        ['answers 503', Object.assign(new Error('unavailable'), { statusCode: 503 })],
    ])('gives up after the retries when InfluxDB %s, and keeps the events', async (_how, error) => {
        const writePoints = jest.fn().mockRejectedValue(error);
        mockClient.getAuditInfluxClient.mockReturnValue({ client: { writePoints } });
        mockQueueManager.addToQueue.mockImplementationOnce(() => Promise.resolve(false));
        for (let i = 0; i < 3; i++) buffer.bufferAuditInfluxEvent({ id: `e${i}` });

        const flushing = buffer.flushNow();
        await jest.advanceTimersByTimeAsync(8_000);
        await flushing;

        // Four attempts at the whole batch, and none at smaller ones
        expect(writePoints.mock.calls.map(([points]) => points.length)).toEqual([3, 3, 3, 3]);
        expect(mockErrorTracker.incrementError).toHaveBeenCalledTimes(1);

        writePoints.mockResolvedValue(undefined);
        await buffer.flushNow();
        expect(writePoints.mock.calls.at(-1)[0].map((point) => point.tags.id)).toEqual([
            'e0',
            'e1',
            'e2',
        ]);
    });

    test('should handle unsupported InfluxDB version', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return { version: 99, maxBatchSize: 1, writeFrequency: 0 };
            }
            return null;
        });

        buffer.bufferAuditInfluxEvent({ id: 'v99' });

        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(mockLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Unsupported InfluxDB version v99')
        );
    });

    test('keeps the events when there is no client to write with', async () => {
        mockClient.getAuditInfluxClient.mockReturnValue({ version: 1, client: null });
        for (const id of ['a', 'b']) buffer.bufferAuditInfluxEvent({ id });
        await buffer.flushNow();

        expect(mockLogger.error).toHaveBeenCalledWith(
            'AUDIT INFLUX BUFFER: Flush failed; will retry 2 of 2 point(s) later: No client for the audit InfluxDB'
        );
    });

    test('should handle mapping failure', async () => {
        buffer.bufferAuditInfluxEvent({ failMapping: true });
        expect(mockLogger.verbose).not.toHaveBeenCalled();
    });

    test('should handle destination disabled', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return false;
            return null;
        });
        buffer.bufferAuditInfluxEvent({ id: 'disabled' });
        expect(mockLogger.verbose).not.toHaveBeenCalled();
    });

    test('should handle config change', async () => {
        const event = { id: '1' };
        buffer.bufferAuditInfluxEvent(event);

        // Change config
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return { version: 1, maxBatchSize: 10, writeFrequency: 1000, host: 'other-host' };
            }
            return null;
        });

        buffer.bufferAuditInfluxEvent(event);
        expect(mockLogger.warn).toHaveBeenCalledWith(
            expect.stringContaining('Destination config changed')
        );
    });

    test('should handle v2/v3 with boolean fields and timestamps', async () => {
        mockMapping.buildAuditInfluxPointModel.mockReturnValue({
            measurementName: 'audit',
            tags: { t1: 'v1' },
            fields: { f1: true, f2: 's1', f3: 123 },
            timestampMs: 1234567890,
        });

        // Test v2
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 2,
                    maxBatchSize: 1,
                    writeFrequency: 0,
                    v2Config: { org: 'o', bucket: 'b', retentionDuration: '1d' },
                };
            }
            return null;
        });
        buffer.bufferAuditInfluxEvent({ id: 'v2' });
        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        // Test v3
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 3,
                    maxBatchSize: 1,
                    writeFrequency: 0,
                    v3Config: { database: 'd' },
                };
            }
            return null;
        });
        buffer.bufferAuditInfluxEvent({ id: 'v3' });
        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(mockLogger.verbose).toHaveBeenCalled();
    });

    test('should handle v2 bucket already exists', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 2,
                    maxBatchSize: 1,
                    writeFrequency: 0,
                    v2Config: { org: 'o', bucket: 'exists', retentionDuration: '1d' },
                };
            }
            return null;
        });

        const bucketsAPIInstance = {
            getBuckets: jest.fn().mockResolvedValue({ buckets: [{ id: 'b1' }] }),
            postBuckets: jest.fn(),
        };
        mockBucketsAPI.mockReturnValue(bucketsAPIInstance);

        buffer.bufferAuditInfluxEvent({ id: 'v2-exists' });
        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(bucketsAPIInstance.postBuckets).not.toHaveBeenCalled();
    });

    test('should handle v2 missing config', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return { version: 2, maxBatchSize: 1, writeFrequency: 0, v2Config: {} };
            }
            return null;
        });

        buffer.bufferAuditInfluxEvent({ id: 'v2-missing' });
        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(mockLogger.error).toHaveBeenCalledWith(
            expect.stringContaining('Missing required audit InfluxDB v2 config')
        );
    });

    test('should handle v2 org not found', async () => {
        mockConfig.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.auditEvents.destination.enable') return true;
            if (key === 'Butler-SOS.auditEvents.destination.influxdb.metadata') {
                return {
                    version: 2,
                    maxBatchSize: 1,
                    writeFrequency: 0,
                    v2Config: { org: 'no-org', bucket: 'b', retentionDuration: '1d' },
                };
            }
            return null;
        });

        const orgsAPIInstance = {
            getOrgs: jest.fn().mockResolvedValue({ orgs: [] }),
        };
        mockOrgsAPI.mockReturnValue(orgsAPIInstance);

        buffer.bufferAuditInfluxEvent({ id: 'v2-no-org' });
        await jest.runOnlyPendingTimersAsync();
        await Promise.resolve();

        expect(mockLogger.error).toHaveBeenCalledWith(
            expect.stringContaining('No organization named "no-org" found')
        );
    });

    /**
     * Buffers a number of events.
     *
     * @param {number} count - How many
     *
     * @returns {void}
     */
    function addEvents(count) {
        for (let i = 0; i < count; i++) buffer.bufferAuditInfluxEvent({ id: `e${i}` });
    }

    /**
     * Has the queue start each flush at once, and InfluxDB answer only when told to.
     *
     * @returns {{ writes: number[], endWrite: (err?: Error) => Promise<void> }} The number of points
     *   in each write, and a function that ends the oldest write under way
     */
    function useSlowInflux() {
        const writes = [];
        const answers = [];
        mockQueueManager.addToQueue.mockImplementation((fn) => {
            void fn();
            return Promise.resolve(true);
        });
        mockClient.getAuditInfluxClient.mockReturnValue({
            client: {
                writePoints: (points) => {
                    writes.push(points.length);
                    return new Promise((resolve, reject) => {
                        answers.push({ resolve, reject });
                    });
                },
            },
        });
        const endWrite = async (err) => {
            const { resolve, reject } = answers.shift();
            if (err) reject(err);
            else resolve();
            await jest.advanceTimersByTimeAsync(0);
        };
        return { writes, endWrite };
    }

    describe('one flush at a time', () => {
        test('points that come in during a flush are written when it has ended', async () => {
            const { writes, endWrite } = useSlowInflux();
            addEvents(3);
            await jest.advanceTimersByTimeAsync(0);
            addEvents(3);
            await jest.advanceTimersByTimeAsync(0);
            addEvents(4);
            await jest.advanceTimersByTimeAsync(5000);
            expect(writes).toEqual([3]);

            await endWrite();
            // No more than maxBatchSize in one request
            expect(writes).toEqual([3, 3]);
            for (let i = 0; i < 3; i++) await endWrite();
            expect(writes).toEqual([3, 3, 3, 1]);
            // Through the queue again, so that the other jobs in it get their turn
            expect(mockQueueManager.addToQueue).toHaveBeenCalledTimes(2);
        });

        test('a write that InfluxDB never answers is given up on, and tried again', async () => {
            const { writes, endWrite } = useSlowInflux();
            addEvents(3);
            await jest.advanceTimersByTimeAsync(119_000);
            expect(writes).toEqual([3]);

            await jest.advanceTimersByTimeAsync(3000);
            expect(writes).toEqual([3, 3]);
            expect(mockLogger.warn.mock.calls.flat().join()).toContain('Retryable error');

            // An answer to the first write comes too late to matter
            await endWrite();
            expect(mockLogger.verbose.mock.calls.flat().join()).not.toContain('Flushed');
            await endWrite();
            expect(mockLogger.verbose).toHaveBeenCalledWith(
                'AUDIT INFLUX BUFFER: Flushed 3 point(s) to InfluxDB'
            );
        });

        test('the next flush after that is a new one', async () => {
            const { writes, endWrite } = useSlowInflux();
            for (let round = 1; round <= 3; round++) {
                addEvents(3);
                await jest.advanceTimersByTimeAsync(0);
                await endWrite();
                expect(writes).toHaveLength(round);
                expect(mockQueueManager.addToQueue).toHaveBeenCalledTimes(round);
            }
        });

        test.each([
            ['is full', () => Promise.resolve(false)],
            ['fails', () => Promise.reject(new Error('Queue error'))],
        ])('a flush can be asked for again after the queue %s', async (_what, answer) => {
            const { writes } = useSlowInflux();
            mockQueueManager.addToQueue.mockImplementationOnce(answer);
            addEvents(3);
            await jest.advanceTimersByTimeAsync(0);
            expect(writes).toEqual([]);

            addEvents(1);
            await jest.advanceTimersByTimeAsync(0);
            expect(mockQueueManager.addToQueue).toHaveBeenCalledTimes(2);
            expect(writes).toEqual([3]);
        });
    });

    describe('stopAuditInfluxBuffer', () => {
        test('writes the buffered points, and stops the flush timer', async () => {
            buffer.bufferAuditInfluxEvent({ id: 'e1' });
            const { client } = mockClient.getAuditInfluxClient();

            await buffer.stopAuditInfluxBuffer();

            expect(client.writePoints).toHaveBeenCalledTimes(1);
            expect(mockLogger.info).toHaveBeenCalledWith(
                'AUDIT INFLUX BUFFER: Writing 1 buffered point(s) before stopping'
            );

            jest.advanceTimersByTime(20_000);
            await Promise.resolve();
            expect(client.writePoints).toHaveBeenCalledTimes(1);
        });

        test('waits for a flush that was queued before it, so it ends before the client closes', async () => {
            let runQueued;
            mockQueueManager.addToQueue.mockImplementationOnce((fn) => {
                runQueued = fn;
                return Promise.resolve(true);
            });

            // Three events fill a batch, which asks for a flush through the queue.
            buffer.bufferAuditInfluxEvent({ id: 'e1' });
            buffer.bufferAuditInfluxEvent({ id: 'e2' });
            buffer.bufferAuditInfluxEvent({ id: 'e3' });
            expect(runQueued).toBeDefined();

            let stopped = false;
            const stopping = buffer.stopAuditInfluxBuffer().then(() => {
                stopped = true;
            });
            await Promise.resolve();
            await Promise.resolve();
            expect(stopped).toBe(false);

            await runQueued();
            await stopping;
            expect(stopped).toBe(true);
        });

        test('does not wait for a flush that a full queue dropped', async () => {
            mockQueueManager.addToQueue.mockImplementationOnce(() => Promise.resolve(false));

            buffer.bufferAuditInfluxEvent({ id: 'e1' });
            buffer.bufferAuditInfluxEvent({ id: 'e2' });
            buffer.bufferAuditInfluxEvent({ id: 'e3' });

            await expect(buffer.stopAuditInfluxBuffer()).resolves.toBeUndefined();
        });

        test('waits also for points that come in while a flush is under way', async () => {
            const { writes, endWrite } = useSlowInflux();
            addEvents(3);
            await jest.advanceTimersByTimeAsync(0);
            addEvents(3);

            let stopped = false;
            const stopping = buffer.stopAuditInfluxBuffer().then(() => {
                stopped = true;
            });
            await endWrite();
            expect(stopped).toBe(false);

            await endWrite();
            await stopping;
            expect(writes).toEqual([3, 3]);
        });

        test('says at once how many points were dropped, and at the end how many more', async () => {
            const large = 'x'.repeat(1024 * 1024);
            for (let i = 0; i < 17; i++) {
                mockMapping.buildAuditInfluxPoint.mockReturnValueOnce({ text: large });
            }
            const droppedInLog = () =>
                mockLogger.error.mock.calls
                    .map(([line]) => /AUDIT INFLUX BUFFER: Dropped (\d+) audit event/.exec(line))
                    .filter(Boolean)
                    .reduce((sum, [, count]) => sum + Number(count), 0);
            const getConfig = mockConfig.get.getMockImplementation();
            mockConfig.get.mockImplementation((key) =>
                key === 'Butler-SOS.auditEvents.destination.influxdb.metadata'
                    ? { ...getConfig(key), maxBufferSizeMB: 10 }
                    : getConfig(key)
            );
            const { endWrite } = useSlowInflux();
            const refused = Object.assign(new Error('no'), { res: { statusCode: 401 } });

            // 9 of the 12 that come in during the first write have room
            addEvents(3);
            await jest.advanceTimersByTimeAsync(0);
            addEvents(12);
            const stopping = expect(buffer.stopAuditInfluxBuffer()).rejects.toThrow(
                'audit InfluxDB: 9 buffered point(s) lost'
            );
            expect(droppedInLog()).toBe(3);

            // No room for the first 3 when they come back
            await endWrite(refused);
            expect(droppedInLog()).toBe(6);

            // Then two more writes, and 2 events that come in during the last one
            await endWrite(refused);
            addEvents(2);
            await endWrite(refused);
            await stopping;
            expect(droppedInLog()).toBe(8);
        });

        test('fails, so that the stop exits with 1, when buffered points are lost', async () => {
            mockClient.getAuditInfluxClient.mockReturnValue({
                client: { writePoints: jest.fn().mockRejectedValue(new Error('Influx Down')) },
            });
            buffer.bufferAuditInfluxEvent({ id: 'e1' });

            await expect(buffer.stopAuditInfluxBuffer()).rejects.toThrow(
                'audit InfluxDB: 1 buffered point(s) lost'
            );
            expect(mockLogger.error).toHaveBeenCalledWith(
                'AUDIT INFLUX BUFFER: 1 buffered point(s) could not be written before stopping, and are lost'
            );
        });
    });
});

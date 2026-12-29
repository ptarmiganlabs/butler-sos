import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';

/**
 * No count is lost, and none is stored twice, when writes to InfluxDB are slow or go wrong.
 *
 * The code is the real one, from the counters and the queue to the InfluxDB client: the timers, the
 * writers for InfluxDB v1, v2 and v3, and the retries. Only the network client is replaced.
 */

const WRITE_FREQUENCY = 20_000;
const EVENTS = 'Butler-SOS.qlikSenseEvents';
const PERF_TAGS = 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags';

const queueMetrics = (server) => ({
    [`${server}.queueMetrics.influxdb.enable`]: true,
    [`${server}.queueMetrics.influxdb.writeFrequency`]: WRITE_FREQUENCY,
    [`${server}.queueMetrics.influxdb.measurementName`]: 'queue_metrics',
    [`${server}.queueMetrics.influxdb.tags`]: null,
});

const SETTINGS = {
    'Butler-SOS.influxdbConfig.enable': true,
    'Butler-SOS.influxdbConfig.maxBatchSize': 1000,
    'Butler-SOS.influxdbConfig.v2Config.org': 'org',
    'Butler-SOS.influxdbConfig.v2Config.bucket': 'bucket',
    'Butler-SOS.influxdbConfig.v3Config.database': 'database',
    'Butler-SOS.auditEvents.enable': true,
    [`${EVENTS}.influxdb.writeFrequency`]: WRITE_FREQUENCY,
    [`${EVENTS}.eventCount.influxdb.measurementName`]: 'event_count',
    [`${EVENTS}.eventCount.influxdb.tags`]: [{ name: 'env', value: 'test' }],
    [`${EVENTS}.rejectedEventCount.influxdb.measurementName`]: 'rejected_event_count',
    [PERF_TAGS]: null,
    ...queueMetrics('Butler-SOS.userEvents.udpServerConfig'),
    ...queueMetrics('Butler-SOS.logEvents.udpServerConfig'),
    ...queueMetrics('Butler-SOS.auditEvents.queue'),
};
let settings = {};

const mockGlobals = {
    logger: {
        info: jest.fn(),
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
    getErrorMessage: (err) => err.message,
    options: { instanceTag: 'test' },
    hostInfo: { hostname: 'test-host' },
    errorTracker: { incrementError: jest.fn(async () => {}) },
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const { UdpEvents, setupUdpEventsStorage, stopUdpEventsStorage } =
    await import('../../udp-event.js');
const { UdpQueueManager } = await import('../../udp-queue-manager.js');
const { setupUdpQueueMetricsStorage, stopUdpQueueMetricsStorage } = await import('../index.js');
const { countDroppedEvents, takeDroppedEvents } =
    await import('../../audit-destinations/shared/dropped-events.js');

/**
 * A stand-in for InfluxDB v1, v2 and v3, for tests of what is stored when writes go wrong.
 *
 * It takes the place of the network client. As in InfluxDB, a point with the same measurement, tags and
 * timestamp as one it already has replaces that one.
 */
class StandInInfluxDb {
    /** The fields of the points it holds, by measurement, tags and timestamp. */
    points = new Map();

    /** The lines of each request, in the order they came in. */
    requests = [];

    /**
     * Says how a request is answered. Is replaced by the tests.
     *
     * - `{}` stores the lines
     * - `{ lost: true }` stores them, but the answer never arrives
     * - `{ down: true }` is a connection that is refused
     * - `{ status }` refuses them with that HTTP status
     *
     * @param {string[]} _lines - The lines of the request
     * @returns {object|Promise<object>} How it is answered
     */
    answer = (_lines) => ({});

    /**
     * Creates a stand-in without any points.
     *
     * @param {1|2|3} version - The InfluxDB version
     */
    constructor(version) {
        this.version = version;
    }

    /**
     * Takes a request.
     *
     * @param {string[]} lines - Its lines
     * @returns {Promise<void>} Resolves when they are stored, and fails the way the client does
     */
    async #receive(lines) {
        this.requests.push(lines);
        const { status, down, lost } = await this.answer(lines);
        if (down) {
            throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8086'), {
                code: 'ECONNREFUSED',
            });
        }
        if (status) throw this.#refusal(status, lines);
        for (const line of lines) {
            const [, series, fields, timestamp] = /^((?:\\.|[^ \\])+) (.*) (\d+)$/.exec(line);
            this.points.set(`${series} ${timestamp}`, fields);
        }
        if (lost) throw Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    }

    /**
     * The error that the client gives for an HTTP status.
     *
     * @param {number} status - The status
     * @param {string[]} lines - The lines that were refused. InfluxDB quotes one of them.
     * @returns {Error} The error
     */
    #refusal(status, lines) {
        const message = `unable to parse '${lines[0]}'`;
        if (this.version === 1) {
            // The v1 client doesn't say which 5xx it was
            class ServiceNotAvailableError extends Error {}
            if (status >= 500) return new ServiceNotAvailableError(message);
            return Object.assign(new Error(`A ${status} error occurred: {"error":"${message}"}`), {
                res: { statusCode: status },
            });
        }
        return Object.assign(new Error(message), { statusCode: status });
    }

    /**
     * The client to use as `globals.influx`.
     *
     * @returns {object} The client
     */
    get client() {
        if (this.version === 1) {
            return {
                writePoints: (points) =>
                    this.#receive(
                        points.map(({ measurement, tags, fields, timestamp }) => {
                            const text = (values) =>
                                Object.entries(values).map(([name, value]) => `${name}=${value}`);
                            const series = [measurement, ...text(tags)].join(',');
                            return `${series} ${text(fields).join(',')} ${timestamp}`;
                        })
                    ),
            };
        }
        if (this.version === 2) {
            return {
                getWriteApi: () => {
                    let lines = [];
                    return {
                        writePoints: (points) => {
                            lines = points.map((point) => point.toLineProtocol());
                        },
                        close: async () => {
                            const toSend = lines;
                            lines = [];
                            if (toSend.length > 0) await this.#receive(toSend);
                        },
                    };
                },
            };
        }
        return { write: (text) => this.#receive(text.split('\n')) };
    }

    /**
     * Adds up a field over the points it holds.
     *
     * @param {string} field - The field
     * @param {string} [having] - Only points with this text in their measurement and tags
     * @returns {number} The sum
     */
    sum(field, having = '') {
        let sum = 0;
        for (const [series, fields] of this.points) {
            const value = new RegExp(`(?:^|,)${field}=([\\d.]+)`).exec(fields)?.[1];
            if (value && series.includes(having)) sum += Number(value);
        }
        return sum;
    }
}

/** The InfluxDB of the test that runs. */
let influx;

const unhandled = [];
const keepUnhandled = (err) => unhandled.push(err);

/**
 * The lines that were logged at a level.
 *
 * @param {string} level - The level
 * @returns {string[]} The lines
 */
const logged = (level) => mockGlobals.logger[level].mock.calls.map(([line]) => line);

/**
 * Lets the timers run for some intervals.
 *
 * @param {number} [intervals] - How many times the counts are to be stored
 * @returns {Promise<void>} Resolves when that much time has passed
 */
const pass = (intervals = 1) => jest.advanceTimersByTimeAsync(intervals * WRITE_FREQUENCY);

/**
 * Lets what is under way go on, without any time passing.
 *
 * @returns {Promise<void>} Resolves when it has
 */
const settle = () => jest.advanceTimersByTimeAsync(0);

/** Answers the requests that are held up, so that none is left for the next test. */
let answerHeldUp = [];

/**
 * Makes an answer that comes when the test says so.
 *
 * @returns {{answered: Promise<object>, answer: (how: object) => void}} The answer, and what gives it
 */
function heldUp() {
    const { promise: answered, resolve: answer } = Promise.withResolvers();
    answerHeldUp.push(() => answer({}));
    return { answered, answer };
}

/**
 * Lets time pass until something has ended.
 *
 * @param {Promise<unknown>} promise - What is to end
 * @returns {Promise<{took: number, error?: Error}>} The time it took, in ms, and the error if it failed
 */
async function finish(promise) {
    const startedAt = Date.now();
    let result;
    promise.then(
        () => (result = {}),
        (error) => (result = { error })
    );
    await settle();
    // An hour is far more than all retries take
    while (!result && Date.now() - startedAt < 3_600_000) await jest.advanceTimersByTimeAsync(10);
    return { took: Date.now() - startedAt, ...result };
}

/**
 * Counts log events.
 *
 * @param {number} events - How many
 * @param {string} [host] - Their host
 * @returns {Promise<void>} Resolves when they are counted
 */
async function countLogEvents(events, host = 'sense1') {
    for (let i = 0; i < events; i++) {
        await mockGlobals.udpEvents.addLogEvent({ source: 'qseow-proxy', host, subsystem: 'a' });
    }
}

/**
 * Makes a queue.
 *
 * @returns {UdpQueueManager} The queue
 */
const newQueue = () =>
    new UdpQueueManager(
        {
            messageQueue: { maxConcurrent: 10, maxSize: 20_000, backpressureThreshold: 80 },
            rateLimit: { enable: false },
        },
        mockGlobals.logger,
        'test'
    );

/**
 * Sends messages through a queue.
 *
 * @param {number} messages - How many
 * @param {string} [queue] - The name of the queue in the settings object
 * @returns {Promise<void>} Resolves when they have been processed
 */
async function queueMessages(messages, queue = 'udpQueueManagerLogEvents') {
    for (let i = 0; i < messages; i++) await mockGlobals[queue].addToQueue(async () => {});
    await settle();
}

beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    jest.clearAllMocks();
    mockGlobals.logger.isLevelEnabled.mockReturnValue(false);
    unhandled.length = 0;
    process.on('unhandledRejection', keepUnhandled);
    takeDroppedEvents();
});

afterEach(async () => {
    influx.answer = () => ({});
    for (const answer of answerHeldUp) answer();
    answerHeldUp = [];
    await finish(Promise.allSettled([stopUdpEventsStorage(), stopUdpQueueMetricsStorage()]));
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', keepUnhandled);
    jest.useRealTimers();
    // Whatever goes wrong with a write is dealt with, and never left for the whole program
    expect(unhandled).toEqual([]);
});

describe.each([1, 2, 3])('InfluxDB %i', (version) => {
    beforeEach(() => {
        settings = { ...SETTINGS, 'Butler-SOS.influxdbConfig.version': version };
        influx = new StandInInfluxDb(version);
        Object.assign(mockGlobals, {
            influx: influx.client,
            udpEvents: new UdpEvents(mockGlobals.logger),
            rejectedEvents: new UdpEvents(mockGlobals.logger),
            udpQueueManagerUserActivity: newQueue(),
            udpQueueManagerLogEvents: newQueue(),
            auditEventsQueueManager: newQueue(),
        });
    });

    /**
     * How many log events InfluxDB has been told of.
     *
     * @returns {number} The number
     */
    const storedLogEvents = () => influx.sum('counter', 'event_type=log');

    describe('event counts', () => {
        beforeEach(() => setupUdpEventsStorage());

        test('have the events that arrive while a write is under way', async () => {
            const { answered, answer } = heldUp();
            influx.answer = () => answered;
            await countLogEvents(3);
            await pass();
            await countLogEvents(4);
            answer({});
            await settle();
            await pass();

            expect(storedLogEvents()).toBe(7);
            expect(influx.requests).toHaveLength(2);
        });

        test('are stored once when a write takes longer than the time between writes', async () => {
            const { answered, answer } = heldUp();
            influx.answer = () => answered;
            await countLogEvents(3);
            await pass(4);
            await countLogEvents(4);
            answer({});
            await settle();
            await pass();

            expect(storedLogEvents()).toBe(7);
            expect(influx.requests).toHaveLength(2);
        });

        test('are kept while InfluxDB is away, and stored when it is back', async () => {
            influx.answer = () => ({ down: true });
            for (let i = 0; i < 5; i++) {
                await countLogEvents(3);
                await mockGlobals.udpEvents.addUserEvent({ source: 'a', host: 'b' });
                await mockGlobals.rejectedEvents.addRejectedLogEvent({ source: 'c' });
                await pass();
            }
            expect(influx.points.size).toBe(0);

            influx.answer = () => ({});
            await pass(2);
            expect(storedLogEvents()).toBe(15);
            expect(influx.sum('counter', 'event_type=user')).toBe(5);
            expect(influx.sum('counter', 'rejected_event_count')).toBe(5);
            // The first interval at its own time, and the rest of the time that InfluxDB was away
            expect([...influx.points.keys()].filter((key) => key.includes('=log'))).toHaveLength(2);
        });

        test('are stored once when InfluxDB stores them but its answer is lost', async () => {
            influx.answer = () => ({ lost: true });
            await countLogEvents(3);
            await pass(2);
            await countLogEvents(4);
            influx.answer = () => ({});
            await pass(2);

            expect(storedLogEvents()).toBe(7);
        });

        test('are stored once when only some of the batches are stored', async () => {
            settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 2;
            for (let i = 0; i < 5; i++) await countLogEvents(1, `sense${i}`);
            // The first batch is stored. Then InfluxDB goes away.
            influx.answer = () => ({ down: influx.requests.length > 1 });
            await pass();
            expect(storedLogEvents()).toBe(2);

            influx.answer = () => ({});
            await pass(2);
            expect(storedLogEvents()).toBe(5);
        });

        test('say once that they wait for InfluxDB, and once that they have been stored', async () => {
            influx.answer = () => ({ down: true });
            await countLogEvents(3);
            await pass(3);
            influx.answer = () => ({});
            await pass();

            const waiting = logged('warn').filter((line) => line.includes('are kept in memory'));
            expect(waiting).toEqual([expect.stringContaining('1 point(s) for 3 event(s)')]);
            const stored = logged('info').filter((line) => line.includes('has now stored'));
            expect(stored).toHaveLength(1);
        });

        test('are counted once in the error tracker for each write that fails', async () => {
            influx.answer = () => ({ down: true });
            await countLogEvents(3);
            // Two writes, and time for the retries of the second one
            await pass(2.5);

            expect(mockGlobals.errorTracker.incrementError.mock.calls).toEqual([
                [`INFLUXDB_V${version}_WRITE`, '', { module: 'EVENT_COUNTS' }, expect.any(Error)],
                [`INFLUXDB_V${version}_WRITE`, '', { module: 'EVENT_COUNTS' }, expect.any(Error)],
            ]);
        });

        test('stay in the counters when there is no InfluxDB client', async () => {
            mockGlobals.influx = undefined;
            await countLogEvents(3);
            await pass(2);
            mockGlobals.influx = influx.client;
            await pass();

            expect(storedLogEvents()).toBe(3);
        });

        test('stay in the counters when a setting cannot be read', async () => {
            const measurement = `${EVENTS}.eventCount.influxdb.measurementName`;
            mockGlobals.config.get.mockImplementation((path) => {
                if (path === measurement) throw new Error('no such setting');
                return settings[path];
            });
            await countLogEvents(3);
            await pass();
            expect(logged('error')).toEqual([expect.stringContaining('no such setting')]);

            mockGlobals.config.get.mockImplementation((path) => settings[path]);
            await pass();
            expect(storedLogEvents()).toBe(3);
        });

        describe.each([408, 429, 502, 503, 504])(
            'that get "try again later", HTTP %i',
            (status) => {
                // One point in each request
                beforeEach(() => {
                    settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 1;
                });

                const busyFor = (host) => (lines) =>
                    lines[0].includes(`host=${host}`) ? { status } : {};

                test('are all stored later, also when others were stored in the same write', async () => {
                    influx.answer = busyFor('busy');
                    await countLogEvents(2, 'before');
                    await countLogEvents(5, 'busy');
                    await countLogEvents(3, 'after');
                    await pass(3);
                    expect(storedLogEvents()).toBe(2);
                    expect(logged('error')).toContainEqual(
                        expect.stringContaining('All 4 attempts failed')
                    );

                    influx.answer = () => ({});
                    await countLogEvents(1, 'before');
                    await pass(2);
                    expect(storedLogEvents()).toBe(11);
                    expect(
                        logged('warn').filter((line) => line.includes('not sent again'))
                    ).toEqual([]);
                });

                test('are tried once more at a stop', async () => {
                    let isBusy = true;
                    influx.answer = (lines) => {
                        if (!isBusy || !lines[0].includes('host=busy')) return {};
                        isBusy = false;
                        return { status };
                    };
                    await countLogEvents(2, 'before');
                    await countLogEvents(5, 'busy');
                    await countLogEvents(3, 'after');
                    expect(await finish(stopUdpEventsStorage())).toEqual({ took: 1000 });
                    expect(storedLogEvents()).toBe(10);
                });
            }
        );

        describe('that InfluxDB refuses', () => {
            const refuse = (status, host) => (lines) =>
                lines.some((line) => line.includes(`host=${host}`)) ? { status } : {};

            // InfluxDB 1's client doesn't tell a 500 from InfluxDB being unavailable for a while
            test.each(version === 1 ? [400, 403, 413, 422] : [400, 403, 413, 422, 500])(
                'one of, with HTTP %i, do not keep the others from being stored',
                async (status) => {
                    influx.answer = refuse(status, 'bad');
                    await countLogEvents(2, 'good');
                    await countLogEvents(5, 'bad');
                    await pass();
                    expect(storedLogEvents()).toBe(2);
                    expect(logged('warn')).toContainEqual(
                        expect.stringMatching(
                            /refused 1 point\(s\) for 5 event\(s\).*not sent again/
                        )
                    );

                    const requests = influx.requests.length;
                    await countLogEvents(3, 'good');
                    await pass(2);
                    expect(storedLogEvents()).toBe(5);
                    expect(influx.requests).toHaveLength(requests + 1);
                }
            );

            test('are given up when there is only one, and InfluxDB cannot take it', async () => {
                influx.answer = refuse(400, 'bad');
                await countLogEvents(5, 'bad');
                await pass();
                await countLogEvents(3, 'good');
                await pass();

                expect(storedLogEvents()).toBe(3);
                expect(influx.requests).toHaveLength(2);
            });

            test.each([401, 403, 404])(
                'all of, with HTTP %i, are kept until it takes them',
                async (status) => {
                    influx.answer = () => ({ status });
                    for (let i = 0; i < 30; i++) await countLogEvents(1, `sense${i}`);
                    await pass(5);
                    influx.answer = () => ({});
                    await pass(2);

                    expect(storedLogEvents()).toBe(30);
                }
            );

            test('one of, that waits alone with an HTTP 403, does not hold up later ones', async () => {
                influx.answer = refuse(403, 'bad');
                await countLogEvents(5, 'bad');
                await pass();
                await countLogEvents(3, 'good');
                await pass();
                expect(storedLogEvents()).toBe(3);

                await countLogEvents(4, 'good');
                await pass();
                expect(storedLogEvents()).toBe(7);
            });

            test('are not sent one by one when InfluxDB refuses them all', async () => {
                influx.answer = () => ({ status: 400 });
                for (let i = 0; i < 90; i++) await countLogEvents(1, `sense${i}`);
                await pass();

                // All of them, in tens, and then the first ten one by one
                expect(influx.requests).toHaveLength(1 + 9 + 10);
                expect(logged('warn').filter((line) => line.includes('not sent again'))).toEqual([
                    expect.stringContaining('refused 10 point(s) for 10 event(s)'),
                ]);

                // The rest are kept, as InfluxDB was not asked about each of them
                influx.answer = () => ({});
                await countLogEvents(3);
                await pass();
                expect(storedLogEvents()).toBe(80 + 3);
            });

            test('do not hold up others, when there are many of them', async () => {
                influx.answer = refuse(400, 'bad');
                for (let i = 0; i < 60; i++) await countLogEvents(1, `bad${i}`);
                await pass();
                await countLogEvents(3, 'good');
                await pass();
                expect(storedLogEvents()).toBe(3);

                // All that were refused are gone, so that this is one request
                influx.requests.length = 0;
                await countLogEvents(4, 'good');
                await pass();
                expect(storedLogEvents()).toBe(7);
                expect(influx.requests).toHaveLength(1);
            });
        });

        describe('at a stop', () => {
            test('are stored side by side with a write under way, and only once', async () => {
                const { answered, answer } = heldUp();
                influx.answer = () => (influx.requests.length === 1 ? answered : {});
                await countLogEvents(3);
                await pass();
                await countLogEvents(4);
                expect(await finish(stopUdpEventsStorage())).toEqual({ took: 0 });
                expect(storedLogEvents()).toBe(7);

                answer({});
                await settle();
                expect(storedLogEvents()).toBe(7);
                expect(logged('error')).toEqual([]);
                expect(logged('info')).toContainEqual(
                    expect.stringContaining('1 point(s) for 3 event(s)')
                );
            });

            test('fail the stop when InfluxDB is away, and say how many are lost', async () => {
                influx.answer = () => ({ down: true });
                await countLogEvents(3);
                await pass();
                await countLogEvents(4);
                await mockGlobals.rejectedEvents.addRejectedLogEvent({ source: 'c' });

                const { took, error } = await finish(stopUdpEventsStorage());
                expect(error.message).toBe(
                    '2 point(s) for 7 event(s) and 1 point(s) for 1 event(s) could not be stored in InfluxDB'
                );
                // This step of the stop has 2 seconds
                expect(took).toBeLessThan(1500);
                expect(logged('error')).toContainEqual(
                    expect.stringMatching(/2 point\(s\) for 7 event\(s\).*are lost/)
                );
            });

            test('are sent in batches side by side', async () => {
                settings['Butler-SOS.influxdbConfig.maxBatchSize'] = 10;
                for (let i = 0; i < 150; i++) await countLogEvents(1, `sense${i}`);
                let underWay = 0;
                let mostAtOnce = 0;
                influx.answer = async () => {
                    underWay += 1;
                    mostAtOnce = Math.max(mostAtOnce, underWay);
                    // InfluxDB 3 answers once a second
                    await new Promise((resolve) => setTimeout(resolve, 1000 - (Date.now() % 1000)));
                    underWay -= 1;
                    return {};
                };
                const { took, error } = await finish(stopUdpEventsStorage());

                expect(error).toBeUndefined();
                expect(storedLogEvents()).toBe(150);
                expect(mostAtOnce).toBe(15);
                expect(took).toBeLessThanOrEqual(1000);
            });
        });
    });

    describe('queue metrics', () => {
        const received = (queue = 'log_events') =>
            influx.sum('messages_received', `queue_type=${queue}`);

        beforeEach(() => setupUdpQueueMetricsStorage());

        test('have the messages that arrive while a write is under way', async () => {
            const { answered, answer } = heldUp();
            influx.answer = () => answered;
            await queueMessages(3);
            countDroppedEvents('qvdBufferFull', 10);
            await pass(3);
            await queueMessages(4);
            countDroppedEvents('qvdBufferFull', 4);
            answer({});
            await settle();
            await pass();

            expect(received()).toBe(7);
            expect(influx.sum('events_dropped_qvd_buffer_full')).toBe(14);
        });

        test('are kept while InfluxDB is away, and stored when it is back', async () => {
            influx.answer = () => ({ down: true });
            for (let i = 0; i < 5; i++) {
                await queueMessages(3);
                countDroppedEvents('parquetBufferFull', 2);
                await pass();
            }
            influx.answer = () => ({});
            await pass(2);

            expect(received()).toBe(15);
            expect(influx.sum('events_dropped_parquet_buffer_full')).toBe(10);
            expect(influx.sum('messages_processed', 'queue_type=log_events')).toBe(15);
        });

        test('are stored once when InfluxDB stores them but its answer is lost', async () => {
            influx.answer = () => ({ lost: true });
            await queueMessages(3);
            countDroppedEvents('parquetBufferFull', 5);
            await pass(2);
            await queueMessages(4);
            influx.answer = () => ({});
            await pass(2);

            expect(received()).toBe(7);
            expect(influx.sum('events_dropped_parquet_buffer_full')).toBe(5);
        });

        test('count dropped audit events again when InfluxDB refuses the point', async () => {
            influx.answer = () => ({ status: 400 });
            countDroppedEvents('parquetBufferFull', 5);
            await pass();
            influx.answer = () => ({});
            await pass();

            expect(influx.sum('events_dropped_parquet_buffer_full')).toBe(5);
        });

        test('have the audit events dropped before a config reload that InfluxDB was away for', async () => {
            influx.answer = () => ({ down: true });
            countDroppedEvents('parquetBufferFull', 5);
            await pass();
            countDroppedEvents('parquetBufferFull', 2);
            // Queue metrics that cannot be stored do not change the exit code
            const { took, error } = await finish(stopUdpQueueMetricsStorage());
            expect(error).toBeUndefined();
            expect(took).toBeLessThan(1500);

            mockGlobals.auditEventsQueueManager = newQueue();
            setupUdpQueueMetricsStorage();
            influx.answer = () => ({});
            await pass();
            expect(influx.sum('events_dropped_parquet_buffer_full')).toBe(7);
        });

        test('are stored at a stop side by side with a write under way', async () => {
            const { answered, answer } = heldUp();
            influx.answer = () => (influx.requests.length <= 3 ? answered : {});
            await queueMessages(3);
            await pass();
            await queueMessages(4);
            expect(await finish(stopUdpQueueMetricsStorage())).toEqual({ took: 0 });
            expect(received()).toBe(7);

            answer({});
            await settle();
            expect(received()).toBe(7);
        });
    });
});

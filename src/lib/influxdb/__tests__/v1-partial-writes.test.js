import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';

/**
 * InfluxDB 1.x partial writes (issue #1663).
 *
 * InfluxDB 1.x stores the points it can and drops the rest, for example those outside the
 * retention policy, then answers HTTP 400 "partial write: ... dropped=N". The batch writer took
 * that for a failure of the whole chunk and wrote it again in ever smaller batches. Each retry got
 * the same answer for the same old points: 576 points, 101 of them too old, gave about 490 warn
 * and error lines in 5 seconds, and the write was rejected although 475 points were stored by
 * the first request.
 */

const mockGlobals = {
    logger: {
        info: jest.fn(),
        verbose: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
    },
    config: { get: jest.fn(), has: jest.fn() },
    influx: null,
    errorTracker: null,
    getErrorMessage: (err) => err?.message || String(err),
};

jest.unstable_mockModule('../../../globals.js', () => ({
    default: mockGlobals,
}));

const { writeBatchToInfluxV1, v1PartialWrite } = await import('../shared/utils.js');

/** The error the v1 client gives for a 3xx or 4xx answer, as `influx` builds it. */
class RequestError extends Error {
    /**
     * Builds the error for an answer.
     *
     * @param {number} statusCode - The HTTP status
     * @param {string} statusMessage - Its text
     * @param {string} body - The response body
     */
    constructor(statusCode, statusMessage, body) {
        super();
        this.res = { statusCode, statusMessage, headers: {} };
        this.message = `A ${statusCode} ${statusMessage} error occurred: ${body}`;
    }
}

/** The error the v1 client gives for any 5xx answer. */
class ServiceNotAvailableError extends Error {}

/**
 * A 400 partial-write answer, with InfluxDB's JSON body.
 *
 * @param {string} reason - InfluxDB's error text
 * @returns {RequestError} The error
 */
function partialWrite(reason) {
    return new RequestError(400, 'Bad Request', JSON.stringify({ error: reason }));
}

/**
 * Points with an id field.
 *
 * @param {number} n - How many
 * @returns {object[]} The points
 */
function points(n) {
    return Array.from({ length: n }, (_, id) => ({ measurement: 'm', fields: { id } }));
}

/**
 * Runs a write to completion, moving fake timers along so retry back-off takes no real time.
 *
 * @param {Promise} promise - The write
 * @returns {Promise<{ error: Error|undefined }>} The error the write threw, if any
 */
async function settle(promise) {
    let done = false;
    const result = promise.then(
        () => ({ error: undefined }),
        (error) => ({ error })
    );
    result.finally(() => {
        done = true;
    });
    for (let step = 0; !done && step < 10000; step++) {
        await jest.advanceTimersByTimeAsync(1000);
    }
    return result;
}

describe('writeBatchToInfluxV1 and partial writes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.useFakeTimers();
        mockGlobals.errorTracker = { incrementError: jest.fn().mockResolvedValue(undefined) };
    });

    afterEach(() => {
        jest.useRealTimers();
        mockGlobals.influx = null;
        mockGlobals.errorTracker = null;
    });

    test.each([
        [
            'points outside the retention policy',
            'partial write: points beyond retention policy dropped=101',
            'InfluxDB stored the write but dropped 101 of 576 point(s): points beyond retention policy',
        ],
        [
            'a field type conflict',
            'partial write: field type conflict: input field "cpu" on measurement "m" is type float, already exists as type integer dropped=3',
            'InfluxDB stored the write but dropped 3 of 576 point(s): field type conflict: input field "cpu" on measurement "m" is type float, already exists as type integer',
        ],
    ])(
        '%s: one request, no split, one warn line, and the write resolves',
        async (_, reason, line) => {
            mockGlobals.influx = { writePoints: jest.fn().mockRejectedValue(partialWrite(reason)) };

            const { error } = await settle(
                writeBatchToInfluxV1(points(576), 'test data', 's1', 1000)
            );

            expect(error).toBeUndefined();
            expect(mockGlobals.influx.writePoints).toHaveBeenCalledTimes(1);
            expect(mockGlobals.influx.writePoints.mock.calls[0][0]).toHaveLength(576);
            expect(mockGlobals.logger.warn).toHaveBeenCalledTimes(1);
            expect(mockGlobals.logger.warn).toHaveBeenCalledWith(
                `INFLUXDB V1 BATCH: test data - ${line}`
            );
            expect(mockGlobals.logger.error).not.toHaveBeenCalled();
            expect(mockGlobals.errorTracker.incrementError).not.toHaveBeenCalled();
        }
    );

    test('partial writes in several chunks are added up in one line', async () => {
        mockGlobals.influx = {
            writePoints: jest
                .fn()
                .mockRejectedValueOnce(
                    partialWrite('partial write: points beyond retention policy dropped=4')
                )
                .mockResolvedValueOnce(undefined)
                .mockRejectedValueOnce(
                    partialWrite('partial write: points beyond retention policy dropped=6')
                ),
        };

        const { error } = await settle(writeBatchToInfluxV1(points(30), 'test data', 's1', 10));

        expect(error).toBeUndefined();
        expect(mockGlobals.influx.writePoints).toHaveBeenCalledTimes(3);
        expect(mockGlobals.logger.warn).toHaveBeenCalledTimes(1);
        expect(mockGlobals.logger.warn).toHaveBeenCalledWith(
            'INFLUXDB V1 BATCH: test data - InfluxDB stored the write but dropped 10 of 30 point(s): points beyond retention policy'
        );
    });

    test('the partial write is still said when another chunk fails outright', async () => {
        mockGlobals.influx = {
            writePoints: jest.fn((chunk) =>
                chunk[0].fields.id === 0
                    ? Promise.reject(
                          partialWrite('partial write: points beyond retention policy dropped=2')
                      )
                    : Promise.reject(
                          new RequestError(400, 'Bad Request', '{"error":"unable to parse"}')
                      )
            ),
        };

        const { error } = await settle(writeBatchToInfluxV1(points(2), 'test data', 's1', 1));

        expect(error?.message).toMatch(/^Failed to write 1 of 2 point\(s\)/);
        expect(mockGlobals.logger.warn).toHaveBeenCalledWith(
            'INFLUXDB V1 BATCH: test data - InfluxDB stored the write but dropped 2 of 2 point(s): points beyond retention policy'
        );
    });

    test('a 400 that is not a partial write is split and retried as before', async () => {
        mockGlobals.influx = {
            writePoints: jest
                .fn()
                .mockRejectedValue(
                    new RequestError(400, 'Bad Request', '{"error":"unable to parse"}')
                ),
        };

        const { error } = await settle(writeBatchToInfluxV1(points(20), 'test data', 's1', 20));

        expect(error?.message).toMatch(/^Failed to write 20 of 20 point\(s\)/);
        // 20, then 10 + 10, then twenty single points
        expect(mockGlobals.influx.writePoints).toHaveBeenCalledTimes(23);
        expect(mockGlobals.logger.warn).not.toHaveBeenCalledWith(
            expect.stringContaining('InfluxDB stored the write')
        );
    });

    test('a 503 is retried, then given up without smaller batches, as before', async () => {
        mockGlobals.influx = {
            writePoints: jest
                .fn()
                .mockRejectedValue(new ServiceNotAvailableError('Service Unavailable')),
        };

        const { error } = await settle(writeBatchToInfluxV1(points(20), 'test data', 's1', 20));

        expect(error?.message).toMatch(/^Failed to write 20 of 20 point\(s\)/);
        // 1 attempt + 3 retries, all with the whole batch
        expect(mockGlobals.influx.writePoints).toHaveBeenCalledTimes(4);
        for (const [chunk] of mockGlobals.influx.writePoints.mock.calls) {
            expect(chunk).toHaveLength(20);
        }
    });
});

describe('v1PartialWrite', () => {
    test.each([
        // As InfluxDB 1.12.2 answers, captured from a real server
        [
            partialWrite(
                'partial write: points beyond retention policy or outside permissible write window dropped=3 for database: pw for retention policy: rp1h'
            ),
            {
                dropped: 3,
                reason: 'points beyond retention policy or outside permissible write window',
            },
        ],
        [
            partialWrite(
                'partial write: field type conflict: input field "v" on measurement "m" is type string, already exists as type float dropped=1 for database: pw for retention policy: rp1h'
            ),
            {
                dropped: 1,
                reason: 'field type conflict: input field "v" on measurement "m" is type string, already exists as type float',
            },
        ],
        [
            partialWrite('partial write: points beyond retention policy dropped=101'),
            { dropped: 101, reason: 'points beyond retention policy' },
        ],
        [
            partialWrite(
                'partial write: dropped 7 points outside retention policy of duration 240h0m0s'
            ),
            {
                dropped: 7,
                reason: 'dropped 7 points outside retention policy of duration 240h0m0s',
            },
        ],
        [
            new RequestError(400, 'Bad Request', 'partial write: points beyond retention policy'),
            { dropped: null, reason: 'points beyond retention policy' },
        ],
    ])('reads %s', (err, expected) => {
        expect(v1PartialWrite(err)).toEqual(expected);
    });

    test.each([
        ['another 400', new RequestError(400, 'Bad Request', '{"error":"unable to parse"}')],
        ['a 401', new RequestError(401, 'Unauthorized', '{"error":"partial write: dropped=1"}')],
        ['a 503', new ServiceNotAvailableError('Service Unavailable')],
        [
            'a network error',
            Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
        ],
    ])('is null for %s', (_, err) => {
        expect(v1PartialWrite(err)).toBeNull();
    });

    test('reads the summary line with no count as "some"', async () => {
        jest.clearAllMocks();
        mockGlobals.influx = {
            writePoints: jest
                .fn()
                .mockRejectedValue(
                    new RequestError(
                        400,
                        'Bad Request',
                        'partial write: points beyond retention policy'
                    )
                ),
        };
        await writeBatchToInfluxV1(points(5), 'test data', 's1', 10);
        expect(mockGlobals.logger.warn).toHaveBeenCalledWith(
            'INFLUXDB V1 BATCH: test data - InfluxDB stored the write but dropped some of 5 point(s): points beyond retention policy'
        );
        mockGlobals.influx = null;
    });
});

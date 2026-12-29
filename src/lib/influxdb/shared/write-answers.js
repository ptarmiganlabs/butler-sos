import { v1PartialWrite } from './utils.js';

/**
 * How long one request to InfluxDB may take, in ms. The clients have shorter time limits of their
 * own, and the v1 client also tries again: 90 seconds in all. This one is for when theirs fail. The
 * v1 client never ends a write when the connection breaks in the middle of an answer, and as there
 * is one flush at a time, no other would come after it.
 */
const REQUEST_TIMEOUT_MS = 120_000;

/**
 * Reads the HTTP status that InfluxDB answered a write with. The v1 client keeps it on the
 * response, the v2 and v3 clients on the error.
 *
 * @param {Error} err - The error a write failed with.
 * @returns {number|undefined} The status, or undefined when there was no answer.
 */
export function httpStatus(err) {
    return err?.statusCode ?? err?.res?.statusCode;
}

/**
 * Checks whether InfluxDB refused what it was sent: it was reached and let Butler SOS in, but
 * will not take the data. Sending the same data again gets the same answer.
 *
 * @param {Error} err - The error a write failed with.
 * @returns {boolean} True when InfluxDB refused the data.
 */
export function isRefusedWrite(err) {
    return [400, 413, 422].includes(httpStatus(err));
}

/**
 * Checks whether InfluxDB v1 dropped points because the database is full of tag values or series,
 * by the limits in InfluxDB's own config. It takes such points again once a limit has been raised
 * or old data has gone.
 *
 * @param {{ reason: string }|null} partial - What v1PartialWrite() read from the error.
 * @returns {boolean} True when a limit is the reason.
 */
export function isLimitReached(partial) {
    return /^max-(values-per-tag|series-per-database) limit exceeded/.test(partial?.reason ?? '');
}

/**
 * Checks whether a write failed for a reason that has nothing to do with the points in it, so
 * that every other write would fail the same way: InfluxDB does not know the user or token, has no
 * such database, or has reached a limit.
 *
 * HTTP 403 is not among them. A proxy in front of InfluxDB can answer it because of what one event
 * contains, and that event must not hold up the others.
 *
 * @param {Error} err - The error a write failed with.
 * @returns {boolean} True when no write can succeed for now.
 */
export function isRefusedForAll(err) {
    return [401, 404].includes(httpStatus(err)) || isLimitReached(v1PartialWrite(err));
}

/**
 * Fails when a request to InfluxDB takes longer than it may.
 *
 * @template T
 * @param {Promise<T>} request The request.
 * @returns {Promise<T>} What the request gives.
 */
export async function withTimeLimit(request) {
    let timer;
    const timeLimit = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
            reject(
                new Error(`timeout: no complete answer in ${REQUEST_TIMEOUT_MS / 1000} seconds`)
            );
        }, REQUEST_TIMEOUT_MS);
    });

    try {
        return await Promise.race([request, timeLimit]);
    } finally {
        clearTimeout(timer);
    }
}

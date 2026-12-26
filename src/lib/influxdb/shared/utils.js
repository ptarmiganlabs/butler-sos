import globals from '../../../globals.js';

const sessionAppPrefix = 'SessionApp';
const MIN_TIMESTAMP_LENGTH = 15;

/**
 * Calculates and formats the uptime of a Qlik Sense engine.
 *
 * This function takes the server start time from the engine healthcheck API
 * and calculates how long the server has been running, returning a formatted string.
 *
 * @param {string} serverStarted - The server start time in format "YYYYMMDDThhmmss"
 * @returns {string} A formatted string representing uptime (e.g. "5 days, 3h 45m 12s")
 */
export function getFormattedTime(serverStarted) {
    // Handle invalid or empty input
    if (
        !serverStarted ||
        typeof serverStarted !== 'string' ||
        serverStarted.length < MIN_TIMESTAMP_LENGTH
    ) {
        return '';
    }

    const dateTime = Date.now();
    const timestamp = Math.floor(dateTime);

    const str = serverStarted;
    const year = str.substring(0, 4);
    const month = str.substring(4, 6);
    const day = str.substring(6, 8);
    const hour = str.substring(9, 11);
    const minute = str.substring(11, 13);
    const second = str.substring(13, 15);

    // Validate date components
    if (
        isNaN(year) ||
        isNaN(month) ||
        isNaN(day) ||
        isNaN(hour) ||
        isNaN(minute) ||
        isNaN(second)
    ) {
        return '';
    }

    const dateTimeStarted = new Date(year, month - 1, day, hour, minute, second);

    // Check if the date is valid
    if (isNaN(dateTimeStarted.getTime())) {
        return '';
    }

    const timestampStarted = Math.floor(dateTimeStarted);

    const diff = timestamp - timestampStarted;

    // Create a new JavaScript Date object based on the timestamp
    // multiplied by 1000 so that the argument is in milliseconds, not seconds.
    const date = new Date(diff);

    const days = Math.trunc(diff / (1000 * 60 * 60 * 24));

    // Hours part from the timestamp
    const hours = date.getHours();

    // Minutes part from the timestamp
    const minutes = `0${date.getMinutes()}`;

    // Seconds part from the timestamp
    const seconds = `0${date.getSeconds()}`;

    // Will display time in 10:30:23 format
    return `${days} days, ${hours}h ${minutes.substr(-2)}m ${seconds.substr(-2)}s`;
}

/**
 * Processes app documents and categorizes them as session apps or regular apps.
 * Returns arrays of app names for both categories.
 *
 * @param {string[]} docIDs - Array of document IDs to process
 * @param {string} logPrefix - Prefix for log messages
 * @param {string} appState - Description of app state (e.g., 'active', 'loaded', 'in memory')
 * @returns {Promise<{appNames: string[], sessionAppNames: string[]}>} Object containing sorted arrays of app names
 */
export async function processAppDocuments(docIDs, logPrefix, appState) {
    const appNames = [];
    const sessionAppNames = [];

    /**
     * Stores a document ID in the appropriate array based on its type.
     *
     * @param {string} docID - The document ID to store
     * @returns {Promise<void>} Promise that resolves when the document ID has been processed
     */
    const storeDoc = (docID) => {
        return new Promise((resolve, _reject) => {
            if (docID.substring(0, sessionAppPrefix.length) === sessionAppPrefix) {
                // Session app
                globals.logger.debug(`${logPrefix}: Session app is ${appState}: ${docID}`);
                sessionAppNames.push(docID);
            } else {
                // Not session app
                const app = globals.appNames.find((element) => element.id === docID);

                if (app) {
                    globals.logger.debug(`${logPrefix}: App is ${appState}: ${app.name}`);
                    appNames.push(app.name);
                } else {
                    appNames.push(docID);
                }
            }

            resolve();
        });
    };

    const promises = docIDs.map(
        (docID) =>
            new Promise(async (resolve, _reject) => {
                await storeDoc(docID);
                resolve();
            })
    );

    await Promise.all(promises);

    appNames.sort();
    sessionAppNames.sort();

    return { appNames, sessionAppNames };
}

/**
 * Checks if InfluxDB is enabled and initialized.
 *
 * @returns {boolean} True if InfluxDB is enabled and initialized
 */
export function isInfluxDbEnabled() {
    if (!globals.influx) {
        globals.logger.warn(
            'INFLUXDB: Influxdb object not initialized. Data will not be sent to InfluxDB'
        );
        return false;
    }
    return true;
}

/**
 * Validates that all required fields are present and truthy in a message object.
 * Logs a warning listing any missing fields when validation fails.
 *
 * @param {object} msg - The message object to validate
 * @param {string[]} requiredFields - Array of field names that must be present and truthy
 * @param {string} logPrefix - Prefix for the warning log message (e.g. 'USER EVENT V1')
 * @returns {boolean} True if all required fields are present, false otherwise
 */
export function validateRequiredFields(msg, requiredFields, logPrefix) {
    const missing = requiredFields.filter((f) => !msg[f]);
    if (missing.length > 0) {
        globals.logger.warn(
            `${logPrefix}: Missing required fields [${missing.join(', ')}]: ${JSON.stringify(msg)}`
        );
        return false;
    }
    return true;
}

/**
 * Gets the InfluxDB version from configuration.
 *
 * @returns {number} The InfluxDB version (1, 2, or 3)
 */
export function getInfluxDbVersion() {
    return globals.config.get('Butler-SOS.influxdbConfig.version');
}

/**
 * Sanitizes a tag value for use with the InfluxDB line protocol.
 *
 * Removes characters that are not supported or cause parsing issues:
 * - Angle brackets (`<`, `>`) and backslashes (`\`) are stripped entirely.
 * - Newlines (`\n`) and carriage returns (`\r`) break the line protocol format and are removed.
 *
 * Commas, equals signs, and spaces in tag values are handled automatically by the
 * InfluxDB v3 Point client and do not need to be modified here.
 *
 * @param {string|number|boolean} value - The tag value to sanitize. Numbers and booleans are coerced to strings via `String()`.
 *
 * @returns {string|null|undefined} The sanitized string value, or the original value unchanged if it is null or undefined
 */
export function sanitizeInfluxTagValue(value) {
    if (value === null || value === undefined) {
        return value;
    }
    return String(value)
        .replace(/[<>\\]/g, '') // Strip angle brackets and backslashes
        .replace(/[\n\r]/g, ''); // Remove newlines and carriage returns
}

/**
 * Applies tags from a tags object to an InfluxDB Point3 object.
 * This is needed for v3 as it doesn't have automatic default tags like v2.
 *
 * @param {object} point - The Point3 object to apply tags to
 * @param {object} tags - Object containing tag key-value pairs
 * @returns {object} The Point3 object with tags applied (for chaining)
 */
export function applyTagsToPoint3(point, tags) {
    if (!tags || typeof tags !== 'object') {
        return point;
    }

    // Apply each tag to the point
    Object.entries(tags).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
            point.setTag(key, String(value));
        }
    });

    return point;
}

/**
 * Counts a failed InfluxDB write in the error tracker, unless error tracking is skipped.
 *
 * @param {string} versionTag - InfluxDB version in upper case ('V1', 'V2' or 'V3')
 * @param {string} errorCategory - Error category for tracking (e.g., server name or component)
 * @param {object} metadata - Additional context passed through to the error tracker
 * @param {Error} err - The error the write failed with
 * @param {boolean} skipErrorTracking - When true, do not count the failure
 *
 * @returns {Promise<void>}
 */
async function trackFailedInfluxWrite(versionTag, errorCategory, metadata, err, skipErrorTracking) {
    if (skipErrorTracking) {
        return;
    }

    await globals.errorTracker.incrementError(
        `INFLUXDB_${versionTag}_WRITE`,
        errorCategory,
        metadata,
        err
    );
}

// HTTP statuses that mean InfluxDB is overloaded or briefly unavailable: worth retrying after a
// pause, but not worth writing in smaller batches
const TRANSIENT_HTTP_STATUSES = new Set([408, 429, 502, 503, 504]);

// Longest pause a Retry-After header can ask for between two attempts
const MAX_RETRY_AFTER_MS = 60 * 1000;

// Network error codes for a request that timed out or was cut off, which may well succeed when
// tried again. Codes meaning the server cannot be reached are listed in UNREACHABLE_ERROR_CODES.
const RETRYABLE_NETWORK_ERROR_CODES = new Set(['ETIMEDOUT', 'ECONNRESET']);

/**
 * Returns the HTTP status a write failed with, if it is a transient one (408, 429, 502, 503 or
 * 504): InfluxDB is overloaded or briefly unavailable.
 *
 * The v2 and v3 clients put the status on `statusCode`, and the v1 client on `res.statusCode`.
 * The v1 client reports any 5xx response as a ServiceNotAvailableError without a status, which
 * counts as 503 here.
 *
 * @param {Error} err - The error a write failed with
 *
 * @returns {number|undefined} The transient HTTP status, or undefined if it is not one
 */
export function transientHttpStatus(err) {
    const status = err?.statusCode ?? err?.res?.statusCode ?? err?.response?.status;
    if (TRANSIENT_HTTP_STATUSES.has(status)) {
        return status;
    }

    return err?.constructor?.name === 'ServiceNotAvailableError' ? 503 : undefined;
}

/**
 * How long the server asked Butler SOS to wait before trying again, from a Retry-After header,
 * in milliseconds. 0 when it did not say.
 *
 * The v2 client parses the header itself (`retryAfter()`, in seconds), but only when it is a
 * number of seconds: for an HTTP date it returns 0. Then, and for the v3 and v1 clients, the
 * header is read from the response headers, as seconds or as an HTTP date.
 *
 * @param {Error} err - The error a write failed with
 *
 * @returns {number} Milliseconds to wait, or 0
 */
function retryAfterMs(err) {
    if (typeof err?.retryAfter === 'function') {
        const seconds = Number(err.retryAfter());
        if (seconds > 0) {
            return seconds * 1000;
        }
    }

    let header = err?.headers?.['retry-after'] ?? err?.res?.headers?.['retry-after'];
    if (Array.isArray(header)) {
        header = header[0];
    }
    if (header === undefined || header === null || header === '') {
        return 0;
    }

    const seconds = Number(header);
    if (Number.isFinite(seconds)) {
        return Math.max(0, seconds * 1000);
    }

    const retryAt = Date.parse(header);
    return Number.isNaN(retryAt) ? 0 : Math.max(0, retryAt - Date.now());
}

/**
 * Decides whether a failed write is worth retrying: a timeout, a dropped connection, InfluxDB
 * not being reachable (see isInfluxUnreachableError), or a transient HTTP status (see
 * transientHttpStatus). Error codes are read from the error and its cause as well as from the
 * message, as clients wrap network errors differently.
 *
 * Everything that makes the batch writer give up a batch is retried first, so a failure that
 * clears within seconds does not lose the batch.
 *
 * @param {Error} err - The error a write failed with
 *
 * @returns {boolean} True if the write should be retried
 */
function isRetryableWriteError(err) {
    const errorName = err?.constructor?.name || err?.name || '';
    const errorMessage = err?.message || '';
    const codes = [err?.code, err?.cause?.code];

    return (
        errorName === 'RequestTimedOutError' ||
        ['timeout', 'timed out', 'ETIMEDOUT', 'ECONNRESET'].some((text) =>
            errorMessage.includes(text)
        ) ||
        codes.some((code) => RETRYABLE_NETWORK_ERROR_CODES.has(code)) ||
        // An unreachable server can be back moments later (a DNS hiccup, a restart), so it gets
        // the retries before the batch is given up
        isInfluxUnreachableError(err) ||
        transientHttpStatus(err) !== undefined
    );
}

/**
 * Writes data to InfluxDB (v1, v2, or v3) with retry logic and exponential backoff.
 *
 * This unified function handles writes to any InfluxDB version with configurable retry logic.
 * If a write fails due to a timeout, a network issue, or a transient HTTP status such as 429 or
 * 503, it will retry up to maxRetries times with exponential backoff between attempts, waiting
 * at least as long as a Retry-After header asks (up to 60 seconds).
 *
 * @param {Function} writeFn - Async function that performs the write operation
 * @param {string} context - Description of what's being written (for logging)
 * @param {string} version - InfluxDB version ('v1', 'v2', or 'v3')
 * @param {string} errorCategory - Error category for tracking (e.g., server name or component)
 * @param {object} metadata - Additional context passed through to the error tracker
 * @param {object} options - Retry options
 * @param {number} options.maxRetries - Maximum number of retry attempts (default: 3)
 * @param {number} options.initialDelayMs - Initial delay before first retry in ms (default: 1000)
 * @param {number} options.maxDelayMs - Maximum delay between retries in ms (default: 10000)
 * @param {number} options.backoffMultiplier - Multiplier for exponential backoff (default: 2)
 * @param {boolean} options.skipErrorTracking - When true, a failed write is logged and thrown but
 *   not counted by the error tracker (default: false). The batch writers set this for every
 *   chunk, as their callers count a failed batch once. It also keeps the error tracker's own
 *   error-event writes from being tracked: tracking their failures would schedule another
 *   error-event write, which fails the same way, and the writes would multiply.
 *
 * @returns {Promise<void>} Promise that resolves when write succeeds or rejects after all retries fail
 *
 * @throws {Error} The last error encountered after all retries are exhausted
 */
export async function writeToInfluxWithRetry(
    writeFn,
    context,
    version,
    errorCategory = '',
    metadata = {},
    options = {}
) {
    const {
        maxRetries = 3,
        initialDelayMs = 1000,
        maxDelayMs = 10000,
        backoffMultiplier = 2,
        skipErrorTracking = false,
    } = options;

    let lastError;
    let attempt = 0;
    const versionTag = version.toUpperCase();

    while (attempt <= maxRetries) {
        try {
            await writeFn();

            // Log success if this was a retry
            if (attempt > 0) {
                globals.logger.info(
                    `INFLUXDB ${versionTag} RETRY: ${context} - Write succeeded on attempt ${attempt + 1}/${maxRetries + 1}`
                );
            } else {
                globals.logger.verbose(
                    `INFLUXDB ${versionTag} WRITE: ${context} - Write succeeded`
                );
            }

            return; // Success!
        } catch (err) {
            lastError = err;
            attempt++;

            // Timeouts, network errors and transient HTTP statuses are worth retrying
            const errorName = err.constructor?.name || err.name || '';
            const errorMessage = err.message || '';
            const isRetryableError = isRetryableWriteError(err);

            // Log the error type for debugging
            globals.logger.debug(
                `INFLUXDB ${versionTag} RETRY: ${context} - Error caught: ${errorName}, message: ${errorMessage}, isRetryable: ${isRetryableError}`
            );

            // Don't retry on non-retryable errors - fail immediately
            if (!isRetryableError) {
                globals.logger.warn(
                    `INFLUXDB ${versionTag} WRITE: ${context} - Non-retryable error (${errorName}), not retrying: ${globals.getErrorMessage(err)}`
                );
                break;
            }

            // This is a retryable error - check if we have retries left
            if (attempt <= maxRetries) {
                // Calculate delay with exponential backoff. A server that says when to come back
                // (Retry-After) is given at least that long, up to MAX_RETRY_AFTER_MS.
                const backoffMs = Math.min(
                    initialDelayMs * Math.pow(backoffMultiplier, attempt - 1),
                    maxDelayMs
                );
                const delayMs = Math.max(
                    backoffMs,
                    Math.min(retryAfterMs(err), MAX_RETRY_AFTER_MS)
                );

                globals.logger.warn(
                    `INFLUXDB ${versionTag} RETRY: ${context} - Retryable error (${errorName}) on attempt ${attempt}/${maxRetries + 1}, retrying in ${delayMs}ms...`
                );

                // Wait before retrying
                await new Promise((resolve) => setTimeout(resolve, delayMs));
            } else {
                // All retries exhausted
                globals.logger.error(
                    `INFLUXDB ${versionTag} RETRY: ${context} - All ${maxRetries + 1} attempts failed. Last error: ${globals.getErrorMessage(err)}`
                );
            }
        }
    }

    // The write failed with a non-retryable error, or all retries were used up: track it once
    await trackFailedInfluxWrite(versionTag, errorCategory, metadata, lastError, skipErrorTracking);

    // Throw the last error
    throw lastError;
}

/**
 * Splits an array into chunks of a specified size.
 *
 * @param {Array} array - The array to chunk
 * @param {number} chunkSize - The size of each chunk
 *
 * @returns {Array[]} Array of chunks
 */
export function chunkArray(array, chunkSize) {
    if (!Array.isArray(array) || array.length === 0) {
        return [];
    }

    if (!chunkSize || chunkSize <= 0) {
        return [array];
    }

    const chunks = [];
    for (let i = 0; i < array.length; i += chunkSize) {
        chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
}

/**
 * Validates that a field value is non-negative (unsigned).
 * Logs a warning once per measurement if negative values are found and clamps to 0.
 *
 * @param {number} value - The value to validate
 * @param {string} measurement - Measurement name for logging
 * @param {string} field - Field name for logging
 * @param {string} serverContext - Server/context name for logging
 *
 * @returns {number} The validated value (clamped to 0 if negative)
 */
export function validateUnsignedField(value, measurement, field, serverContext) {
    // Convert to number if string
    const numValue = typeof value === 'string' ? parseFloat(value) : value;

    // Handle null/undefined/NaN
    if (numValue == null || isNaN(numValue)) {
        return 0;
    }

    // Check if negative
    if (numValue < 0) {
        // Warn once per measurement (using a Set to track)
        if (!validateUnsignedField._warnedMeasurements) {
            validateUnsignedField._warnedMeasurements = new Set();
        }

        if (!validateUnsignedField._warnedMeasurements.has(measurement)) {
            globals.logger.warn(
                `Negative value detected for unsigned field: measurement=${measurement}, field=${field}, value=${numValue}, server=${serverContext}. Clamping to 0.`
            );
            validateUnsignedField._warnedMeasurements.add(measurement);
        }

        return 0;
    }

    return numValue;
}

// Sequence number for the sub-millisecond digits of point timestamps. It runs on from one
// millisecond to the next instead of restarting in each; see nextPointTimestamp.
let pointTimestampSequence = 0;

/**
 * Returns a timestamp for a new point: the current time in nanoseconds since the epoch, as a
 * string of digits, which is how all three InfluxDB clients accept nanosecond timestamps.
 *
 * The clock only has millisecond resolution, so the last six digits hold a sequence number that
 * goes up by one on every call and wraps after 999999. Without it, two points with the same
 * measurement and tags created in the same millisecond, such as two identical user events,
 * would share a timestamp, and InfluxDB would keep only the last.
 *
 * The sequence does not restart when the millisecond changes. So when the clock is set back and
 * a millisecond comes round a second time, its points get different sub-millisecond digits than
 * the first time, and do not overwrite those. A value can only repeat if the same millisecond
 * comes round again exactly a multiple of a million calls later.
 *
 * The value always lies within the current millisecond, so it follows the clock, including when
 * the clock is adjusted. Holding timestamps back until a clock that was set back has caught up
 * would avoid repeats too, but would put everything written in the meantime at one instant.
 *
 * @returns {string} Nanoseconds since the epoch
 */
export function nextPointTimestamp() {
    const sequence = pointTimestampSequence;
    pointTimestampSequence = (pointTimestampSequence + 1) % 1_000_000;

    return (BigInt(Date.now()) * 1_000_000n + BigInt(sequence)).toString();
}

/**
 * Gives every point that has no timestamp yet one from nextPointTimestamp, so it keeps the
 * same time through all retries of its write. Points that already have a timestamp keep it.
 *
 * Without this, a point gets its time when it is written: the v2 and v3 clients stamp it each
 * time it is serialised, which happens on every write attempt, and InfluxDB v1 uses the time
 * the server receives it. A write that reached InfluxDB but was retried anyway, after a
 * timeout for example, then stored every point a second time.
 *
 * The timestamps are in nanoseconds, the precision all writes use: the v1 client's default,
 * the 'ns' the v2 write API is created with, and the v3 client's default.
 *
 * Anything that is not a point of the expected kind is left as it is and written without a
 * timestamp, as before, rather than making the write fail.
 *
 * @param {Array} points - Points to stamp: plain datapoint objects for v1, Point objects for v2
 *   and v3
 * @param {string} version - InfluxDB version ('v1', 'v2' or 'v3')
 *
 * @returns {void}
 */
export function stampPointsOnce(points, version) {
    for (const point of points) {
        if (point === null || typeof point !== 'object') {
            continue;
        }

        if (version === 'v1') {
            if (point.timestamp === undefined) {
                point.timestamp = nextPointTimestamp();
            }
        } else if (version === 'v2') {
            // The v2 Point has no getter for its timestamp; it keeps it in its `time` field
            if (typeof point.timestamp === 'function' && point.time === undefined) {
                point.timestamp(nextPointTimestamp());
            }
        } else if (
            typeof point.setTimestamp === 'function' &&
            typeof point.getTimestamp === 'function' &&
            point.getTimestamp() === undefined
        ) {
            point.setTimestamp(nextPointTimestamp());
        }
    }
}

// Error codes meaning the InfluxDB server could not be reached at all
const UNREACHABLE_ERROR_CODES = [
    'ECONNREFUSED',
    'ENOTFOUND',
    'EAI_AGAIN',
    'EHOSTUNREACH',
    'ENETUNREACH',
];

/**
 * Checks whether an error means the InfluxDB server could not be reached at all, as opposed to
 * the server rejecting a write or not finishing it in time.
 *
 * The error code is looked for on the error, on its cause and on the errors it aggregates, as
 * clients wrap network errors differently, and in the message, where some clients only keep it.
 * The v1 client reports that none of its hosts can be reached as "No host available".
 *
 * @param {Error} err - The error a write failed with
 *
 * @returns {boolean} True if the server could not be reached
 */
export function isInfluxUnreachableError(err) {
    if (!err) {
        return false;
    }

    const codes = [err, err.cause, ...(err.errors ?? []), ...(err.cause?.errors ?? [])].map(
        (e) => e?.code
    );
    if (codes.some((code) => UNREACHABLE_ERROR_CODES.includes(code))) {
        return true;
    }

    const message = err.message || '';
    return (
        message.includes('No host available') ||
        UNREACHABLE_ERROR_CODES.some((code) => message.includes(code))
    );
}

/**
 * Says why InfluxDB cannot take writes at all right now, if that is what a write failed with:
 * it cannot be reached, or it answers that it is overloaded or briefly unavailable (a transient
 * HTTP status, still failing after the retries). Smaller batches cannot help with either.
 *
 * @param {Error} err - The error a write failed with
 *
 * @returns {string|undefined} The reason, for log messages, or undefined for any other failure
 */
function serverUnavailableReason(err) {
    if (isInfluxUnreachableError(err)) {
        return 'InfluxDB could not be reached';
    }

    const status = transientHttpStatus(err);
    return status === undefined
        ? undefined
        : `InfluxDB is not accepting writes right now (HTTP ${status})`;
}

/**
 * Builds the error a batch write throws when some of its points could not be written.
 *
 * The last write error becomes its cause, and its code and name are copied over, so the error
 * tracker can still tell a refused connection or a timeout (a RequestTimedOutError, recognised
 * by its name) from a rejected write.
 *
 * The message takes only the last error's message, not globals.getErrorMessage(), which returns
 * the whole stack trace when Butler SOS runs from source. Whoever logs this error decides
 * whether to show a stack trace; the message itself stays one line.
 *
 * @param {number} notWritten - Number of points that were not written
 * @param {number} total - Number of points in the batch
 * @param {Error} [lastError] - The last error a write failed with
 *
 * @returns {Error} The error to throw
 */
function batchWriteError(notWritten, total, lastError) {
    const lastMessage = lastError?.message || (lastError ? String(lastError) : '');
    const reason = lastMessage ? `: ${lastMessage}` : '';
    const err = new Error(`Failed to write ${notWritten} of ${total} point(s)${reason}`, {
        cause: lastError,
    });

    const code = lastError?.code ?? lastError?.cause?.code;
    if (code) {
        err.code = code;
    }

    if (lastError?.name && lastError.name !== 'Error') {
        err.name = lastError.name;
    }

    return err;
}

/**
 * Counts the points in a list of chunks.
 *
 * @param {Array[]} chunks - Chunks of points
 *
 * @returns {number} Number of points
 */
function countPoints(chunks) {
    return chunks.reduce((count, chunk) => count + chunk.length, 0);
}

/**
 * Writes each chunk once (with retries) and collects the chunks that failed. One pass of
 * writeInProgressiveBatches.
 *
 * @param {Array[]} chunks - The chunks to write
 * @param {(chunk: Array) => Promise<void>} writeChunk - Writes one chunk of points
 * @param {object} pass - What the pass needs to know
 * @param {string} pass.version - InfluxDB version ('v1', 'v2' or 'v3')
 * @param {string} pass.context - Description of what's being written, for log messages
 * @param {string} pass.logPrefix - Prefix for log messages
 * @param {number} pass.total - Number of points in the whole batch, for log messages
 * @param {number} pass.waiting - Number of points in failed chunks not written in this pass
 * @param {object} pass.retryOptions - Retry options for writeToInfluxWithRetry
 *
 * @returns {Promise<{ failedChunks: Array[], lastError: (Error|undefined) }>} The chunks that
 *   failed, and the error the last of them failed with
 *
 * @throws {Error} When InfluxDB cannot be reached, which ends the pass. See batchWriteError.
 */
async function writeChunksOnce(
    chunks,
    writeChunk,
    { version, context, logPrefix, total, waiting, retryOptions }
) {
    const pointsInPass = countPoints(chunks);
    const failedChunks = [];
    let lastError;
    let startIdx = 0;

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const endIdx = startIdx + chunk.length - 1;

        try {
            await writeToInfluxWithRetry(
                () => writeChunk(chunk),
                `${context} (chunk ${i + 1}/${chunks.length}, points ${startIdx}-${endIdx})`,
                version,
                '',
                {},
                { ...retryOptions, skipErrorTracking: true }
            );
        } catch (err) {
            const unavailable = serverUnavailableReason(err);
            if (unavailable) {
                // This chunk, the chunks after it and all failed chunks so far are lost
                const notWritten = waiting + countPoints(failedChunks) + (pointsInPass - startIdx);
                globals.logger.error(
                    `${logPrefix} - ${unavailable}, so ${notWritten} of ${total} point(s) were not written. Smaller batches are not tried, as they cannot help: ${globals.getErrorMessage(err)}`
                );
                throw batchWriteError(notWritten, total, err);
            }

            lastError = err;
            failedChunks.push(chunk);
            globals.logger.error(
                `${logPrefix} - Chunk ${i + 1} of ${chunks.length} (points ${startIdx}-${endIdx}) failed: ${globals.getErrorMessage(err)}`
            );
        }

        startIdx += chunk.length;
    }

    return { failedChunks, lastError };
}

/**
 * Writes points to InfluxDB in chunks of at most maxBatchSize points. When chunks fail, those
 * chunks, and only those, are written again in smaller chunks, down to one point at a time, so
 * that a single bad point costs as little of the batch as possible.
 *
 * - Failed chunks are kept apart. A pass with a smaller batch size splits only the failed
 *   chunks that are larger than that size; a chunk that is not larger would be written exactly
 *   as it failed, so it waits for a size that can split it. A single point that failed is never
 *   written again, and a batch size that would split nothing is skipped.
 * - When InfluxDB cannot be reached at all, or keeps answering that it is overloaded or briefly
 *   unavailable (429, 503 and the like, after the retries), the write stops there. Smaller chunks
 *   cannot fix that, and every remaining chunk would fail the same way after its own retries.
 * - Failures are not counted in the error tracker here. Every caller counts a failed batch
 *   once, where it catches the error thrown.
 * - Every point gets its timestamp before the first attempt, so whatever reaches InfluxDB more
 *   than once overwrites itself instead of being stored twice. See stampPointsOnce.
 *
 * @param {Array} points - The points to write. Points without a timestamp are given one.
 * @param {(chunk: Array) => Promise<void>} writeChunk - Writes one chunk of points
 * @param {object} options - Write options
 * @param {string} options.version - InfluxDB version ('v1', 'v2' or 'v3')
 * @param {string} options.context - Description of what's being written, for log messages
 * @param {number} options.maxBatchSize - Largest number of points to write in one request
 * @param {number} [options.maxRetries] - Retries per chunk (default: as writeToInfluxWithRetry)
 *
 * @returns {Promise<void>}
 *
 * @throws {Error} When any points could not be written. See batchWriteError.
 */
export async function writeInProgressiveBatches(
    points,
    writeChunk,
    { version, context, maxBatchSize, maxRetries }
) {
    const logPrefix = `INFLUXDB ${version.toUpperCase()} BATCH: ${context}`;
    const batchSizes = [maxBatchSize, 500, 250, 100, 10, 1].filter((size) => size <= maxBatchSize);
    const retryOptions = maxRetries === undefined ? {} : { maxRetries };
    const pass = { version, context, logPrefix, total: points.length, retryOptions };

    stampPointsOnce(points, version);

    // First pass: the whole batch, in chunks of maxBatchSize
    let { failedChunks, lastError } = await writeChunksOnce(
        chunkArray(points, maxBatchSize),
        writeChunk,
        {
            ...pass,
            waiting: 0,
        }
    );
    if (failedChunks.length === 0) {
        return;
    }

    for (const batchSize of batchSizes.slice(1)) {
        const toSplit = failedChunks.filter((chunk) => chunk.length > batchSize);
        if (toSplit.length === 0) {
            continue;
        }

        const waitingChunks = failedChunks.filter((chunk) => chunk.length <= batchSize);
        const retrying = countPoints(toSplit);
        globals.logger.warn(
            `${logPrefix} - Writing ${retrying} point(s) from failed chunks again, with batch size ${batchSize}`
        );

        const result = await writeChunksOnce(
            toSplit.flatMap((chunk) => chunkArray(chunk, batchSize)),
            writeChunk,
            { ...pass, waiting: countPoints(waitingChunks) }
        );

        failedChunks = [...waitingChunks, ...result.failedChunks];
        lastError = result.lastError ?? lastError;

        if (failedChunks.length === 0) {
            globals.logger.info(
                `${logPrefix} - Wrote the remaining ${retrying} point(s) using batch size ${batchSize} (reduced from ${maxBatchSize})`
            );
            return;
        }
    }

    const notWritten = countPoints(failedChunks);
    globals.logger.error(
        `${logPrefix} - Failed to write ${notWritten} of ${points.length} point(s), even with batch size ${batchSizes.at(-1) ?? maxBatchSize}`
    );
    throw batchWriteError(notWritten, points.length, lastError);
}

/**
 * Reads an InfluxDB 1.x partial-write answer: an HTTP 400 for a request whose points InfluxDB
 * stored, except for some it dropped. It drops points outside the retention policy, and points
 * whose field type conflicts with what the measurement already holds.
 *
 * The v1 client reports any 3xx or 4xx as a RequestError, with the response on `res` and the
 * body in the message: `A 400 Bad Request error occurred: {"error":"partial write: points
 * beyond retention policy dropped=101"}`. InfluxDB 1.12 words it as `partial write: points beyond
 * retention policy or outside permissible write window dropped=3 for database: x for retention
 * policy: y`.
 *
 * @param {Error} err - The error a v1 write failed with
 *
 * @returns {{dropped: (number|null), reason: string}|null} How many points InfluxDB dropped
 *   (null when it did not say) and why, in its own words; null when the error is not a
 *   partial write
 */
export function v1PartialWrite(err) {
    const status = err?.res?.statusCode ?? err?.statusCode;
    const message = typeof err?.message === 'string' ? err.message : '';
    if (status !== 400 && !message.startsWith('A 400 ')) {
        return null;
    }

    // The body is JSON with the reason in "error"; read it from there when it parses
    let text = message.replace(/^A 400 [^:]*: /, '');
    try {
        const body = JSON.parse(text);
        if (typeof body?.error === 'string') {
            text = body.error;
        }
    } catch {
        // Not JSON: keep the text as it is
    }

    const partial = /partial write/i.test(text);
    const outsideRetention = /dropped \d+ points? outside (?:the )?retention policy/i.test(text);
    if (!partial && !outsideRetention) {
        return null;
    }

    const count = /dropped=(\d+)/i.exec(text) ?? /dropped (\d+) points?/i.exec(text);
    // InfluxDB 1.12 goes on after the count: "dropped=3 for database: x for retention policy:
    // y". The count and what comes after it are not part of the reason.
    const countAt = text.search(/dropped=\d/i);
    const reason =
        (countAt === -1 ? text : text.slice(0, countAt))
            .replace(/^\s*partial write:?\s*/i, '')
            .trim()
            .slice(0, 300) || 'partial write';

    return { dropped: count ? Number(count[1]) : null, reason };
}

/**
 * The one log line for the partial writes of a v1 batch.
 *
 * @param {Array<{dropped: (number|null), reason: string}>} partialWrites - What InfluxDB said
 *   for each chunk it stored only in part
 * @param {number} total - Number of points in the batch
 *
 * @returns {string} The line, without its prefix
 */
export function partialWriteSummary(partialWrites, total) {
    const known = partialWrites.reduce((sum, partial) => sum + (partial.dropped ?? 0), 0);
    const allKnown = partialWrites.every((partial) => partial.dropped !== null);
    let dropped = 'some';
    if (known > 0) {
        dropped = allKnown ? `${known}` : `at least ${known}`;
    }
    const reasons = [...new Set(partialWrites.map((partial) => partial.reason))].join('; ');

    return `InfluxDB stored the write but dropped ${dropped} of ${total} point(s): ${reasons}`;
}

/**
 * Writes data to InfluxDB v1 in batches with progressive retry strategy.
 * If a batch fails, the points that failed are written again in smaller batches.
 * See writeInProgressiveBatches.
 *
 * A partial write (see v1PartialWrite) counts as written: InfluxDB has stored every point it is
 * going to, and writing the chunk again, in any batch size, gets the same answer for the same
 * points. It is logged once per call, at warn, and the call resolves, so a caller that resends
 * on failure does not resend those points for ever.
 *
 * @param {Array} datapoints - Array of datapoint objects to write
 * @param {string} context - Description of what's being written
 * @param {string} errorCategory - Not used. Failures are counted by the caller, which catches
 *   the error thrown.
 * @param {number} maxBatchSize - Maximum batch size from config
 * @param {object} [options] - Write options
 * @param {number} [options.maxRetries] - Retries per chunk (default: as writeToInfluxWithRetry)
 *
 * @returns {Promise<void>}
 */
export async function writeBatchToInfluxV1(
    datapoints,
    context,
    errorCategory,
    maxBatchSize,
    options = {}
) {
    if (!Array.isArray(datapoints) || datapoints.length === 0) {
        globals.logger.verbose(`INFLUXDB V1 BATCH: ${context} - No points to write`);
        return;
    }

    const partialWrites = [];

    /**
     * Writes one chunk, and counts a partial write as written.
     *
     * @param {Array} chunk - The points
     *
     * @returns {Promise<void>}
     */
    async function writeChunk(chunk) {
        try {
            await globals.influx.writePoints(chunk);
        } catch (err) {
            const partial = v1PartialWrite(err);
            if (!partial) {
                throw err;
            }
            partialWrites.push(partial);
        }
    }

    try {
        await writeInProgressiveBatches(datapoints, writeChunk, {
            version: 'v1',
            context,
            maxBatchSize,
            maxRetries: options.maxRetries,
        });
    } finally {
        // Also when other chunks failed outright: what InfluxDB dropped is said either way
        if (partialWrites.length > 0) {
            globals.logger.warn(
                `INFLUXDB V1 BATCH: ${context} - ${partialWriteSummary(partialWrites, datapoints.length)}`
            );
        }
    }
}

/**
 * Writes one or more InfluxDB v2 Points using a short-lived write API.
 *
 * Creates a write API that sends nothing on its own, writes the supplied points, and closes
 * the API, which sends them all in one request. If writing fails, `close()` is also attempted
 * in the error handler to release resources before re-throwing the original error; any error
 * from that cleanup close is suppressed.
 *
 * The v2 client sends its buffer by itself once it holds `batchSize` points (1000 by default),
 * reaches `maxBatchBytes`, or after `flushInterval`, and ignores the result of such a request:
 * a failure is only logged by the client. `close()` would then report success for a write that
 * failed. So the batch size is set above the number of points, the byte limit and the timer are
 * turned off, and the only request is the one `close()` sends and reports on. The client's own
 * retries are off too (`maxRetries: 0`); retrying is left to writeToInfluxWithRetry.
 *
 * @param {object} influxClient - InfluxDB v2 client instance (e.g. `globals.influx`)
 * @param {string} org - InfluxDB organisation name
 * @param {string} bucket - InfluxDB bucket name
 * @param {import('@influxdata/influxdb-client').Point|import('@influxdata/influxdb-client').Point[]} points - Point(s) to write
 *
 * @returns {Promise<void>}
 */
export async function writePointsToInfluxV2(influxClient, org, bucket, points) {
    const pointsArray = Array.isArray(points) ? points : [points];
    const writeApi = influxClient.getWriteApi(org, bucket, 'ns', {
        batchSize: pointsArray.length + 1,
        maxBatchBytes: Number.MAX_SAFE_INTEGER,
        flushInterval: 0,
        maxRetries: 0,
    });
    try {
        await writeApi.writePoints(pointsArray);
        await writeApi.close();
    } catch (err) {
        try {
            await writeApi.close();
        } catch {
            // Ignore close errors
        }
        throw err;
    }
}

/**
 * Writes data to InfluxDB v2 in batches with progressive retry strategy.
 * If a batch fails, the points that failed are written again in smaller batches.
 * See writeInProgressiveBatches.
 *
 * Each chunk is written with writePointsToInfluxV2, which turns off the v2 client's own
 * retries. Retrying is left to writeToInfluxWithRetry, so a write is not retried twice over.
 *
 * @param {Array} points - Array of Point objects to write
 * @param {string} org - InfluxDB organization
 * @param {string} bucketName - InfluxDB bucket name
 * @param {string} context - Description of what's being written
 * @param {string} errorCategory - Not used. Failures are counted by the caller, which catches
 *   the error thrown.
 * @param {number} maxBatchSize - Maximum batch size from config
 * @param {object} [options] - Write options
 * @param {number} [options.maxRetries] - Retries per chunk (default: as writeToInfluxWithRetry)
 *
 * @returns {Promise<void>}
 */
export async function writeBatchToInfluxV2(
    points,
    org,
    bucketName,
    context,
    errorCategory,
    maxBatchSize,
    options = {}
) {
    if (!Array.isArray(points) || points.length === 0) {
        return;
    }

    await writeInProgressiveBatches(
        points,
        (chunk) => writePointsToInfluxV2(globals.influx, org, bucketName, chunk),
        { version: 'v2', context, maxBatchSize, maxRetries: options.maxRetries }
    );
}

/**
 * Writes data to InfluxDB v3 in batches with progressive retry strategy.
 * Converts Point3 objects to line protocol and concatenates them.
 * If a batch fails, the points that failed are written again in smaller batches.
 * See writeInProgressiveBatches.
 *
 * @param {Array} points - Array of Point3 objects to write
 * @param {string} database - InfluxDB database name
 * @param {string} context - Description of what's being written
 * @param {string} errorCategory - Not used. Failures are counted by the caller, which catches
 *   the error thrown.
 * @param {number} maxBatchSize - Maximum batch size from config
 * @param {object} [options] - Write options
 * @param {number} [options.maxRetries] - Retries per chunk (default: as writeToInfluxWithRetry)
 *
 * @returns {Promise<void>}
 */
export async function writeBatchToInfluxV3(
    points,
    database,
    context,
    errorCategory,
    maxBatchSize,
    options = {}
) {
    if (!Array.isArray(points) || points.length === 0) {
        return;
    }

    await writeInProgressiveBatches(
        points,
        // Convert Point3 objects to line protocol and concatenate
        (chunk) => globals.influx.write(chunk.map((p) => p.toLineProtocol()).join('\n'), database),
        { version: 'v3', context, maxBatchSize, maxRetries: options.maxRetries }
    );
}

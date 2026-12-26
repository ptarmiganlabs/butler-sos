import { HttpError } from '@influxdata/influxdb-client';
import { OrgsAPI, BucketsAPI } from '@influxdata/influxdb-client-apis';

import globals from '../../../globals.js';
import {
    partialWriteSummary,
    v1PartialWrite,
    writeInProgressiveBatches,
    writePointsToInfluxV2,
} from '../../influxdb/shared/utils.js';

import { countDroppedEvents } from '../shared/dropped-events.js';
import { WaitingEvents } from '../shared/waiting-events.js';
import { getAuditInfluxClient } from './shared/client.js';
import { buildAuditInfluxPoint, buildAuditInfluxPointModel } from './shared/mapping.js';

/** The points that wait to be written. */
const waiting = new WaitingEvents('AUDIT INFLUX BUFFER', 'influxdbBufferFull');
let flushTimer = null;
let flushQueued = false;
let flushPending = false;

/**
 * How long one request to InfluxDB may take, in ms. The clients have shorter time limits of their
 * own, and the v1 client also tries again: 90 seconds in all. This one is for when theirs fail. The
 * v1 client never ends a write when the connection breaks in the middle of an answer, and as there
 * is one flush at a time, no other would come after it.
 */
const REQUEST_TIMEOUT_MS = 120_000;

/**
 * The flushes asked for and not yet ended. There is one at a time, unless the destination's config
 * changes while a flush is under way.
 *
 * @type {Set<Promise<void>>}
 */
const flushesRunning = new Set();
let configKey = null;
let ensuredBucketKey = null;

/**
 * Ensure the audit InfluxDB v2 bucket exists.
 * Mirrors the behavior used for metrics (create bucket on 404 and include description).
 *
 * @param {object} cfg Influx destination config.
 * @param {unknown} client Influx v2 client.
 * @returns {Promise<void>}
 */
async function ensureAuditInfluxBucketV2(cfg, client) {
    const key = getConfigKey(cfg);
    if (ensuredBucketKey === key) return;

    const org = cfg?.v2Config?.org;
    const bucketName = cfg?.v2Config?.bucket;
    const description = cfg?.v2Config?.description;
    const retentionDuration = cfg?.v2Config?.retentionDuration;

    if (!org || !bucketName || !retentionDuration) {
        throw new Error('Missing required audit InfluxDB v2 config (org/bucket/retentionDuration)');
    }

    let orgID;
    try {
        const orgsAPI = new OrgsAPI(client);
        const organizations = await orgsAPI.getOrgs({ org });

        if (!organizations || !organizations.orgs || !organizations.orgs.length) {
            throw new Error(`No organization named "${org}" found`);
        }

        orgID = organizations.orgs[0].id;
        globals.logger.verbose(
            `AUDIT INFLUX V2: Using organization "${org}" identified by "${orgID}"`
        );
    } catch (err) {
        throw new Error(`Failed to resolve audit InfluxDB v2 org: ${globals.getErrorMessage(err)}`);
    }

    try {
        const bucketsAPI = new BucketsAPI(client);
        try {
            const buckets = await bucketsAPI.getBuckets({ orgID, name: bucketName });
            if (buckets && buckets.buckets && buckets.buckets.length > 0) {
                const bucketID = buckets.buckets[0].id;
                globals.logger.verbose(
                    `AUDIT INFLUX V2: Bucket named "${bucketName}" already exists, bucket ID="${bucketID}"`
                );
                ensuredBucketKey = key;
                return;
            }
        } catch (e) {
            if (e instanceof HttpError && e.statusCode === 404) {
                globals.logger.info(
                    `AUDIT INFLUX V2: Bucket named "${bucketName}" not found, creating it...`
                );

                await bucketsAPI.postBuckets({
                    body: {
                        orgID,
                        name: bucketName,
                        description,
                        rp: retentionDuration,
                    },
                });

                ensuredBucketKey = key;
                return;
            }
            throw e;
        }

        // If we get here, getBuckets didn't error but also didn't return a bucket.
        // Treat as non-existent and try to create.
        globals.logger.info(
            `AUDIT INFLUX V2: Bucket named "${bucketName}" not found, creating it...`
        );
        await bucketsAPI.postBuckets({
            body: {
                orgID,
                name: bucketName,
                description,
                rp: retentionDuration,
            },
        });

        ensuredBucketKey = key;
    } catch (err) {
        throw new Error(
            `Failed to ensure audit InfluxDB v2 bucket: ${globals.getErrorMessage(err)}`
        );
    }
}

/**
 * Returns true if audit destinations are enabled.
 *
 * @returns {boolean} True when audit destinations are enabled.
 */
function getAuditDestinationEnabled() {
    return (
        globals.config.has('Butler-SOS.auditEvents.destination.enable') &&
        globals.config.get('Butler-SOS.auditEvents.destination.enable') === true
    );
}

/**
 * Returns the audit-specific Influx destination config subtree.
 *
 * @returns {object} Config subtree.
 */
function getAuditInfluxConfig() {
    return globals.config.get('Butler-SOS.auditEvents.destination.influxdb.metadata');
}

/**
 * Create a cache key for buffering state, so we can reset safely when config changes.
 *
 * @param {object} cfg Influx destination config.
 * @returns {string} Deterministic key.
 */
function getConfigKey(cfg) {
    return JSON.stringify({
        host: cfg?.host,
        port: cfg?.port,
        version: cfg?.version,
        maxBatchSize: cfg?.maxBatchSize,
        writeFrequency: cfg?.writeFrequency,
        measurementName: cfg?.measurementName,
        staticTags: cfg?.staticTags,
        v1: cfg?.v1Config,
        v2: cfg?.v2Config,
        v3: cfg?.v3Config,
    });
}

/**
 * Stop the interval-based flush timer.
 *
 * @returns {void}
 */
function stopFlushTimer() {
    if (flushTimer) {
        clearInterval(flushTimer);
        flushTimer = null;
    }
}

/**
 * Ensure the interval-based flush timer exists when buffering is enabled.
 *
 * @param {object} cfg Influx destination config.
 * @returns {void}
 */
function ensureFlushTimer(cfg) {
    const writeFrequency = cfg?.writeFrequency ?? 0;

    if (!getAuditDestinationEnabled() || writeFrequency <= 0) {
        stopFlushTimer();
        return;
    }

    if (flushTimer) return;

    flushTimer = setInterval(() => {
        requestFlush('interval');
    }, writeFrequency);
}

/**
 * Enqueue a buffer flush. There is one at a time: when one is asked for while another is queued or
 * under way, it is queued when that one has ended.
 *
 * If the audit events queue manager exists, the flush is queued to preserve existing
 * backpressure semantics.
 *
 * @param {string} _reason Flush trigger reason (for future logging).
 * @returns {void}
 */
function requestFlush(_reason) {
    if (flushQueued) {
        flushPending = true;
        return;
    }
    flushQueued = true;

    const queueManager = globals.auditEventsQueueManager;

    // Ends when the flush has run, or will not run because it could not be queued. Stopping
    // waits for it, so that no flush is left to write through a client that has been closed.
    const { promise: thisFlush, resolve } = Promise.withResolvers();
    flushesRunning.add(thisFlush);

    /**
     * Ends this flush, so that another can be asked for.
     *
     * @returns {void}
     */
    const flushEnded = () => {
        flushQueued = false;
        flushesRunning.delete(thisFlush);
        resolve();
    };

    /**
     * Flush runner invoked from a queue job.
     *
     * @returns {Promise<void>} Resolves when flush attempt finishes.
     */
    const run = async () => {
        flushPending = false;
        try {
            await flushNow();
        } finally {
            flushEnded();
            // Through the queue again, to let what waits there go first
            if (flushPending && waiting.length > 0) requestFlush('pending');
        }
    };

    // Keep backpressure semantics when queue manager exists.
    if (queueManager?.addToQueue) {
        queueManager
            .addToQueue(run)
            .then((queued) => {
                // A full queue drops the flush: it will not run.
                if (queued === false) flushEnded();
            })
            .catch((err) => {
                flushEnded();
                globals.logger.error(
                    `AUDIT INFLUX BUFFER: Failed to enqueue flush: ${globals.getErrorMessage(err)}`
                );
            });
        return;
    }

    // Fallback: flush directly when queue manager isn't available.
    void run();
}

/**
 * Reads the HTTP status that InfluxDB answered a write with. The v1 client keeps it on the
 * response, the v2 and v3 clients on the error.
 *
 * @param {Error} err - The error a write failed with.
 * @returns {number|undefined} The status, or undefined when there was no answer.
 */
function httpStatus(err) {
    return err?.statusCode ?? err?.res?.statusCode;
}

/**
 * Checks whether InfluxDB refused what it was sent: it was reached and let Butler SOS in, but
 * will not take the data. Sending the same data again gets the same answer.
 *
 * @param {Error} err - The error a write failed with.
 * @returns {boolean} True when InfluxDB refused the data.
 */
function isRefusedWrite(err) {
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
function isLimitReached(partial) {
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
function isRefusedForAll(err) {
    return [401, 404].includes(httpStatus(err)) || isLimitReached(v1PartialWrite(err));
}

/**
 * Fails when a request to InfluxDB takes longer than it may.
 *
 * @template T
 * @param {Promise<T>} request The request.
 * @returns {Promise<T>} What the request gives.
 */
async function withTimeLimit(request) {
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

/**
 * Reads how many points InfluxDB v1 dropped from a write that it otherwise stored.
 *
 * InfluxDB gives the number last, after it has quoted a point that it could not read. The quoted
 * audit event can have text that looks like such a number, so an earlier one does not count.
 *
 * @param {Error} err The error that the write failed with.
 * @param {{ dropped: number|null }} partial What v1PartialWrite() read from the error.
 * @param {number} sent How many points the write had. InfluxDB cannot have dropped more.
 * @returns {number|null} The number, or null when InfluxDB did not give one.
 */
function droppedByInfluxV1(err, partial, sent) {
    const last = [...err.message.matchAll(/dropped=(\d+)/gi)].at(-1);
    const dropped = last ? Number(last[1]) : partial.dropped;
    return dropped === null ? null : Math.min(dropped, sent);
}

/**
 * Creates the function that sends points to the audit InfluxDB in one request.
 *
 * @param {object} cfg Influx destination config.
 * @param {Array<{ dropped: number|null, reason: string }>} partialWrites Is given what InfluxDB v1
 *   dropped from the writes it otherwise stored.
 * @returns {Promise<(chunk: Array) => Promise<void>>} Sends the points it is given. Fails when
 *   InfluxDB did not store them, and might store them later.
 */
async function createSender(cfg, partialWrites) {
    const { client, org, bucket, database } = getAuditInfluxClient() ?? {};
    if (!client) throw new Error('No client for the audit InfluxDB');

    if (cfg.version === 1) {
        return async (chunk) => {
            try {
                await client.writePoints(chunk);
            } catch (err) {
                // Apart from a limit, a partial write has stored all that InfluxDB will ever
                // store of these points
                const partial = v1PartialWrite(err);
                if (!partial || isLimitReached(partial)) throw err;
                partialWrites.push({
                    ...partial,
                    dropped: droppedByInfluxV1(err, partial, chunk.length),
                });
            }
        };
    }

    if (cfg.version === 2) {
        await ensureAuditInfluxBucketV2(cfg, client);
        return (chunk) => writePointsToInfluxV2(client, org, bucket, chunk);
    }

    if (cfg.version === 3) {
        return (chunk) => client.write(chunk.map((p) => p.toLineProtocol()).join('\n'), database);
    }

    throw new Error(`Unsupported InfluxDB version v${cfg.version}`);
}

/**
 * Write buffered points according to the configured InfluxDB version.
 *
 * @param {Array} points Points to write.
 * @param {object} cfg Influx destination config.
 * @param {object} outcome Is filled in as InfluxDB answers, so that it is right also when this fails.
 * @param {Set<object>} outcome.written Points that InfluxDB has taken.
 * @param {Map<object, Error>} outcome.refused Points that InfluxDB refused when each was sent on its
 *   own, with the error it gave.
 * @returns {Promise<void>}
 * @throws {Error} When some of the points were not written.
 */
async function writeBufferedPoints(points, cfg, { written, refused }) {
    const partialWrites = [];
    const send = await withTimeLimit(createSender(cfg, partialWrites));

    // Ends the flush at once. The batch writer would go on to smaller batches, which cannot help
    // when InfluxDB refuses everything.
    let endFlush;
    const ended = new Promise((_resolve, reject) => {
        endFlush = reject;
    });

    /**
     * Sends one chunk, and notes what became of its points. Is called again for each retry.
     *
     * @param {Array} chunk The points.
     * @returns {Promise<void>}
     */
    const writeChunk = async (chunk) => {
        try {
            await withTimeLimit(send(chunk));
        } catch (err) {
            if (isRefusedForAll(err)) {
                endFlush(err);
                // Never settles, so the batch writer neither sends nor logs anything more
                return new Promise(() => {});
            }
            if (!isRefusedWrite(err)) throw err;

            if (chunk.length === 1) refused.set(chunk[0], err);
            // InfluxDB's answer can quote the event, and the batch writer looks for network
            // errors in the message: text in an event must not be taken for one
            throw new Error(`InfluxDB refused the data (HTTP ${httpStatus(err)})`, { cause: err });
        }
        for (const point of chunk) written.add(point);
        return undefined;
    };

    let failure;
    try {
        await Promise.race([
            ended,
            writeInProgressiveBatches(points, writeChunk, {
                version: `v${cfg.version}`,
                context: 'Audit events',
                maxBatchSize: cfg.maxBatchSize ?? 1000,
            }),
        ]);
    } catch (err) {
        failure = err;
    }

    // Also when other chunks failed outright: what InfluxDB dropped is said either way
    if (partialWrites.length > 0) {
        globals.logger.warn(
            `AUDIT INFLUX BUFFER: ${partialWriteSummary(partialWrites, points.length)}`
        );
        // InfluxDB says "dropped=0", or no number, when it cannot read a point: at least one
        for (const { dropped } of partialWrites) {
            countDroppedEvents('influxdbRefused', dropped || 1);
        }
    }

    if (failure) throw failure;
}

/**
 * Enqueue an audit event for buffered writing to InfluxDB.
 *
 * Hybrid behavior:
 * - Buffer points in memory.
 * - Flush at `writeFrequency`.
 * - Flush immediately when buffer reaches `maxBatchSize`, or takes half of `maxBufferSizeMB`.
 * - Drop the oldest points when the buffer takes more memory than `maxBufferSizeMB`.
 *
 * @param {unknown} envelope Audit event envelope
 * @param {object} extras Optional handler-produced metadata
 */
export function bufferAuditInfluxEvent(envelope, extras = {}) {
    if (!getAuditDestinationEnabled()) {
        waiting.clear();
        stopFlushTimer();
        return;
    }

    const cfg = getAuditInfluxConfig();
    if (!cfg) return;

    const key = getConfigKey(cfg);
    if (configKey && configKey !== key) {
        // The points were built for the old config. The stop before a config reload tries to write
        // them, so those still here could not be written.
        const lost = waiting.length;
        if (lost > 0) {
            globals.logger.warn(
                `AUDIT INFLUX BUFFER: Destination config changed; dropped ${lost} audit event(s) that were waiting to be written with the old config. They are lost.`
            );
            countDroppedEvents('influxdbConfigChanged', lost);
        }
        waiting.clear();
        stopFlushTimer();
        flushQueued = false;
    }
    configKey = key;

    ensureFlushTimer(cfg);

    const model = buildAuditInfluxPointModel(envelope, extras);
    if (!model) return;

    // InfluxDB stores no point without a field, whatever its version. The v2 and v3 clients leave
    // such a point out of what they send without a word.
    if (Object.keys(model.fields).length === 0) {
        globals.logger.warn(
            `AUDIT INFLUX BUFFER: Audit event ${model.tags.eventId ?? '(no ID)'} has no values that InfluxDB can store, and is not written to InfluxDB`
        );
        countDroppedEvents('influxdbRefused', 1);
        return;
    }

    const point = buildAuditInfluxPoint(model, cfg.version);
    if (!point) {
        globals.logger.warn(`AUDIT INFLUX BUFFER: Unsupported InfluxDB version v${cfg.version}`);
        return;
    }

    waiting.add(point, cfg.maxBufferSizeMB);

    const maxBatchSize = cfg.maxBatchSize ?? 1000;
    const writeFrequency = cfg.writeFrequency ?? 0;

    // Hybrid: size-triggered flush.
    if (waiting.length >= maxBatchSize || waiting.isHalfFull) {
        requestFlush('maxBatchSize');
        return;
    }

    // If buffering is disabled, flush immediately per event.
    if (writeFrequency <= 0) {
        requestFlush('immediate');
    }
}

/**
 * Internal state reset for testing.
 *
 * @returns {void}
 */
export function _resetState() {
    waiting.clear();
    stopFlushTimer();
    flushQueued = false;
    flushPending = false;
    flushesRunning.clear();
    configKey = null;
    ensuredBucketKey = null;
}

/**
 * Flush buffered audit points to InfluxDB now.
 *
 * Points that were not written are put back, to be written by a later flush. The exception is a
 * point that InfluxDB refuses on its own while it takes others: it would be refused every time,
 * so it is dropped. When InfluxDB takes no point at all, the reason may lie with InfluxDB or its
 * settings rather than with the points, so then all of them are kept.
 *
 * @returns {Promise<void>} Resolves when the flush has ended, also when it failed.
 */
export async function flushNow() {
    if (!getAuditDestinationEnabled()) return;

    const cfg = getAuditInfluxConfig();
    if (!cfg) return;

    if (waiting.length === 0) return;

    const points = waiting.take();

    const written = new Set();
    const refused = new Map();

    try {
        await writeBufferedPoints(points, cfg, { written, refused });
        waiting.logDropped();
        globals.logger.verbose(
            `AUDIT INFLUX BUFFER: Flushed ${points.length} point(s) to InfluxDB`
        );
    } catch (err) {
        const dropped = written.size > 0 ? refused : new Map();
        const kept = points.filter((point) => !written.has(point) && !dropped.has(point));
        waiting.putBack(kept);

        // Cut short, as InfluxDB can quote the whole event
        const answer = [...refused.values()].at(-1)?.message.slice(0, 300);
        if (dropped.size > 0) {
            globals.logger.warn(
                `AUDIT INFLUX BUFFER: InfluxDB refused ${dropped.size} of ${points.length} point(s), and would refuse them every time. They are dropped, and are not in InfluxDB. InfluxDB's answer: ${answer}`
            );
            countDroppedEvents('influxdbRefused', dropped.size);
        }
        if (kept.length > 0) {
            const reason =
                refused.size === points.length
                    ? `InfluxDB refused all of them. Its answer: ${answer}`
                    : globals.getErrorMessage(err);
            globals.logger.error(
                `AUDIT INFLUX BUFFER: Flush failed; will retry ${kept.length} of ${points.length} point(s) later: ${reason}`
            );
        }

        await globals.errorTracker.incrementError(
            `INFLUXDB_V${cfg.version}_WRITE`,
            'audit-events',
            { module: 'AUDIT_EVENTS' },
            err
        );
    }
}

/**
 * Stops the flush timer and writes the buffered audit points to InfluxDB. Used when Butler SOS
 * stops: without it, the events buffered since the last flush would be lost.
 *
 * A flush that was asked for before, by the timer or by a full batch, is waited for first, so
 * that it has ended before the InfluxDB client is closed.
 *
 * @returns {Promise<void>} Resolves when the buffer has been written.
 * @throws {Error} When buffered points could not be written, so that the stop exits with 1.
 */
export async function stopAuditInfluxBuffer() {
    stopFlushTimer();

    // Before the wait, as Butler SOS does not wait for long
    waiting.logDropped();

    // Wait for every flush under way, and for any that a full batch asks for meanwhile.
    let running = [...flushesRunning];
    while (running.length > 0) {
        await Promise.all(running);
        waiting.logDropped();
        running = [...flushesRunning];
    }

    if (waiting.length > 0) {
        globals.logger.info(
            `AUDIT INFLUX BUFFER: Writing ${waiting.length} buffered point(s) before stopping`
        );
        await flushNow();
    }

    waiting.logDropped();

    if (waiting.length > 0) {
        const lost = waiting.length;
        globals.logger.error(
            `AUDIT INFLUX BUFFER: ${lost} buffered point(s) could not be written before stopping, and are lost`
        );
        throw new Error(`audit InfluxDB: ${lost} buffered point(s) lost`);
    }
}

import { Semaphore } from 'async-mutex';
import globals from '../../../globals.js';
import { getConfigArray } from '../../util/config-utils.js';
import {
    chunkArray,
    isInfluxDbEnabled,
    partialWriteSummary,
    stampPointsOnce,
    transientHttpStatus,
    v1PartialWrite,
    writeInProgressiveBatches,
    writePointsToInfluxV2,
    writeToInfluxWithRetry,
} from './utils.js';
import { httpStatus, isRefusedForAll, isRefusedWrite, withTimeLimit } from './write-answers.js';

/**
 * Keeps counts until InfluxDB has stored them, so that none is lost and none is stored twice.
 *
 * Counters are read and set to zero in one step, and made into points once. Those same points are sent
 * until InfluxDB has them, while the counters go on counting for the next ones. Nothing is ever added
 * back to a counter: after a write that failed, it is not known what InfluxDB stored. Sending a point
 * again is safe either way, as InfluxDB replaces a point that has the same measurement, tags and
 * timestamp.
 *
 * However long InfluxDB is away, there is at most one set of points and one set of counters.
 *
 * @typedef {object} Kind What to store
 * @property {string} logPrefix - Prefix for log messages
 * @property {'v1'|'v2'|'v3'} version - The InfluxDB version
 * @property {string} context - What is written, for the batch writer's log messages
 * @property {string} module - Where a failed write is from, for the error tracker
 * @property {string} [errorCategory] - The category to count a failed write in
 * @property {string} measurementSetting - The setting with the name of the measurement
 * @property {string} tagsSetting - The setting with the tags that all points get
 * @property {(values: object, measurementName: string, staticTags: Array<{name: string, value: string}>) => object} makePoint -
 *     Makes a point of some values
 * @property {(values: object) => void} [letGo] - Is told of values that are not known to be stored, and
 *     that will not be sent again
 *
 * @typedef {object} Source Where the points come from, and where they go
 * @property {() => Promise<object[]>} take - Reads the counters and sets them to zero, in one step. Gives
 *     the values for each point. The number of events in it, if that is known, is in `counter`.
 * @property {string} measurementName - The name of the measurement
 * @property {Array<{name: string, value: string}>} staticTags - The tags that all points get
 * @property {(points: object[]) => Promise<void>} send - Sends points to InfluxDB in one request
 * @property {number} maxBatchSize - How many points there can be in a request
 *
 * @typedef {object} Held What a point that waits stands for
 * @property {number} [events] - How many events
 * @property {() => void} [letGo] - Is called when the point is given up
 */

/**
 * How many points InfluxDB may refuse one by one, without storing any, before the rest are left for the next
 * write. It may well refuse them all, and there can be thousands. There is no such limit when Butler SOS
 * stops, as there is no next write.
 */
const MAX_REFUSED_ALONE = 10;

/** How many points that InfluxDB refuses, but might take later, there can be when new ones are added. */
const MAX_SUSPECTS = 100;

/**
 * How many requests there can be at once when Butler SOS stops. Enough to send all the counters that there
 * can be (see udp-event.js) without waiting, or to find a few points that InfluxDB refuses among 1,000.
 */
const REQUESTS_AT_STOP = 50;

/** InfluxDB answered that it does not take the data. Its answer is the cause. */
class RefusedError extends Error {}

/** The points of one set of counters that InfluxDB is not known to have. */
class Kept {
    /** @type {Map<object, Held>} The points, and what each stands for. */
    points = new Map();

    /** Whether a write is under way. */
    isWriting = false;

    /** Whether InfluxDB refused every one of the points, for a reason that may lie in them. */
    areSuspects = false;

    /** Whether it has been logged that points wait. */
    isWaitLogged = false;

    /** Whether Butler SOS stops, so that the next write is the last one. */
    isStopping = false;

    /** What was lost at the stop, for people to read. */
    lost = '';

    /** Ends when the counters are not being taken. */
    taken = Promise.resolve();

    /** @type {(() => void)|undefined} Ends the write under way, without waiting for InfluxDB. */
    endWrite;
}

/** @type {WeakMap<object, Kept>} What is kept, by the object that has the counters. */
const keptByOwner = new WeakMap();

/**
 * Finds what is kept for some counters. It goes when they go, so a config reload starts afresh.
 *
 * @param {object} owner - The object that has the counters
 * @returns {Kept} What is kept
 */
function keptFor(owner) {
    if (!keptByOwner.has(owner)) keptByOwner.set(owner, new Kept());
    return keptByOwner.get(owner);
}

/**
 * Says how many points there are, and how many events they stand for if that is known.
 *
 * @param {Held[]} held - What the points stand for
 * @returns {string} The text
 */
function describe(held) {
    const events = held.reduce((sum, { events: count = 0 }) => sum + count, 0);
    const forEvents = events > 0 ? ` for ${events} event(s)` : '';
    return `${held.length} point(s)${forEvents}`;
}

/**
 * Creates the function that sends points to InfluxDB in one request.
 *
 * @param {'v1'|'v2'|'v3'} version - The InfluxDB version
 * @returns {(points: object[]) => Promise<void>} Sends the points it is given
 */
function createSender(version) {
    if (version === 'v1') return (points) => globals.influx.writePoints(points);

    if (version === 'v2') {
        const org = globals.config.get('Butler-SOS.influxdbConfig.v2Config.org');
        const bucket = globals.config.get('Butler-SOS.influxdbConfig.v2Config.bucket');
        return (points) => writePointsToInfluxV2(globals.influx, org, bucket, points);
    }

    const database = globals.config.get('Butler-SOS.influxdbConfig.v3Config.database');
    return (points) =>
        globals.influx.write(points.map((p) => p.toLineProtocol()).join('\n'), database);
}

/**
 * Takes the counters, and makes points that wait to be sent.
 *
 * @param {Kept} kept - What is kept for the counters
 * @param {Kind & Source} kind - What to store
 * @returns {Promise<void>} Resolves when the points wait with the others
 */
function takeCounters(kept, kind) {
    const { logPrefix, version, take, makePoint, measurementName, staticTags, letGo } = kind;
    const taking = kept.taken.then(async () => {
        const counted = await take();
        // A text of 10,000 counters is not made for nothing
        if (globals.logger.isLevelEnabled?.('debug')) {
            globals.logger.debug(`${logPrefix}: To store: ${JSON.stringify(counted, null, 2)}`);
        }

        const notMade = [];
        let error;
        for (const values of counted) {
            const held = { events: values.counter, letGo: letGo && (() => letGo(values)) };
            try {
                const point = makePoint(values, measurementName, staticTags);
                // Now, and not when it is sent, as that can be much later
                stampPointsOnce([point], version);
                kept.points.set(point, held);
            } catch (err) {
                notMade.push(held);
                error = err;
            }
        }

        if (notMade.length > 0) {
            globals.logger.warn(
                `${logPrefix}: ${describe(notMade)} cannot be made, and are not stored in InfluxDB: ${globals.getErrorMessage(error)}`
            );
            for (const held of notMade) held.letGo?.();
        }
    });

    // The last write waits for this one, also when it fails
    kept.taken = taking.catch(() => {});
    return taking;
}

/**
 * Sends points in batches side by side, and those that InfluxDB refuses again in smaller ones. InfluxDB 3
 * answers a write about once a second, so one after another would take too long when Butler SOS stops.
 *
 * @param {object[]} points - The points
 * @param {number} maxBatchSize - How many points there can be in a batch
 * @param {(batch: object[]) => Promise<void>} sendBatch - Sends one batch
 * @returns {Promise<void>} Resolves when all have been stored
 * @throws {Error} The first error, when not all could be stored
 */
async function sendSideBySide(points, maxBatchSize, sendBatch) {
    const slots = new Semaphore(REQUESTS_AT_STOP);
    const errors = [];
    let isReachable = true;

    /**
     * Sends some of the points.
     *
     * @param {object[]} some - The points
     * @param {number} batchSize - How many there can be in a batch
     * @returns {Promise<void>} Resolves when they have been sent, also when that failed
     */
    const sendSome = async (some, batchSize) => {
        const sending = chunkArray(some, batchSize).map(async (batch) => {
            try {
                await slots.runExclusive(async () => {
                    if (!isReachable) return;
                    try {
                        await sendBatch(batch);
                    } catch (err) {
                        // Without an answer from InfluxDB, the batches after this one would fail too
                        if (!(err instanceof RefusedError)) isReachable = false;
                        throw err;
                    }
                });
            } catch (err) {
                if (err instanceof RefusedError && batch.length > 1) {
                    return sendSome(batch, Math.ceil(batch.length / 10));
                }
                errors.push(err);
            }
            return undefined;
        });
        await Promise.all(sending);
    };
    await sendSome(points, maxBatchSize);

    if (errors.length > 0) throw errors[0];
}

/**
 * Sends the points that wait. Those that InfluxDB takes no longer wait, also when others fail.
 *
 * @param {Kept} kept - What is kept
 * @param {Kind & Source} kind - What to store
 * @returns {Promise<{error?: Error, stored: number, refused: Map<object, Error>, isSearchEnded: boolean, partialWrites: object[]}>}
 *     The error when not all were stored; how many were; those that InfluxDB refused when each was sent
 *     alone, with its answer; whether it refused so many that the rest were not tried; and what InfluxDB 1
 *     left out of the writes it stored
 */
async function sendPoints(kept, { version, context, maxBatchSize, send }) {
    const outcome = { stored: 0, refused: new Map(), isSearchEnded: false, partialWrites: [] };

    // Ends the write at once. The batch writer would go on to try smaller batches, which can't help when
    // InfluxDB takes nothing.
    let isEnded = false;
    const { promise: ended, reject } = Promise.withResolvers();

    /**
     * Ends the write.
     *
     * @param {Error} err - Why
     * @returns {void}
     */
    const end = (err) => {
        isEnded = true;
        reject(err);
    };
    kept.endWrite = end.bind(null, new Error('Butler SOS is stopping'));

    /**
     * Notes what a request that failed says of its points, and ends the write if the others would fail too.
     *
     * @param {object[]} batch - The points in the request
     * @param {Error} err - Why it failed
     * @returns {void} Returns only when the write has ended
     * @throws {Error} When it goes on: the error for the batch writer, which tries again or in smaller batches
     */
    const noteFailure = (batch, err) => {
        if (isRefusedForAll(err)) end(err);
        if (isEnded) return;

        const status = httpStatus(err);
        // No answer, or one that says to come back later
        if (status === undefined || transientHttpStatus(err)) throw err;

        if (batch.length === 1) outcome.refused.set(batch[0], err);
        // Not at a stop: InfluxDB 3 refuses at once, but needs a second to confirm the batches that are sent
        // at the same time
        if (!kept.isStopping && outcome.stored === 0 && outcome.refused.size >= MAX_REFUSED_ALONE) {
            outcome.isSearchEnded = true;
            end(err);
            return;
        }
        // InfluxDB's answer can quote a point, and the batch writer looks for network errors in the message:
        // text from an event must not be taken for one
        throw new RefusedError(`InfluxDB refused the data (HTTP ${status})`, { cause: err });
    };

    /**
     * Sends one batch, and notes what becomes of its points. Is called again for each retry.
     *
     * @param {object[]} batch - The points
     * @returns {Promise<void>} Never settles once the write has ended, so that the batch writer neither
     *     sends nor logs anything more
     */
    const sendBatch = async (batch) => {
        if (isEnded) return new Promise(() => {});
        try {
            await withTimeLimit(send(batch));
        } catch (err) {
            const partialWrite = version === 'v1' ? v1PartialWrite(err) : null;
            if (!partialWrite) {
                noteFailure(batch, err);
                return new Promise(() => {});
            }
            // InfluxDB has stored all that it will ever store of these points
            outcome.partialWrites.push(partialWrite);
        }
        outcome.stored += batch.length;
        for (const point of batch) kept.points.delete(point);
        return undefined;
    };

    const points = [...kept.points.keys()];
    // The new ones before those that were refused, as the search ends after some that are refused
    if (kept.areSuspects) points.reverse();
    const sending = kept.isStopping
        ? sendSideBySide(points, maxBatchSize, (batch) =>
              // One retry, so that it is known within the time there is whether InfluxDB can be reached
              writeToInfluxWithRetry(
                  () => sendBatch(batch),
                  `${context} (${batch.length} point(s))`,
                  version,
                  '',
                  {},
                  { maxRetries: 1, skipErrorTracking: true }
              )
          )
        : writeInProgressiveBatches(points, sendBatch, { version, context, maxBatchSize });

    try {
        await Promise.race([ended, sending]);
    } catch (err) {
        outcome.error = err;
    } finally {
        isEnded = true;
    }
    return outcome;
}

/**
 * Gives up points that InfluxDB would refuse every time, so that they don't hold up the others.
 *
 * Those are the ones it refused when each was sent alone, and it either called the data wrong or took
 * other points in the same write. When it took none, and says that it is not allowed (HTTP 403) or has an
 * error of its own (HTTP 5xx), the reason may well lie elsewhere: then they are kept.
 *
 * @param {Kept} kept - What is kept
 * @param {string} logPrefix - Prefix for log messages
 * @param {object} outcome - What came of sending them, from sendPoints()
 * @returns {void}
 */
function giveUpRefused(kept, logPrefix, outcome) {
    const { stored, refused } = outcome;
    const givenUp = [...refused.keys()].filter(
        (point) => stored > 0 || isRefusedWrite(refused.get(point))
    );
    if (givenUp.length === 0) return;

    const held = givenUp.map((point) => kept.points.get(point)).filter(Boolean);
    for (const point of givenUp) kept.points.delete(point);

    // Cut short, as InfluxDB can quote the whole point
    const answer = [...refused.values()].at(-1).message.slice(0, 300);
    globals.logger.warn(
        `${logPrefix}: InfluxDB refused ${describe(held)}, and would refuse them every time. They are not sent again, and are not in InfluxDB. InfluxDB's answer: ${answer}`
    );
    for (const { letGo } of held) letGo?.();
}

/**
 * Sends the points that wait, and tells of what goes wrong.
 *
 * @param {Kept} kept - What is kept
 * @param {Kind & Source} kind - What to store
 * @param {boolean} [isLast] - Whether this is the last write before Butler SOS stops
 * @returns {Promise<void>} Resolves when they have been sent, also when that failed
 */
async function storePoints(kept, kind, isLast = false) {
    const { logPrefix, version, module, errorCategory = '' } = kind;
    const sent = kept.points.size;
    if (sent === 0) {
        globals.logger.verbose(`${logPrefix}: Nothing to store in InfluxDB`);
        return;
    }

    const outcome = await sendPoints(kept, kind);
    // The last write has taken over, and tells of these points too
    if (kept.isStopping && !isLast) return;

    const { error, stored, refused, isSearchEnded, partialWrites } = outcome;
    if (partialWrites.length > 0) {
        globals.logger.warn(`${logPrefix}: ${partialWriteSummary(partialWrites, sent)}`);
    }
    if (refused.size > 0) giveUpRefused(kept, logPrefix, outcome);
    kept.areSuspects =
        kept.points.size > 0 &&
        (isSearchEnded || [...kept.points.keys()].every((point) => refused.has(point)));

    if (error) {
        await globals.errorTracker.incrementError(
            `INFLUXDB_${version.toUpperCase()}_WRITE`,
            errorCategory,
            { module },
            error
        );
    }

    if (kept.points.size > 0) {
        globals.logger.error(`${logPrefix}: Error saving data: ${globals.getErrorMessage(error)}`);
        if (!kept.isWaitLogged && !isLast) {
            kept.isWaitLogged = true;
            globals.logger.warn(
                `${logPrefix}: ${describe([...kept.points.values()])} are kept in memory, and sent again until InfluxDB has stored them. What comes in meanwhile is counted, and stored after them.`
            );
        }
        return;
    }

    globals.logger.verbose(`${logPrefix}: Stored ${stored} of ${sent} point(s) in InfluxDB`);
    if (kept.isWaitLogged && stored > 0) {
        globals.logger.info(
            `${logPrefix}: InfluxDB has now stored the points that were kept in memory`
        );
    }
    kept.isWaitLogged = false;
}

/**
 * Stores what is waiting from before, and then what has been counted since.
 *
 * @param {Kept} kept - What is kept
 * @param {Kind & Source} kind - What to store
 * @returns {Promise<void>} Resolves when it has been sent, also when that failed
 */
async function storeNext(kept, kind) {
    // Points that InfluxDB refused, and nothing else, are sent with the new ones: if it takes those, then
    // the reason lies in the points themselves
    const areSentWithNew = kept.areSuspects && kept.points.size < MAX_SUSPECTS;
    if (kept.points.size > 0 && !areSentWithNew) {
        await storePoints(kept, kind);
        if (kept.points.size > 0) return;
    }

    if (kept.isStopping) return;
    await takeCounters(kept, kind);
    if (kept.isStopping) return;
    await storePoints(kept, kind);
}

/**
 * Stores all that is not known to be stored, before Butler SOS stops. That includes the points of a write
 * under way: it may never get an answer.
 *
 * @param {Kept} kept - What is kept
 * @param {Kind & Source} kind - What to store
 * @returns {Promise<void>} Resolves when it has been sent, also when that failed
 */
async function storeLast(kept, kind) {
    const { logPrefix } = kind;
    // Said before they are sent, as Butler SOS does not wait for long
    if (kept.points.size > 0) {
        globals.logger.info(
            `${logPrefix}: InfluxDB has not confirmed ${describe([...kept.points.values()])}. Sending them again, with the last ones, before stopping`
        );
    }

    await takeCounters(kept, kind);
    await storePoints(kept, kind, true);
    if (kept.points.size === 0) return;

    const held = [...kept.points.values()];
    kept.points.clear();
    kept.lost = describe(held);
    globals.logger.error(
        `${logPrefix}: ${kept.lost} could not be stored before stopping, and are lost`
    );
    for (const { letGo } of held) letGo?.();
}

/**
 * Stores counts in InfluxDB, and sets the counters to zero. Counts that cannot be stored are kept, and
 * stored by a later call.
 *
 * Does nothing while an earlier call is at it: the counters go on counting for the next one.
 *
 * @param {object} owner - The object that has the counters. There is one kind of counts for each.
 * @param {() => Promise<object[]>} take - Reads the counters and sets them to zero. See Source.
 * @param {Kind} kind - What to store
 * @returns {Promise<void>} Resolves when this has ended, also when it failed. What went wrong is in the
 *     log and in the error tracker.
 */
export async function storeCounts(owner, take, kind) {
    if (!isInfluxDbEnabled()) return;

    const kept = keptFor(owner);
    if (kept.isWriting && !kept.isStopping) {
        globals.logger.verbose(
            `${kind.logPrefix}: The write before this one is still under way. The counts are stored after it.`
        );
        return;
    }

    kept.isWriting = true;
    try {
        // Before anything is taken, so that a setting that cannot be read costs no counts
        const what = {
            ...kind,
            take,
            measurementName: globals.config.get(kind.measurementSetting),
            staticTags: getConfigArray(globals.config, kind.tagsSetting),
            send: createSender(kind.version),
            maxBatchSize: globals.config.get('Butler-SOS.influxdbConfig.maxBatchSize') ?? 1000,
        };
        await (kept.isStopping ? storeLast(kept, what) : storeNext(kept, what));
    } catch (err) {
        if (kept.isStopping) kept.lost ||= 'the last counts';
        await globals.errorTracker.incrementError(
            `INFLUXDB_${kind.version.toUpperCase()}_WRITE`,
            kind.errorCategory ?? '',
            { module: kind.module },
            err
        );
        globals.logger.error(
            `${kind.logPrefix}: Error saving data: ${globals.getErrorMessage(err)}`
        );
    } finally {
        kept.isWriting = false;
    }
}

/**
 * Makes the next call of storeCounts() the last one for some counters. It then sends everything that is
 * not known to be stored at once, and what it cannot store is lost. A write under way is ended.
 *
 * @param {object|null} [owner] - The object that has the counters, if there is one
 * @returns {void}
 */
export function beginLastWrite(owner) {
    if (!owner) return;
    const kept = keptFor(owner);
    kept.isStopping = true;
    kept.endWrite?.();
}

/**
 * Says what the last write could not store.
 *
 * @param {object|null} [owner] - The object that has the counters, if there is one
 * @returns {string} What was lost, or an empty text when nothing was
 */
export function lostAtLastWrite(owner) {
    return owner ? keptFor(owner).lost : '';
}

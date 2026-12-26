/**
 * The audit events that wait in memory until a destination has written them, with a limit on how
 * much memory they may take.
 *
 * A destination that cannot write, because InfluxDB is down or a disk is full, keeps its events
 * for the next try. Without a limit they would take more and more memory, until Butler SOS itself
 * runs out of it.
 *
 * The limit is on memory and not on the number of events, as an event with chart data can be a
 * thousand times larger than one without.
 */

import globals from '../../../globals.js';
import { countDroppedEvents } from './dropped-events.js';

/** The limit when `maxBufferSizeMB` is not in the config file. */
const DEFAULT_MAX_BUFFER_SIZE_MB = 100;

/**
 * What an event takes besides its text, in bytes. Measured on Node.js 24: 650 to 750 for a file
 * row and for InfluxDB v1 and v2, 1,250 for v3.
 */
const BYTES_PER_EVENT = 1024;

/** Dropped events are logged at most this often, as each one would otherwise give a line. */
const LOG_INTERVAL_MS = 60_000;

/** Node.js keeps text in one byte per character, or in two when any character needs that. */
const NEEDS_TWO_BYTES = /[\u0100-\uffff]/;

/**
 * Adds up the memory that the text in an event takes, at any depth.
 *
 * Reading the text matters in itself. The InfluxDB v2 client escapes a value one character at a
 * time, and such a string takes over eight times its size in memory until it has been read once.
 *
 * @param {unknown} value An event, or a value in it.
 * @returns {number} Size in bytes.
 */
function textSize(value) {
    if (typeof value === 'string') return value.length * (NEEDS_TWO_BYTES.test(value) ? 2 : 1);
    if (value === null || typeof value !== 'object') return 0;

    let size = 0;
    for (const inner of Object.values(value)) size += textSize(inner);
    return size;
}

/**
 * The events that wait to be written to one destination, oldest first.
 *
 * Events that have been taken out to be written are not counted. A destination that writes once at
 * a time thus holds at most the limit in events that wait, and as much again in those it writes.
 */
export class WaitingEvents {
    #logPrefix;
    #countAs;
    /** @type {object[]} */
    #events = [];
    /** @type {WeakMap<object, number>} The size of each event, in bytes. */
    #sizes = new WeakMap();
    /** What the events that wait take together, in bytes. */
    #size = 0;
    #maxSizeMB = DEFAULT_MAX_BUFFER_SIZE_MB;
    /** How many events have been dropped since that was last logged. */
    #dropped = 0;
    #loggedAt = -Infinity;

    /**
     * Starts with no events.
     *
     * @param {string} logPrefix What the log lines start with, such as `AUDIT PARQUET`.
     * @param {string} countAs What dropped events are counted under in the queue metrics, such as
     *   `parquetBufferFull`. See DROPPED_EVENT_FIELDS.
     */
    constructor(logPrefix, countAs) {
        this.#logPrefix = logPrefix;
        this.#countAs = countAs;
    }

    /**
     * How many events wait.
     *
     * @returns {number} The number of events.
     */
    get length() {
        return this.#events.length;
    }

    /**
     * Whether the events take half of what they may. That is the time to write them, however few
     * they are, so that events are not dropped while the destination works.
     *
     * @returns {boolean} True when they do.
     */
    get isHalfFull() {
        return this.#size >= this.#maxSize / 2;
    }

    /**
     * Adds an event. The oldest events are dropped when there is no room for it.
     *
     * @param {object} event The event, in the form the destination writes.
     * @param {number} [maxSizeMB] The limit, from the destination's `maxBufferSizeMB`.
     * @returns {void}
     */
    add(event, maxSizeMB = DEFAULT_MAX_BUFFER_SIZE_MB) {
        const size = BYTES_PER_EVENT + textSize(event);
        this.#sizes.set(event, size);
        this.#events.push(event);
        this.#size += size;
        this.#maxSizeMB = maxSizeMB;
        this.#dropOldest();
    }

    /**
     * Takes out all events that wait, to write them.
     *
     * @returns {object[]} The events, oldest first.
     */
    take() {
        const events = this.#events;
        this.clear();
        return events;
    }

    /**
     * Puts back events that take() gave but that were not written, before those that have come in
     * since. The oldest are dropped when there is no room for all.
     *
     * @param {object[]} events The events, oldest first.
     * @returns {void}
     */
    putBack(events) {
        this.#events = [...events, ...this.#events];
        for (const event of events) this.#size += this.#sizes.get(event);
        this.#dropOldest();
    }

    /**
     * Forgets the events that wait.
     *
     * @returns {void}
     */
    clear() {
        this.#events = [];
        this.#size = 0;
    }

    /**
     * Logs how many events have been dropped since the last time, if any. While events are dropped
     * this happens once a minute. A destination calls it when a write has succeeded and when it
     * stops, so that the log has the rest too.
     *
     * @returns {void}
     */
    logDropped() {
        if (this.#dropped === 0) return;

        globals.logger.error(
            `${this.#logPrefix}: Dropped ${this.#dropped} audit event(s), as the events waiting to be written reached the limit of ${this.#maxSizeMB} MB (maxBufferSizeMB). They are lost.`
        );
        this.#dropped = 0;
        this.#loggedAt = performance.now();
    }

    /**
     * The limit in bytes.
     *
     * @returns {number} The limit.
     */
    get #maxSize() {
        return this.#maxSizeMB * 1024 * 1024;
    }

    /**
     * Drops the oldest events until the others are within the limit.
     *
     * @returns {void}
     */
    #dropOldest() {
        let count = 0;
        while (this.#size > this.#maxSize) {
            this.#size -= this.#sizes.get(this.#events[count]);
            count++;
        }
        if (count === 0) return;

        this.#events.splice(0, count);
        this.#dropped += count;
        countDroppedEvents(this.#countAs, count);
        if (performance.now() - this.#loggedAt >= LOG_INTERVAL_MS) this.logDropped();
    }
}

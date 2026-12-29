import { Mutex } from 'async-mutex';

import globals from '../globals.js';
import { storeRejectedEventCountInfluxDB, storeEventCountInfluxDB } from './influxdb/index.js';
import { beginLastWrite, lostAtLastWrite } from './influxdb/shared/keep-until-stored.js';
import { sanitizeField } from './udp-queue-manager.js';

/** The timer that stores event counts, if it is running. */
let eventCountTimer = null;

/**
 * How many different counters there can be, until the counts are next stored, and for which events.
 * This bounds the memory they take, and how much is written at a time.
 *
 * What Qlik Sense sends stays far below 10,000 of a kind. Log events from sources that Butler SOS does
 * not know have a limit of their own, so that a sender that is not Qlik Sense can't take the room of
 * real events.
 */
const LIMITS = {
    log: { max: 10_000, events: 'log events' },
    unknownSource: { max: 100, events: 'log events from unknown sources' },
    user: { max: 10_000, events: 'user events' },
    rejected: { max: 10_000, events: 'rejected events' },
};

/** What the events past a limit are counted as. */
const OTHER = 'Other';

/**
 * A text to count an event by. It has no control characters, and is not longer than where the event
 * itself is stored.
 *
 * It doesn't end in a backslash either, by itself or because it was cut there. InfluxDB takes such a
 * backslash as part of what follows the tag, and then refuses the count, or stores it under another
 * value.
 *
 * @param {string} [text] - The text as it arrived
 * @param {number} maxLength - Its greatest length
 * @returns {string} The text to count by. Empty when there is none.
 */
function countableText(text, maxLength) {
    const clean = sanitizeField(text, maxLength);
    let end = clean.length;
    while (clean[end - 1] === '\\') end -= 1;
    return clean.slice(0, end);
}

/**
 * What a log or user event is counted by: its source, host and subsystem, each as a text that can be
 * stored as a tag in InfluxDB.
 *
 * @param {object} event - The event, with the texts as they arrived
 * @param {string} [event.source] - Its source
 * @param {string} [event.host] - Its host
 * @param {string} [event.subsystem] - Its subsystem, or for a user event its origin
 * @returns {{source: string, host: string, subsystem: string}} The texts to count by. "Unknown" for one
 *     that is missing or empty.
 */
function countedBy({ source, host, subsystem }) {
    return {
        source: countableText(source, 100) || 'Unknown',
        host: countableText(host, 100) || 'Unknown',
        subsystem: countableText(subsystem, 200) || 'Unknown',
    };
}

/**
 * The counters for one kind of event: one for each different set of values, up to a limit. Events past
 * the limit are counted together, so that the total is right whatever arrives.
 */
class EventCounters {
    /** The counters, by their values. */
    #counters = new Map();

    /** How many counters have been made under each limit. */
    #made = new Map();

    /** The limits that have been reached. */
    #reached = new Set();

    /**
     * Creates a set of counters, without any counter in it.
     *
     * @param {(limit: {max: number, events: string}) => void} onLimitReached - Called the first time an
     *     event is past a limit
     */
    constructor(onLimitReached) {
        this.onLimitReached = onLimitReached;
    }

    /**
     * Counts an event.
     *
     * @param {object} values - What to count the event by. Always name them in the same order.
     * @param {object} otherValues - What to count it by when it is past the limit
     * @param {{max: number, events: string}} limit - The limit, and which events it is for
     * @returns {object} The event's counter: its values, and the new count in `counter`
     */
    count(values, otherValues, limit) {
        let key = JSON.stringify(Object.values(values));

        if (!this.#counters.has(key)) {
            const made = this.#made.get(limit) ?? 0;
            if (made < limit.max) {
                this.#made.set(limit, made + 1);
                this.#add(key, values);
            } else {
                if (!this.#reached.has(limit)) {
                    this.#reached.add(limit);
                    this.onLimitReached(limit);
                }
                key = JSON.stringify(Object.values(otherValues));
                if (!this.#counters.has(key)) {
                    this.#add(key, otherValues);
                }
            }
        }

        const counter = this.#counters.get(key);
        counter.counter += 1;
        return counter;
    }

    /**
     * Adds a counter.
     *
     * The values are copied from the key. A text cut out of a message keeps the whole message in
     * memory, up to 64 kB for each counter, for as long as the text itself is kept.
     *
     * @param {string} key - The key of the counter
     * @param {object} values - Its values
     * @returns {void}
     */
    #add(key, values) {
        const copies = JSON.parse(key);
        const names = Object.keys(values);
        this.#counters.set(key, {
            ...Object.fromEntries(names.map((name, i) => [name, copies[i]])),
            counter: 0,
        });
    }

    /**
     * The counters there are.
     *
     * @returns {object[]} Each counter's values, with its count in `counter`
     */
    list() {
        return [...this.#counters.values()];
    }
}

/**
 * Class for tracking counts of UDP events received from Qlik Sense.
 *
 * This class provides thread-safe methods to track different types of events:
 * - Log events (from various Qlik Sense services)
 * - User events (user session related events)
 * - Rejected log events (events that didn't match filtering criteria)
 */
export class UdpEvents {
    /**
     * Creates a new UdpEvents instance.
     *
     * @param {object} logger - Logger instance with error, warn, debug, info, and verbose methods
     */
    constructor(logger) {
        this.logger = logger;

        // Counters of log events and user events, by source, host and subsystem
        this.logEvents = this.#newCounters();
        this.userEvents = this.#newCounters();

        // Counters of rejected log events, by source, and for performance events also by app, method
        // and object type
        this.rejectedLogEvents = this.#newCounters();

        // Mutexes for synchronizing access to the counters
        this.logMutex = new Mutex();
        this.userMutex = new Mutex();
        this.rejectedLogMutex = new Mutex();
    }

    /**
     * Makes a set of counters that warns once when it reaches a limit.
     *
     * @returns {EventCounters} The counters
     */
    #newCounters() {
        return new EventCounters(({ max, events }) => {
            this.logger.warn(
                `EVENT COUNTS: There are more than ${max} different combinations to count for ${events}. The rest are counted together as "${OTHER}", until the counts have been stored.`
            );
        });
    }

    /**
     * Takes out the counters of one kind of event, which are then counted from zero. In one step, so that
     * no event is counted in between.
     *
     * @param {Mutex} mutex - The mutex of the counters
     * @param {'logEvents'|'userEvents'|'rejectedLogEvents'} name - Which counters
     * @returns {Promise<object[]>} Each counter's values, with its count in `counter`
     */
    #take(mutex, name) {
        return mutex.runExclusive(() => {
            const counters = this[name].list();
            this[name] = this.#newCounters();
            return counters;
        });
    }

    /**
     * Takes out the counts of log events and user events, which are then counted from zero.
     *
     * @returns {Promise<Array<{eventType: 'log'|'user', source: string, host: string, subsystem: string, counter: number}>>} The counts
     */
    async takeEventCounts() {
        const [logEvents, userEvents] = await Promise.all([
            this.#take(this.logMutex, 'logEvents'),
            this.#take(this.userMutex, 'userEvents'),
        ]);
        return [
            ...logEvents.map((event) => ({ eventType: 'log', ...event })),
            ...userEvents.map((event) => ({ eventType: 'user', ...event })),
        ];
    }

    /**
     * Takes out the counts of rejected log events, which are then counted from zero.
     *
     * @returns {Promise<Array<{source: string, counter: number, appId?: string, appName?: string, method?: string, objectType?: string, processTime?: number | null}>>} The counts, as from getRejectedLogEvents()
     */
    async takeRejectedEventCounts() {
        return this.#take(this.rejectedLogMutex, 'rejectedLogEvents');
    }

    /**
     * Counts a log event.
     *
     * @param {object} event - The log event to add. A value that is missing or empty is counted as
     *     "Unknown".
     * @param {string} [event.source] - The source of the event
     * @param {string} [event.host] - The host where the event originated
     * @param {string} [event.subsystem] - The subsystem that generated the event
     * @param {object} [options] - Options
     * @param {boolean} [options.unknownSource] - Set when the source is not one that Butler SOS knows
     * @returns {Promise<void>}
     */
    async addLogEvent(event, { unknownSource = false } = {}) {
        const release = await this.logMutex.acquire();

        try {
            const { counter, ...counted } = this.logEvents.count(
                countedBy(event),
                { source: OTHER, host: OTHER, subsystem: OTHER },
                unknownSource ? LIMITS.unknownSource : LIMITS.log
            );
            this.logger.debug(
                `LOG EVENT TRACKER: Counted log event: ${JSON.stringify(counted)}, new counter value: ${counter}`
            );
        } finally {
            release();
        }
    }

    /**
     * Counts a user event.
     *
     * @param {object} event - The user event to add. A value that is missing or empty is counted as
     *     "Unknown".
     * @param {string} [event.source] - The source of the event
     * @param {string} [event.host] - The host where the event originated
     * @param {string} [event.subsystem] - The origin of the event
     * @returns {Promise<void>}
     */
    async addUserEvent(event) {
        const release = await this.userMutex.acquire();

        try {
            const { counter, ...counted } = this.userEvents.count(
                countedBy(event),
                { source: OTHER, host: OTHER, subsystem: OTHER },
                LIMITS.user
            );
            this.logger.debug(
                `USER EVENT TRACKER: Counted user event: ${JSON.stringify(counted)}, new counter value: ${counter}`
            );
        } finally {
            release();
        }
    }

    /**
     * Retrieves all tracked log events.
     *
     * @returns {Promise<Array<{source: string, host: string, subsystem: string, counter: number}>>} Array of tracked log events
     */
    async getLogEvents() {
        const release = await this.logMutex.acquire();

        try {
            return this.logEvents.list();
        } finally {
            release();
        }
    }

    /**
     * Retrieves all tracked rejected log events.
     *
     * @returns {Promise<Array<{source: string, counter: number, appId?: string, appName?: string, method?: string, objectType?: string, processTime?: number | null}>>} Array of tracked rejected log events. `processTime` is null when no event had a process time.
     */
    async getRejectedLogEvents() {
        const release = await this.rejectedLogMutex.acquire();
        try {
            return this.rejectedLogEvents.list();
        } finally {
            release();
        }
    }

    /**
     * Retrieves all tracked user events.
     *
     * @returns {Promise<Array<{source: string, host: string, subsystem: string, counter: number}>>} Array of tracked user events
     */
    async getUserEvents() {
        const release = await this.userMutex.acquire();

        try {
            return this.userEvents.list();
        } finally {
            release();
        }
    }

    /**
     * Adds a rejected log event to the tracking.
     *
     * "Rejected log events" are events that are correctly formatted but are rejected
     * by Butler SOS due to some reason, e.g. matching the exclude filter criteria in the config file.
     * This method handles both regular log events and performance log events (from qseow-qix-perf).
     *
     * @param {object} event - The rejected log event to add
     * @param {string} event.source - The source of the event
     * @param {string} [event.appId] - The app ID (for performance log events)
     * @param {string} [event.appName] - The app name (for performance log events)
     * @param {string} [event.method] - The method name (for performance log events)
     * @param {string} [event.objectType] - The object type (for performance log events)
     * @param {number | null} [event.processTime] - The process time (for performance log events). An
     *     event whose process time is no finite number is counted, but adds nothing to the summed time.
     * @returns {Promise<void>}
     */
    async addRejectedLogEvent(event) {
        if (!event.source) {
            this.logger.error(
                `REJECTED EVENT: Log event object must have property "source": ${JSON.stringify(
                    event
                )}`
            );
            return;
        }

        const isPerfEvent = event.source === 'qseow-qix-perf';
        const release = await this.rejectedLogMutex.acquire();

        try {
            // The source is set by Butler SOS, not by the sender, so it stays also past the limit. The
            // other values can be empty, and are then left out where they are stored.
            const source = event.source;
            const counted = isPerfEvent
                ? this.rejectedLogEvents.count(
                      {
                          source,
                          appId: countableText(event.appId, 100),
                          appName: countableText(event.appName, 200),
                          method: countableText(event.method, 100),
                          objectType: countableText(event.objectType, 100),
                      },
                      { source, appId: OTHER, appName: OTHER, method: OTHER, objectType: OTHER },
                      LIMITS.rejected
                  )
                : this.rejectedLogEvents.count({ source }, { source }, LIMITS.rejected);

            if (isPerfEvent) {
                // Null until there is a number to sum, so that no time is not taken for 0 ms
                counted.processTime ??= null;
                if (Number.isFinite(event.processTime)) {
                    counted.processTime = (counted.processTime ?? 0) + event.processTime;
                }
            }

            this.logger.debug(`REJECTED EVENT: Counted log event: ${JSON.stringify(counted)}`);
        } finally {
            release();
        }
    }
}

/**
 * Sets up periodic storage of UDP events statistics to InfluxDB, if any events are counted. Event
 * counts and rejected event counts are turned on by a setting each, and either is enough.
 *
 * @param {() => void} [callbackForTest] - Optional callback function used for testing
 * @returns {number|undefined} The interval ID if the timer was set up, or undefined if disabled
 */
export function setupUdpEventsStorage(callbackForTest) {
    // There are only counters for what is counted and can be stored
    const stored = [
        globals.udpEvents && 'event counts',
        globals.rejectedEvents && 'rejected event counts',
    ].filter(Boolean);

    if (stored.length === 0) {
        globals.logger.info(
            'EVENT COUNTS: Feature is disabled in config file. Skipping setup of timer for storing event counts to InfluxDB'
        );
        return;
    } else {
        globals.logger.info(`EVENT COUNTS: Storing ${stored.join(' and ')} in InfluxDB`);

        // A timer set up twice must not leave the first one running unseen.
        clearInterval(eventCountTimer);

        // Configure timer for storing event counts to InfluxDB
        const intervalId = setInterval(async () => {
            globals.logger.verbose(
                'EVENT COUNTS: Timer for storing event counts to InfluxDB triggered'
            );

            try {
                await writeEventCounts();
            } catch (err) {
                globals.logger.error(
                    `EVENT COUNTS: Error storing event counts in InfluxDB: ${globals.getErrorMessage(err)}`
                );
            }

            // For testing purposes - allows tests to know when the timer callback has completed
            if (callbackForTest) {
                callbackForTest();
            }
        }, globals.config.get('Butler-SOS.qlikSenseEvents.influxdb.writeFrequency'));

        eventCountTimer = intervalId;
        return intervalId;
    }
}

/**
 * Stores the event counts and the rejected event counts in InfluxDB. They are then counted from zero.
 *
 * Side by side, so that a problem with one kind doesn't hold up the other. Counts that cannot be stored
 * are kept, and stored by a later write.
 *
 * @returns {Promise<void>} Resolves when both writes have ended.
 */
async function writeEventCounts() {
    // Each kind of count is turned on by a setting of its own, and has no counters when it is off
    await Promise.all([
        globals.udpEvents && storeEventCountInfluxDB(),
        globals.rejectedEvents && storeRejectedEventCountInfluxDB(),
    ]);
}

/**
 * Stops storing event counts in InfluxDB, after one last write of all that has not been stored. Does
 * nothing when the timer is not running.
 *
 * @returns {Promise<void>} Resolves when the last counts have been stored.
 * @throws {Error} When some of them could not be stored, so that the stop exits with 1.
 */
export async function stopUdpEventsStorage() {
    if (!eventCountTimer) return;

    clearInterval(eventCountTimer);
    eventCountTimer = null;

    globals.logger.verbose('EVENT COUNTS: Storing the last event counts before stopping');
    beginLastWrite(globals.udpEvents);
    beginLastWrite(globals.rejectedEvents);
    await writeEventCounts();

    const lost = [globals.udpEvents, globals.rejectedEvents].map(lostAtLastWrite).filter(Boolean);
    if (lost.length > 0) {
        throw new Error(`${lost.join(' and ')} could not be stored in InfluxDB`);
    }
}

/**
 * The writes to destinations that are on their way: InfluxDB, MQTT and New Relic writes that an
 * event handler or a poller started and did not wait for.
 *
 * Those writes are not awaited where they start, so that a destination that is slow or down does
 * not hold up the event queues or the pollers. When Butler SOS stops, though, it must wait for
 * them before it closes the connections they write through. {@link waitForPendingWrites} does that.
 */

/** @type {Map<Promise<unknown>, string>} Each write on its way, and its destination. */
const pendingWrites = new Map();

/**
 * Keeps track of a write until it has finished.
 *
 * Only for a write that nothing else waits for. A write that fails is then reported as it was
 * before it was tracked: as an unhandled rejection, which the process-level safety net logs.
 *
 * @param {Promise<unknown>|unknown} write - The write: what the write function returned.
 * @param {string} [destination] - Where it writes to, such as `MQTT`, for the log when Butler SOS
 *     stops before it has finished.
 * @returns {void}
 */
export function trackWrite(write, destination = 'other') {
    if (typeof write?.then !== 'function') return;

    pendingWrites.set(write, destination);
    void write.then(
        () => pendingWrites.delete(write),
        (err) => {
            pendingWrites.delete(write);
            throw err;
        }
    );
}

/**
 * Waits until every tracked write has finished, also the ones started while it waits.
 *
 * @returns {Promise<void>} Resolves when no write is on its way.
 */
export async function waitForPendingWrites() {
    let pending = [...pendingWrites.keys()];
    while (pending.length > 0) {
        await Promise.allSettled(pending);
        pending = [...pendingWrites.keys()];
    }
}

/**
 * Says which writes are still on their way, by destination, for the log.
 *
 * @returns {string} For example `MQTT (2), InfluxDB (1)`. Empty when no write is on its way.
 */
export function describePendingWrites() {
    const counts = new Map();
    for (const destination of pendingWrites.values()) {
        counts.set(destination, (counts.get(destination) ?? 0) + 1);
    }
    return [...counts].map(([destination, count]) => `${destination} (${count})`).join(', ');
}

/**
 * The writes to destinations that are on their way: InfluxDB, MQTT and New Relic writes that an
 * event handler or a poller started and did not wait for.
 *
 * Those writes are not awaited where they start, so that a destination that is slow or down does
 * not hold up the event queues or the pollers. When Butler SOS stops, though, it must wait for
 * them before it closes the connections they write through. {@link waitForPendingWrites} does that.
 */

/** @type {Set<Promise<unknown>>} */
const pendingWrites = new Set();

/**
 * Keeps track of a write until it has finished.
 *
 * Only for a write that nothing else waits for. A write that fails is then reported as it was
 * before it was tracked: as an unhandled rejection, which the process-level safety net logs.
 *
 * @param {Promise<unknown>|unknown} write - The write: what the write function returned.
 * @returns {void}
 */
export function trackWrite(write) {
    if (typeof write?.then !== 'function') return;

    pendingWrites.add(write);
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
    let pending = [...pendingWrites];
    while (pending.length > 0) {
        await Promise.allSettled(pending);
        pending = [...pendingWrites];
    }
}

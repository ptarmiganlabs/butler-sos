import { describe, expect, test } from '@jest/globals';

import { describePendingWrites, trackWrite, waitForPendingWrites } from '../pending-writes.js';

/**
 * A write that ends when the test says so.
 *
 * A failed write is not tested here: it stays an unhandled rejection, as it was before it was
 * tracked, and Jest fails any test in which one happens.
 *
 * @returns {{ write: Promise<void>, finish: () => void }} The write, and what ends it.
 */
function heldWrite() {
    let finish;
    const write = new Promise((resolve) => {
        finish = resolve;
    });
    return { write, finish };
}

/**
 * Whether a promise has settled, after the microtasks queued so far have run.
 *
 * @param {Promise<unknown>} promise - The promise.
 * @returns {Promise<boolean>} True when it has settled.
 */
async function hasSettled(promise) {
    let settled = false;
    void promise.then(
        () => (settled = true),
        () => (settled = true)
    );
    for (let i = 0; i < 5; i++) await Promise.resolve();
    return settled;
}

describe('pending writes', () => {
    test('waiting with no write under way resolves at once', async () => {
        await expect(waitForPendingWrites()).resolves.toBeUndefined();
    });

    test('waits for a write under way', async () => {
        const { write, finish } = heldWrite();
        trackWrite(write);

        const waiting = waitForPendingWrites();
        expect(await hasSettled(waiting)).toBe(false);

        finish();
        await waiting;
    });

    test('also waits for a write that starts while it waits', async () => {
        const first = heldWrite();
        const second = heldWrite();
        trackWrite(first.write);

        const waiting = waitForPendingWrites();
        trackWrite(second.write);
        first.finish();
        expect(await hasSettled(waiting)).toBe(false);

        second.finish();
        await waiting;
    });

    test('names the writes on their way by destination, and how many each has', async () => {
        expect(describePendingWrites()).toBe('');

        const writes = [heldWrite(), heldWrite(), heldWrite()];
        trackWrite(writes[0].write, 'MQTT');
        trackWrite(writes[1].write, 'InfluxDB');
        trackWrite(writes[2].write, 'MQTT');

        expect(describePendingWrites()).toBe('MQTT (2), InfluxDB (1)');

        writes.forEach(({ finish }) => finish());
        await waitForPendingWrites();
        expect(describePendingWrites()).toBe('');
    });

    test('ignores what is not a promise', async () => {
        trackWrite(undefined);
        trackWrite(42);

        await expect(waitForPendingWrites()).resolves.toBeUndefined();
    });
});

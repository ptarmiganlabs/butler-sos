import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import path from 'node:path';

const logger = { error: jest.fn() };

jest.unstable_mockModule(path.resolve('src/globals.js'), () => ({ default: { logger } }));

const { WaitingEvents } = await import('../waiting-events.js');
const { takeDroppedEvents } = await import('../dropped-events.js');

const MB = 1024 * 1024;

/**
 * Creates an event with a given amount of text in it.
 *
 * @param {number|string} id - The event's ID
 * @param {number} [size] - Size of the text in bytes
 *
 * @returns {{ id: number|string, text: string }} The event
 */
const event = (id, size = MB) => ({ id, text: 'x'.repeat(size) });

const ids = (events) => events.map(({ id }) => id);

/**
 * Adds events of 1 MB each, with a limit of 10 MB. As an event counts for slightly more than its
 * text, nine of them fit.
 *
 * @param {WaitingEvents} waiting - Where to add them
 * @param {number} from - The first ID
 * @param {number} to - The last ID
 *
 * @returns {void}
 */
function addEvents(waiting, from, to) {
    for (let id = from; id <= to; id++) waiting.add(event(id), 10);
}

/**
 * Reads from the log how many events were dropped.
 *
 * @returns {number[]} The number in each log line
 */
const droppedInLog = () =>
    logger.error.mock.calls.map(([line]) => Number(/Dropped (\d+) audit event/.exec(line)[1]));

describe('WaitingEvents', () => {
    let waiting;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.useFakeTimers();
        takeDroppedEvents();
        waiting = new WaitingEvents('AUDIT TEST', 'parquetBufferFull');
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('hands out the events in the order they came in', () => {
        addEvents(waiting, 1, 3);
        expect(waiting.length).toBe(3);

        expect(ids(waiting.take())).toEqual([1, 2, 3]);
        expect(waiting.length).toBe(0);
        expect(logger.error).not.toHaveBeenCalled();
    });

    test('drops the oldest events when they take more memory than they may', () => {
        addEvents(waiting, 1, 12);

        expect(ids(waiting.take())).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
    });

    test('drops as many events as a large one needs', () => {
        addEvents(waiting, 1, 9);
        waiting.add(event('large', 5 * MB), 10);

        expect(ids(waiting.take())).toEqual([6, 7, 8, 9, 'large']);
    });

    test('allows 100 MB when there is no setting', () => {
        for (let id = 1; id <= 101; id++) waiting.add(event(id), undefined);

        expect(waiting.length).toBe(99);
    });

    test('counts an event for more than its text, so that small ones have a limit too', () => {
        for (let id = 1; id <= 20_000; id++) waiting.add({ id }, 10);

        expect(waiting.length).toBe(10_240);
    });

    test('counts text at any depth', () => {
        const nested = { tags: { a: 'x'.repeat(MB) }, fields: { b: [1, 'x'.repeat(MB)], c: null } };
        for (let i = 0; i < 6; i++) waiting.add(structuredClone(nested), 10);

        expect(waiting.length).toBe(4);
    });

    test.each([
        ['å', 9],
        ['€', 4],
        ['語', 4],
    ])('counts text with %s in it by the memory it takes', (character, fit) => {
        // Node.js keeps all of a string in two bytes per character when one of them needs that
        for (let id = 1; id <= 12; id++) {
            waiting.add({ id, text: character + 'x'.repeat(MB) }, 10);
        }

        expect(waiting.length).toBe(fit);
    });

    test('is half full when the events take half of what they may', () => {
        addEvents(waiting, 1, 4);
        expect(waiting.isHalfFull).toBe(false);

        addEvents(waiting, 5, 5);
        expect(waiting.isHalfFull).toBe(true);

        waiting.take();
        expect(waiting.isHalfFull).toBe(false);
    });

    test('has room for new events while others are being written', () => {
        for (let round = 0; round < 3; round++) {
            addEvents(waiting, 1, 9);
            expect(waiting.take()).toHaveLength(9);
        }

        expect(logger.error).not.toHaveBeenCalled();
    });

    test('forgets the events that wait', () => {
        addEvents(waiting, 1, 9);
        waiting.clear();
        expect(waiting.length).toBe(0);

        addEvents(waiting, 10, 18);
        expect(waiting.length).toBe(9);
        expect(logger.error).not.toHaveBeenCalled();
    });

    describe('events that were not written', () => {
        test('are put back before the newer ones', () => {
            addEvents(waiting, 1, 4);
            const taken = waiting.take();
            addEvents(waiting, 5, 6);
            waiting.putBack([taken[1], taken[3]]);

            expect(ids(waiting.take())).toEqual([2, 4, 5, 6]);
        });

        test('are dropped first when there is no room for all, the oldest of them first', () => {
            addEvents(waiting, 1, 9);
            const taken = waiting.take();
            addEvents(waiting, 10, 13);
            waiting.putBack(taken);

            expect(ids(waiting.take())).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13]);
        });

        test('count again once they are back', () => {
            addEvents(waiting, 1, 9);
            waiting.putBack(waiting.take());
            addEvents(waiting, 10, 11);

            expect(ids(waiting.take())).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11]);
        });
    });

    test('counts every dropped event for the queue metrics, also those not in the log yet', () => {
        addEvents(waiting, 1, 12);
        expect(droppedInLog()).toEqual([1]);
        expect(takeDroppedEvents().parquetBufferFull).toBe(3);

        const taken = waiting.take();
        addEvents(waiting, 13, 16);
        waiting.putBack(taken);
        expect(takeDroppedEvents().parquetBufferFull).toBe(4);

        waiting.logDropped();
        waiting.clear();
        expect([...new Set(Object.values(takeDroppedEvents()))]).toEqual([0]);
    });

    describe('the log', () => {
        test('says at once that events are dropped, and why', () => {
            addEvents(waiting, 1, 10);

            expect(logger.error.mock.calls).toEqual([
                [
                    'AUDIT TEST: Dropped 1 audit event(s), as the events waiting to be written reached the limit of 10 MB (maxBufferSizeMB). They are lost.',
                ],
            ]);
        });

        test('then has one line a minute, with the number since the last one', () => {
            addEvents(waiting, 1, 29);
            expect(droppedInLog()).toEqual([1]);

            jest.advanceTimersByTime(59_000);
            addEvents(waiting, 30, 30);
            expect(droppedInLog()).toEqual([1]);

            jest.advanceTimersByTime(1000);
            addEvents(waiting, 31, 31);
            expect(droppedInLog()).toEqual([1, 21]);
        });

        test('has the rest when the destination asks for it, and then nothing more', () => {
            addEvents(waiting, 1, 15);
            expect(droppedInLog()).toEqual([1]);

            waiting.logDropped();
            waiting.logDropped();
            expect(droppedInLog()).toEqual([1, 5]);
        });

        test('counts events that are dropped when they are put back', () => {
            addEvents(waiting, 1, 9);
            const taken = waiting.take();
            addEvents(waiting, 10, 13);
            waiting.putBack(taken);

            expect(droppedInLog()).toEqual([4]);
        });
    });
});

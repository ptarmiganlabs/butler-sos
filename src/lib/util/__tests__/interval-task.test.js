import { afterEach, describe, expect, jest, test } from '@jest/globals';

import { startIntervalTask } from '../interval-task.js';

afterEach(() => {
    jest.useRealTimers();
});

describe('startIntervalTask', () => {
    test('runs on every tick until it is stopped', async () => {
        jest.useFakeTimers();
        const run = jest.fn();
        const task = startIntervalTask(run, 1000);

        jest.advanceTimersByTime(3000);
        expect(run).toHaveBeenCalledTimes(3);

        await task.stop();
        jest.advanceTimersByTime(3000);
        expect(run).toHaveBeenCalledTimes(3);
    });

    test('its stop waits for a run that is under way', async () => {
        jest.useFakeTimers();
        let finishRun;
        let finished = false;
        const task = startIntervalTask(
            () =>
                new Promise((resolve) => {
                    finishRun = () => {
                        finished = true;
                        resolve();
                    };
                }),
            1000
        );

        jest.advanceTimersByTime(1000);
        let stopped = false;
        const stopping = task.stop().then(() => {
            stopped = true;
        });

        await Promise.resolve();
        expect(stopped).toBe(false);

        finishRun();
        await stopping;
        expect(finished).toBe(true);
        expect(stopped).toBe(true);
    });

    test('its stop resolves when a run under way fails, and the failure goes to onError', async () => {
        jest.useFakeTimers();
        const onError = jest.fn();
        const task = startIntervalTask(() => Promise.reject(new Error('poll failed')), 1000, {
            onError,
        });
        jest.advanceTimersByTime(1000);

        await expect(task.stop()).resolves.toBeUndefined();
        expect(onError).toHaveBeenCalledWith(new Error('poll failed'));
    });

    test('its stop aborts a run that outlasts the grace time, and waits for it to end', async () => {
        jest.useFakeTimers();
        let seenSignal;
        const task = startIntervalTask(
            (signal) =>
                new Promise((resolve) => {
                    seenSignal = signal;
                    signal.addEventListener('abort', () => resolve());
                }),
            1000
        );

        jest.advanceTimersByTime(1000);
        expect(seenSignal.aborted).toBe(false);

        const stopping = task.stop({ graceMs: 200 });
        await jest.advanceTimersByTimeAsync(200);
        await stopping;

        expect(seenSignal.aborted).toBe(true);
    });

    test('its stop does not abort a run that finishes within the grace time', async () => {
        jest.useFakeTimers();
        let seenSignal;
        const task = startIntervalTask(async (signal) => {
            seenSignal = signal;
            await new Promise((resolve) => setTimeout(resolve, 100));
        }, 1000);

        jest.advanceTimersByTime(1000);
        const stopping = task.stop({ graceMs: 500 });
        await jest.advanceTimersByTimeAsync(100);
        await stopping;

        expect(seenSignal.aborted).toBe(false);
    });

    test('its stop resolves at once when nothing is running', async () => {
        const task = startIntervalTask(() => {}, 60_000);
        await expect(task.stop()).resolves.toBeUndefined();
    });
});

/**
 * A task that runs on a timer and can be stopped.
 *
 * `setInterval` alone gives no way to tell whether a run is still going, or to end it. A poller
 * that is stopped in the middle of a run would then leave that run writing to a destination
 * that is about to close. The task here keeps track of its runs. Its `stop()` clears the timer,
 * gives the runs that have started a while to finish, then aborts the ones still going, and
 * resolves once every run has ended.
 */

/** How long `stop()` waits for a run under way before it aborts it, by default. */
export const DEFAULT_STOP_GRACE_MS = 500;

/**
 * Starts running `run` every `intervalMs` milliseconds, as `setInterval` does.
 *
 * Each run starts on the timer's tick, as with `setInterval`, so a run that is still going when
 * the next tick comes does not hold that tick back. A task that must not overlap itself checks
 * for that in `run`.
 *
 * Each run gets an `AbortSignal`, which is aborted when the task is stopped and the run has not
 * finished in time. A run that can take long passes the signal to its requests, and checks it
 * between steps, so that it ends soon after.
 *
 * A run that throws or rejects goes to `onError`. Without one, its error reaches the process's
 * unhandled-rejection handler, as an error from a `setInterval` callback does.
 *
 * @param {(signal: AbortSignal) => (void|Promise<void>)} run - What to do on each tick.
 * @param {number} intervalMs - The time between ticks.
 * @param {object} [options] - Options.
 * @param {(err: unknown) => void} [options.onError] - Gets the error of a run that failed.
 * @returns {IntervalTask} The task.
 */
export function startIntervalTask(run, intervalMs, { onError } = {}) {
    /** @type {Set<Promise<void>>} */
    const running = new Set();
    const controller = new AbortController();

    const timer = setInterval(() => {
        const runPromise = (async () => run(controller.signal))();
        running.add(runPromise);
        runPromise.then(
            () => running.delete(runPromise),
            (err) => {
                running.delete(runPromise);
                if (!onError) throw err;
                onError(err);
            }
        );
    }, intervalMs);

    return {
        /**
         * Clears the timer, gives the runs that had started up to `graceMs` to finish, aborts the
         * ones still going, and waits for them to end.
         *
         * @param {object} [options] - Options.
         * @param {number} [options.graceMs] - How long to wait before aborting.
         * @returns {Promise<void>} Resolves once every run has ended.
         */
        async stop({ graceMs = DEFAULT_STOP_GRACE_MS } = {}) {
            clearInterval(timer);
            if (running.size === 0) return;

            let graceTimer;
            const graceOver = new Promise((resolve) => {
                graceTimer = setTimeout(() => resolve('grace over'), graceMs);
            });
            const outcome = await Promise.race([
                Promise.allSettled([...running]).then(() => 'finished'),
                graceOver,
            ]);
            clearTimeout(graceTimer);

            if (outcome !== 'finished') {
                controller.abort();
                await Promise.allSettled([...running]);
            }
        },
    };
}

/**
 * @typedef {object} IntervalTask
 * @property {(options?: { graceMs?: number }) => Promise<void>} stop - Clears the timer, so that
 *     no new run starts, and resolves once the runs that had started have ended: finished within
 *     the grace time, or aborted after it.
 */

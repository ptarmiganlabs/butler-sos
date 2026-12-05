/**
 * What Butler SOS does when it is told to stop: Ctrl+C (SIGINT), or SIGTERM.
 *
 * Without a handler Node ends the process straight away with an error exit code, and the log
 * stops mid-stream: nothing says whether Butler SOS stopped or crashed. A service manager can't
 * tell either. The Windows service wrapper stops Butler SOS with Ctrl+C, `docker stop` and
 * systemd with SIGTERM.
 *
 * The handler logs that Butler SOS is stopping, runs the stop steps, logs that it stopped
 * cleanly, and exits 0. It stops within the 15 seconds the Windows service gives it, and the 10
 * seconds `docker stop` waits before it kills the process: the steps get
 * {@link STOP_DEADLINE_MS} between them, and writing out the log afterwards gets at most
 * {@link STOP_TAIL_MS} more. That leaves a margin of 1.5 seconds under Docker's 10.
 *
 * Exit code 0 means a running Butler SOS was stopped. A stop that comes before startup has
 * finished, for example during `--check-config`, ends the process with 128 plus the signal's
 * number instead (130 for SIGINT, 143 for SIGTERM), as an interrupted command does. Otherwise an
 * interrupted config check would exit 0, which says the config is valid.
 *
 * The stop steps, added with {@link addStopStep}, stop Butler SOS's services: they stop taking
 * in events, stop the pollers, process the events already received, write out buffered data,
 * and close the connections to destinations. They run one after the other, in the order they
 * were added. A step may have a time limit of its own: a step that goes over it is given up on,
 * its AbortSignal aborts, and the next step runs. All the steps together get
 * {@link STOP_DEADLINE_MS}, after which Butler SOS exits anyway.
 *
 * The same steps stop the services when Butler SOS reloads its config: {@link StopHandler.restart}
 * runs them without exiting, and then starts the services again. A stop that comes during a
 * restart waits for it, within the deadline, and the services are not started again after that.
 */

/** How long the stop steps may take, all together, before Butler SOS exits anyway. */
export const STOP_DEADLINE_MS = 6_500;

/** How long the log file may take to be written and closed, after the stop steps. */
const LOG_FILE_CLOSE_MS = 1_500;

/** How long stdout and stderr may take to drain, after the log file has closed. */
const OUTPUT_DRAIN_MS = 500;

/** The most that writing out the log takes after the stop steps, before the exit. */
export const STOP_TAIL_MS = LOG_FILE_CLOSE_MS + OUTPUT_DRAIN_MS;

/**
 * How soon after the first a second signal is taken to be the same stop, and ignored. A process
 * manager or a terminal can deliver one Ctrl+C twice. A second signal after this ends Butler SOS
 * at once.
 */
export const REPEAT_SIGNAL_GRACE_MS = 1_000;

/** The signals that stop Butler SOS. */
export const STOP_SIGNALS = ['SIGINT', 'SIGTERM'];

/** The exit code of a process interrupted by a signal before it had started: 128 + its number. */
const INTERRUPTED_EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

/**
 * What a stop step is told when it runs.
 *
 * @typedef {object} StopStepRun
 * @property {AbortSignal} signal - Aborts when the step's time is up, so that work the step
 *     started can give up rather than run on unseen.
 * @property {'stop'|'reload'} reason - Why the services are stopping: Butler SOS is stopping, or
 *     it is restarting its services to use a reloaded config.
 */

/**
 * @type {{
 *   name: string,
 *   run: (run: StopStepRun) => (void|Promise<void>),
 *   timeoutMs?: number,
 *   unfinished?: () => (string|undefined),
 * }[]}
 */
const stopSteps = [];

/**
 * Adds a step to run when Butler SOS stops, after the ones added before it. The steps also run
 * when Butler SOS restarts its services to use a reloaded config.
 *
 * @param {string} name - What the step does, for the log.
 * @param {(run: StopStepRun) => (void|Promise<void>)} run - The step.
 * @param {object} [options] - Options.
 * @param {number} [options.timeoutMs] - How long the step may take. A step that takes longer is
 *     given up on, and the next step runs. Without a limit, the step may take all the time that
 *     is left.
 * @param {() => (string|undefined)} [options.unfinished] - Says what the step was still waiting
 *     for, when it runs out of time, so that the log can name it. Nothing is logged when it
 *     returns nothing.
 * @returns {void}
 */
export function addStopStep(name, run, { timeoutMs, unfinished } = {}) {
    stopSteps.push({ name, run, timeoutMs, unfinished });
}

/**
 * Removes every stop step. For tests.
 *
 * @returns {void}
 */
export function clearStopSteps() {
    stopSteps.length = 0;
}

/**
 * Waits until what was written to stdout and stderr has gone out, so that the last log lines are
 * not cut off by the exit. Gives up after a while, as a stream that never drains must not keep
 * Butler SOS from stopping.
 *
 * @param {object} proc - The process.
 * @param {number} timeoutMs - How long to wait at most.
 * @returns {Promise<void>} Resolves when both have drained, or the time is up.
 */
function drainOutput(proc, timeoutMs) {
    return new Promise((resolve) => {
        let pending = 2;
        const timer = setTimeout(resolve, timeoutMs);
        timer.unref?.();
        /** Resolves once both streams have drained. */
        const drained = () => {
            pending -= 1;
            if (pending === 0) {
                clearTimeout(timer);
                resolve();
            }
        };
        proc.stdout.write('', drained);
        proc.stderr.write('', drained);
    });
}

/**
 * Detaches the logger's file transports and waits until they have written out what they hold, so
 * that the log file ends with the stop too: a file transport writes asynchronously, and an exit
 * straight after the last line loses it. Gives up after a while.
 *
 * Removing a transport makes winston call its `close()`, and a file transport emits `finish` once
 * its file is written and closed. Transports without `close()`, such as the console, stay: a line
 * logged in the moment before the exit still goes to the console, rather than making winston warn
 * that it has no transports.
 *
 * @param {object} logger - The logger. A winston logger's file transports are removed; the
 *     console needs nothing.
 * @param {number} timeoutMs - How long to wait at most.
 * @returns {Promise<void>} Resolves when every file transport has finished, or the time is up.
 */
function closeFileTransports(logger, timeoutMs) {
    if (typeof logger?.remove !== 'function' || !Array.isArray(logger.transports)) {
        return Promise.resolve();
    }

    return new Promise((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        timer.unref?.();
        const files = logger.transports.filter(
            (transport) => typeof transport.close === 'function'
        );
        const finished = files.map(
            (transport) => new Promise((done) => transport.once('finish', done))
        );
        // Nothing here rejects: each promise only waits for an event.
        void Promise.all(finished).then(() => {
            clearTimeout(timer);
            resolve();
        });
        files.forEach((transport) => logger.remove(transport));
    });
}

/**
 * Runs a step, giving up on it when it takes longer than its time. The step's signal aborts then.
 *
 * @param {(run: StopStepRun) => (void|Promise<void>)} run - The step.
 * @param {number} timeoutMs - Its time.
 * @param {'stop'|'reload'} reason - Why the step runs, passed on to it.
 * @returns {Promise<'done'|'timeout'>} How it ended. A step that throws rejects.
 */
function runWithTimeout(run, timeoutMs, reason) {
    const controller = new AbortController();
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            controller.abort(new DOMException('The stop step ran out of time.', 'TimeoutError'));
            resolve('timeout');
        }, timeoutMs);
        timer.unref?.();
        Promise.resolve()
            .then(() => run({ signal: controller.signal, reason }))
            .then(
                () => {
                    clearTimeout(timer);
                    resolve('done');
                },
                (err) => {
                    clearTimeout(timer);
                    reject(err);
                }
            );
    });
}

/**
 * Runs the stop steps one after the other, each within its own time limit and all of them within
 * the deadline.
 *
 * @param {object} run - The run.
 * @param {object} run.logger - The logger.
 * @param {'stop'|'reload'} run.reason - Why the steps run: for the steps, and for the log.
 * @param {number} run.startedAt - When the stop began, in milliseconds.
 * @param {number} run.deadlineMs - How long, from `startedAt`, the steps may take together.
 * @param {() => number} run.now - The clock, in milliseconds.
 * @returns {Promise<boolean>} True when every step finished in time without failing.
 */
async function runStopSteps({ logger, reason, startedAt, deadlineMs, now }) {
    let clean = true;
    for (const step of stopSteps) {
        const left = Math.max(deadlineMs - (now() - startedAt), 0);
        const stepLimited = step.timeoutMs !== undefined && step.timeoutMs < left;
        logger.verbose?.(`MAIN: Stopping: ${step.name}`);
        try {
            const ended = await runWithTimeout(
                step.run,
                stepLimited ? step.timeoutMs : left,
                reason
            );
            if (ended === 'timeout') {
                clean = false;
                logStepTimeout(logger, step, stepLimited, reason);
                if (!stepLimited) {
                    break;
                }
            }
        } catch (err) {
            logger.error(`MAIN: Stop step "${step.name}" failed: ${err?.message ?? err}`);
            clean = false;
        }
    }
    return clean;
}

/**
 * Logs that a stop step ran out of time, and what it was still waiting for.
 *
 * @param {object} logger - The logger.
 * @param {{name: string, timeoutMs?: number, unfinished?: () => (string|undefined)}} step - The
 *     step.
 * @param {boolean} stepLimited - Whether it ran out of its own time, rather than of the deadline.
 * @param {'stop'|'reload'} reason - Why the steps run.
 * @returns {void}
 */
function logStepTimeout(logger, step, stepLimited, reason) {
    if (stepLimited) {
        logger.warn(
            `MAIN: Stop step "${step.name}" did not finish within ${step.timeoutMs} ms. Going on with the next one.`
        );
    } else if (reason === 'reload') {
        logger.warn(
            `MAIN: Stopping the services took too long, at "${step.name}". Starting them again anyway.`
        );
    } else {
        logger.warn(`MAIN: Stopping took too long, at "${step.name}". Exiting anyway.`);
    }
    const waitingFor = step.unfinished?.();
    if (waitingFor) {
        logger.warn(`MAIN: Stop step "${step.name}" was still waiting for ${waitingFor}.`);
    }
}

/**
 * Waits for a promise, or until a time has passed, whichever comes first. Never rejects.
 *
 * @param {Promise<unknown>} promise - What to wait for.
 * @param {number} timeoutMs - How long to wait at most.
 * @returns {Promise<void>} Resolves when the promise settles or the time is up.
 */
function waitAtMost(promise, timeoutMs) {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        timer.unref?.();
        promise.then(
            () => {
                clearTimeout(timer);
                resolve();
            },
            () => {
                clearTimeout(timer);
                resolve();
            }
        );
    });
}

/**
 * Sets up the stop handler for the process.
 *
 * Call it once, as early as possible, so that a stop during startup is handled too. Until
 * {@link StopHandler.useLogger} is given the real logger, the lines go to the console, and a stop
 * counts as one before startup had finished.
 *
 * A second signal while Butler SOS is stopping ends it at once, with exit code 1, for when a
 * stop step hangs and the user presses Ctrl+C again. A second signal within
 * {@link REPEAT_SIGNAL_GRACE_MS} of the first is taken to be the same stop, delivered twice, and
 * is ignored, so that it does not throw away the data being written.
 *
 * @param {object} [options] - Options, for tests.
 * @param {object} [options.proc] - The process: its `on`, `off`, `exit`, `stdout` and `stderr`.
 * @param {number} [options.deadlineMs] - How long stopping may take.
 * @param {() => number} [options.now] - The clock, in milliseconds.
 * @returns {StopHandler} The handler.
 */
export function registerStopHandler({
    proc = process,
    deadlineMs = STOP_DEADLINE_MS,
    now = Date.now,
} = {}) {
    // Until the real logger exists, the console is the log.
    let logger = console;
    let started = false;
    let stopping = false;
    let startedAt = 0;
    /** The restart under way, if there is one. */
    let restartWork = null;

    /**
     * Stops Butler SOS.
     *
     * A restart under way, for a reloaded config, is waited for first, within the deadline: the
     * stop steps then stop what it has started. When the stop came while the restart's stop steps
     * ran, those steps were the ones that stopped the services, so what they left unfinished
     * makes this stop unclean too.
     *
     * @param {string} signal - The signal that asked for it.
     * @returns {Promise<void>} Resolves when the process has been told to exit.
     */
    const stop = async (signal) => {
        if (stopping) {
            if (now() - startedAt < REPEAT_SIGNAL_GRACE_MS) {
                logger.info(`MAIN: Received ${signal} again. Butler SOS is already stopping.`);
                return;
            }
            logger.warn(`MAIN: Received ${signal} again while stopping. Exiting now.`);
            proc.exit(1);
            return;
        }
        stopping = true;
        startedAt = now();
        logger.info(`MAIN: Received ${signal}. Butler SOS is stopping.`);

        let restartClean = true;
        if (restartWork) {
            const restartEnded = restartWork.then(
                (result) => {
                    if (result.outcome === 'stopping' && result.clean === false) {
                        restartClean = false;
                    }
                },
                () => {}
            );
            await waitAtMost(restartEnded, deadlineMs);
        }
        const clean =
            (await runStopSteps({ logger, reason: 'stop', startedAt, deadlineMs, now })) &&
            restartClean;

        let exitCode = 0;
        if (!started) {
            logger.warn('MAIN: Butler SOS stopped before it had finished starting.');
            exitCode = INTERRUPTED_EXIT_CODES[signal] ?? 1;
        } else if (clean) {
            logger.info('MAIN: Butler SOS stopped cleanly.');
        } else {
            logger.warn('MAIN: Butler SOS stopped, but not every stop step finished.');
            exitCode = 1;
        }

        await closeFileTransports(logger, LOG_FILE_CLOSE_MS);
        await drainOutput(proc, OUTPUT_DRAIN_MS);
        proc.exit(exitCode);
    };

    /**
     * Stops Butler SOS's services without exiting, and then starts them again, for a reloaded
     * config.
     *
     * The stop steps run as they do for a stop, with the same time limits, and are told the
     * reason is `'reload'`. Nothing is started again once a stop has begun: the stop wins.
     *
     * @param {() => Promise<void>} startAgain - Starts the services again. Runs once the stop
     *     steps are done. What it throws, the returned promise rejects with, unless a stop has
     *     begun meanwhile: that stop ends Butler SOS anyway, so the failure is logged, and the
     *     outcome is `'stopping'` and not clean.
     * @returns {Promise<{outcome: 'restarted'|'stopping'|'refused', clean?: boolean}>} How it
     *     went: `'refused'` when Butler SOS has not finished starting, is stopping, or is already
     *     restarting, and nothing was done; `'stopping'` when a stop began while the services
     *     were stopping, so they were not started again. `clean` says whether every stop step
     *     finished in time.
     */
    const restart = async (startAgain) => {
        if (!started || stopping || restartWork) {
            return { outcome: 'refused' };
        }
        restartWork = (async () => {
            const clean = await runStopSteps({
                logger,
                reason: 'reload',
                startedAt: now(),
                deadlineMs,
                now,
            });
            if (stopping) {
                return { outcome: 'stopping', clean };
            }
            try {
                await startAgain();
            } catch (err) {
                if (!stopping) {
                    throw err;
                }
                logger.error(`MAIN: Starting the services again failed: ${err?.message ?? err}`);
                return { outcome: 'stopping', clean: false };
            }
            return { outcome: 'restarted', clean };
        })();
        try {
            return await restartWork;
        } finally {
            restartWork = null;
        }
    };

    /**
     * Handles one stop signal.
     *
     * @param {string} signal - The signal.
     */
    const onSignal = (signal) => {
        stop(signal).catch(() => proc.exit(1));
    };
    for (const signal of STOP_SIGNALS) {
        proc.on(signal, onSignal);
    }

    return {
        /**
         * Logs through this logger from now on, and counts Butler SOS as started: a stop from now
         * on exits 0. Called once startup is done, the config-not-valid wait included.
         *
         * @param {object} realLogger - The logger, with info, warn and error.
         */
        useLogger(realLogger) {
            if (realLogger) logger = realLogger;
            started = true;
        },
        stop,
        restart,
        /** Removes the handler from the process. For tests. */
        remove() {
            for (const signal of STOP_SIGNALS) {
                proc.off(signal, onSignal);
            }
        },
    };
}

/**
 * @typedef {object} StopHandler
 * @property {(logger: object) => void} useLogger - Logs through this logger from now on, and
 *     counts Butler SOS as started.
 * @property {(signal: string) => Promise<void>} stop - Stops Butler SOS, as a signal would.
 * @property {(startAgain: () => Promise<void>) => Promise<{outcome: 'restarted'|'stopping'|'refused',
 *     clean?: boolean}>} restart - Stops the services without exiting, then starts them again.
 * @property {() => void} remove - Removes the handler from the process.
 */

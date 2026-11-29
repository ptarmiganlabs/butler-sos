/**
 * What Butler SOS does when it is told to stop: Ctrl+C (SIGINT), or SIGTERM.
 *
 * Without a handler Node ends the process straight away with an error exit code, and the log
 * stops mid-stream: nothing says whether Butler SOS stopped or crashed. A service manager can't
 * tell either. The Windows service wrapper stops Butler SOS with Ctrl+C, `docker stop` and
 * systemd with SIGTERM.
 *
 * The handler logs that Butler SOS is stopping, runs the stop steps, logs that it stopped
 * cleanly, and exits 0. It stops well within the 15 seconds the Windows service gives it, and
 * the 10 seconds `docker stop` waits before it kills the process.
 *
 * Exit code 0 means a running Butler SOS was stopped. A stop that comes before startup has
 * finished, for example during `--check-config`, ends the process with 128 plus the signal's
 * number instead (130 for SIGINT, 143 for SIGTERM), as an interrupted command does. Otherwise an
 * interrupted config check would exit 0, which says the config is valid.
 *
 * No stop step exists yet: buffered data is not written out and destinations are not closed. A
 * graceful shutdown adds those as steps with {@link addStopStep}. Each step gets a share of
 * {@link STOP_DEADLINE_MS}, after which Butler SOS exits anyway.
 */

/** How long stopping may take before Butler SOS exits anyway. */
export const STOP_DEADLINE_MS = 10_000;

/** The signals that stop Butler SOS. */
export const STOP_SIGNALS = ['SIGINT', 'SIGTERM'];

/** The exit code of a process interrupted by a signal before it had started: 128 + its number. */
const INTERRUPTED_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 };

/** @type {{ name: string, run: () => (void|Promise<void>) }[]} */
const stopSteps = [];

/**
 * Adds a step to run when Butler SOS stops, after the ones added before it.
 *
 * @param {string} name - What the step does, for the log when it fails.
 * @param {() => (void|Promise<void>)} run - The step.
 * @returns {void}
 */
export function addStopStep(name, run) {
    stopSteps.push({ name, run });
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
 * Runs a step, giving up on it when it takes longer than its time.
 *
 * @param {() => (void|Promise<void>)} run - The step.
 * @param {number} timeoutMs - Its time.
 * @returns {Promise<'done'|'timeout'>} How it ended. A step that throws rejects.
 */
function runWithTimeout(run, timeoutMs) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve('timeout'), timeoutMs);
        timer.unref?.();
        Promise.resolve()
            .then(run)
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
 * Sets up the stop handler for the process.
 *
 * Call it once, as early as possible, so that a stop during startup is handled too. Until
 * {@link StopHandler.useLogger} is given the real logger, the lines go to the console, and a stop
 * counts as one before startup had finished.
 *
 * A second signal while Butler SOS is stopping ends it at once, with exit code 1, for when a
 * stop step hangs and the user presses Ctrl+C again.
 *
 * @param {object} [options] - Options, for tests.
 * @param {object} [options.proc] - The process: its `on`, `off`, `exit`, `stdout` and `stderr`.
 * @param {number} [options.deadlineMs] - How long stopping may take.
 * @returns {StopHandler} The handler.
 */
export function registerStopHandler({ proc = process, deadlineMs = STOP_DEADLINE_MS } = {}) {
    // Until the real logger exists, the console is the log.
    let logger = console;
    let started = false;
    let stopping = false;

    /**
     * Stops Butler SOS.
     *
     * @param {string} signal - The signal that asked for it.
     * @returns {Promise<void>} Resolves when the process has been told to exit.
     */
    const stop = async (signal) => {
        if (stopping) {
            logger.warn(`MAIN: Received ${signal} again while stopping. Exiting now.`);
            proc.exit(1);
            return;
        }
        stopping = true;

        const startedAt = Date.now();
        logger.info(`MAIN: Received ${signal}. Butler SOS is stopping.`);

        let clean = true;
        for (const step of stopSteps) {
            const left = deadlineMs - (Date.now() - startedAt);
            try {
                if ((await runWithTimeout(step.run, Math.max(left, 0))) === 'timeout') {
                    logger.warn(`MAIN: Stopping took too long, at "${step.name}". Exiting anyway.`);
                    clean = false;
                    break;
                }
            } catch (err) {
                logger.error(`MAIN: Stop step "${step.name}" failed: ${err?.message ?? err}`);
                clean = false;
            }
        }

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

        await closeFileTransports(logger, 2_000);
        await drainOutput(proc, 1_000);
        proc.exit(exitCode);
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
 * @property {() => void} remove - Removes the handler from the process.
 */

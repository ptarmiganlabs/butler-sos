/**
 * Writes to a console that has gone away are dropped, rather than crashing Butler SOS.
 *
 * Butler SOS logs to standard output and reports errors to standard error. When what these lead
 * to goes away, such as the terminal window Butler SOS runs in being closed, or a program that
 * reads its output ending, every write to them fails. With nothing listening for that, each
 * failure is an uncaught exception, and the uncaught exception handler itself writes to the
 * console again.
 *
 * Any error on these streams is taken to mean that the console is gone: a stream that has failed
 * once is not written to again anyway. Butler SOS goes on without a console. What it logs to
 * files is still written.
 */

/**
 * Drops writes to standard output and standard error once they have failed.
 *
 * @param {object} [options] - Options, for tests.
 * @param {object[]} [options.streams] - The console streams.
 * @returns {void}
 */
export function dropWritesToLostConsole({ streams = [process.stdout, process.stderr] } = {}) {
    for (const stream of streams) {
        stream.on('error', ignoreConsoleError);
    }
}

/**
 * Ignores an error on a console stream: the console is gone, and nothing can be told so.
 *
 * @returns {void}
 */
function ignoreConsoleError() {
    // Nothing to do: the console is gone, and the error is the only sign of it.
}

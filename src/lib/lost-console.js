/**
 * What Butler SOS does when its console goes away, rather than crashing on every write to it.
 *
 * Butler SOS logs to standard output and reports errors to standard error. When what these lead
 * to goes away, such as the terminal window Butler SOS runs in being closed, or a program that
 * reads its output ending, every write to them fails. With nothing listening for that, each
 * failure is an uncaught exception, and the uncaught exception handler itself writes to the
 * console again.
 *
 * Any error on these streams is taken to mean that the console is gone. Node keeps standard output
 * and standard error open after a failed write, so what Butler SOS logs is still written to them,
 * and each write fails again. Their errors are ignored from then on, and only the first decides
 * what happens:
 *
 * - with file logging on, Butler SOS carries on, logging to its log files, and says so there;
 * - otherwise, in a terminal, Butler SOS carries on without a console. Closing a terminal sends
 *   SIGHUP, which stops Butler SOS with the stop steps, and those must be able to finish;
 * - otherwise nothing would record what Butler SOS logs, as in a Docker container with file
 *   logging off, where the console is the log. Butler SOS exits with code 1, as it did before
 *   errors from a lost console were ignored, so that a restart policy starts it again.
 */

import { handleUncaughtException } from './process-safety-net.js';

/**
 * Ignores the errors of failed writes to standard output and standard error, and acts on the
 * first as the module describes.
 *
 * @param {object} [options] - Options, for tests.
 * @param {object[]} [options.streams] - The console streams.
 * @param {() => Promise<object>} [options.loadSettings] - Gives the globals.
 * @param {(err: unknown) => unknown} [options.crash] - Ends Butler SOS with exit code 1.
 * @returns {void}
 */
export function dropWritesToLostConsole({
    streams = [process.stdout, process.stderr],
    loadSettings = async () => (await import('../globals.js')).default,
    crash = handleUncaughtException,
} = {}) {
    let lost = false;
    for (const stream of streams) {
        stream.on('error', (err) => {
            if (lost) {
                return;
            }
            lost = true;
            void consoleLost(err, stream, loadSettings, crash);
        });
    }
}

/**
 * Acts on the first failed write to the console.
 *
 * @param {unknown} err - The error.
 * @param {{isTTY?: boolean}} stream - The stream that failed.
 * @param {() => Promise<object>} loadSettings - Gives the globals.
 * @param {(err: unknown) => unknown} crash - Ends Butler SOS with exit code 1.
 * @returns {Promise<void>}
 */
async function consoleLost(err, stream, loadSettings, crash) {
    let settings;
    try {
        settings = await loadSettings();
    } catch {
        // No settings: as if file logging were off.
    }
    if (logsToFile(settings)) {
        settings.logger.warn(
            `MAIN: The console Butler SOS writes to has gone away (${err?.code ?? err?.message ?? err}). Butler SOS carries on, and logs to its log files only.`
        );
        return;
    }
    if (stream.isTTY) {
        return;
    }
    await crash(err);
}

/**
 * Whether Butler SOS logs to files.
 *
 * @param {object} [settings] - The globals.
 * @returns {boolean} True when it has a logger and file logging is on.
 */
function logsToFile(settings) {
    try {
        return Boolean(settings?.logger) && settings.config?.get('Butler-SOS.fileLogging') === true;
    } catch {
        return false;
    }
}

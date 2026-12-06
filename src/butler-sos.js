// Load code from sub modules
import {
    handleStartupFailure,
    registerProcessSafetyNet,
    setGlobalsRef,
} from './lib/process-safety-net.js';
import { extensions } from '#extensions';
import { hasBeforeStop, runBeforeStop } from './lib/extensions/apply.js';
import { waitWithInvalidConfig } from './lib/invalid-config-wait.js';
import { redactSensitivePatterns } from './lib/secret-patterns.js';
import { registerStopHandler } from './lib/stop-handler.js';
import { registerShutdownSteps } from './lib/graceful-shutdown.js';
import { currentHttpServers, startServices } from './lib/start-services.js';
import { registerConfigReload } from './lib/config-reload.js';
import { dropWritesToLostConsole } from './lib/lost-console.js';

// Suppress experimental warnings
// https://stackoverflow.com/questions/55778283/how-to-disable-warnings-when-node-is-launched-via-a-global-shell-script
const originalEmit = process.emit;

/**
 * Custom implementation of the `process.emit` function to suppress specific Node.js warnings.
 *
 * This function intercepts emitted events and filters out two warning categories:
 * - ExperimentalWarning about the Fetch API
 * - DEP0169 (url.parse() deprecation) emitted by @influxdata/influxdb3-client.
 *   That package uses the legacy url.parse() API in its HTTP transport constructor.
 *   v2.2.0 is the latest release and the issue has not been fixed upstream.
 *   Note: This suppression is process-wide for DEP0169. Butler-SOS itself does not
 *   call url.parse() directly — all DEP0169 emissions come from third-party dependencies.
 *   Using process.emit (rather than process.emitWarning) ensures the filter works in
 *   SEA binaries where the built-in url module may hold a reference to the original
 *   process.emitWarning captured before any JavaScript-level override can take effect.
 *
 * @param {string} name - The name of the event being emitted.
 * @param {object} data - The data associated with the event. Expected to be an object containing
 *                        warning details when the event name is `warning`.
 * @param {...*} args - Additional arguments passed to the event handler.
 * @returns {boolean} `false` if the warning is suppressed; otherwise, the result of the original
 *                    `process.emit` function.
 */
process.emit = function (name, data, ...args) {
    if (name === `warning` && typeof data === `object`) {
        // Suppress ExperimentalWarning: Fetch API
        if (data.name === `ExperimentalWarning` && data.message.includes(`Fetch API`)) {
            return false;
        }
        // Suppress DEP0169: url.parse() deprecation (from @influxdata/influxdb3-client)
        if (data.code === `DEP0169`) {
            return false;
        }
    }
    return originalEmit.apply(process, arguments);
};

/**
 * Delays execution for the specified amount of time.
 *
 * @param {number} ms - The number of milliseconds to sleep.
 * @returns {Promise<void>} A promise that resolves after the specified time has elapsed.
 */
async function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Starts Butler SOS's services again, after a config reload has stopped them and put the new
 * config in place.
 *
 * @param {{changedSettings: string[]}} reload - The settings that changed.
 * @returns {Promise<void>} Resolves when the services have started.
 */
async function startServicesAfterReload(reload) {
    const globals = (await import('./globals.js')).default;
    await startServices(globals, { reload });
}

/**
 * Main application entry point that initializes and starts all Butler SOS services.
 *
 * This function initializes globals, sets up logging, starts UDP servers for user events
 * and log events, and initializes various metrics collection services based on configuration.
 *
 * @returns {Promise<void>} A promise that resolves when initialization is complete.
 */
async function mainScript() {
    // Set env variable to indicate that it is ok to change config settings
    process.env.ALLOW_CONFIG_MUTATIONS = 'true';

    // Load globals dynamically/async to ensure singleton pattern works
    const settingsObj = (await import('./globals.js')).default;
    const globals = await settingsObj.init();

    // Hand globals to the process-level safety net so uncaught errors and unhandled
    // rejections are logged through the real logger rather than console.error.
    setGlobalsRef(globals);

    // Stop messages go to the real logger from here on, in the "config not valid" state too, and a
    // stop from here on exits 0. Before this point (a --check-config run, say), a stop is an
    // interruption and exits 130 or 143.
    stopHandler.useLogger(globals.logger);

    // A config that is not valid, under --on-invalid-config wait: start nothing, and stay up.
    if (globals.configValid === false) {
        waitWithInvalidConfig(globals);
        return;
    }

    globals.logger.verbose(`START: Globals init done: ${globals.initialised}`);

    // Ensure that initialisation of globals is complete
    // Sleep 5 seconds otherwise to allow globals to be initialised
    /**
     * Helper function for sleeping/delaying within the mainScript function.
     *
     * @param {number} ms - The number of milliseconds to sleep.
     * @returns {Promise<void>} A promise that resolves after the specified time has elapsed.
     */
    function sleepLocal(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    if (!globals.initialised) {
        globals.logger.info('START: Sleeping 5 seconds to allow globals to be initialised.');
        globals.logger.info('5...');
        await sleepLocal(1000);
        globals.logger.info('4...');
        await sleepLocal(1000);
        globals.logger.info('3...');
        await sleepLocal(1000);
        globals.logger.info('2...');
        await sleepLocal(1000);
        globals.logger.info('1...');
        await sleepLocal(1000);
    } else {
        globals.logger.info('START: Globals initialised - all good.');
    }

    await startServices(globals);

    // A config reload is taken from now on.
    configReloader.servicesStarted();
}

// ---------------------------------------------------------------------------
// Process-level safety net: catch any error that escapes all try/catch blocks.
// Registered before mainScript() so failures during startup are captured too.
// ---------------------------------------------------------------------------
registerProcessSafetyNet();

// Writes to a console that has gone away, such as a closed terminal window, fail, and their errors
// are ignored, rather than each one becoming an uncaught exception. What is logged to files still
// is written. When nothing else records the log, outside a terminal, Butler SOS exits with code 1
// instead.
dropWritesToLostConsole();

// Ctrl+C and SIGTERM stop Butler SOS cleanly: it logs that it is stopping and that it stopped, and
// exits 0. The Windows service wrapper stops it with Ctrl+C, and docker stop and systemd with
// SIGTERM. Registered before mainScript() so that a stop during startup is handled too.
const stopHandler = registerStopHandler();

// What a stop does: stop taking in events, stop the pollers, process the events already received,
// write out buffered data, and close the connections, within the stop handler's deadline. Each
// step stops only what has started, so a stop during startup is safe too. A variant build's stop
// step, if it has one, runs before the connections close; the stock build has none.
registerShutdownSteps({
    httpServers: currentHttpServers,
    extensionStop: hasBeforeStop(extensions)
        ? async (run) => {
              try {
                  await runBeforeStop(extensions, run);
              } catch (err) {
                  // The message only, not a stack: it goes into the stop step's one-line error.
                  throw new Error(redactSensitivePatterns(err?.message ?? String(err)));
              }
          }
        : undefined,
});

// SIGHUP, and a change to the config file when it is watched, reload the config: the services
// stop as they would for a stop, and start again with the new config. In a terminal, SIGHUP
// stops Butler SOS instead. Registered before mainScript() so that a SIGHUP during startup is
// answered by Butler SOS, not by Node's default of exiting at once.
const configReloader = registerConfigReload({
    stopHandler,
    startServices: startServicesAfterReload,
});

// A startup failure must exit non-zero. Without this catch the rejection falls through to
// the unhandledRejection handler, which by design logs and keeps running — so nothing is
// listening, the event loop drains, and the process exits 0. Docker `restart: on-failure`
// and systemd `Restart=on-failure` both read that as a clean shutdown and never restart.
//
// handleStartupFailure is used rather than logFatal because it is hardened for the pre-init
// case: startup can fail before globals (and its logger) exist. It reports an expected refusal
// to start as one line, and hands anything else to handleUncaughtException.
mainScript().catch(handleStartupFailure);

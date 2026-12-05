/**
 * Reloading the config file while Butler SOS runs.
 *
 * A reload is asked for with SIGHUP, on Linux and macOS when Butler SOS does not run in a
 * terminal, or, when `Butler-SOS.configReload.watchFile` is true, by saving the config file, on
 * every platform. It:
 *
 * 1. loads the config file again and checks it as startup does. A file that fails a check is
 *    reported, and Butler SOS keeps running on the config it has;
 * 2. compares it with the config Butler SOS runs on. When no setting has changed, nothing
 *    happens;
 * 3. otherwise stops every service with the stop steps, without exiting, as a stop would: what
 *    Butler SOS holds in memory is written out first. It then puts the new config in place, and
 *    starts the services again. Services that fail to start again end Butler SOS with exit code
 *    1, as they would at startup.
 *
 * One reload runs at a time. A reload asked for while one runs follows it, and one asked for
 * while Butler SOS starts is done once it has started.
 *
 * In a terminal, SIGHUP is what closing the terminal sends, so there it stops Butler SOS, as it
 * always has, now with the stop steps.
 */

import fs from 'fs';
import tty from 'tty';
import { isDeepStrictEqual } from 'util';

import globals from '../globals.js';
import { loadConfigForReload } from './globals/config-loader.js';
import { renderConfigReport } from './config-error-format.js';
import { handleStartupFailure } from './process-safety-net.js';
import { fileFingerprint } from './util/file-fingerprint.js';

/** How often the config file is looked at for a change, when watching it is turned on. */
export const CONFIG_WATCH_INTERVAL_MS = 2_000;

/**
 * How long a changed config file must stay as it is before it is reloaded. An editor can save a
 * file in more than one write.
 */
export const CONFIG_WATCH_SETTLE_MS = 1_000;

/** The signal that asks for a reload, where there is one. Windows has none. */
export const RELOAD_SIGNAL = 'SIGHUP';

/**
 * Whether Butler SOS runs in a terminal: whether its standard input, output or error is one.
 *
 * @returns {boolean} True in a terminal.
 */
function runsInTerminal() {
    return [0, 1, 2].some((fd) => tty.isatty(fd));
}

/** Asks for a reload, once {@link registerConfigReload} has set it up. */
let requestReload = null;

/** The config file watch, while it runs. */
let watch = null;

/**
 * Whether a value is an object to compare setting by setting, rather than as a whole.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} True for an object that is not an array.
 */
function isSection(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The settings that differ between two configs, as dotted paths, in alphabetical order. A list
 * that differs in any way is one changed setting.
 *
 * Only the names are returned, never the values, as these may be passwords or API keys.
 *
 * @param {object} current - The config Butler SOS runs on.
 * @param {object} next - The reloaded config.
 * @param {string} [prefix] - The path of the section compared. For the recursion.
 * @returns {string[]} The settings that changed, were added or were removed.
 */
export function diffConfig(current, next, prefix = '') {
    const keys = new Set([...Object.keys(current ?? {}), ...Object.keys(next ?? {})]);
    const changed = [];
    for (const key of [...keys].sort((a, b) => a.localeCompare(b, 'en'))) {
        const path = prefix ? `${prefix}.${key}` : key;
        const before = current?.[key];
        const after = next?.[key];
        if (isSection(before) && isSection(after)) {
            changed.push(...diffConfig(before, after, path));
        } else if (!isDeepStrictEqual(before, after)) {
            changed.push(path);
        }
    }
    return changed;
}

/**
 * The closing line of the report on a reloaded config that is not valid.
 *
 * @param {number} count - How many problems the report lists.
 * @returns {string} The line.
 */
function keepRunningLine(count) {
    return `Fix ${count === 1 ? 'this' : 'these'} and reload again. Until then Butler SOS keeps running on the config it has.`;
}

/**
 * Creates what reloads the config.
 *
 * @param {object} deps - What it works with.
 * @param {{restart: (startAgain: () => Promise<void>) => Promise<{outcome: string, clean?:
 *     boolean}>}} deps.stopHandler - The stop handler, which stops the services and starts them
 *     again.
 * @param {(reload: {changedSettings: string[]}) => Promise<void>} deps.startServices - Starts
 *     the services, after a reload.
 * @param {object} [deps.settings] - The globals.
 * @param {typeof loadConfigForReload} [deps.load] - Loads and checks the config file.
 * @param {(err: unknown) => unknown} [deps.startFailed] - Ends Butler SOS when its services fail
 *     to start again, as a failure at startup does.
 * @returns {{reload: (reason: string) => Promise<string>, servicesStarted: () => void}} `reload`
 *     reloads the config, and resolves with how it went: `'reloaded'`, `'unchanged'`,
 *     `'invalid'`, `'failed'`, `'stopping'`, `'refused'`, `'waiting'` or `'starting'`. It never
 *     rejects. `servicesStarted` says that startup has finished, so that reloads are taken from
 *     then on, and does a reload asked for during startup.
 */
export function createConfigReloader({
    stopHandler,
    startServices,
    settings = globals,
    load = loadConfigForReload,
    startFailed = handleStartupFailure,
}) {
    let started = false;
    let running = null;
    let pendingReason = null;
    /** A reload asked for while Butler SOS started, done once it has. */
    let reasonDuringStartup = null;

    /**
     * Logs that a reload is not done now because Butler SOS is not running its services yet, or
     * not at all. One asked for during startup is done once startup has finished.
     *
     * @param {string} reason - What asked for the reload.
     * @returns {'waiting'|'starting'} Why it was not done now.
     */
    const notRunning = (reason) => {
        const log = settings.logger ?? console;
        if (settings.configValid === false) {
            log.warn(
                `CONFIG RELOAD: Asked to reload the config (${reason}), but Butler SOS is waiting for a valid config and has started none of its services. Fix the config file, then restart Butler SOS.`
            );
            return 'waiting';
        }
        reasonDuringStartup = reason;
        log.info(
            `CONFIG RELOAD: Asked to reload the config (${reason}) while Butler SOS is still starting. It is reloaded once Butler SOS has started.`
        );
        return 'starting';
    };

    /**
     * Reloads the config once.
     *
     * @param {string} reason - What asked for the reload, for the log.
     * @returns {Promise<string>} How it went.
     */
    const reloadOnce = async (reason) => {
        if (!started || settings.configValid === false) {
            return notRunning(reason);
        }
        const log = settings.logger;
        log.info(`CONFIG RELOAD: Reloading the config file ${settings.configFile} (${reason}).`);

        // What is about to be read, so that the file watch does not ask again for the same file.
        settings.configFileFingerprint = fileFingerprint(settings.configFile);
        // Startup logged the same lines at info already, such as which empty settings are taken
        // as empty lists, so here they go to verbose. Warnings stay warnings.
        const { config: next, problems } = await load(settings, {
            info: log.verbose.bind(log),
            warn: log.warn.bind(log),
        });
        if (problems.length > 0) {
            log.error(
                `CONFIG RELOAD: ${renderConfigReport(settings.configFile, problems, { closing: keepRunningLine })}`
            );
            return 'invalid';
        }

        const changedSettings = diffConfig(settings.config, next);
        if (changedSettings.length === 0) {
            log.info('CONFIG RELOAD: No setting has changed, so nothing is restarted.');
            return 'unchanged';
        }
        log.info(
            `CONFIG RELOAD: ${changedSettings.length} setting(s) changed: ${changedSettings.join(', ')}. Restarting Butler SOS's services to use them.`
        );

        let result;
        try {
            result = await stopHandler.restart(async () => {
                await settings.applyReloadedConfig(next);
                await startServices({ changedSettings });
            });
        } catch (err) {
            // Some services run and others do not. A failure at startup ends Butler SOS, so that a
            // restart policy starts it again, and so does this one.
            log.error(
                `CONFIG RELOAD: Starting the services again failed: ${settings.getErrorMessage?.(err) ?? err?.message ?? err}. Butler SOS exits, as it would at startup.`
            );
            await startFailed(err);
            return 'failed';
        }

        if (result.outcome === 'refused') {
            log.warn('CONFIG RELOAD: Butler SOS is stopping, so the config is not reloaded.');
            return 'refused';
        }
        if (!result.clean) {
            log.warn(
                'CONFIG RELOAD: Not every stop step finished, so some of the data Butler SOS held in memory may have been lost.'
            );
        }
        if (result.outcome === 'stopping') {
            log.info(
                'CONFIG RELOAD: Butler SOS began to stop while its services stopped, so they are not started again.'
            );
            return 'stopping';
        }
        log.info('CONFIG RELOAD: Done. Butler SOS runs on the reloaded config.');
        return 'reloaded';
    };

    /**
     * Reloads the config, after the reload under way, if there is one. Never rejects: an error
     * the reload did not expect is logged, and Butler SOS keeps the config it has.
     *
     * @param {string} reason - What asked for the reload, for the log.
     * @returns {Promise<string>} How the last reload went.
     */
    const reload = (reason) => {
        if (running) {
            pendingReason = reason;
            return running;
        }
        running = (async () => {
            let outcome;
            let next = reason;
            try {
                while (next) {
                    try {
                        outcome = await reloadOnce(next);
                    } catch (err) {
                        (settings.logger ?? console).error(
                            `CONFIG RELOAD: Reloading the config failed: ${settings.getErrorMessage?.(err) ?? err?.message ?? err}. Butler SOS keeps running on the config it has.`
                        );
                        outcome = 'failed';
                    }
                    next = pendingReason;
                    pendingReason = null;
                }
            } finally {
                running = null;
                pendingReason = null;
            }
            return outcome;
        })();
        return running;
    };

    return {
        reload,
        /**
         * Says that startup has finished, so that reloads are taken from now on, and does a
         * reload asked for during startup.
         *
         * @returns {void}
         */
        servicesStarted() {
            started = true;
            if (reasonDuringStartup) {
                const reason = reasonDuringStartup;
                reasonDuringStartup = null;
                void reload(reason);
            }
        },
    };
}

/**
 * Sets up config reloads: SIGHUP asks for one, except on Windows, which has no such signal, and
 * the config file watch, when it is turned on, asks for one when the file changes.
 *
 * In a terminal, SIGHUP stops Butler SOS instead, with the stop steps. Closing a terminal window
 * sends SIGHUP to what runs in it, and that has always ended Butler SOS. Were it a reload there,
 * Butler SOS would go on running unseen, without a console, holding its ports.
 *
 * Call it once, early, so that a SIGHUP during startup is handled here rather than by Node's
 * default of ending the process at once.
 *
 * @param {object} deps - What reloading works with, as {@link createConfigReloader} takes them.
 * @param {object} [deps.proc] - The process. For tests.
 * @param {string} [deps.platform] - The platform. For tests.
 * @param {() => boolean} [deps.inTerminal] - Whether Butler SOS runs in a terminal. For tests.
 * @returns {{reload: (reason: string) => Promise<string>, servicesStarted: () => void}} The
 *     reloader.
 */
export function registerConfigReload({
    proc = process,
    platform = process.platform,
    inTerminal = runsInTerminal,
    ...deps
}) {
    const reloader = createConfigReloader(deps);
    requestReload = reloader.reload;
    const settings = deps.settings ?? globals;
    const stopOnSignal = inTerminal();

    /**
     * Asks for a reload, for the signal. In a terminal, stops Butler SOS instead.
     *
     * @returns {void}
     */
    const onReloadSignal = () => {
        if (stopOnSignal) {
            (settings.logger ?? console).info(
                `CONFIG RELOAD: Received ${RELOAD_SIGNAL} while running in a terminal, where it is what closing the terminal sends. Butler SOS stops rather than reloading its config. To reload the config of Butler SOS run in a terminal, turn on Butler-SOS.configReload.watchFile.`
            );
            deps.stopHandler.stop(RELOAD_SIGNAL).catch(() => proc.exit(1));
            return;
        }
        void reloader.reload(RELOAD_SIGNAL);
    };
    if (platform !== 'win32') {
        proc.on(RELOAD_SIGNAL, onReloadSignal);
    }
    return reloader;
}

/**
 * Starts watching the config file, when `Butler-SOS.configReload.watchFile` is true, and asks for
 * a reload when the file changes. Otherwise stops a watch that runs.
 *
 * The file is looked at every {@link CONFIG_WATCH_INTERVAL_MS}, which also works for a file on a
 * network share or mounted into a Docker container. A change is reloaded once the file has stayed
 * as it is for {@link CONFIG_WATCH_SETTLE_MS}, and only when its content differs from what was
 * last loaded. A change made while the services restarted is caught when the watch starts again.
 *
 * Only the config file itself is watched, not other files node-config may merge into it.
 *
 * @param {object} [settings] - The globals.
 * @param {object} [options] - Options, for tests.
 * @param {number} [options.intervalMs] - How often the file is looked at.
 * @param {number} [options.settleMs] - How long a changed file must stay as it is.
 * @returns {void}
 */
export function startConfigFileWatch(
    settings = globals,
    { intervalMs = CONFIG_WATCH_INTERVAL_MS, settleMs = CONFIG_WATCH_SETTLE_MS } = {}
) {
    stopConfigFileWatch();
    const enabled =
        settings.config.has('Butler-SOS.configReload.watchFile') &&
        settings.config.get('Butler-SOS.configReload.watchFile') === true;
    if (!enabled || !requestReload || !settings.configFile) {
        return;
    }

    const file = settings.configFile;
    // Startup takes the fingerprint before it reads the file, so that a change saved while
    // Butler SOS started is reloaded below. Taken here only when startup did not.
    settings.configFileFingerprint ??= fileFingerprint(file);

    /** Asks for a reload when the file's content differs from what was last loaded. */
    const reloadIfChanged = () => {
        const fingerprint = fileFingerprint(file);
        if (fingerprint && fingerprint !== settings.configFileFingerprint) {
            void requestReload('the config file changed');
        }
    };

    const current = {
        file,
        timer: null,
        /**
         * Waits for the file to settle after a change, then looks at it.
         *
         * @param {fs.Stats} now - The file as it is.
         * @param {fs.Stats} before - The file as it was.
         */
        listener: (now, before) => {
            if (now.mtimeMs === before.mtimeMs && now.size === before.size) {
                return;
            }
            clearTimeout(current.timer);
            current.timer = setTimeout(reloadIfChanged, settleMs);
            current.timer.unref?.();
        },
    };
    watch = current;
    fs.watchFile(file, { interval: intervalMs, persistent: false }, current.listener);
    settings.logger.verbose?.(`CONFIG RELOAD: Watching the config file ${file} for changes.`);

    // A change made while the services were stopped.
    current.timer = setTimeout(reloadIfChanged, 0);
    current.timer.unref?.();
}

/**
 * Stops watching the config file. Does nothing when it is not watched.
 *
 * @returns {void}
 */
export function stopConfigFileWatch() {
    if (!watch) {
        return;
    }
    fs.unwatchFile(watch.file, watch.listener);
    clearTimeout(watch.timer);
    watch = null;
}

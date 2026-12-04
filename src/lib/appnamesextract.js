// Get app names from the Qlik Repository Service (QRS) API
import qrsInteract from 'qrs-interact';
import clonedeep from 'lodash.clonedeep';

import globals from '../globals.js';
import { logError } from './log-error.js';
import { startIntervalTask } from './util/interval-task.js';

/** The running app name extraction, if there is one. */
let appNamesTask = null;

/**
 * Records a failed app-names extraction attempt in the error tracker.
 * The error tracker handles both in-memory counting and InfluxDB writes.
 *
 * @param {string} hostname - The QRS host that was queried
 * @param {Error|null} [err] - The original error object, used to derive error_category for InfluxDB
 *
 * @returns {Promise<void>}
 */
async function trackAppNamesFailure(hostname, err = null) {
    await globals.errorTracker.incrementError(
        'APP_NAMES_EXTRACT',
        hostname || '',
        {
            host: hostname || '',
        },
        err
    );
}

/**
 * Waits for `promise`, or until `signal` is aborted, whichever comes first.
 *
 * The QRS client cannot cancel a request. Stopping Butler SOS then gives up waiting for it
 * instead: the request is left to finish on its own, and what it returns is not used.
 *
 * @param {Promise<unknown>} promise - What to wait for.
 * @param {AbortSignal} [signal] - Ends the wait when aborted.
 * @returns {Promise<unknown>} Settles as `promise` does, or rejects with the signal's reason.
 */
function untilAborted(promise, signal) {
    if (!signal) return promise;

    return new Promise((resolve, reject) => {
        /**
         * Ends the wait with the signal's reason.
         *
         * @returns {void}
         */
        const onAbort = () => reject(signal.reason);
        if (signal.aborted) {
            onAbort();
            return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
        void promise
            .then(resolve, reject)
            .finally(() => signal.removeEventListener('abort', onAbort));
    });
}

/**
 * Retrieves application names from the Qlik Repository Service (QRS) API.
 *
 * This function connects to the Qlik Sense repository database and fetches
 * information about all available applications. It stores the app information
 * (id, name, description) in the global appNames variable for use throughout
 * the Butler SOS application.
 *
 * @param {AbortSignal} [signal] - Gives up waiting for the repository when aborted, as Butler
 *     SOS stops. The app names are then left as they were.
 * @returns {Promise<void>}
 */
export async function getAppNames(signal) {
    globals.logger.verbose(`APP NAMES: Start getting app names from repository db`);

    // Set up Sense repository service configuration
    const configQRS = {
        hostname: globals.config.get('Butler-SOS.appNames.hostIP'),
        portNumber: 4242,
        certificates: {
            certFile: globals.certPath,
            keyFile: globals.keyPath,
        },
    };

    configQRS.headers = {
        'X-Qlik-User': 'UserDirectory=Internal; UserId=sa_repository',
    };

    const qrsInteractInstance = new qrsInteract(configQRS);

    const appList = [];

    try {
        const result = await untilAborted(qrsInteractInstance.Get('app'), signal);

        result.body.forEach((element) => {
            appList.push({
                id: element.id,
                name: element.name,
                description: element.description,
            });
        }, this);

        globals.logger.verbose(`APP NAMES: Number of apps: ${appList.length}`);
        globals.logger.debug(`APP NAMES: App list JSON: ${JSON.stringify(appList)}`);

        // Only set the global app names variable once all app names have been successfully retrieved
        globals.appNames = clonedeep(appList);

        globals.logger.verbose('APP NAMES: Done getting app names from repository db');
    } catch (err) {
        // Only the wait that stopping ended; any other error is counted and logged.
        if (signal?.aborted && err === signal.reason) {
            globals.logger.verbose(
                'APP NAMES: Gave up on getting app names from the repository db: Butler SOS is stopping'
            );
            return;
        }

        const hostname = globals.config.get('Butler-SOS.appNames.hostIP');
        await trackAppNamesFailure(hostname, err);

        logError('APP NAMES: Error getting app names', err);
    }
}

/**
 * Sets up a timer for periodically retrieving app names from the Qlik Repository Service.
 *
 * This function initializes a timer that calls getAppNames() at regular intervals
 * specified by the Butler-SOS.appNames.extractInterval configuration setting.
 * This ensures that the Butler SOS application always has up-to-date information
 * about Qlik Sense applications.
 *
 * @returns {void}
 */
export function setupAppNamesExtractTimer() {
    // A timer started twice must not leave the first one running unseen.
    void appNamesTask?.stop();

    // Configure timer for getting app names data
    appNamesTask = startIntervalTask((signal) => {
        globals.logger.verbose('APP NAMES: Event started: Get app names');

        return getAppNames(signal);
    }, globals.config.get('Butler-SOS.appNames.extractInterval'));
}

/**
 * Stops getting app names from the Qlik Sense repository.
 *
 * No new request starts, and the returned promise resolves once a request that was under way
 * has finished, or has been given up on after a short grace time. Does nothing when the timer
 * is not running.
 *
 * @returns {Promise<void>} Resolves when the timer has stopped.
 */
export async function stopAppNamesExtractTimer() {
    const task = appNamesTask;
    appNamesTask = null;
    await task?.stop();
}

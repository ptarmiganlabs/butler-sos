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
 * Retrieves application names from the Qlik Repository Service (QRS) API.
 *
 * This function connects to the Qlik Sense repository database and fetches
 * information about all available applications. It stores the app information
 * (id, name, description) in the global appNames variable for use throughout
 * the Butler SOS application.
 *
 * @returns {Promise<void>}
 */
export async function getAppNames() {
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
        const result = await qrsInteractInstance.Get('app');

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
    appNamesTask = startIntervalTask(() => {
        globals.logger.verbose('APP NAMES: Event started: Get app names');

        return getAppNames();
    }, globals.config.get('Butler-SOS.appNames.extractInterval'));
}

/**
 * Stops getting app names from the Qlik Sense repository.
 *
 * No new request starts, and the returned promise resolves once a request that was under way
 * has finished. Does nothing when the timer is not running.
 *
 * @returns {Promise<void>} Resolves when the timer has stopped.
 */
export async function stopAppNamesExtractTimer() {
    const task = appNamesTask;
    appNamesTask = null;
    await task?.stop();
}

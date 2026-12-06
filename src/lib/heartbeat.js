import later from '@breejs/later';
import axios from 'axios';
import globals from '../globals.js';

/** The running heartbeat schedule, if there is one: `later.setInterval`'s handle. */
let heartbeatSchedule = null;

/**
 * Shows the heartbeat URL in a log line without the parts that can hold a secret (#1546).
 *
 * Heartbeat services identify the check by a secret in the URL: in the path (a healthchecks.io
 * ping id, an Uptime Kuma push token), in the query string, or as a user name and password.
 * Only the scheme, host and port are kept. A URL that cannot be parsed is not shown at all.
 *
 * @param {string} remoteURL - The heartbeat URL from the config file
 * @returns {string} Text that is safe to log
 */
function heartbeatURLForLog(remoteURL) {
    let url;
    try {
        url = new URL(remoteURL);
    } catch {
        return '(not a valid URL)';
    }

    const hasMore =
        url.username !== '' ||
        url.password !== '' ||
        url.pathname !== '/' ||
        url.search !== '' ||
        url.hash !== '';
    // Only http(s), ws(s) and ftp URLs have an origin. For any other scheme it is the text
    // "null", so the scheme and host are put together here instead.
    let base = url.origin;
    if (base === 'null') base = url.host === '' ? url.protocol : `${url.protocol}//${url.host}`;
    return hasMore ? `${base} (rest of the URL is not logged)` : base;
}

/**
 * Sends a heartbeat GET request to a remote URL.
 *
 * @param {string} remoteURL - The URL to send the heartbeat request to
 * @param {object} logger - Logger object for logging success or errors
 * @returns {void}
 */
const callRemoteURL = function callRemoteURL(remoteURL, logger) {
    axios
        .get(remoteURL)
        .then((response) => {
            // handle success
            logger.debug(`HEARTBEAT: Sent heartbeat to ${heartbeatURLForLog(remoteURL)}`);
        })
        .catch((error) => {
            // Heartbeat failed
            logger.error(`HEARTBEAT: Error sending heartbeat: ${globals.getErrorMessage(error)}`);
        });
};

/**
 * Sets up a scheduled timer for sending heartbeat requests to a remote URL.
 *
 * This function configures a scheduled timer based on the frequency specified in the
 * configuration. It also performs an initial heartbeat request immediately.
 *
 * @param {object} config - Configuration object with heartbeat settings
 * @param {object} logger - Logger object for logging debug info and errors
 * @returns {void}
 */
export function setupHeartbeatTimer(config, logger) {
    try {
        logger.debug(
            `HEARTBEAT: Setting up heartbeat to remote: ${heartbeatURLForLog(
                config.get('Butler-SOS.heartbeat.remoteURL')
            )}`
        );

        const sched = later.parse.text(config.get('Butler-SOS.heartbeat.frequency'));

        // A heartbeat started twice must not leave the first one running unseen.
        stopHeartbeatTimer();

        heartbeatSchedule = later.setInterval(() => {
            callRemoteURL(config.get('Butler-SOS.heartbeat.remoteURL'), logger);
        }, sched);

        // Do an initial ping to the remote URL
        callRemoteURL(config.get('Butler-SOS.heartbeat.remoteURL'), logger);
    } catch (err) {
        logger.error(`HEARTBEAT: Error ${globals.getErrorMessage(err)}`);
    }
}

/**
 * Stops sending heartbeats. Does nothing when no heartbeat is scheduled.
 *
 * A heartbeat request that is already on its way is left to finish: it only tells the remote
 * end that Butler SOS was alive, and nothing waits for its answer.
 *
 * @returns {void}
 */
export function stopHeartbeatTimer() {
    heartbeatSchedule?.clear();
    heartbeatSchedule = null;
}

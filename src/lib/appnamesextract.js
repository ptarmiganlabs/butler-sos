// Get app names from the Qlik Repository Service (QRS) API
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import clonedeep from 'lodash.clonedeep';

import globals from '../globals.js';
import { createCertificateOptions, getCertificates } from './cert-utils.js';
import { logError } from './log-error.js';
import { startIntervalTask } from './util/interval-task.js';
import { escapeControlCharacters } from './util/log-text.js';

/** The port QRS listens on. */
const QRS_PORT = 4242;

/**
 * How long to wait for QRS to start answering, and then for each next part of its answer.
 *
 * QRS answers with every app in one list, which takes a large site a while to put together: far
 * more than the 5 seconds a health check gets. Giving up too early would leave such a site without
 * app names, while waiting longer costs little, as the names already read stay in use. A minute is
 * also the time between two reads in the config template.
 */
const REQUEST_TIMEOUT_MS = 60 * 1000;

/** How often the log says what to do about a certificate that keeps failing the check. */
const CERTIFICATE_HELP_INTERVAL_MS = 60 * 60 * 1000;

/** The error codes of a certificate that another CA issued than the one in the CA file. */
const OTHER_CA_CODES = new Set([
    'CERT_SIGNATURE_FAILURE',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_GET_ISSUER_CERT',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

/** How many of the names in a certificate a log line lists. */
const MAX_NAMES_LOGGED = 10;

/** The running app name extraction, if there is one. */
let appNamesTask = null;

/**
 * The certificate problem the log last explained, and when. Null when there is none.
 *
 * @type {{problem: string, loggedAt: number}|null}
 */
let explainedProblem = null;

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
    // The host names the counter, in the log and in InfluxDB. With --skip-config-verification it can
    // be an address with a password in it, as in user:password@host.
    const host = String(hostname ?? '').replace(/^.*@/s, '');

    await globals.errorTracker.incrementError('APP_NAMES_EXTRACT', host, { host }, err);
}

/**
 * Asks QRS for the list of all apps.
 *
 * Whether the server's certificate is checked follows the same setting as the health checks,
 * `Butler-SOS.serversToMonitor.rejectUnauthorized`.
 *
 * The request carries the client certificate and the name of a service account. It therefore goes
 * straight to the configured host: not through a proxy set in the environment, and not to an
 * address that a redirect names.
 *
 * @param {string} host - The QRS host.
 * @param {AbortSignal} [signal] - Aborts the request.
 * @returns {Promise<object[]>} The apps, as QRS describes them.
 * @throws {Error} When the request fails, or the answer is not a list.
 */
async function fetchApps(host, signal) {
    const options = createCertificateOptions();
    const cert = getCertificates(options);

    // QRS wants the same 16 characters in the URL and in a header.
    const xrfkey = crypto.randomBytes(8).toString('hex');

    const response = await axios.request({
        url: `https://${host}:${QRS_PORT}/qrs/app?xrfkey=${xrfkey}`,
        method: 'get',
        headers: {
            'X-Qlik-User': 'UserDirectory=Internal; UserId=sa_repository',
            'X-Qlik-Xrfkey': xrfkey,
        },
        httpsAgent: new https.Agent({
            cert: cert.cert,
            key: cert.key,
            ca: cert.ca,
            passphrase: options.CertificatePassphrase,
            rejectUnauthorized: globals.config.get(
                'Butler-SOS.serversToMonitor.rejectUnauthorized'
            ),
        }),
        timeout: REQUEST_TIMEOUT_MS,
        maxRedirects: 0,
        proxy: false,
        /**
         * Tells whether QRS answered the question.
         *
         * @param {number} status - The HTTP status.
         * @returns {boolean} True for 200, the only status that comes with the list.
         */
        validateStatus: (status) => status === 200,
        signal,
    });

    // Axios hands over an answer that is not JSON as text, without an error.
    if (!Array.isArray(response.data)) {
        throw new TypeError(`The answer from ${host}:${QRS_PORT} is not a list of apps`);
    }

    return response.data;
}

/**
 * Lists what the server's certificate is valid for, for the log. Nothing else in the certificate
 * is used.
 *
 * Node's own message leaves the host names out when the host is an IP address, which is when they
 * are needed most.
 *
 * @param {object} [cert] - The server's certificate, as Node adds it to the error.
 * @returns {string} The host names and IP addresses, or an empty string when there are none.
 */
function namesInCertificate(cert) {
    const dnsNames = [];
    const addresses = [];
    // Such as `DNS:qs1.example.com, IP Address:10.0.0.5`. Node puts a value with a comma or
    // another odd character in quotes, as JSON.
    const altNames = String(cert?.subjectaltname ?? '');
    const nextEntry = /([^:,]+):("(?:[^"\\]|\\.)*"|[^,]*)(?:, |$)/y;
    for (let entry = nextEntry.exec(altNames); entry; entry = nextEntry.exec(altNames)) {
        const [, type, value] = entry;
        if (type === 'DNS') dnsNames.push(value);
        if (type === 'IP Address') addresses.push(value);
    }

    // As in the check itself, the certificate's common name counts only without DNS names.
    const hostNames = dnsNames.length > 0 ? dnsNames : [cert?.subject?.CN ?? []].flat();
    const all = [...hostNames, ...addresses];
    const listed = all
        .slice(0, MAX_NAMES_LOGGED)
        // 253 characters is the longest a host name can be.
        .map((name) => escapeControlCharacters(name.slice(0, 253)));
    const others = all.length - listed.length;

    return listed.join(', ') + (others > 0 ? ` and ${others} more` : '');
}

/**
 * Says why the server's certificate did not pass the check, and what to do about it.
 *
 * @param {string} host - The QRS host.
 * @param {Error} err - The error.
 * @returns {string|null} The explanation, or null when the error is about something else.
 */
function explainCertificateProblem(host, err) {
    const code = err?.code;

    if (code === 'ERR_TLS_CERT_ALTNAME_INVALID') {
        const names = namesInCertificate(err.cause?.cert);
        const validFor = names ? `, only for ${names}` : '';
        return `is not valid for "${host}"${validFor}. Set Butler-SOS.appNames.hostIP to a host name that the certificate is valid for, usually the server's full host name.`;
    }

    if (OTHER_CA_CODES.has(code)) {
        return 'was not issued by the CA in the file that Butler-SOS.cert.clientCertCA names. Export the certificates again from the QMC of the Qlik Sense site that this server belongs to, and use the root.pem from that export.';
    }

    if (code === 'CERT_HAS_EXPIRED') {
        return 'has expired, or the certificate of the CA that issued it has. Renew it in Qlik Sense, then export the certificates again from the QMC. If it has not expired, check the clock of the computer that Butler SOS runs on.';
    }

    if (code === 'CERT_NOT_YET_VALID') {
        return 'is not valid yet, or the certificate of the CA that issued it is not. Check the clocks of the Qlik Sense server and of the computer that Butler SOS runs on.';
    }

    return null;
}

/**
 * Logs a failed read of the app names.
 *
 * A certificate that fails the check does so on every read until someone corrects it. The log
 * then says what to do the first time, when the problem changes, and once an hour, rather than on
 * every read. The error tracker still counts every failure.
 *
 * @param {string} host - The QRS host.
 * @param {Error} err - What went wrong.
 * @returns {void}
 */
function logAppNamesFailure(host, err) {
    const explanation = explainCertificateProblem(host, err);
    if (explanation === null) {
        logError('APP NAMES: Error getting app names', err);
        return;
    }

    const problem = `${host} ${err.code}`;
    const now = performance.now();
    if (
        explainedProblem?.problem === problem &&
        now - explainedProblem.loggedAt < CERTIFICATE_HELP_INTERVAL_MS
    ) {
        globals.logger.verbose(
            `APP NAMES: The certificate of ${host}:${QRS_PORT} still does not pass the check (${err.code}). App names were not read.`
        );
        return;
    }

    explainedProblem = { problem, loggedAt: now };
    globals.logger.error(
        `APP NAMES: Could not get app names from ${host}:${QRS_PORT}, as the server's certificate did not pass the check (${err.code}). It ${explanation} The certificate is checked because Butler-SOS.serversToMonitor.rejectUnauthorized is true. While the problem lasts, this message is repeated once an hour.`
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
 * @param {AbortSignal} [signal] - Aborts the request, as Butler SOS stops. The app names are then
 *     left as they were, and nothing is counted or logged as an error.
 * @returns {Promise<void>}
 */
export async function getAppNames(signal) {
    globals.logger.verbose(`APP NAMES: Start getting app names from repository db`);

    const host = globals.config.get('Butler-SOS.appNames.hostIP');

    try {
        const apps = await fetchApps(host, signal);
        const appList = apps.map(({ id, name, description }) => ({ id, name, description }));

        globals.logger.verbose(`APP NAMES: Number of apps: ${appList.length}`);
        globals.logger.debug(`APP NAMES: App list JSON: ${JSON.stringify(appList)}`);

        // Only set the global app names variable once all app names have been successfully retrieved
        globals.appNames = clonedeep(appList);
        explainedProblem = null;

        globals.logger.verbose('APP NAMES: Done getting app names from repository db');
    } catch (err) {
        // Only the request that stopping cancelled; any other error is counted and logged.
        if (signal?.aborted && err?.code === 'ERR_CANCELED') {
            globals.logger.verbose(
                'APP NAMES: Gave up on getting app names from the repository db: Butler SOS is stopping'
            );
            return;
        }

        await trackAppNamesFailure(host, err);

        logAppNamesFailure(host, err);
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

    // A config reload stops and starts the timer: a problem that is still there is explained anew.
    explainedProblem = null;
}

/**
 * Get metrics from the Sense health check API
 */

import path from 'path';
import https from 'https';
import axios from 'axios';

import globals from '../globals.js';
import { postHealthMetricsToInfluxdb } from './influxdb/index.js';
import { postHealthMetricsToNewRelic } from './post-to-new-relic.js';
import { postHealthToMQTT } from './post-to-mqtt.js';
import { getServerHeaders, serverForLog } from './serverheaders.js';
import { getServerTags } from './servertags.js';
import { saveHealthMetricsToPrometheus } from './prom-client.js';
import { getCertificates, createCertificateOptions } from './cert-utils.js';
import { logError } from './log-error.js';
import { startIntervalTask } from './util/interval-task.js';
import { trackWrite } from './util/pending-writes.js';

/** The running health check poller, if there is one. */
let healthMetricsTask = null;

/**
 * Retrieves health statistics from Qlik Sense server via the engine healthcheck API.
 *
 * This function makes an HTTPS request to the Sense engine healthcheck API and
 * distributes the data to configured destinations (MQTT, InfluxDB, New Relic, Prometheus).
 *
 * @param {string} serverName - The name of the server as defined in the config.
 * @param {string} host - The hostname or IP address of the Sense server.
 * @param {object} tags - Tags/metadata to associate with the server metrics.
 * @param {object|null} headers - Additional headers to include in the request.
 * @param {AbortSignal} [signal] - Aborts the request, when Butler SOS stops. An aborted request
 *     is not counted or logged as an error.
 *
 * @returns {Promise<void>}
 */
export async function getHealthStatsFromSense(serverName, host, tags, headers, signal) {
    globals.logger.debug(`HEALTH: URL=https://${host}/engine/healthcheck`);

    // Get certificate configuration options
    const options = createCertificateOptions();

    // Get certificates used to authenticate with Sense proxy service
    const cert = getCertificates(options);

    if (cert.cert === undefined || cert.key === undefined || cert.ca === undefined) {
        globals.logger.error('HEALTH: Client certificate or key was not found');
        return;
    }

    const httpsAgent = new https.Agent({
        cert: cert.cert,
        key: cert.key,
        ca: cert.ca,
        passphrase: options.CertificatePassphrase,
        rejectUnauthorized: globals.config.get('Butler-SOS.serversToMonitor.rejectUnauthorized'),
    });

    const requestSettings = {
        url: `https://${host}/engine/healthcheck`,
        method: 'get',
        headers: {
            'Cache-Control': 'no-cache',
            'Content-Type': 'application/json',
        },
        httpsAgent,
        timeout: 5000,
        maxRedirects: 5,
        ...(signal ? { signal } : {}),
    };

    // Add any additional headers
    if (headers !== null) {
        // Loop over all headers defined for the current server.
        // Log the header names only: their values are usually credentials (#1546).
        Object.entries(headers).forEach(([key, value]) => {
            globals.logger.debug(`HEALTH: Found header: ${key}`);

            requestSettings.headers[key] = value;
        });
    }

    try {
        const response = await axios.request(requestSettings);

        if (response.status === 200) {
            globals.logger.verbose(`HEALTH: Received ok response from ${tags.host}`);
            globals.logger.debug(`HEALTH: ${JSON.stringify(response.data)}`);

            // Post to MQTT
            if (globals.config.get('Butler-SOS.mqttConfig.enable') === true) {
                globals.logger.debug('HEALTH: Calling HEALTH metrics MQTT posting method');
                trackWrite(postHealthToMQTT(host, tags.host, response.data), 'MQTT');
            }

            // Post to Influxdb
            if (globals.config.get('Butler-SOS.influxdbConfig.enable') === true) {
                globals.logger.debug('HEALTH: Calling HEALTH metrics Influxdb posting method');
                trackWrite(
                    postHealthMetricsToInfluxdb(serverName, host, response.data, tags),
                    'InfluxDB'
                );
            }

            // Post to New Relic
            if (globals.config.get('Butler-SOS.newRelic.enable') === true) {
                globals.logger.debug('HEALTH: Calling HEALTH metrics New Relic posting method');
                trackWrite(postHealthMetricsToNewRelic(host, response.data, tags), 'New Relic');
            }

            // Save latest available data for Prometheus
            if (globals.config.get('Butler-SOS.prometheus.enable') === true) {
                globals.logger.debug('HEALTH: Calling HEALTH metrics Prometheus method');
                saveHealthMetricsToPrometheus(host, response.data, tags);
            }
        } else {
            globals.logger.error(
                `HEALTH: Received non-200 response code (${response.status}) from server '${serverName}' (${host})`
            );
        }
    } catch (err) {
        // Only the request that stopping cancelled; any other error is counted and logged.
        if (signal?.aborted && err?.code === 'ERR_CANCELED') {
            globals.logger.verbose(
                `HEALTH: Gave up on the health check of server '${serverName}' (${host}): Butler SOS is stopping`
            );
            return;
        }

        // Track error count - single call handles both in-memory counter and InfluxDB write
        await globals.errorTracker.incrementError('HEALTH_API', serverName, { host }, err);

        logError(
            `HEALTH: Error when calling health check API for server '${serverName}' (${host})`,
            err
        );
    }
}

/**
 * Sets up a timer that periodically collects health metrics from all configured Sense servers.
 *
 * This function creates an interval that runs every pollingInterval milliseconds (as defined in config)
 * and calls getHealthStatsFromSense for each server in the serverList global variable.
 * Uses a flag to prevent overlapping executions if health checks take longer than the polling interval.
 *
 * @returns {void}
 */
export function setupHealthMetricsTimer() {
    let isCollecting = false;

    // A poller started twice must not leave the first one running unseen.
    void healthMetricsTask?.stop();

    // Configure timer for getting healthcheck data
    healthMetricsTask = startIntervalTask(async (signal) => {
        // Prevent overlapping executions
        if (isCollecting) {
            globals.logger.warn(
                'HEALTH: Previous health check collection still in progress, skipping this interval'
            );
            return;
        }

        isCollecting = true;
        try {
            globals.logger.verbose('HEALTH: Event started: Statistics collection');

            // Process servers sequentially to avoid overwhelming the Sense servers
            for (const server of globals.serverList) {
                // Butler SOS is stopping: the servers not polled yet are left for the next run.
                if (signal.aborted) break;

                try {
                    globals.logger.verbose(
                        `HEALTH: Getting stats for server: ${server.serverName}`
                    );
                    globals.logger.debug(
                        `HEALTH: Server details: ${JSON.stringify(serverForLog(server))}`
                    );

                    // Get per-server tags
                    const tags = getServerTags(globals.logger, server);

                    // Get per-server headers
                    const headers = getServerHeaders(server);

                    await getHealthStatsFromSense(
                        server.serverName,
                        server.host,
                        tags,
                        headers,
                        signal
                    );
                } catch (err) {
                    globals.logger.error(
                        `HEALTH: Unexpected error processing health stats for server '${server.serverName}': ${globals.getErrorMessage(err)}`
                    );
                }
            }
        } finally {
            isCollecting = false;
        }
    }, globals.config.get('Butler-SOS.serversToMonitor.pollingInterval'));
}

/**
 * Stops polling the Sense health check API.
 *
 * No new poll starts. A poll that is under way gets a short while to finish and pass on what it
 * fetched; after that its request is aborted and the servers it has not reached are skipped.
 * The returned promise resolves once the poll has ended. Does nothing when the poller is not
 * running.
 *
 * @returns {Promise<void>} Resolves when the poller has stopped.
 */
export async function stopHealthMetricsTimer() {
    const task = healthMetricsTask;
    healthMetricsTask = null;
    await task?.stop();
}

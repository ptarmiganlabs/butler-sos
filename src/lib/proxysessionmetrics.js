/**
 * Get metrics from Sense repository service
 */

import https from 'https';
import path from 'path';
import axios from 'axios';
import { Point } from '@influxdata/influxdb-client';
import { Point as Point3 } from '@influxdata/influxdb3-client';

import globals from '../globals.js';
import { getConfigArray } from './util/config-utils.js';
import { postProxySessionsToInfluxdb } from './influxdb/index.js';
import { postProxySessionsToNewRelic } from './post-to-new-relic.js';
import { applyTagsToPoint3, validateUnsignedField } from './influxdb/shared/utils.js';
import { postUserSessionsToMQTT } from './post-to-mqtt.js';
import { getServerTags } from './servertags.js';
import { serverForLog } from './serverheaders.js';
import { saveUserSessionMetricsToPrometheus } from './prom-client.js';
import { getCertificates, createCertificateOptions } from './cert-utils.js';
import { logError } from './log-error.js';
import { startIntervalTask } from './util/interval-task.js';
import { trackWrite } from './util/pending-writes.js';
import { hashSessionId, sessionsToJson } from './session-id-hash.js';

/** The running user session poller, if there is one. */
let userSessionsTask = null;

/**
 * Puts tags on an InfluxDB v2 point: each tag that has a value, as text.
 *
 * The v2 session points carry the server tags (host, server_name, server_description and the
 * server's own serverTags) on the points themselves, as the v1 and v3 points do. The batch
 * writer sends them without any default tags.
 *
 * @param {Point} point - The point
 * @param {object} tags - Tag names and values
 *
 * @returns {Point} The point, for chaining
 */
function tagPointV2(point, tags) {
    for (const [name, value] of Object.entries(tags ?? {})) {
        if (value !== undefined && value !== null) {
            point.tag(name, String(value));
        }
    }
    return point;
}

/**
 * Prepares user session metrics data for storage/forwarding to various destinations.
 *
 * This function processes raw session data from Qlik Sense and formats it into
 * structures suitable for InfluxDB, Prometheus, and New Relic.
 *
 * @param {string} serverName - Name of the server
 * @param {string} host - Host name or IP of the server
 * @param {string} virtualProxy - Virtual proxy prefix
 * @param {Array} body - Array of session objects from Qlik Sense
 * @param {object} tags - Tags to associate with the metrics
 *
 * @returns {Promise<object>} Promise resolving to an object containing formatted metrics data
 */
function prepUserSessionMetrics(serverName, host, virtualProxy, body, tags) {
    return new Promise((resolve, reject) => {
        try {
            globals.logger.debug('PROXY SESSIONS: Prepping user sessions data structure');

            const userProxySessionsData = {};

            userProxySessionsData.serverName = serverName;
            userProxySessionsData.host = host;
            userProxySessionsData.virtualProxy = virtualProxy;

            // Build tags structure, adding tags for virtual proxy and host the session is associated with
            // Start with common/shared set of tags, then add user session specific tags
            userProxySessionsData.tags = { ...tags };

            userProxySessionsData.tags.user_session_virtual_proxy = virtualProxy;
            userProxySessionsData.tags.user_session_host = host;

            // Build comma separated list of all user IDs connected via the current virtual proxy
            const userArray = Array.prototype.map.call(
                body,
                (s) => `${s.UserDirectory}\\${s.UserId}`
            );
            userProxySessionsData.uniqueUserList = Array.from(new Set(userArray)).toString();

            userProxySessionsData.sessionCount = body.length;

            // InfluxDB specific.
            if (globals.config.get('Butler-SOS.influxdbConfig.version') === 1) {
                // Create data point for InfluxDB v1

                userProxySessionsData.datapointInfluxdb = [
                    {
                        measurement: 'user_session_summary',
                        tags: userProxySessionsData.tags,
                        fields: {
                            session_count: userProxySessionsData.sessionCount,
                            session_user_id_list: userProxySessionsData.uniqueUserList,
                        },
                    },
                    {
                        measurement: 'user_session_list',
                        tags: userProxySessionsData.tags,
                        fields: {
                            session_user_id_list: userProxySessionsData.uniqueUserList,
                        },
                    },
                ];
            } else if (globals.config.get('Butler-SOS.influxdbConfig.version') === 2) {
                // Create data point for InfluxDB v2

                userProxySessionsData.datapointInfluxdb = [
                    tagPointV2(
                        new Point('user_session_summary')
                            .uintField('session_count', userProxySessionsData.sessionCount)
                            .stringField(
                                'session_user_id_list',
                                userProxySessionsData.uniqueUserList
                            ),
                        userProxySessionsData.tags
                    ),

                    tagPointV2(
                        new Point('user_session_list')
                            .uintField('session_count', userProxySessionsData.sessionCount)
                            .stringField(
                                'session_user_id_list',
                                userProxySessionsData.uniqueUserList
                            ),
                        userProxySessionsData.tags
                    ),
                ];
            } else if (globals.config.get('Butler-SOS.influxdbConfig.version') === 3) {
                // Create data points for InfluxDB v3
                const validatedSessionCount = validateUnsignedField(
                    userProxySessionsData.sessionCount,
                    'user_session',
                    'session_count',
                    userProxySessionsData.host
                );

                const summaryPoint = new Point3('user_session_summary')
                    .setIntegerField('session_count', validatedSessionCount)
                    .setStringField('session_user_id_list', userProxySessionsData.uniqueUserList);
                applyTagsToPoint3(summaryPoint, userProxySessionsData.tags);

                const listPoint = new Point3('user_session_list')
                    .setIntegerField('session_count', validatedSessionCount)
                    .setStringField('session_user_id_list', userProxySessionsData.uniqueUserList);
                applyTagsToPoint3(listPoint, userProxySessionsData.tags);

                userProxySessionsData.datapointInfluxdb = [summaryPoint, listPoint];
            }

            // Prometheus specific.
            userProxySessionsData.datapointPrometheus = {};
            userProxySessionsData.datapointPrometheus.butlersos_user_session_summary_total = {
                value: userProxySessionsData.sessionCount,
                labels: userProxySessionsData.tags,
            };

            // New Relic specific
            userProxySessionsData.datapointNewRelic = {};
            userProxySessionsData.datapointNewRelic.butlersos_user_session_summary_total = {
                value: userProxySessionsData.sessionCount,
                attributes: userProxySessionsData.tags,
            };

            // Add details for each session
            // Discussion about forEach vs for...of: https://github.com/airbnb/javascript/issues/1271
            // https://gist.github.com/ljharb/58faf1cfcb4e6808f74aae4ef7944cff
            for (const bodyItem of body) {
                // Is user in blacklist?
                // If so just skip this user's session

                let includeUser = true;
                const excludeList = getConfigArray(
                    globals.config,
                    'Butler-SOS.userSessions.excludeUser'
                );
                if (
                    excludeList.some(
                        (blacklistUser) =>
                            blacklistUser.directory === bodyItem.UserDirectory &&
                            blacklistUser.userId === bodyItem.UserId
                    )
                ) {
                    // The user associated with the session was found in the blacklist. Return with no further action.
                    globals.logger.debug(
                        `PROXY SESSIONS: User ${bodyItem.UserDirectory}\\${bodyItem.UserId} in blacklist, not reporting session.`
                    );

                    includeUser = false;
                }

                if (includeUser === true) {
                    globals.logger.debug(
                        `PROXY SESSIONS: User session: Body item: ${sessionsToJson(bodyItem)}`
                    );

                    // The session's ID works as its user's session cookie, so only a hash of it is
                    // stored
                    const sessionIdHash = hashSessionId(bodyItem.SessionId);

                    // InfluxDB specific.
                    // Add InfluxDB datapoints
                    const influxTags = { ...userProxySessionsData.tags };
                    // Add extra tags for this body item
                    influxTags.user_session_id = sessionIdHash;
                    influxTags.user_session_user_directory = bodyItem.UserDirectory;
                    influxTags.user_session_user_id = bodyItem.UserId;

                    let sessionDatapoint;
                    if (globals.config.get('Butler-SOS.influxdbConfig.version') === 1) {
                        // Create data point for InfluxDB v1
                        sessionDatapoint = {
                            measurement: 'user_session_details',
                            tags: influxTags,
                            fields: {
                                // attributes: bodyItem.Attributes,
                                session_id: sessionIdHash,
                                user_directory: bodyItem.UserDirectory,
                                user_id: bodyItem.UserId,
                            },
                        };
                    } else if (globals.config.get('Butler-SOS.influxdbConfig.version') === 2) {
                        // Create data point for InfluxDB v2
                        // The server tags, the session's virtual proxy and host, and its own
                        // session tags, as v1 writes them
                        sessionDatapoint = tagPointV2(
                            new Point('user_session_details')
                                .stringField('session_id', sessionIdHash)
                                .stringField('user_directory', bodyItem.UserDirectory)
                                .stringField('user_id', bodyItem.UserId),
                            influxTags
                        );
                    } else if (globals.config.get('Butler-SOS.influxdbConfig.version') === 3) {
                        // Create data point for InfluxDB v3
                        sessionDatapoint = new Point3('user_session_details')
                            .setStringField('session_id', sessionIdHash)
                            .setStringField('user_directory', bodyItem.UserDirectory)
                            .setStringField('user_id', bodyItem.UserId);
                        // Apply all tags including server tags and session-specific tags
                        applyTagsToPoint3(sessionDatapoint, userProxySessionsData.tags);
                        // Add individual session tags
                        sessionDatapoint
                            .setTag('user_session_id', sessionIdHash)
                            .setTag('user_session_user_directory', bodyItem.UserDirectory)
                            .setTag('user_session_user_id', bodyItem.UserId);
                    }

                    if (sessionDatapoint) {
                        userProxySessionsData.datapointInfluxdb.push(sessionDatapoint);
                    }
                }
            }

            resolve(userProxySessionsData);
        } catch (err) {
            globals.logger.error(
                `PROXY SESSIONS: Error preparing user session metrics for server '${serverName}' (${host}), virtual proxy '${virtualProxy}': ${globals.getErrorMessage(err)}`
            );
            reject();
        }
    });
}

/**
 * Retrieves user session statistics from Qlik Sense Proxy Service.
 *
 * This function makes an API call to the Qlik Sense Proxy API to get information about
 * active user sessions. It then processes this data and sends it to configured destinations
 * (MQTT, InfluxDB, New Relic, Prometheus).
 *
 * @param {string} serverName - Name of the Qlik Sense server
 * @param {string} host - Host name or IP of the Qlik Sense server
 * @param {string} virtualProxy - Virtual proxy prefix
 * @param {object} influxTags - Tags to associate with metrics in InfluxDB
 * @param {AbortSignal} [signal] - Aborts the request, when Butler SOS stops. An aborted request
 *     is not counted or logged as an error.
 *
 * @returns {Promise<void>} Promise that resolves when the operation is complete
 */
export async function getProxySessionStatsFromSense(
    serverName,
    host,
    virtualProxy,
    influxTags,
    signal
) {
    // Current user sessions are retrieved using this API:
    // https://help.qlik.com/en-US/sense-developer/February2021/Subsystems/ProxyServiceAPI/Content/Sense_ProxyServiceAPI/ProxyServiceAPI-Proxy-API.htm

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

    const vP = virtualProxy === '/' ? '' : `${virtualProxy}`;
    const requestSettings = {
        url: `https://${host}/qps${vP}/session?Xrfkey=abcdefghij987654`,
        method: 'get',
        headers: {
            'Cache-Control': 'no-cache',
            'Content-Type': 'application/json',
            'X-Qlik-Xrfkey': 'abcdefghij987654',
            XVirtualProxy: virtualProxy,
        },
        httpsAgent,
        timeout: 5000,
        ...(signal ? { signal } : {}),
        maxRedirects: 5,
    };

    globals.logger.debug(`PROXY SESSIONS: Querying user sessions from ${requestSettings.url}`);

    try {
        const response = await axios.request(requestSettings);

        globals.logger.debug(`PROXY SESSIONS: User session response from: ${response.config.url}`);

        if (response.status === 200) {
            globals.logger.debug(
                `PROXY SESSIONS: Body from ${response.config.url}: ${sessionsToJson(response.data, 2)}`
            );

            // Post to MQTT
            if (globals.config.get('Butler-SOS.mqttConfig.enable') === true) {
                globals.logger.debug('PROXY SESSIONS: Calling user sessions MQTT posting method');

                trackWrite(
                    postUserSessionsToMQTT(
                        host.split(':')[0],
                        // response.request._headers.xvirtualproxy,
                        virtualProxy,
                        sessionsToJson(response.data, 2)
                    ),
                    'MQTT'
                );
            }

            const userProxySessionsData = await prepUserSessionMetrics(
                serverName,
                host,
                virtualProxy,
                response.data,
                influxTags
            );

            // Post to Influxdb
            if (globals.config.get('Butler-SOS.influxdbConfig.enable') === true) {
                globals.logger.debug(
                    'PROXY SESSIONS: Calling user sessions Influxdb posting method'
                );

                trackWrite(postProxySessionsToInfluxdb(userProxySessionsData), 'InfluxDB');
            }

            // Post to New Relic
            if (
                globals.config.get('Butler-SOS.newRelic.enable') === true &&
                globals.config.get('Butler-SOS.newRelic.metric.dynamic.proxy.sessions.enable') ===
                    true
            ) {
                globals.logger.debug(
                    'PROXY SESSIONS: Calling user sessions New Relic posting method'
                );

                trackWrite(postProxySessionsToNewRelic(userProxySessionsData), 'New Relic');
            }

            // Save latest available data for Prometheus
            if (globals.config.get('Butler-SOS.prometheus.enable') === true) {
                globals.logger.debug('HEALTH: Calling SESSIONS metrics Prometheus method');
                saveUserSessionMetricsToPrometheus(userProxySessionsData);
            }
        }
    } catch (err) {
        // Only the request that stopping cancelled; any other error is counted and logged.
        if (signal?.aborted && err?.code === 'ERR_CANCELED') {
            globals.logger.verbose(
                `PROXY SESSIONS: Gave up on the session poll of server '${serverName}' (${host}), virtual proxy '${virtualProxy}': Butler SOS is stopping`
            );
            return;
        }

        // Track error count - single call handles both in-memory counter and InfluxDB write
        await globals.errorTracker.incrementError(
            'PROXY_API',
            serverName,
            { host, virtualProxy },
            err
        );

        logError(
            `PROXY SESSIONS: Error when calling proxy session API for server '${serverName}' (${host}), virtual proxy '${virtualProxy}'`,
            err
        );
    }
}

/**
 * Sets up a timer to periodically retrieve user session information from Qlik Sense.
 *
 * This function configures a periodic task that polls all configured Sense servers
 * and their virtual proxies for user session information. The gathered data is then
 * processed and sent to the configured destinations.
 * Uses a flag to prevent overlapping executions if session polling takes longer than the polling interval.
 *
 * @returns {void}
 */
export function setupUserSessionsTimer() {
    let isCollecting = false;

    globals.logger.debug(
        `PROXY SESSIONS: Monitor user sessions for these servers/virtual proxies: ${JSON.stringify(
            globals.serverList.map(serverForLog),
            null,
            2
        )}`
    );

    // A poller started twice must not leave the first one running unseen.
    void userSessionsTask?.stop();

    // Configure timer for getting user session data from Sense proxy API
    userSessionsTask = startIntervalTask(async (signal) => {
        // Prevent overlapping executions
        if (isCollecting) {
            globals.logger.warn(
                'PROXY SESSIONS: Previous session polling still in progress, skipping this interval'
            );
            return;
        }

        isCollecting = true;
        try {
            globals.logger.verbose('PROXY SESSIONS: Event started: Poll user sessions');

            // Process servers sequentially to avoid overwhelming the Sense servers
            for (const server of globals.serverList) {
                if (signal.aborted) break;

                if (server.userSessions.enable) {
                    const tags = getServerTags(globals.logger, server);

                    // Process virtual proxies sequentially
                    for (const virtualProxy of server.userSessions.virtualProxies) {
                        // Butler SOS is stopping: what is not polled yet is left for the next run.
                        if (signal.aborted) break;

                        globals.logger.debug(
                            `PROXY SESSIONS: Getting user sessions for host=${
                                server.userSessions.host
                            }, virtual proxy=${JSON.stringify(virtualProxy, null, 2)}`
                        );

                        try {
                            await getProxySessionStatsFromSense(
                                server.serverName,
                                server.userSessions.host,
                                virtualProxy.virtualProxy,
                                tags,
                                signal
                            );
                        } catch (err) {
                            globals.logger.error(
                                `PROXY SESSIONS: Error getting session stats for server '${server.serverName}' (${server.userSessions.host}), virtual proxy '${virtualProxy.virtualProxy}': ${globals.getErrorMessage(err)}`
                            );
                        }
                    }
                }
            }
        } finally {
            isCollecting = false;
        }
    }, globals.config.get('Butler-SOS.userSessions.pollingInterval'));
}

/**
 * Stops polling the Sense proxy API for user sessions.
 *
 * No new poll starts. A poll that is under way gets a short while to finish and pass on what it
 * fetched; after that its request is aborted and the virtual proxies it has not reached are
 * skipped. The returned promise resolves once the poll has ended. Does nothing when the poller
 * is not running.
 *
 * @returns {Promise<void>} Resolves when the poller has stopped.
 */
export async function stopUserSessionsTimer() {
    const task = userSessionsTask;
    userSessionsTask = null;
    await task?.stop();
}

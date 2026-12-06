/**
 * Starts Butler SOS's services, once the globals are set up: at startup, and again after a
 * config reload, once the stop steps have stopped them.
 *
 * What a stop closes cannot be opened again. The HTTP servers, the UDP sockets and the clients for
 * InfluxDB and MQTT are made anew for each start: the HTTP servers here, the rest by the globals.
 */

import path from 'path';
import FastifyHealthcheck from 'fastify-healthcheck';
import Fastify from 'fastify';
import metricsPlugin from 'fastify-metrics';

import { setupHealthMetricsTimer } from './healthmetrics.js';
import { setupUserSessionsTimer } from './proxysessionmetrics.js';
import { setupAppNamesExtractTimer } from './appnamesextract.js';
import { setupHeartbeatTimer } from './heartbeat.js';
import { serviceUptimeStart } from './service_uptime.js';
import { udpInitUserActivityServer } from './udp_handlers_user_activity.js';
import { udpInitLogEventServer } from './udp_handlers_log_events.js';
import {
    anonUsageReportRunning,
    setupAnonUsageReportTimer,
    stopAnonUsageReportTimer,
} from './telemetry.js';
import { clearPromMetrics, setupPromClient } from './prom-client.js';
import { setupConfigVisServer } from './config-visualise.js';
import { setupAuditEventsApiServer } from './audit-events-api.js';
import { initAuditInfluxDestination } from './audit-destinations/influxdb/init.js';
import { resumeAuditDestinations } from './audit-destinations/index.js';
import { setupUdpEventsStorage } from './udp-event.js';
import { setupUdpQueueMetricsStorage } from './influxdb/index.js';
import { logError } from './log-error.js';
import { versionStampLine } from './util/version-report.js';
import { extensions } from '#extensions';
import {
    createAfterStartContext,
    createStartContext,
    hasAfterStart,
    runAfterStart,
} from './extensions/apply.js';
import { createExtensionWriters } from './extension-writers.js';
import { redactSensitivePatterns } from './secret-patterns.js';
import { startConfigFileWatch } from './config-reload.js';

/**
 * Creates the HTTP servers Butler SOS sets up itself: Prometheus, Prometheus's Node.js metrics,
 * and the Docker health check. None of them listens yet.
 *
 * @returns {{promServer: object, promFastifyMetricsServer: object, dockerHealthCheckServer: object}}
 *     The servers.
 */
function createHttpServers() {
    const promServer = Fastify({ logger: false });
    const promFastifyMetricsServer = Fastify({ logger: false });
    const dockerHealthCheckServer = Fastify({ logger: false });

    promServer.server.keepAliveTimeout = 0;
    promFastifyMetricsServer.register(metricsPlugin, { endpoint: '/metrics' });

    return { promServer, promFastifyMetricsServer, dockerHealthCheckServer };
}

/** The HTTP servers of the latest start. */
let httpServers = createHttpServers();

/**
 * The HTTP servers of the latest start, each with its name, for the stop step that closes them.
 *
 * @returns {[string, object][]} The servers.
 */
export function currentHttpServers() {
    return [
        ['Prometheus server', httpServers.promServer],
        ['Prometheus Node.js metrics server', httpServers.promFastifyMetricsServer],
        ['Docker health check server', httpServers.dockerHealthCheckServer],
    ];
}

/**
 * Logs what Butler SOS runs on and with, at startup.
 *
 * @param {object} globals - The globals.
 * @returns {Promise<void>} Resolves when it has been logged.
 */
async function logStartupBanner(globals) {
    // Load certificates to use when connecting to healthcheck API
    const certFile = path.resolve(process.cwd(), globals.config.get('Butler-SOS.cert.clientCert'));
    const keyFile = path.resolve(
        process.cwd(),
        globals.config.get('Butler-SOS.cert.clientCertKey')
    );
    const caFile = path.resolve(process.cwd(), globals.config.get('Butler-SOS.cert.clientCertCA'));

    // Get host info
    globals.hostInfo = await globals.initHostInfo();
    globals.logger.debug('CONFIG: Initiated host info data structures');

    // Set specific log level (if/when needed to override the config file setting)
    // Possible values are { error: 0, warn: 1, info: 2, verbose: 3, debug: 4, silly: 5 }
    // Default is to use log level defined in config file
    globals.logger.info('--------------------------------------');
    globals.logger.info('Starting Butler SOS');
    globals.logger.info(`Log level         : ${globals.getLoggingLevel()}`);
    globals.logger.info(
        `App version       : ${versionStampLine(globals.versionReport ?? globals.appVersion)}`
    );
    globals.logger.info(`Instance ID       : ${globals.hostInfo.id}`);
    globals.logger.info(`Running in Docker : ${globals.hostInfo.isRunningInDocker}`);
    globals.logger.info('');
    globals.logger.info(`Node version      : ${globals.hostInfo.node.nodeVersion}`);
    globals.logger.info(`Architecture      : ${globals.hostInfo.si.os.arch}`);
    globals.logger.info(`Platform          : ${globals.hostInfo.si.os.platform}`);
    globals.logger.info(`Release           : ${globals.hostInfo.si.os.release}`);
    globals.logger.info(`Distro            : ${globals.hostInfo.si.os.distro}`);
    globals.logger.info(`Codename          : ${globals.hostInfo.si.os.codename}`);
    globals.logger.info(`Virtual           : ${globals.hostInfo.si.system.virtual}`);
    globals.logger.info(`Processors        : ${globals.hostInfo.si.cpu.processors}`);
    globals.logger.info(`Physical cores    : ${globals.hostInfo.si.cpu.physicalCores}`);
    globals.logger.info(`Cores             : ${globals.hostInfo.si.cpu.cores}`);
    globals.logger.info(
        `Docker arch.      : ${
            globals.hostInfo.isRunningInDocker
                ? globals.hostInfo.si.docker.architecture || globals.hostInfo.si.os.arch || 'N/A'
                : 'N/A'
        }`
    );
    globals.logger.info(`Total memory      : ${globals.hostInfo.si.memory.total}`);
    globals.logger.info(`Standalone app    : ${globals.isSea}`);

    // Log info about what Qlik Sense certificates are being used
    globals.logger.info(`Client cert       : ${certFile}`);
    globals.logger.info(`Client cert key   : ${keyFile}`);
    globals.logger.info(`CA cert           : ${caFile}`);
    globals.logger.info('--------------------------------------');
}

/**
 * Sets up anonymous usage reports, if they are enabled, and says so either way.
 *
 * A config reload leaves reports that run as they are, on their schedule, rather than report
 * again as if Butler SOS had just started. It stops them when the reloaded config turns them off.
 *
 * @param {object} globals - The globals.
 * @param {boolean} reload - Whether this is a start after a config reload, which says it more
 *     briefly.
 * @returns {void}
 */
function startTelemetry(globals, reload) {
    if (globals.config.get('Butler-SOS.anonTelemetry') === true) {
        if (reload && anonUsageReportRunning()) {
            return;
        }
        setupAnonUsageReportTimer();
        globals.logger.verbose('MAIN: Anonymous telemetry reporting has been set up.');
        globals.logger.verbose(
            'MAIN: ❤️  Thank you for supporting Butler SOS by allowing telemetry! ❤️'
        );
        return;
    }

    globals.logger.info('MAIN: Anonymous telemetry reporting is disabled.');
    if (reload) {
        void stopAnonUsageReportTimer();
        return;
    }
    globals.logger.info(
        'MAIN:     While not mandatory the telemetry data greatly helps the Butler SOS developers.'
    );
    globals.logger.info(
        'MAIN:     It provides insights into which features are used most and what hardware/OSs are most used out there.'
    );
    globals.logger.info(
        'MAIN:     This information makes it possible to focus development efforts where they will make most impact and be most valuable.'
    );
    globals.logger.info(
        'MAIN:     ❤️ More info at https://butler-sos.ptarmiganlabs.com/docs/about/telemetry'
    );
}

/**
 * Opens the UDP servers for user events and log events, for the event sources that are enabled.
 *
 * @param {object} globals - The globals.
 * @returns {Promise<void>} Resolves when the servers are set up.
 */
async function startUdpServers(globals) {
    // Set up UDP handler for user activity/events
    if (globals.config.get('Butler-SOS.userEvents.enable')) {
        await udpInitUserActivityServer();

        globals.logger.debug(
            `MAIN: Server for user activity/events UDP server: ${globals.udpServerUserActivity.host}`
        );

        // Start UDP server for user activity events
        globals.udpServerUserActivity.socket.bind(
            globals.udpServerUserActivity.portUserActivity,
            globals.udpServerUserActivity.host
        );
    }

    // Set up UDP handler for log events
    if (
        globals.config.get('Butler-SOS.logEvents.source.repository.enable') ||
        globals.config.get('Butler-SOS.logEvents.source.scheduler.enable') ||
        globals.config.get('Butler-SOS.logEvents.source.proxy.enable') ||
        globals.config.get('Butler-SOS.logEvents.source.engine.enable') ||
        globals.config.get('Butler-SOS.logEvents.source.qixPerf.enable')
    ) {
        await udpInitLogEventServer();

        globals.logger.debug(
            `MAIN: Server for user activity/events UDP server: ${globals.udpServerLogEvents.host}`
        );

        // Start UDP server for user activity events
        globals.udpServerLogEvents.socket.bind(
            globals.udpServerLogEvents.port,
            globals.udpServerLogEvents.host
        );
    }
}

/**
 * Starts the Docker health check server, if it is enabled. Butler SOS exits when it cannot.
 *
 * @param {object} globals - The globals.
 * @returns {Promise<void>} Resolves when the server listens.
 */
async function startDockerHealthCheck(globals) {
    if (globals.config.get('Butler-SOS.dockerHealthCheck.enable') !== true) {
        return;
    }
    try {
        globals.logger.verbose('MAIN: Starting Docker healthcheck server...');

        await httpServers.dockerHealthCheckServer.register(FastifyHealthcheck);

        await httpServers.dockerHealthCheckServer.listen({
            port: globals.config.get('Butler-SOS.dockerHealthCheck.port'),
        });

        globals.logger.info(
            `MAIN: Started Docker healthcheck server on port ${globals.config.get(
                'Butler-SOS.dockerHealthCheck.port'
            )}.`
        );
    } catch (err) {
        globals.logger.error(
            `MAIN: Error while starting Docker healthcheck server on port ${globals.config.get(
                'Butler-SOS.dockerHealthCheck.port'
            )}. ${err.message}`
        );
        process.exit(1);
    }
}

/**
 * Starts the Prometheus servers, if Prometheus is enabled. Butler SOS exits when it cannot.
 *
 * @param {object} globals - The globals.
 * @returns {Promise<void>} Resolves when the servers listen.
 */
async function startPrometheus(globals) {
    if (globals.config.get('Butler-SOS.prometheus.enable') !== true) {
        return;
    }
    const promHost = globals.config.get('Butler-SOS.prometheus.host');
    const promPort = globals.config.get('Butler-SOS.prometheus.port');

    // Node.js internal metrics are served by a second endpoint. Both settings are
    // optional and default to 0.0.0.0:9001 — the address this listener was hardcoded to
    // before it became configurable — so upgrading changes nothing for existing
    // deployments. Restricting it is opt-in via nodeMetricsHost.
    //
    // Deliberately not defaulting to Butler-SOS.prometheus.host: that silently moves an
    // established endpoint on upgrade, breaking remote scrapes with no warning, and makes
    // the awaited listen() below fail fatally whenever the configured host is a VIP or
    // cluster name that is not a local interface.
    const promNodeHost = globals.config.has('Butler-SOS.prometheus.nodeMetricsHost')
        ? globals.config.get('Butler-SOS.prometheus.nodeMetricsHost')
        : '0.0.0.0';
    const promNodePort = globals.config.has('Butler-SOS.prometheus.nodeMetricsPort')
        ? globals.config.get('Butler-SOS.prometheus.nodeMetricsPort')
        : 9001;

    try {
        // Set up Butler SOS metrics
        globals.logger.info(
            `MAIN: Starting Prometheus Butler SOS endpoint on ${promHost}:${promPort}.`
        );
        await setupPromClient(httpServers.promServer, promPort, promHost);
    } catch (err) {
        globals.logger.error(
            `MAIN: Error while starting Prometheus Butler SOS endpoint on ${promHost}:${promPort}. ${err.message}`
        );
        process.exit(1);
    }

    try {
        // Set up Node.js internal metrics
        await httpServers.promFastifyMetricsServer.listen({
            port: promNodePort,
            host: promNodeHost,
        });
        globals.logger.info(
            `PROM: Prometheus Node.js metrics server now listening on port ${promNodeHost}:${promNodePort}`
        );
    } catch (err) {
        globals.logger.error(
            `MAIN: Error while starting Prometheus Node.js endpoint on ${promNodeHost}:${promNodePort}. ${err.message}`
        );
        process.exit(1);
    }
}

/**
 * Starts the pollers that read from Qlik Sense: user sessions, the health check API and app
 * names.
 *
 * @param {object} globals - The globals.
 * @returns {void}
 */
function startPollers(globals) {
    // Set up extraction of sessions data
    if (globals.config.get('Butler-SOS.userSessions.enableSessionExtract') === true) {
        setupUserSessionsTimer();
    }

    // Set up extraction on main metrics data (i.e. the Sense healthcheck API)
    setupHealthMetricsTimer();

    // Set up extraction of app IDs and names
    if (globals.config.get('Butler-SOS.appNames.enableAppNameExtract') === true) {
        setupAppNamesExtractTimer();
    }
}

/**
 * Starts the audit events API and its destinations, if audit events are enabled.
 *
 * @param {object} globals - The globals.
 * @returns {Promise<void>} Resolves when the API listens.
 */
async function startAuditEvents(globals) {
    if (
        globals.config.has('Butler-SOS.auditEvents.enable') &&
        globals.config.get('Butler-SOS.auditEvents.enable') === true
    ) {
        // The file destinations take events again, after a stop for a config reload.
        resumeAuditDestinations();
        await initAuditInfluxDestination();
        await setupAuditEventsApiServer();
    } else {
        globals.logger.info(
            'AUDIT API: Audit events section not found or disabled in config, skipping.'
        );
    }
}

/**
 * Starts Butler SOS's services, the way the config says.
 *
 * At startup it logs what Butler SOS runs on first. After a config reload it starts with new HTTP
 * servers and Prometheus metrics, as the stop steps closed the old ones, and tells an extension's
 * `afterStart` which settings changed.
 *
 * @param {object} globals - The globals, set up for the config to start with.
 * @param {object} [options] - Options.
 * @param {{changedSettings: string[]}} [options.reload] - Set when the services start again after
 *     a config reload: the settings that changed, as dotted paths.
 * @returns {Promise<void>} Resolves when every service has started.
 */
export async function startServices(globals, { reload } = {}) {
    if (reload) {
        httpServers = createHttpServers();
        clearPromMetrics();
    }

    if (globals.config.get('Butler-SOS.uptimeMonitor.enable') === true) {
        serviceUptimeStart();
    }

    // Set up heartbeats, if enabled in the config file
    if (globals.config.get('Butler-SOS.heartbeat.enable') === true) {
        setupHeartbeatTimer(globals.config, globals.logger);
    }

    try {
        if (!reload) {
            await logStartupBanner(globals);
        }
        startTelemetry(globals, reload !== undefined);
    } catch (err) {
        logError('CONFIG: Error initiating host info', err);
    }

    await startUdpServers(globals);
    await startDockerHealthCheck(globals);
    await startPrometheus(globals);
    startPollers(globals);

    // Set up config server, if enabled
    if (globals.config.get('Butler-SOS.configVisualisation.enable') === true) {
        await setupConfigVisServer();
    }

    await startAuditEvents(globals);

    // Set up rejected user/log events storage, if enabled
    if (globals.config.get('Butler-SOS.qlikSenseEvents.rejectedEventCount.enable') === true) {
        globals.logger.info('MAIN: Rejected events storage enabled');
        setupUdpEventsStorage();
    }

    // Set up UDP queue metrics storage, if enabled
    setupUdpQueueMetricsStorage();

    // Reload the config when its file changes, if that is turned on.
    startConfigFileWatch(globals);

    // A variant build's step after startup, if it has one. It runs last, once every service above
    // is up, and gets core's InfluxDB and MQTT outputs to write through. Butler SOS is running by
    // now, so a failure is reported and does not stop it. The stock build has no step, and builds
    // nothing for one. After a config reload it runs again, told what changed.
    if (hasAfterStart(extensions)) {
        await runAfterStart(
            extensions,
            createAfterStartContext(
                createStartContext(globals),
                createExtensionWriters(globals),
                reload
            ),
            (err) =>
                globals.logger.error(
                    `EXTENSIONS: The step after startup failed, and Butler SOS carries on without it: ${redactSensitivePatterns(
                        globals.getErrorMessage(err)
                    )}`
                )
        );
    }
}

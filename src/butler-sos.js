// Add dependencies
import path from 'path';
import FastifyHealthcheck from 'fastify-healthcheck';
import Fastify from 'fastify';

const promServer = Fastify({ logger: false });
const promFastifyMetricsServer = Fastify({ logger: false });
const dockerHealthCheckServer = Fastify({ logger: false });

import metricsPlugin from 'fastify-metrics';

promServer.server.keepAliveTimeout = 0;
promFastifyMetricsServer.register(metricsPlugin, { endpoint: '/metrics' });

// Load code from sub modules
import { setupHealthMetricsTimer } from './lib/healthmetrics.js';
import { setupUserSessionsTimer } from './lib/proxysessionmetrics.js';
import { setupAppNamesExtractTimer } from './lib/appnamesextract.js';
import { setupHeartbeatTimer } from './lib/heartbeat.js';
import { serviceUptimeStart } from './lib/service_uptime.js';
import { udpInitUserActivityServer } from './lib/udp_handlers_user_activity.js';
import { udpInitLogEventServer } from './lib/udp_handlers_log_events.js';
import { setupAnonUsageReportTimer } from './lib/telemetry.js';
import { setupPromClient } from './lib/prom-client.js';
import { setupConfigVisServer } from './lib/config-visualise.js';
import { setupAuditEventsApiServer } from './lib/audit-events-api.js';
import { initAuditInfluxDestination } from './lib/audit-destinations/influxdb/init.js';
import { setupUdpEventsStorage } from './lib/udp-event.js';
import { setupUdpQueueMetricsStorage } from './lib/influxdb/index.js';
import { logError } from './lib/log-error.js';
import { versionStampLine } from './lib/util/version-report.js';
import {
    handleStartupFailure,
    registerProcessSafetyNet,
    setGlobalsRef,
} from './lib/process-safety-net.js';
import { extensions } from '#extensions';
import {
    createAfterStartContext,
    createStartContext,
    hasAfterStart,
    hasBeforeStop,
    runAfterStart,
    runBeforeStop,
} from './lib/extensions/apply.js';
import { createExtensionWriters } from './lib/extension-writers.js';
import { waitWithInvalidConfig } from './lib/invalid-config-wait.js';
import { redactSensitivePatterns } from './lib/secret-patterns.js';
import { registerStopHandler } from './lib/stop-handler.js';
import { registerShutdownSteps } from './lib/graceful-shutdown.js';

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

    if (globals.config.get('Butler-SOS.uptimeMonitor.enable') === true) {
        serviceUptimeStart();
    }

    // Load certificates to use when connecting to healthcheck API
    const certFile = path.resolve(process.cwd(), globals.config.get('Butler-SOS.cert.clientCert'));
    const keyFile = path.resolve(
        process.cwd(),
        globals.config.get('Butler-SOS.cert.clientCertKey')
    );
    const caFile = path.resolve(process.cwd(), globals.config.get('Butler-SOS.cert.clientCertCA'));

    // Set up heartbeats, if enabled in the config file
    if (globals.config.get('Butler-SOS.heartbeat.enable') === true) {
        setupHeartbeatTimer(globals.config, globals.logger);
    }

    try {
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
                    ? globals.hostInfo.si.docker.architecture ||
                      globals.hostInfo.si.os.arch ||
                      'N/A'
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

        // Set up anon usage reports, if enabled
        if (globals.config.get('Butler-SOS.anonTelemetry') === true) {
            setupAnonUsageReportTimer();
            globals.logger.verbose('MAIN: Anonymous telemetry reporting has been set up.');
            globals.logger.verbose(
                'MAIN: ❤️  Thank you for supporting Butler SOS by allowing telemetry! ❤️'
            );
        } else {
            globals.logger.info('MAIN: Anonymous telemetry reporting is disabled.');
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
    } catch (err) {
        logError('CONFIG: Error initiating host info', err);
    }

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

    // Start Docker healthcheck REST server on port set in config file
    if (globals.config.get('Butler-SOS.dockerHealthCheck.enable') === true) {
        try {
            globals.logger.verbose('MAIN: Starting Docker healthcheck server...');

            await dockerHealthCheckServer.register(FastifyHealthcheck);

            await dockerHealthCheckServer.listen({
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

    // Start Prometheus metrics REST server on port set in config file
    if (globals.config.get('Butler-SOS.prometheus.enable') === true) {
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
            setupPromClient(promServer, promPort, promHost);
        } catch (err) {
            globals.logger.error(
                `MAIN: Error while starting Prometheus Butler SOS endpoint on ${promHost}:${promPort}. ${err.message}`
            );
            process.exit(1);
        }

        try {
            // Set up Node.js internal metrics
            await promFastifyMetricsServer.listen({ port: promNodePort, host: promNodeHost });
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

    // Set up config server, if enabled
    if (globals.config.get('Butler-SOS.configVisualisation.enable') === true) {
        await setupConfigVisServer();
    }

    // Set up audit events API server, if enabled
    if (
        globals.config.has('Butler-SOS.auditEvents.enable') &&
        globals.config.get('Butler-SOS.auditEvents.enable') === true
    ) {
        await initAuditInfluxDestination();
        await setupAuditEventsApiServer();
    } else {
        globals.logger.info(
            'AUDIT API: Audit events section not found or disabled in config, skipping.'
        );
    }

    // Set up rejected user/log events storage, if enabled
    if (globals.config.get('Butler-SOS.qlikSenseEvents.rejectedEventCount.enable') === true) {
        globals.logger.info('MAIN: Rejected events storage enabled');
        setupUdpEventsStorage();
    }

    // Set up UDP queue metrics storage, if enabled
    setupUdpQueueMetricsStorage();

    // A variant build's step after startup, if it has one. It runs last, once every service above
    // is up, and gets core's InfluxDB and MQTT outputs to write through. Butler SOS is running by
    // now, so a failure is reported and does not stop it. The stock build has no step, and builds
    // nothing for one.
    if (hasAfterStart(extensions)) {
        await runAfterStart(
            extensions,
            createAfterStartContext(createStartContext(globals), createExtensionWriters(globals)),
            (err) =>
                globals.logger.error(
                    `EXTENSIONS: The step after startup failed, and Butler SOS carries on without it: ${redactSensitivePatterns(
                        globals.getErrorMessage(err)
                    )}`
                )
        );
    }
}

// ---------------------------------------------------------------------------
// Process-level safety net: catch any error that escapes all try/catch blocks.
// Registered before mainScript() so failures during startup are captured too.
// ---------------------------------------------------------------------------
registerProcessSafetyNet();

// Ctrl+C and SIGTERM stop Butler SOS cleanly: it logs that it is stopping and that it stopped, and
// exits 0. The Windows service wrapper stops it with Ctrl+C, and docker stop and systemd with
// SIGTERM. Registered before mainScript() so that a stop during startup is handled too.
const stopHandler = registerStopHandler();

// What a stop does: stop taking in events, stop the pollers, process the events already received,
// write out buffered data, and close the connections, within the stop handler's deadline. Each
// step stops only what has started, so a stop during startup is safe too. A variant build's stop
// step, if it has one, runs before the connections close; the stock build has none.
registerShutdownSteps({
    httpServers: [
        ['Prometheus server', promServer],
        ['Prometheus Node.js metrics server', promFastifyMetricsServer],
        ['Docker health check server', dockerHealthCheckServer],
    ],
    extensionStop: hasBeforeStop(extensions)
        ? async () => {
              try {
                  await runBeforeStop(extensions);
              } catch (err) {
                  // The message only, not a stack: it goes into the stop step's one-line error.
                  throw new Error(redactSensitivePatterns(err?.message ?? String(err)));
              }
          }
        : undefined,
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

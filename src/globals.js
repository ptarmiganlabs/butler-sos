import upath from 'path';
import mqtt from 'mqtt';
import { fileURLToPath } from 'url';
import sea from './lib/sea-wrapper.js';

import {
    getErrorMessage,
    checkFileExistsSync,
    sleep,
    isRunningInDocker,
} from './lib/globals/utils.js';
import { initAppInfo } from './lib/globals/app-info.js';
import { initCommandLine } from './lib/globals/command-line.js';
import {
    initConfig,
    newRelicAccountsFromCommandLine,
    replaceConfigContents,
} from './lib/globals/config-loader.js';
import { applyLoggingSettings, initFallbackLogging, initLogging } from './lib/globals/logging.js';
import { initUdp } from './lib/globals/udp-servers.js';
import { initInfluxDBClient, initInfluxDB } from './lib/globals/influxdb.js';
import { initHostInfo } from './lib/globals/host-info.js';
import { extensions } from '#extensions';
import { createStartContext, isExpectedFailure, runBeforeStart } from './lib/extensions/apply.js';
import { redactSensitivePatterns } from './lib/secret-patterns.js';
import { checkConfigText } from './lib/config-file-verify.js';
import { newRelicAccountsForLog } from './lib/util/new-relic-accounts.js';

let instance = null;

/**
 * Utility class for managing global application settings and configurations.
 *
 * Implements the singleton pattern to ensure only one instance exists.
 * Provides methods for initializing settings, logging, and managing application state.
 *
 * @class Settings
 * @property {boolean} initialised - Flag indicating if the settings have been initialized.
 * @property {boolean} isSea - Flag indicating if the app is running as a Single Executable Application.
 * @property {Array} appNames - Array for storing application IDs and names.
 * @property {string} certPath - Path to the client certificate.
 * @property {string} keyPath - Path to the client certificate key.
 * @property {string} caPath - Path to the client certificate CA.
 * @property {object} mqttClient - MQTT client instance.
 * @property {object} hostInfo - Information about the host system.
 * @property {object} config - Configuration object.
 * @property {object} logger - Logger instance.
 * @property {object} options - Command line options.
 */
export class Settings {
    /**
     * Creates a new Settings instance or returns the existing singleton instance.
     * Implements the singleton pattern for global application settings.
     *
     * @returns {Settings} The singleton instance of the Settings class.
     */
    constructor() {
        if (!instance) {
            instance = this;
        }

        // Flag to keep track of initialisation status of globals object
        this.initialised = false;

        return instance;
    }

    /**
     * Format error message appropriately for SEA vs non-SEA apps
     *
     * @param {Error} err - The error object
     * @returns {string} Formatted error message
     */
    getErrorMessage(err) {
        return getErrorMessage(this, err);
    }

    /**
     * Initializes the Settings object with configuration from the environment and config files.
     * Sets up logging, database connections, MQTT clients, and other application services.
     *
     * @returns {Promise<Settings>} A promise that resolves to the singleton instance of the Settings class after initialization.
     */
    async init() {
        // Initialize the SEA wrapper module
        await sea.initialize();

        // Utility functions
        this.checkFileExistsSync = checkFileExistsSync;
        this.sleep = sleep;
        this.isRunningInDocker = isRunningInDocker;

        // App info (version, base path)
        await initAppInfo(this);

        // Command line parameters
        initCommandLine(this);

        // Config loader
        await initConfig(this);

        // Are we running as standalone app or not?
        this.isSea = sea.isSea();

        // Set up array for storing app ids and names
        this.appNames = [];

        // A config that is not valid, under --on-invalid-config wait: nothing that reads the config
        // is set up. Only a variant build's startup step runs, told that the config is not usable.
        if (this.configValid === false) {
            return this.#initWithInvalidConfig();
        }

        // Logging
        initLogging(this);

        // New Relic account name(s), API key(s) and account ID(s) given on the command line have
        // replaced the config file's already, when there are as many of each. Fewer of one than of
        // another is an error.
        if (
            !newRelicAccountsFromCommandLine(this.options) &&
            (this.options?.newRelicAccountName?.length > 0 ||
                this.options?.newRelicApiKey?.length > 0 ||
                this.options?.newRelicAccountId?.length > 0)
        ) {
            this.logger.error(
                'Incorrect command line parameters: Number of New Relic account names/IDs/API keys must match.'
            );
            process.exit(1);
        }

        // Verbose: show which New Relic accounts are defined, on the command line or in the config
        // file. Names and ids only: the insert API keys stay out of the log (#1697).
        this.logger.verbose(
            `New Relic accounts (via command line or config file; API keys are not logged): ${JSON.stringify(
                newRelicAccountsForLog(
                    this.config['Butler-SOS'].thirdPartyToolsCredentials.newRelic
                ),
                null,
                2
            )}`
        );

        // Get certificate file paths for QRS connection
        this.resolveCertificatePaths();

        // A variant build's startup step, if it has one. It runs here - config loaded, logging up,
        // certificate paths resolved - and before any UDP port, InfluxDB or MQTT connection, or
        // service, so a step that refuses to start stops Butler SOS before it touches anything.
        // The stock build has no step, and this does nothing.
        try {
            await runBeforeStart(
                extensions,
                createStartContext(this, { checkConfig: checkConfigText })
            );
        } catch (err) {
            if (isExpectedFailure(err)) {
                // Redacted like every other fatal message: a step may fold an underlying error,
                // with a URL and its credentials, into its own.
                this.logger.error(redactSensitivePatterns(err.message ?? String(err)));
                err.logged = true;
            }
            throw err;
        }

        // UDP servers and queue managers
        initUdp(this);

        // InfluxDB
        await initInfluxDBClient(this);

        // MQTT client, if MQTT is enabled
        this.connectMqtt();

        // Anon telemetry reporting
        this.hostInfo = await initHostInfo(this);

        // Indicate that we have finished initialising
        this.initialised = true;

        this.logger.verbose('GLOBALS: Init done');

        return instance;
    }

    /**
     * Finishes `init()` for a config that is not valid, when Butler SOS was told to wait.
     *
     * Logging goes to the console only, and a variant build's startup step runs with `configValid`
     * false and the problems. Nothing else is set up: no certificate paths, UDP servers, InfluxDB,
     * MQTT or host info. `initialised` stays false, as Butler SOS is not ready to run.
     *
     * @returns {Promise<Settings>} The singleton instance.
     */
    async #initWithInvalidConfig() {
        initFallbackLogging(this);
        this.logger.info(`Using config file: ${this.configFile}`);

        try {
            await runBeforeStart(
                extensions,
                createStartContext(this, { checkConfig: checkConfigText })
            );
        } catch (err) {
            if (isExpectedFailure(err)) {
                this.logger.error(redactSensitivePatterns(err.message ?? String(err)));
                err.logged = true;
            }
            throw err;
        }

        return instance;
    }

    /**
     * Resolves the paths of the client certificates Butler SOS uses with Qlik Sense, from the
     * config.
     *
     * @returns {void}
     */
    resolveCertificatePaths() {
        const dirname = upath.dirname(fileURLToPath(import.meta.url));
        this.certPath = upath.resolve(dirname, this.config.get('Butler-SOS.cert.clientCert'));
        this.keyPath = upath.resolve(dirname, this.config.get('Butler-SOS.cert.clientCertKey'));
        this.caPath = upath.resolve(dirname, this.config.get('Butler-SOS.cert.clientCertCA'));
    }

    /**
     * Creates the MQTT client and connects it to the broker, when MQTT is enabled. Otherwise there
     * is no client.
     *
     * @returns {void}
     */
    connectMqtt() {
        this.mqttClient =
            this.config.get('Butler-SOS.mqttConfig.enable') === true
                ? mqtt.connect({
                      port: this.config.get('Butler-SOS.mqttConfig.brokerPort'),
                      host: this.config.get('Butler-SOS.mqttConfig.brokerHost'),
                  })
                : undefined;
    }

    /**
     * Puts a reloaded config in place of the one Butler SOS runs on, and sets up again what
     * startup builds from it: logging, the certificate paths, the UDP servers and event queues,
     * the InfluxDB clients and the MQTT client. Call it once the services have stopped, and start
     * them afterwards.
     *
     * The config stays the same object, with new contents, so that everything holding it reads
     * the new settings. The day's error counts carry on.
     *
     * @param {object} next - The reloaded config, as `loadConfigForReload()` returns it.
     * @returns {Promise<void>} Resolves when everything is set up again.
     */
    async applyReloadedConfig(next) {
        replaceConfigContents(this.config, next);
        applyLoggingSettings(this);
        this.resolveCertificatePaths();
        initUdp(this, { keepErrorTracker: true });
        // A client that InfluxDB being turned off would leave behind is closed already.
        this.influx = undefined;
        await initInfluxDBClient(this);
        this.connectMqtt();
    }

    /**
     * Initializes the InfluxDB connection based on configuration settings.
     *
     * @returns {Promise<void>} A promise that resolves when InfluxDB is initialized.
     */
    async initInfluxDB() {
        return initInfluxDB(this);
    }

    /**
     * Initializes host information for telemetry.
     *
     * @returns {Promise<object | null>} A promise that resolves to the host information object or null if an error occurs.
     */
    async initHostInfo() {
        return initHostInfo(this);
    }

    /**
     * Detects if Butler SOS is running inside a Docker container.
     *
     * @returns {boolean} True if running in Docker, false otherwise
     */
    static isRunningInDocker() {
        return isRunningInDocker();
    }

    /**
     * Checks if a file exists at the specified file path.
     *
     * @param {string} filepath - Path to the file to check
     * @returns {boolean} True if the file exists, false otherwise
     */
    static checkFileExistsSync(filepath) {
        return checkFileExistsSync(filepath);
    }

    /**
     * Creates a Promise that resolves after a specified time in milliseconds.
     *
     * @param {number} ms - The number of milliseconds to sleep
     * @returns {Promise} A promise that resolves after the specified delay
     */
    static sleep(ms) {
        return sleep(ms);
    }
}

export default new Settings();

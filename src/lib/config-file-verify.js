import { load } from 'js-yaml';
import fs from 'fs/promises';
import { default as Ajv } from 'ajv';

import configFileSchema from './config-file-schema.js';
import { extensions } from '#extensions';
import { applyConfigSchema } from './extensions/apply.js';
import { verifyHost } from './host-utils.js';
import {
    applySchemaDefaults,
    getConfigArray,
    normalizeNullableArrays,
} from './util/config-utils.js';
import {
    METRIC_ACCOUNTS_PATH,
    USER_EVENT_ACCOUNTS_PATH,
} from './util/new-relic-metric-accounts.js';
import { redactSensitivePatterns } from './secret-patterns.js';
import {
    createPositionLocator,
    describeAddress,
    formatAjvErrors,
    settingProblem,
    sortConfigProblems,
    yamlSyntaxProblem,
} from './config-error-format.js';

/**
 * Creates a modified schema that only validates sections when their associated features are enabled.
 *
 * @param {object} parsedConfig - The parsed configuration object
 * @param {object} baseSchema - The base schema to modify
 * @returns {object} Modified schema with conditional validation
 */
function createConditionalSchema(parsedConfig, baseSchema) {
    // Deep clone the base schema to avoid modifying the original
    const schema = JSON.parse(JSON.stringify(baseSchema));

    // Get the Butler-SOS configuration section
    const butlerConfig = parsedConfig['Butler-SOS'];
    if (!butlerConfig) {
        return schema; // Return original schema if no Butler-SOS section
    }

    const butlerSchema = schema.properties['Butler-SOS'];

    // Helper function to create conditional validation for a feature
    /**
     * Creates conditional validation for a feature based on its enable status
     *
     * @param {string} featureName - The name of the feature to make conditional
     * @param {string} enablePropertyName - The name of the property that enables the feature (default: 'enable')
     */
    const makeFeatureConditional = (featureName, enablePropertyName = 'enable') => {
        const featureSchema = butlerSchema.properties[featureName];
        if (!featureSchema) return;

        // Store the original schema
        const originalSchema = JSON.parse(JSON.stringify(featureSchema));

        // Create conditional schema using if/then/else
        butlerSchema.properties[featureName] = {
            type: 'object',
            properties: {
                [enablePropertyName]: { type: 'boolean' },
            },
            required: [enablePropertyName],
            if: {
                type: 'object',
                properties: { [enablePropertyName]: { const: true } },
                required: [enablePropertyName],
            },
            then: originalSchema,
            else: {
                type: 'object',
                properties: {
                    [enablePropertyName]: { type: 'boolean' },
                },
                required: [enablePropertyName],
                additionalProperties: true, // Allow any additional properties when disabled
            },
        };
    };

    // Apply conditional validation to features with enable flags
    makeFeatureConditional('crashFile');
    makeFeatureConditional('errorTracking');
    makeFeatureConditional('mqttConfig');
    makeFeatureConditional('newRelic');
    // auditEvents is intentionally NOT wrapped: when the section is present the full
    // schema always applies regardless of enable. When absent, it passes (not in root required).
    makeFeatureConditional('userEvents');
    makeFeatureConditional('prometheus');
    makeFeatureConditional('influxdbConfig');
    makeFeatureConditional('configVisualisation');
    makeFeatureConditional('heartbeat');
    makeFeatureConditional('dockerHealthCheck');
    makeFeatureConditional('uptimeMonitor');
    makeFeatureConditional('appNames', 'enableAppNameExtract');
    makeFeatureConditional('userSessions', 'enableSessionExtract');

    return schema;
}

/**
 * Finds every problem in a config file: YAML syntax, and violations of the schema.
 *
 * @param {string} configFile - Path to the config file.
 * @returns {Promise<import('./config-error-format.js').ConfigProblem[]>} The problems, empty when
 *     the file is valid.
 */
async function findConfigFileProblems(configFile) {
    let fileContent;
    try {
        fileContent = await fs.readFile(configFile, 'utf8');
    } catch (err) {
        return [
            {
                path: null,
                line: null,
                column: null,
                message: `The file could not be read: ${err.message}`,
            },
        ];
    }

    // Log what is checked, for debugging (in development)
    if (process.env.NODE_ENV === 'development' || process.env.DEBUG_CONFIG_VALIDATION) {
        console.debug(
            'VERIFY CONFIG FILE: Checking the file against a schema conditional on the enabled features'
        );
    }

    return (await findConfigTextProblems(fileContent)).problems;
}

/** How many compiled validators {@link compiledValidator} keeps. */
const VALIDATOR_CACHE_SIZE = 4;

/**
 * Compiled validators, by their schema's JSON text, so that checking config after config does not
 * compile the same schema each time. The schema depends only on whether the config has a
 * Butler-SOS section and on what the build contributes, so it rarely changes.
 *
 * @type {Map<string, Promise<import('ajv').ValidateFunction>>}
 */
const compiledValidators = new Map();

/**
 * Compiles a validator for a config schema.
 *
 * @param {object} schema - The schema.
 * @returns {Promise<import('ajv').ValidateFunction>} The validator.
 */
async function compileValidator(schema) {
    const ajv = new Ajv({
        strict: true,
        async: true,
        allErrors: true,
        // verbose adds the value, schema and parent schema to each error, which is what the
        // plain-language messages are written from.
        verbose: true,
    });

    // Dynamically import ajv-keywords
    const ajvKeywords = await import('ajv-keywords');

    // Add keywords to ajv instance
    ajvKeywords.default(ajv);

    // Dynamically import ajv-formats
    const ajvFormats = await import('ajv-formats');

    // Add formats to ajv instance
    ajvFormats.default(ajv);

    return ajv.compile(schema);
}

/**
 * A validator for a config schema, compiled once and reused while it is among the latest few.
 *
 * @param {object} schema - The schema.
 * @returns {Promise<import('ajv').ValidateFunction>} The validator.
 */
function compiledValidator(schema) {
    const key = JSON.stringify(schema);
    let validator = compiledValidators.get(key);
    if (!validator) {
        validator = compileValidator(schema);
        compiledValidators.set(key, validator);
        if (compiledValidators.size > VALIDATOR_CACHE_SIZE) {
            compiledValidators.delete(compiledValidators.keys().next().value);
        }
        // A schema that does not compile is tried again next time, and reported each time.
        validator.catch(() => {
            if (compiledValidators.get(key) === validator) compiledValidators.delete(key);
        });
    }
    return validator;
}

/**
 * Finds every problem in a config's text: YAML syntax, and violations of the schema.
 *
 * Reads nothing, writes nothing and prints nothing.
 *
 * @param {string} fileContent - The config, as YAML text.
 * @param {object} [options] - Options.
 * @param {string} [options.subject] - What the config is called in a problem: `file` for a
 *     config file, `config` for text that is not in a file.
 * @returns {Promise<{problems: import('./config-error-format.js').ConfigProblem[], parsed?: object}>}
 *     The problems, empty when the text is valid, and the parsed config when it is.
 */
async function findConfigTextProblems(fileContent, { subject = 'file' } = {}) {
    // The values are checked as js-yaml reads them. A packaged build runs on what js-yaml reads,
    // and otherwise the config loader reads the file with the `yaml` package, as node-config does.
    // The second parse, in createPositionLocator, is only for line numbers.
    let parsedFileContent;
    try {
        parsedFileContent = load(fileContent);
    } catch (err) {
        return { problems: [yamlSyntaxProblem(err, fileContent, subject)] };
    }

    if (parsedFileContent === undefined || parsedFileContent === null) {
        return {
            problems: [
                {
                    path: null,
                    line: null,
                    column: null,
                    message: `The ${subject} is empty. It must contain the Butler-SOS section.`,
                },
            ],
        };
    }

    try {
        // Create a conditional schema based on enabled features
        // Settings a variant build contributes through `#extensions` are checked with core's own.
        // For a stock build this is the core schema itself.
        const conditionalSchema = createConditionalSchema(
            parsedFileContent,
            applyConfigSchema(configFileSchema, extensions)
        );

        // Validate the parsed YAML file against the conditional schema
        const validate = await compiledValidator(conditionalSchema);
        // The schema is not `$async`, so this answers at once. A shared validator keeps the errors
        // of its latest run, so they are taken before another check can run it.
        const valid = validate(parsedFileContent);
        const errors = validate.errors;

        if (valid) {
            return { problems: [], parsed: parsedFileContent };
        }

        return {
            problems: formatAjvErrors(errors, {
                data: parsedFileContent,
                schema: conditionalSchema,
                locate: createPositionLocator(fileContent),
            }),
        };
    } catch (err) {
        return {
            problems: [
                {
                    path: null,
                    line: null,
                    column: null,
                    message: `Butler SOS could not check the file: ${err.message}`,
                },
            ],
        };
    }
}

/**
 * The outcome of a config check.
 *
 * @typedef {object} ConfigCheckResult
 * @property {boolean} valid - True when no problem was found.
 * @property {import('./config-error-format.js').ConfigProblem[]} errors - Every problem found,
 *     sorted by line. Empty when `valid` is true.
 */

/**
 * Verifies that the config file has the correct format.
 *
 * Prints nothing and never exits the process. The caller decides what to do with the problems:
 * print them and exit, print them and wait, or report them from `--check-config`. Each problem
 * names the setting, its line and column, and what is allowed, and `renderConfigReport` writes
 * them as text.
 *
 * @param {string} configFile path to the config file to verify
 * @returns {Promise<ConfigCheckResult>} Whether the file is valid, and its problems.
 */
export async function verifyConfigFileSchema(configFile) {
    const errors = await findConfigFileProblems(configFile);
    return { valid: errors.length === 0, errors };
}

/**
 * Records a problem with one setting.
 *
 * @callback Fail
 * @param {Array<string|number>} segments - The setting's segments; numbers are list indexes.
 * @param {string} message - What is wrong and what to do, without the setting's path.
 */

/**
 * Checks that the host app names are read from resolves to an IPv4 address, when app name
 * extraction is on, and warns when it cannot be reached.
 *
 * @param {object} cfg - The configuration object.
 * @param {Fail} fail - Records a problem.
 * @param {boolean} [unresolvedIsWarning] - Warn, rather than record a problem, when the host does
 *     not resolve. `--check-config` may run where the Qlik Sense host's name cannot be looked up,
 *     such as a CI runner, so there a lookup failure says nothing about the file.
 * @param {{warn: (message: string) => void}} [log] - Where warnings go.
 * @param {{quiet?: boolean, lookupTimeoutMs?: number}} [hostLookup] - How the host is looked up:
 *     see `verifyHost`.
 * @returns {Promise<void>}
 */
async function checkAppNamesHost(
    cfg,
    fail,
    unresolvedIsWarning = false,
    log = console,
    hostLookup = {}
) {
    if (cfg.get('Butler-SOS.appNames.enableAppNameExtract') !== true) return;

    const appNamesHost = cfg.get('Butler-SOS.appNames.hostIP');
    const { resolvesToIp, tcpReachable, lookupTimedOut } = await verifyHost(
        appNamesHost,
        4242,
        undefined,
        hostLookup
    );
    // The host can come from a file the schema check does not read, such as local.yaml, and be an
    // address with a password in it.
    const shownHost = describeAddress(appNamesHost);
    const shownHostAndPort = shownHost.startsWith('"') ? `${appNamesHost}:4242` : 'it on port 4242';

    if (lookupTimedOut && unresolvedIsWarning) {
        log.warn(
            `VERIFY CONFIG FILE WARNING: Butler-SOS.appNames.hostIP=${shownHost} could not be looked up within ${hostLookup.lookupTimeoutMs / 1000} seconds. That is not counted as a problem in a config check, but Butler SOS will not start if it does not resolve on the server it runs on.`
        );
    } else if (!resolvesToIp && unresolvedIsWarning) {
        log.warn(
            `VERIFY CONFIG FILE WARNING: Butler-SOS.appNames.hostIP=${shownHost} does not resolve to an IPv4 address from here. That is not counted as a problem in a config check, but Butler SOS will not start if it does not resolve on the server it runs on.`
        );
    } else if (!resolvesToIp) {
        fail(
            ['Butler-SOS', 'appNames', 'hostIP'],
            `is ${shownHost}, which is not an IPv4 address and does not resolve to one. Use an IPv4 address, or a host name that resolves to one.`
        );
    } else if (tcpReachable === false) {
        log.warn(
            `VERIFY CONFIG FILE WARNING: Butler-SOS.appNames.hostIP=${shownHost} resolves to an IPv4 address, but Butler SOS could not reach ${shownHostAndPort} during startup. Continuing startup anyway.`
        );
    }
}

/**
 * Checks that the InfluxDB version is 1, 2 or 3, when InfluxDB is on.
 *
 * @param {object} cfg - The configuration object.
 * @param {Fail} fail - Records a problem.
 */
function checkInfluxdbVersion(cfg, fail) {
    if (cfg.get('Butler-SOS.influxdbConfig.enable') !== true) return;

    const influxdbVersion = cfg.get('Butler-SOS.influxdbConfig.version');
    if (influxdbVersion !== 1 && influxdbVersion !== 2 && influxdbVersion !== 3) {
        fail(
            ['Butler-SOS', 'influxdbConfig', 'version'],
            `is ${JSON.stringify(influxdbVersion) ?? 'missing'}, but must be 1, 2 or 3.`
        );
    }

    // maxBatchSize validation and defaulting happens in config-loader.js, at load time.
    // It used to be here and called cfg.set(), which node-config does not implement. It
    // also belongs at load time because invalid values reach startup through routes this
    // function never sees: --skipConfigVerification skips it entirely, node-config merges
    // extra layers (local.yaml, NODE_CONFIG) that file verification never validates, and
    // the conditional schema stops checking this section once influxdbConfig.enable is
    // false.
}

/**
 * Checks that anonymous telemetry is not on while system information gathering is off.
 *
 * @param {object} cfg - The configuration object.
 * @param {Fail} fail - Records a problem.
 */
function checkTelemetry(cfg, fail) {
    // Verify that telemetry and system info settings are compatible
    // If telemetry is enabled but system info gathering is disabled, this creates an incompatibility
    // because telemetry relies on detailed system information for proper functionality
    const anonTelemetryEnabled = cfg.get('Butler-SOS.anonTelemetry');
    const systemInfoEnabled = cfg.get('Butler-SOS.systemInfo.enable');

    if (anonTelemetryEnabled === true && systemInfoEnabled === false) {
        fail(
            ['Butler-SOS', 'anonTelemetry'],
            'is true, but Butler-SOS.systemInfo.enable is false. Telemetry needs system information: set Butler-SOS.anonTelemetry to false, or Butler-SOS.systemInfo.enable to true.'
        );
    }
}

/**
 * Says when no Qlik Sense servers are listed: a warning when session extraction is on, otherwise
 * for information.
 *
 * @param {object} cfg - The configuration object.
 * @param {{warn: (message: string) => void, info: (message: string) => void}} log - Where the
 *     lines go.
 */
function reportEmptyServers(cfg, log) {
    // Warn about settings that leave a feature switched on but with nothing to act on.
    //
    // These used to announce themselves by crashing: iterating a null list threw, the caller
    // logged an error, and the administrator at least had something to search for. Now that a
    // null list is read as an empty list, the same configurations run quietly and simply
    // produce no data — which is harder to diagnose, not easier. These warnings replace the
    // signal that the crash used to provide.
    // An empty servers list is legitimate — Butler SOS can run purely as a UDP sink for Qlik
    // Sense log and user events — so it is not automatically a problem, and there is no
    // reliable "server polling intended" signal to gate on: health-metrics polling has no
    // enable flag of its own (it simply polls whatever servers are listed), and an earlier
    // gate on pollingInterval was vacuous because the schema requires that key to exist.
    //
    // So, two levels. Session extraction explicitly enabled with no servers is a feature
    // switched on with nothing to act on — warn, like the New Relic checks below. Otherwise
    // just state the fact at info level, for the administrator wondering where their server
    // data went, without training UDP-only operators to ignore warnings.
    if (getConfigArray(cfg, 'Butler-SOS.serversToMonitor.servers').length > 0) return;

    const sessionExtractEnabled =
        cfg.has('Butler-SOS.userSessions.enableSessionExtract') &&
        cfg.get('Butler-SOS.userSessions.enableSessionExtract') === true;

    if (sessionExtractEnabled) {
        log.warn(
            'VERIFY CONFIG FILE WARNING: Butler-SOS.userSessions.enableSessionExtract is true, but Butler-SOS.serversToMonitor.servers is empty. No user sessions will be collected and no Qlik Sense servers will be monitored.'
        );
    } else {
        log.info(
            'VERIFY CONFIG FILE INFO: Butler-SOS.serversToMonitor.servers is empty. No Qlik Sense servers will be monitored.'
        );
    }
}

/**
 * Warns when the New Relic accounts that health metrics and proxy sessions are sent to are not the
 * ones the administrator may expect.
 *
 * Up to 15.9.2 these metrics were sent to the accounts in the user events' list, and the metrics'
 * own list was not read (issue #1539). `getNewRelicMetricAccounts` now decides: the metrics' own
 * list, or the user events' list while the metrics' own is empty.
 *
 * @param {object} cfg - The configuration object.
 * @param {{warn: (message: string) => void}} log - Where warnings go.
 */
function warnNewRelicMetricAccounts(cfg, log) {
    const enablePath = 'Butler-SOS.newRelic.enable';
    if (!cfg.has(enablePath) || cfg.get(enablePath) !== true) return;

    const metricAccounts = new Set(getConfigArray(cfg, METRIC_ACCOUNTS_PATH));
    const userEventAccounts = new Set(getConfigArray(cfg, USER_EVENT_ACCOUNTS_PATH));

    if (metricAccounts.size === 0 && userEventAccounts.size === 0) {
        log.warn(
            `VERIFY CONFIG FILE WARNING: Health metrics and/or proxy sessions are set to be sent to New Relic, but ${METRIC_ACCOUNTS_PATH} is empty. No data will be sent to New Relic.`
        );
    } else if (metricAccounts.size === 0) {
        log.warn(
            `VERIFY CONFIG FILE WARNING: ${METRIC_ACCOUNTS_PATH} is empty, so health metrics and/or proxy sessions are sent to the New Relic accounts in ${USER_EVENT_ACCOUNTS_PATH}. This is deprecated. Add the accounts to ${METRIC_ACCOUNTS_PATH}.`
        );
    } else if (
        // With no accounts for user events, no metrics were sent before, so none have moved.
        userEventAccounts.size > 0 &&
        metricAccounts.symmetricDifference(userEventAccounts).size > 0
    ) {
        log.warn(
            `VERIFY CONFIG FILE WARNING: Health metrics and/or proxy sessions are sent to the New Relic accounts in ${METRIC_ACCOUNTS_PATH}. Butler SOS 15.9.2 and earlier sent them to the accounts in ${USER_EVENT_ACCOUNTS_PATH}, which are not the same. Check that ${METRIC_ACCOUNTS_PATH} has the right accounts.`
        );
    }
}

/**
 * Warns when data is set to be sent to New Relic but the list of destination accounts is empty.
 *
 * @param {object} cfg - The configuration object.
 * @param {{warn: (message: string) => void}} log - Where warnings go.
 */
function warnEmptyNewRelicAccounts(cfg, log) {
    warnNewRelicMetricAccounts(cfg, log);

    for (const { enablePath, accountPath, label } of [
        {
            enablePath: 'Butler-SOS.userEvents.sendToNewRelic.enable',
            accountPath: USER_EVENT_ACCOUNTS_PATH,
            label: 'User events',
        },
        {
            enablePath: 'Butler-SOS.logEvents.sendToNewRelic.enable',
            accountPath: 'Butler-SOS.logEvents.sendToNewRelic.destinationAccount',
            label: 'Log events',
        },
        {
            enablePath: 'Butler-SOS.uptimeMonitor.storeNewRelic.enable',
            accountPath: 'Butler-SOS.uptimeMonitor.storeNewRelic.destinationAccount',
            label: 'Uptime monitor data',
        },
    ]) {
        const enabled = cfg.has(enablePath) && cfg.get(enablePath) === true;

        if (enabled && getConfigArray(cfg, accountPath).length === 0) {
            log.warn(
                `VERIFY CONFIG FILE WARNING: ${label} are set to be sent to New Relic, but ${accountPath} is empty. No data will be sent to New Relic.`
            );
        }
    }
}

/**
 * Checks that every tag in serverTagsDefinition is set, with a value, on every server.
 *
 * @param {string[]} serverTagsDefinition - The tags defined.
 * @param {object[]} servers - The servers to monitor.
 * @param {Fail} fail - Records a problem.
 */
function checkDefinedTagsAreSet(serverTagsDefinition, servers, fail) {
    for (const tag of serverTagsDefinition) {
        for (const [index, server] of servers.entries()) {
            const tagsPath = ['Butler-SOS', 'serversToMonitor', 'servers', index, 'serverTags'];
            const serverTags = server?.serverTags ?? {};

            // Test for presence, not truthiness. Tag values are unconstrained by the
            // schema (serverTags is additionalProperties: true), so `false`, `0` and ``
            // are all legitimate values — every InfluxDB version stringifies them — and a
            // truthiness test rejected them with "is not defined", refusing to start on a
            // schema-valid config.
            //
            // Object.hasOwn, not `in`: `in` walks the prototype chain, so a tag named
            // `constructor`, `toString` or `valueOf` would pass this check on a server that
            // does not define it. getServerTags builds the tag set from Object.entries —
            // own enumerable keys only — so such a tag would be declared, accepted here,
            // and then silently missing from every data point. Check 2 below uses for...in,
            // which is also own-enumerable, so this keeps the two checks in agreement.
            if (!Object.hasOwn(serverTags, tag)) {
                fail(
                    tagsPath,
                    `has no tag "${tag}" (server "${server?.serverName}"). Every tag listed in Butler-SOS.serversToMonitor.serverTagsDefinition must be set on every server.`
                );
                continue;
            }

            // A tag key present with no value (`myTag:` and nothing after it) parses as
            // null, and the InfluxDB versions disagree about what that means: v1 writes the
            // literal string "null", while v2 and v3 drop the tag entirely. That is a
            // config typo rather than an intent, so reject it here instead of writing
            // different data depending on which InfluxDB version is configured.
            if (serverTags[tag] === null) {
                fail(
                    [...tagsPath, tag],
                    `has no value (server "${server?.serverName}"). Give it a value, or remove the tag both from this server and from Butler-SOS.serversToMonitor.serverTagsDefinition.`
                );
            }
        }
    }
}

/**
 * Checks that every tag set on a server is listed in serverTagsDefinition.
 *
 * @param {string[]} serverTagsDefinition - The tags defined.
 * @param {object[]} servers - The servers to monitor.
 * @param {Fail} fail - Records a problem.
 */
function checkServerTagsAreDefined(serverTagsDefinition, servers, fail) {
    for (const [index, server] of servers.entries()) {
        for (const tag in server?.serverTags) {
            if (!serverTagsDefinition.includes(tag)) {
                fail(
                    ['Butler-SOS', 'serversToMonitor', 'servers', index, 'serverTags', tag],
                    `is not listed in Butler-SOS.serversToMonitor.serverTagsDefinition (server "${server?.serverName}"). Add it there, or remove it from this server.`
                );
            }
        }
    }
}

/**
 * Checks the server tags.
 *
 * @param {object} cfg - The configuration object.
 * @param {Fail} fail - Records a problem.
 */
function checkServerTags(cfg, fail) {
    // Verify that server tags are correctly defined
    // In the config file section `Butler-SOS.serversToMonitor.serverTagsDefinition` it's possible to define zero or more tags that can be set for each server that is to be monitored.
    // When Butler SOS is started, do the following checks:
    // 1. All tags present in `Butler-SOS.serversToMonitor.serverTagsDefinition` must be set for each server in `SOS.serversToMonitor.servers[]`
    // 2. The tags specified for each server in `SOS.serversToMonitor.servers[].serverTags` must be present in `Butler-SOS.serversToMonitor.serverTagsDefinition`
    // If either of the conditions above is false, an error should be logged and Butler SOS should not start.
    try {
        // Both of these are declared as ['array', 'null'] in the schema, and the shipped
        // production_template.yaml leaves serverTagsDefinition with every entry commented out
        // — which YAML parses as null. Reading them through getConfigArray() means "no tags
        // defined" is an empty list rather than a TypeError. See issue #1450, and #276 before
        // it.
        const serverTagsDefinition = getConfigArray(
            cfg,
            'Butler-SOS.serversToMonitor.serverTagsDefinition'
        );
        const servers = getConfigArray(cfg, 'Butler-SOS.serversToMonitor.servers');

        // 1. Every tag in serverTagsDefinition must be set on every monitored server
        checkDefinedTagsAreSet(serverTagsDefinition, servers, fail);

        // 2. Every tag set on a server must exist in serverTagsDefinition
        checkServerTagsAreDefined(serverTagsDefinition, servers, fail);
    } catch (err) {
        // Reaching here means an unanticipated shape in the serversToMonitor section. Name the
        // section being checked: the previous message reported a bare TypeError immediately
        // after telling the user their config was "correctly formatted, good work!", which
        // gave an administrator nothing to act on.
        fail(
            ['Butler-SOS', 'serversToMonitor'],
            `could not be checked for server tags: ${err.message ?? err}`
        );
    }
}

/**
 * Reads the config file to give problems their line and column.
 *
 * @param {string} [configFile] - Path to the config file.
 * @param {string} [configText] - The config's text, used in place of reading the file.
 * @returns {Promise<import('./config-error-format.js').Locator>} The position lookup. Without a
 *     file to read, every position is unknown and problems are reported without line numbers.
 */
async function locatorFor(configFile, configText) {
    if (typeof configText === 'string') return createPositionLocator(configText);
    if (!configFile) return createPositionLocator(undefined);
    try {
        return createPositionLocator(await fs.readFile(configFile, 'utf8'));
    } catch {
        return createPositionLocator(undefined);
    }
}

/**
 * Verifies application-specific settings and relationships between configuration settings.
 *
 * This function performs validation beyond simple schema validation, checking:
 * 1. If app name extraction is enabled, that its host resolves to an IPv4 address
 * 2. If InfluxDB is enabled, that its version is valid (1, 2 or 3)
 * 3. That anonymous telemetry is not enabled with system info gathering disabled
 * 4. Server tag configuration:
 *    - All tags defined in serverTagsDefinition must be set for each server
 *    - All tags specified for each server must be present in serverTagsDefinition
 *
 * Every problem found is collected, rather than stopping at the first, so the administrator sees all
 * of them at once. Like {@link verifyConfigFileSchema}, it never prints the problems and never exits
 * the process. Warnings that are not problems, such as an unreachable host, still go to `log` here.
 *
 * @param {object} cfg - The configuration object to verify
 * @param {object} [options] - Options.
 * @param {string} [options.configFile] - Path to the config file, used only to give each problem
 *     its line and column.
 * @param {string} [options.configText] - The config's text, used in place of `configFile` to give
 *     each problem its line and column, when the config is not in a file.
 * @param {boolean} [options.unresolvedHostIsWarning] - Report an app names host that does not
 *     resolve as a warning rather than a problem, for `--check-config`.
 * @param {{warn: (message: string) => void, info: (message: string) => void}} [options.log] -
 *     Where warnings and information go: the console at startup, the log on a config reload.
 * @param {{quiet?: boolean, lookupTimeoutMs?: number}} [options.hostLookup] - How the app names
 *     host is looked up: see `verifyHost`.
 * @returns {Promise<ConfigCheckResult>} Whether every check passed, and the problems found.
 */
export async function verifyAppConfig(
    cfg,
    { configFile, configText, unresolvedHostIsWarning = false, log = console, hostLookup = {} } = {}
) {
    const problems = [];
    const locate = await locatorFor(configFile, configText);
    /**
     * Records a problem with one setting.
     *
     * @type {Fail}
     */
    const fail = (segments, message) => {
        problems.push(settingProblem(segments, message, locate));
    };

    await checkAppNamesHost(cfg, fail, unresolvedHostIsWarning, log, hostLookup);
    checkInfluxdbVersion(cfg, fail);
    checkTelemetry(cfg, fail);
    reportEmptyServers(cfg, log);
    warnEmptyNewRelicAccounts(cfg, log);
    checkServerTags(cfg, fail);

    return { valid: problems.length === 0, errors: sortConfigProblems(problems) };
}

/**
 * How long {@link checkConfigText} waits for the app names host to be looked up. The connection
 * to it that follows has 5 seconds of its own, as in every config check.
 */
export const CHECK_CONFIG_HOST_LOOKUP_TIMEOUT_MS = 5000;

/**
 * The outcome of a check of a config's text.
 *
 * @typedef {object} ConfigTextCheckResult
 * @property {boolean} valid - True when no problem was found.
 * @property {import('./config-error-format.js').ConfigProblem[]} errors - Every problem found, as
 *     `--check-config` reports them: the setting, line, column and message, and for text that is
 *     not valid YAML an excerpt with the values left out. Empty when `valid` is true.
 * @property {string[]} warnings - What `--check-config` would print as warnings, such as an app
 *     names host that cannot be looked up from here. A warning does not make the config invalid.
 */

/**
 * A config object's `get` and `has`, over a parsed config, answering as node-config does: `has`
 * is true for a setting set to null, and `get` throws for a setting that is not set.
 *
 * @param {object} data - The parsed config.
 * @returns {{get: (path: string) => unknown, has: (path: string) => boolean}} The view.
 */
function configView(data) {
    /**
     * The value at a dotted path.
     *
     * @param {string} path - A dotted path.
     * @returns {unknown} The value, undefined when it is not set.
     */
    const lookup = (path) =>
        path
            .split('.')
            .reduce(
                (node, key) =>
                    node !== null && typeof node === 'object' && Object.hasOwn(node, key)
                        ? node[key]
                        : undefined,
                data
            );

    return {
        /**
         * The value at a dotted path.
         *
         * @param {string} path - A dotted path.
         * @returns {unknown} The value.
         * @throws {Error} When the setting is not set.
         */
        get(path) {
            const value = lookup(path);
            if (value === undefined) {
                throw new Error(`Configuration property "${path}" is not defined`);
            }
            return value;
        },
        /**
         * Whether a dotted path is set, null included.
         *
         * @param {string} path - A dotted path.
         * @returns {boolean} True when it is set.
         */
        has: (path) => lookup(path) !== undefined,
    };
}

/**
 * Runs every check `--check-config` runs, on a config given as YAML text rather than as a file.
 *
 * The checks are the same, in the same order: the text against the schema, including settings a
 * build contributes through `#extensions`, then, on a config that passes, the schema's defaults
 * filled in and the application checks. An app names host that cannot be looked up is a warning,
 * as under `--check-config`, and the lookup is given up on after
 * {@link CHECK_CONFIG_HOST_LOOKUP_TIMEOUT_MS}.
 *
 * Writes nothing to disk, prints and logs nothing, and never exits the process or throws: text
 * that is not valid YAML, or a check that fails unexpectedly, comes back as a problem. No
 * secret's value appears in a problem.
 *
 * This is what an extension gets as `checkConfig` in its hooks' context, so that a setup page
 * can check settings before it saves them.
 *
 * @param {string} text - The config, as YAML text.
 * @returns {Promise<ConfigTextCheckResult>} Whether the config is valid, its problems and the
 *     warnings.
 */
export async function checkConfigText(text) {
    const warnings = [];
    // Warnings are handed back; information lines are left out, as nothing is printed.
    const log = {
        /**
         * Keeps a warning for the result.
         *
         * @param {string} message - The warning.
         */
        warn: (message) => {
            warnings.push(message);
        },
        /** Drops a line of information. */
        info: () => {},
    };

    try {
        if (typeof text !== 'string') {
            return {
                valid: false,
                errors: [
                    {
                        path: null,
                        line: null,
                        column: null,
                        message: `The config must be given as YAML text, not as ${text === null ? 'null' : typeof text}.`,
                    },
                ],
                warnings,
            };
        }

        const { problems, parsed } = await findConfigTextProblems(text, { subject: 'config' });
        if (problems.length > 0) {
            return { valid: false, errors: problems, warnings };
        }

        // As the config loader does with a loaded config, before the application checks.
        const schema = applyConfigSchema(configFileSchema, extensions);
        normalizeNullableArrays(parsed, schema);
        for (const { level, message } of applySchemaDefaults(parsed, schema)) {
            if (level === 'warn') log.warn(`MAIN: ${message}`);
        }

        const { valid, errors } = await verifyAppConfig(configView(parsed), {
            configText: text,
            unresolvedHostIsWarning: true,
            log,
            hostLookup: { quiet: true, lookupTimeoutMs: CHECK_CONFIG_HOST_LOOKUP_TIMEOUT_MS },
        });
        return { valid, errors, warnings };
    } catch (err) {
        return {
            valid: false,
            errors: [
                {
                    path: null,
                    line: null,
                    column: null,
                    message: `Butler SOS could not check the config: ${redactSensitivePatterns(err?.message ?? String(err))}`,
                },
            ],
            warnings,
        };
    }
}

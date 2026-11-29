import upath from 'path';
import fs from 'fs-extra';
import { fileURLToPath } from 'url';
import sea from '../sea-wrapper.js';
import { verifyConfigFileSchema, verifyAppConfig } from '../config-file-verify.js';
import { renderConfigReport, yamlSyntaxProblem } from '../config-error-format.js';
import configFileSchema from '../config-file-schema.js';
import { extensions } from '#extensions';
import { applyConfigSchema } from '../extensions/apply.js';
import { normalizeNullableArrays, applySchemaDefaults } from '../util/config-utils.js';

/**
 * The config Butler SOS holds when it has none it can use: nothing is set.
 *
 * It answers like node-config's own object does for a setting that is not there, so that code
 * reading it, such as a variant build's `beforeStart` step, fails the usual way.
 */
const NO_CONFIG = Object.freeze({
    /**
     * Throws, as node-config does for a setting that is not set.
     *
     * @param {string} path - A dotted path.
     * @returns {never} Never returns.
     */
    get(path) {
        throw new Error(`Configuration property "${path}" is not defined`);
    },
    /**
     * Nothing is set.
     *
     * @returns {boolean} Always false.
     */
    has() {
        return false;
    },
});

/**
 * A problem with the config file as a whole, rather than with one setting in it.
 *
 * @param {string} message - What is wrong.
 * @returns {import('../config-error-format.js').ConfigProblem} The problem.
 */
function fileProblem(message) {
    return { path: null, line: null, column: null, message };
}

/**
 * Loads the config through node-config, from where the environment variables set earlier point.
 *
 * @param {object} settings - The settings object.
 * @returns {Promise<object|undefined>} The loaded config. Undefined in a packaged build where
 *     node-config could not load it, which is expected there.
 * @throws {Error} When node-config cannot load the config, outside a packaged build.
 */
async function loadNodeConfig(settings) {
    // Set config strict mode if we're running in SEA mode
    process.env.NODE_CONFIG_STRICT_MODE = settings.isSea ? 'true' : 'false';

    try {
        return (await import('config')).default;
    } catch (err) {
        // If SEA we expect this to fail, so just continue.
        if (settings.isSea) return undefined;
        throw err;
    }
}

/**
 * Records where Butler SOS runs from, which logging and the start context read.
 *
 * @param {object} settings - The settings object.
 */
function setRunLocation(settings) {
    settings.isSea = sea.isSea();
    settings.execPath = settings.isSea ? upath.dirname(process.execPath) : process.cwd();
}

/**
 * Ends the process once what was written to stdout and stderr has gone out.
 *
 * `--check-config` is meant to be piped into other programs, and on macOS Node writes to a pipe
 * asynchronously: a `process.exit()` straight after a long report can cut it off. The returned
 * promise never resolves, so nothing after it runs while the output drains.
 *
 * @param {number} code - The exit code.
 * @returns {Promise<never>} Settles only if `process.exit` returns, which it does in tests.
 */
function exitAfterOutput(code) {
    return new Promise((_resolve, reject) => {
        let pending = 2;
        /** Exits once both streams have drained. */
        const drained = () => {
            pending -= 1;
            if (pending > 0) return;
            try {
                process.exit(code);
            } catch (err) {
                reject(err);
            }
        };
        process.stdout.write('', drained);
        process.stderr.write('', drained);
    });
}

/**
 * The report's closing line under `--check-config`.
 *
 * @param {number} count - How many problems the report lists.
 * @returns {string} The line.
 */
function checkAgainLine(count) {
    return `Fix ${count === 1 ? 'this' : 'these'} and run the check again.`;
}

/**
 * The report's closing line under `--on-invalid-config wait`.
 *
 * @param {number} count - How many problems the report lists.
 * @returns {string} The line.
 */
function restartLine(count) {
    return `Fix ${count === 1 ? 'this' : 'these'} and restart Butler SOS. Until then it starts none of its services.`;
}

/**
 * Ends config loading for a config that is not valid, in the way the command line asks for.
 *
 * This is the one place an invalid config is acted on. The problems are printed once, as one
 * report, and then:
 *
 * - With `--check-config`, the process exits 1, as a check that failed.
 * - With `--on-invalid-config wait`, it does not exit. `settings.configValid` is set to false and
 *   `settings.configErrors` to the problems, so that startup goes on without starting any of
 *   Butler SOS's services. The config is loaded as far as it can be, for a `beforeStart` step to
 *   look at, or left empty.
 * - Otherwise, as it always has, the process exits 1.
 *
 * @param {object} settings - The settings object.
 * @param {import('../config-error-format.js').ConfigProblem[]} errors - The problems; at least one.
 * @param {object} [options] - Options.
 * @param {boolean} [options.tryLoad] - Whether the file could be read and parsed, so that
 *     node-config may be able to load it.
 * @returns {Promise<void>} Resolves when Butler SOS is to carry on, in the "config not valid" state.
 */
async function configNotValid(settings, errors, { tryLoad = false } = {}) {
    if (settings.options.checkConfig) {
        console.error(renderConfigReport(settings.configFile, errors, { closing: checkAgainLine }));
        await exitAfterOutput(1);
        return;
    }

    if (settings.options.onInvalidConfig !== 'wait') {
        console.error(renderConfigReport(settings.configFile, errors));
        process.exit(1);
        return;
    }

    console.error(renderConfigReport(settings.configFile, errors, { closing: restartLine }));

    settings.configValid = false;
    settings.configErrors = errors;

    // Loaded the same way as on a valid start, before the run location is set, because that
    // sets settings.isSea, which loadNodeConfig reads.
    if (!settings.config && tryLoad) {
        try {
            settings.config = await loadNodeConfig(settings);
        } catch {
            // Nothing more can be loaded. The problems are already reported.
        }
    }
    settings.config ??= NO_CONFIG;
    setRunLocation(settings);
}

/**
 * Finds the config file named on the command line, or the default one.
 *
 * @param {object} settings - The settings object. `settings.configFile` is set to the full path.
 * @returns {import('../config-error-format.js').ConfigProblem|null} The problem when the file
 *     cannot be used, otherwise null.
 */
function locateConfigFile(settings) {
    const configFileOption = settings.options.configfile;

    if (!configFileOption || configFileOption.length === 0) {
        // No config file specified on command line. Use the one NODE_ENV names.
        const filename = fileURLToPath(import.meta.url);
        const dirname = upath.dirname(filename);
        // Note: Since this file is now in src/lib/globals, we need to go up 2 levels to reach src
        settings.configFile = upath.resolve(dirname, `../../config/${process.env.NODE_ENV}.yaml`);
        return null;
    }

    // Full path to config file
    settings.configFile = upath.resolve(configFileOption);

    if (upath.extname(settings.configFile).toLowerCase() !== '.yaml') {
        return fileProblem('The file name must end in .yaml.');
    }

    if (!settings.checkFileExistsSync(settings.configFile)) {
        // Name where a relative path was resolved from, as that is easy to get wrong, e.g. when
        // starting Butler SOS from another folder.
        const resolvedFrom = upath.isAbsolute(configFileOption)
            ? ''
            : ` "${configFileOption}" was resolved from the current directory, ${process.cwd()}.`;
        return fileProblem(`There is no config file at ${settings.configFile}.${resolvedFrom}`);
    }

    return null;
}

/**
 * Points node-config at the config file.
 *
 * A packaged build reads and parses the file itself and hands the result to node-config, which
 * then looks for no file of its own. A non-packaged run tells node-config which folder and file
 * name to load.
 *
 * @param {object} settings - The settings object, with `settings.configFile` set.
 * @returns {Promise<import('../config-error-format.js').ConfigProblem|null>} The problem when the
 *     file cannot be read or parsed, otherwise null.
 */
async function pointNodeConfigAtFile(settings) {
    if (!settings.options.configfile) return null;

    if (!sea.isSea()) {
        const extension = upath.extname(settings.configFile);
        process.env.NODE_CONFIG_DIR = upath.dirname(settings.configFile);
        process.env.NODE_ENV = upath.basename(settings.configFile, extension);
        return null;
    }

    let fileContent;
    try {
        fileContent = fs.readFileSync(settings.configFile, 'utf8');
    } catch (err) {
        return fileProblem(`The file could not be read: ${err.message}`);
    }

    try {
        const yaml = await import('js-yaml');
        const parsedConfig = yaml.load(fileContent);

        // Set NODE_CONFIG with stringified JSON version of the parsed YAML
        process.env.NODE_CONFIG = JSON.stringify(parsedConfig);

        // Prevent config package from looking for deployment config files
        process.env.NODE_ENV = '';

        console.log(`SEA: Loaded and parsed YAML config from ${settings.configFile}`);
        return null;
    } catch (err) {
        return yamlSyntaxProblem(err, fileContent);
    }
}

/**
 * Initializes the configuration by loading and verifying the config file.
 *
 * On a config that is not valid, what happens depends on the command line (see
 * {@link configNotValid}): by default the process exits 1. With `--on-invalid-config wait` this
 * returns with `settings.configValid` false and the problems in `settings.configErrors`, and the
 * caller must start none of Butler SOS's services. With `--check-config` the process always
 * exits, 0 for a valid config and 1 otherwise.
 *
 * @param {object} settings - The settings object to populate
 * @returns {Promise<void>}
 */
export async function initConfig(settings) {
    settings.configFile = null;
    settings.configValid = true;
    settings.configErrors = [];

    const locateProblem = locateConfigFile(settings);
    if (locateProblem) {
        await configNotValid(settings, [locateProblem]);
        return;
    }

    const readProblem = await pointNodeConfigAtFile(settings);
    if (readProblem) {
        await configNotValid(settings, [readProblem]);
        return;
    }

    // Full path to config file in settings.configFile
    // Verify schema of config file
    if (settings.options.skipConfigVerification) {
        console.warn('MAIN: Skipping config file verification');
    } else {
        const fileCheck = await verifyConfigFileSchema(settings.configFile);

        if (!fileCheck.valid) {
            await configNotValid(settings, fileCheck.errors, { tryLoad: true });
            return;
        }

        console.info(
            `VERIFY CONFIG FILE: Your config file at ${settings.configFile} is correctly formatted, good work!`
        );
    }

    // Load config file
    try {
        settings.config = await loadNodeConfig(settings);
    } catch (err) {
        await configNotValid(settings, [
            fileProblem(`The config could not be loaded: ${err.message}`),
        ]);
        return;
    }

    // Turn every null list into an empty list, once, before anything reads the config.
    //
    // The schema declares ~40 settings as ['array', 'null'], and the shipped template leaves
    // many of them with all entries commented out — which YAML parses as null. Iterating one
    // of those threw "X is not iterable" and stopped startup (issue #1450, and #276 twice
    // before it). Normalising here means no read site anywhere can encounter null, so the
    // problem class cannot come back through a read site somebody forgot to guard.
    //
    // Placement is load-bearing, but not for the reason it first appears: node-config's
    // immutability is disabled here, because butler-sos.js sets ALLOW_CONFIG_MUTATIONS before
    // importing globals.js. The real constraint is simply that any reader running earlier would
    // see the un-normalised value. verifyAppConfig below is the first reader, so this must stay
    // above it — and above the skipConfigVerification branch, so it runs in that mode too.
    // Settings a variant build contributes through `#extensions` are normalised and defaulted with
    // core's own. For a stock build this is the core schema itself.
    const schema = applyConfigSchema(configFileSchema, extensions);
    const normalizedPaths = normalizeNullableArrays(settings.config, schema);
    if (normalizedPaths.length > 0) {
        console.info(
            `MAIN: Treating ${normalizedPaths.length} empty config setting(s) as empty lists: ${normalizedPaths.join(', ')}`
        );
    }

    // Fill in schema-declared defaults for the few settings whose absence or malformation would
    // break a reader at runtime. Defaults, types and bounds all come from the schema itself, so
    // there is nothing here to drift out of step with it. This covers values that file
    // verification never sees: --skip-config-verification, node-config merge layers
    // (local.yaml, NODE_CONFIG), and sections the conditional schema stops validating once
    // their enable flag is false.
    for (const { level, message } of applySchemaDefaults(settings.config, schema)) {
        if (level === 'warn') {
            console.warn(`MAIN: ${message}`);
        } else {
            console.info(`MAIN: ${message}`);
        }
    }

    // Verify application specific settings and relationships between settings
    if (settings.options.skipConfigVerification) {
        console.warn('MAIN: Skipping application specific config verification');
    } else {
        const appCheck = await verifyAppConfig(settings.config, {
            configFile: settings.configFile,
            // A config check may run where the Qlik Sense host cannot be looked up, e.g. in CI.
            unresolvedHostIsWarning: settings.options.checkConfig === true,
        });

        if (!appCheck.valid) {
            await configNotValid(settings, appCheck.errors);
            return;
        }
    }

    // --check-config: every check has passed, and nothing is to be started.
    if (settings.options.checkConfig) {
        console.info(`CHECK CONFIG: The config file ${settings.configFile} is valid.`);
        await exitAfterOutput(0);
        return;
    }

    // Are we running as standalone app or not?
    setRunLocation(settings);

    // Is there a log level file specified on the command line?
    if (settings.options.loglevel && settings.options.loglevel.length > 0) {
        settings.config['Butler-SOS'].logLevel = settings.options.loglevel;
    }
}

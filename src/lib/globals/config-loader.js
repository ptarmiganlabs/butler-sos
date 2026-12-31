import upath from 'path';
import fs from 'fs-extra';
import { fileURLToPath } from 'url';
import { parseDocument, LineCounter, visit, isCollection } from 'yaml';
import sea from '../sea-wrapper.js';
import { verifyConfigFileSchema, verifyAppConfig } from '../config-file-verify.js';
import {
    misreadValue,
    reasonWithoutValues,
    renderConfigReport,
    yamlSyntaxProblem,
} from '../config-error-format.js';
import { redactSensitivePatterns } from '../secret-patterns.js';
import configFileSchema from '../config-file-schema.js';
import { extensions } from '#extensions';
import { applyConfigSchema } from '../extensions/apply.js';
import { normalizeNullableArrays, applySchemaDefaults } from '../util/config-utils.js';
import { fileFingerprint } from '../util/file-fingerprint.js';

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
 * What {@link parseYamlFile} found in the files of the latest load: the problem that stopped it,
 * and warnings about values that are not read as they are written.
 *
 * @type {{file: string|null, problem: import('../config-error-format.js').ConfigProblem|null,
 *     warnings: string[]}}
 */
const yamlFindings = { file: null, problem: null, warnings: [] };

/** Forgets what was found in the files of an earlier load. */
function clearYamlFindings() {
    Object.assign(yamlFindings, { file: null, problem: null, warnings: [] });
}

/**
 * Reads one YAML text for node-config, in place of the YAML parser node-config brings in itself.
 *
 * The values are the same: this is the parser node-config uses, with its options. What differs is
 * what is said about a faulty file. The parser's own errors and warnings quote the line they are
 * about, which can hold a password, and end up in the log. So an error is worded as the config file
 * check words it, and warnings are kept in {@link yamlFindings} for the caller to print.
 *
 * node-config also looks for its parser in the folder Butler SOS is started from, and reads no
 * YAML file at all when it is not there (issue #1675).
 *
 * @param {string|null} file - The file, or null for a value from an environment variable.
 * @param {string} text - The YAML text.
 * @param {(text: string) => unknown} loadYaml - js-yaml's `load`, which the config file check uses.
 * @returns {unknown} The parsed value.
 * @throws {Error} When the text is not valid YAML. The message holds no value.
 */
function parseYamlFile(file, text, loadYaml) {
    const lineCounter = new LineCounter();
    const doc = parseDocument(text, { logLevel: 'error', prettyErrors: false, lineCounter });

    let value;
    try {
        if (doc.errors.length > 0) throw doc.errors[0];
        value = doc.toJS();
    } catch (err) {
        const problem = yamlSyntaxProblem(
            checkedYamlError(err, text, lineCounter, loadYaml),
            text,
            file ? 'file' : 'value'
        );
        if (file) Object.assign(yamlFindings, { file, problem });
        // The parser's own error is not kept as the cause, as it quotes the file.
        throw new Error(problem.message);
    }

    /**
     * Notes a warning about a place in the text.
     *
     * @param {number} offset - The offset of the place.
     * @param {string} [reason] - What the parser says, when it is not that the value there is read
     *     as something else.
     */
    const warn = (offset, reason) => {
        const { line, col } = lineCounter.linePos(offset);
        const { column, message } = reason
            ? { column: col, message: `${reasonWithoutValues(reason)}.` }
            : misreadValue(text, line, col);
        const where = file ? `Config file ${file}` : 'Config in an environment variable';
        yamlFindings.warnings.push(`${where}, line ${line}, column ${column}: ${message}`);
    };

    for (const { code, message, pos } of doc.warnings) {
        warn(pos[0], code === 'TAG_RESOLVE_FAILED' ? undefined : message);
    }
    visit(doc, {
        /**
         * Notes a list or a section used as a setting's name, as `{{x}}` is read.
         *
         * @param {unknown} _key - Where the pair is.
         * @param {import('yaml').Pair} pair - The pair.
         */
        Pair(_key, pair) {
            if (isCollection(pair.key)) warn(pair.key.range[0]);
        },
    });
    return value;
}

/**
 * The error the config file check gives for a YAML text, so that the same mistake is worded the
 * same way wherever it is found. For a text the check accepts, the error node-config's parser gave.
 *
 * @param {Error & {pos?: [number, number]}} err - The error node-config's parser gave.
 * @param {string} text - The YAML text.
 * @param {LineCounter} lineCounter - The lines of the text.
 * @param {(text: string) => unknown} loadYaml - js-yaml's `load`.
 * @returns {Error|{reason: string, mark?: {line: number, column: number}}} An error for
 *     {@link yamlSyntaxProblem}.
 */
function checkedYamlError(err, text, lineCounter, loadYaml) {
    try {
        loadYaml(text);
    } catch (checkErr) {
        return checkErr;
    }
    if (!err.pos) return err;
    const { line, col } = lineCounter.linePos(err.pos[0]);
    return { reason: err.message, mark: { line: line - 1, column: col - 1 } };
}

/**
 * Loads the config through node-config, from where the environment variables set earlier point.
 *
 * A packaged build has parsed the file already, and gives node-config no YAML file to read.
 *
 * @returns {Promise<object>} The loaded config.
 * @throws {Error} When node-config cannot load the config.
 */
async function loadNodeConfig() {
    clearYamlFindings();
    if (!sea.isSea()) {
        const { default: parser } = await import('config/parser.js');
        const { load } = await import('js-yaml');
        for (const extension of ['yaml', 'yml']) {
            parser.setParser(extension, (file, text) => parseYamlFile(file, text, load));
        }
    }
    return (await import('config')).default;
}

/**
 * The problem to report when node-config could not load the config.
 *
 * @param {object} settings - The settings object, with `settings.configFile` set.
 * @param {Error} err - The error node-config gave.
 * @returns {import('../config-error-format.js').ConfigProblem} The problem.
 */
function loadProblem(settings, err) {
    const { file, problem } = yamlFindings;
    if (!problem) {
        return fileProblem(
            `The config could not be loaded: ${redactSensitivePatterns(err.message)}`
        );
    }
    if (upath.resolve(file) === settings.configFile) return problem;

    // node-config reads other files beside the config file too, such as local.yaml.
    const position = problem.line ? `, line ${problem.line}, column ${problem.column}` : '';
    return {
        ...problem,
        line: null,
        column: null,
        message: `The config could not be loaded, because of a problem in ${file}${position}. ${problem.message}`,
    };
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

    // Loaded the same way as on a valid start.
    if (!settings.config && tryLoad) {
        try {
            settings.config = await loadNodeConfig();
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

    const problem = await parseConfigFileIntoEnv(settings.configFile);
    if (!problem) {
        console.log(`SEA: Loaded and parsed YAML config from ${settings.configFile}`);
    }
    return problem;
}

/**
 * Reads and parses the config file, and hands it to node-config through `NODE_CONFIG`, as a
 * packaged build does. node-config then looks for no file of its own.
 *
 * @param {string} configFile - The config file.
 * @returns {Promise<import('../config-error-format.js').ConfigProblem|null>} The problem when the
 *     file cannot be read or parsed, otherwise null. `NODE_CONFIG` is left as it was then.
 */
async function parseConfigFileIntoEnv(configFile) {
    let fileContent;
    try {
        fileContent = fs.readFileSync(configFile, 'utf8');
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

        return null;
    } catch (err) {
        return yamlSyntaxProblem(err, fileContent);
    }
}

/**
 * New Relic accounts given on the command line, if every one of them is given in full.
 *
 * @param {object} [options] - The parsed command line.
 * @returns {{accountName: string, accountId: string, insertApiKey: string}[]|undefined} The
 *     accounts. Undefined when none are given, or when there are not as many names, IDs and
 *     API keys.
 */
export function newRelicAccountsFromCommandLine(options) {
    const names = options?.newRelicAccountName;
    const keys = options?.newRelicApiKey;
    const ids = options?.newRelicAccountId;
    if (
        !(names?.length > 0 && keys?.length > 0 && ids?.length > 0) ||
        names.length !== keys.length ||
        keys.length !== ids.length
    ) {
        return undefined;
    }
    return keys.map((insertApiKey, index) => ({
        accountName: names[index],
        accountId: ids[index],
        insertApiKey,
    }));
}

/**
 * Puts what the command line sets in place of the config file's settings: the log level, and
 * the New Relic accounts.
 *
 * @param {object} settings - The settings object, with the parsed command line.
 * @param {object} config - The loaded config, changed in place.
 * @returns {void}
 */
function applyCommandLineOverrides(settings, config) {
    if (settings.options.loglevel && settings.options.loglevel.length > 0) {
        config['Butler-SOS'].logLevel = settings.options.loglevel;
    }

    const newRelicAccounts = newRelicAccountsFromCommandLine(settings.options);
    if (newRelicAccounts) {
        config['Butler-SOS'].thirdPartyToolsCredentials ??= {};
        config['Butler-SOS'].thirdPartyToolsCredentials.newRelic = newRelicAccounts;
    }
}

/**
 * Makes a loaded config ready to use, and checks it: turns its null lists into empty ones, fills
 * in the schema's defaults, and runs the application checks.
 *
 * @param {object} settings - The settings object, with the parsed command line and the config
 *     file's path.
 * @param {object} config - The loaded config, changed in place.
 * @param {{info: (message: string) => void, warn: (message: string) => void}} log - Where the
 *     lines about what was changed go, and the application checks' warnings.
 * @returns {Promise<import('../config-error-format.js').ConfigProblem[]>} What is wrong with the
 *     config; empty when it is valid.
 */
async function finishLoadedConfig(settings, config, log) {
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
    const normalizedPaths = normalizeNullableArrays(config, schema);
    if (normalizedPaths.length > 0) {
        log.info(
            `MAIN: Treating ${normalizedPaths.length} empty config setting(s) as empty lists: ${normalizedPaths.join(', ')}`
        );
    }

    // Fill in schema-declared defaults for the few settings whose absence or malformation would
    // break a reader at runtime. Defaults, types and bounds all come from the schema itself, so
    // there is nothing here to drift out of step with it. This covers values that file
    // verification never sees: --skip-config-verification, node-config merge layers
    // (local.yaml, NODE_CONFIG), and sections the conditional schema stops validating once
    // their enable flag is false.
    for (const { level, message } of applySchemaDefaults(config, schema)) {
        if (level === 'warn') {
            log.warn(`MAIN: ${message}`);
        } else {
            log.info(`MAIN: ${message}`);
        }
    }

    // Verify application specific settings and relationships between settings
    if (settings.options.skipConfigVerification) {
        log.warn('MAIN: Skipping application specific config verification');
        return [];
    }
    const appCheck = await verifyAppConfig(config, {
        configFile: settings.configFile,
        // A config check may run where the Qlik Sense host cannot be looked up, e.g. in CI.
        unresolvedHostIsWarning: settings.options.checkConfig === true,
        log,
    });
    return appCheck.valid ? [] : appCheck.errors;
}

/**
 * Gives the config Butler SOS runs on the settings of a reloaded one, in place.
 *
 * The config object stays the same, so that every part holding it, as `globals.config` or
 * through an extension's read-only view of it, reads the new settings from then on. Its `get`,
 * `has` and `util` stay, as they are not settings.
 *
 * @param {object} current - The config Butler SOS runs on, changed in place.
 * @param {object} next - The reloaded config.
 * @returns {void}
 */
export function replaceConfigContents(current, next) {
    for (const key of Object.keys(current)) {
        delete current[key];
    }
    Object.assign(current, next);
}

/**
 * Loads the config file again, while Butler SOS runs, and checks it as startup does: the file
 * against the schema, then the application checks, with the schema's defaults filled in and the
 * command line's settings put in place.
 *
 * Nothing Butler SOS runs on is changed: the config it holds stays as it is, whatever the
 * outcome.
 *
 * @param {object} settings - The settings object, with the config it runs on in `settings.config`.
 * @param {{info: (message: string) => void, warn: (message: string) => void}} log - Where the
 *     lines about defaults go.
 * @returns {Promise<{config?: object, problems: import('../config-error-format.js').ConfigProblem[]}>}
 *     The new config, with node-config's `get` and `has`, when it is valid. Otherwise only its
 *     problems.
 */
export async function loadConfigForReload(settings, log) {
    if (sea.isSea() && settings.options.configfile) {
        const readProblem = await parseConfigFileIntoEnv(settings.configFile);
        if (readProblem) {
            return { problems: [readProblem] };
        }
    }

    if (!settings.options.skipConfigVerification) {
        const fileCheck = await verifyConfigFileSchema(settings.configFile);
        if (!fileCheck.valid) {
            return { problems: fileCheck.errors };
        }
    }

    let config;
    clearYamlFindings();
    try {
        // A fresh load, from the same files and environment variables as at startup. The config
        // Butler SOS runs on is left alone.
        config = settings.config.util.loadFileConfigs();
        settings.config.util.attachProtoDeep(config);
    } catch (err) {
        return { problems: [loadProblem(settings, err)] };
    }
    yamlFindings.warnings.forEach((warning) => log.warn(`MAIN: ${warning}`));

    const problems = await finishLoadedConfig(settings, config, log);
    if (problems.length > 0) {
        return { problems };
    }

    applyCommandLineOverrides(settings, config);
    return { config, problems: [] };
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

    // The file as it is before it is read, for the config file watch: a change saved while
    // Butler SOS starts then differs from it, and is reloaded once the services run.
    settings.configFileFingerprint = fileFingerprint(settings.configFile);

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
        settings.config = await loadNodeConfig();
    } catch (err) {
        await configNotValid(settings, [loadProblem(settings, err)]);
        return;
    }
    yamlFindings.warnings.forEach((warning) => console.warn(`MAIN: ${warning}`));

    const problems = await finishLoadedConfig(settings, settings.config, console);
    if (problems.length > 0) {
        await configNotValid(settings, problems);
        return;
    }

    // --check-config: every check has passed, and nothing is to be started.
    if (settings.options.checkConfig) {
        console.info(`CHECK CONFIG: The config file ${settings.configFile} is valid.`);
        await exitAfterOutput(0);
        return;
    }

    // Are we running as standalone app or not?
    setRunLocation(settings);

    // The log level and New Relic accounts given on the command line win over the config file.
    applyCommandLineOverrides(settings, settings.config);
}

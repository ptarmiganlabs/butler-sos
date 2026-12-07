/**
 * Applies what an extensions module describes to Butler SOS.
 *
 * The module behind `#extensions` exports a plain value, not code that reaches into Butler SOS
 * itself. That is deliberate: core stays in control of what is registered and when, the description
 * can be inspected in a test without a running service, and the committed default can be a literal -
 * which is what lets the ordinary test suite cover the every-run path.
 *
 * A description reaches core at five points, in this order. The first three come once per
 * process. The last two come once more for each config reload, `beforeStop` and then
 * `afterStart`, as Butler SOS stops its services and starts them again with the new config:
 *
 * 1. **Command line.** {@link applyOptions} adds its options to the root command before it is parsed.
 * 2. **Config file.** {@link applyConfigSchema} merges its settings into the schema the config file
 *    is verified, normalised and defaulted against.
 * 3. **Startup.** {@link runBeforeStart} awaits its `beforeStart` hook once the config is loaded and
 *    logging is up, and before Butler SOS opens a UDP port, connects to InfluxDB or MQTT, or starts
 *    any service. The hook gets the settings core already resolved ({@link createStartContext}).
 *    It also runs when the config is not valid and Butler SOS was told to wait rather than exit
 *    (`--on-invalid-config wait`): then `configValid` is false, `configErrors` lists the problems,
 *    and core starts none of its services afterwards.
 * 4. **After startup.** {@link runAfterStart} awaits its `afterStart` hook once core's own services
 *    have started, with core's InfluxDB and MQTT outputs to write through
 *    ({@link createAfterStartContext}). A failure there is reported, and Butler SOS keeps running.
 *    After a config reload it runs again, with new writers, and its context's `reload` names the
 *    settings that changed.
 * 5. **Stopping.** {@link runBeforeStop} awaits its `beforeStop` hook when Butler SOS stops, once
 *    core has processed the events it had received and before it closes its InfluxDB and MQTT
 *    connections, so that what `afterStart` started can write what it holds through the writers it
 *    was given. A failure there is reported, and the stop exits with 1. It also runs before a
 *    config reload starts the services again, told so by its `reason`.
 *
 * This module imports nothing from the rest of Butler SOS, so it can be used while the globals
 * singleton is still being built.
 */

/**
 * What a build contributes to Butler SOS beyond what core declares itself.
 *
 * @typedef {object} SeamDescription
 * @property {number} seamVersion - The contract version this description targets.
 * @property {string} [variant] - Optional short name for this build, e.g. `'acme'`. When present,
 *     `--version` and the startup log name it and report the extensions module's own version and the
 *     build date alongside core's; when absent - which is what the committed stub does - both are
 *     unchanged.
 * @property {OptionContribution[]} options - Command-line options to add to the root command.
 * @property {{[name: string]: object}} configSchema - JSON Schema properties to add under `Butler-SOS`
 *     in the config file, keyed by setting name. A key core already defines is refused.
 * @property {SeamHooks} hooks - Hooks, all of them optional.
 */

/**
 * @typedef {object} OptionContribution
 * @property {import('commander').Option} option - A fully built Commander option, added to the root
 *     command. Butler SOS has no subcommands, so there is nothing else to aim at.
 */

/**
 * @typedef {object} SeamHooks
 * @property {BeforeStart} [beforeStart] - Runs once at startup, after the config is loaded and
 *     before any service starts, including on a config that is not valid when Butler SOS waits
 *     instead of exiting. It must be idempotent, and it must read `configValid` before trusting
 *     the config.
 * @property {AfterStart} [afterStart] - Runs once core's own services have started, and again
 *     each time they start again after a config reload.
 * @property {BeforeStop} [beforeStop] - Runs when Butler SOS stops, before core closes its
 *     InfluxDB and MQTT connections, and the same way before each config reload starts the
 *     services again.
 */

/**
 * A hook core awaits once at startup.
 *
 * A throw stops startup. An error carrying `expected: true` is reported as its message alone, as an
 * ordinary failure with exit code 1; any other error is reported as a crash.
 *
 * When `context.configValid` is false, the config is not usable: it may be empty, partly loaded or
 * wrong, and core will start none of its services. The hook may report `context.configErrors`
 * somewhere other than the console, but must not act on the config as if it were valid.
 *
 * @callback BeforeStart
 * @param {StartContext} context - The settings core has resolved.
 * @returns {void|Promise<void>}
 */

/**
 * A hook core awaits once its own services have started: the InfluxDB client, MQTT, the UDP
 * servers and the timers. Butler SOS is running by then, so a throw does not stop it: core reports
 * the error once and carries on.
 *
 * After a config reload core awaits it again, once its services have started with the new config:
 * `beforeStop` has run before that. Its context then has new writers, and `reload` names the
 * settings that changed.
 *
 * @callback AfterStart
 * @param {AfterStartContext} context - What `beforeStart` gets, and core's outputs.
 * @returns {void|Promise<void>}
 */

/**
 * A hook core awaits when Butler SOS stops: after core has stopped taking in events and has
 * processed the ones it had received, alongside core writing its own buffered data, and before
 * core closes its InfluxDB and MQTT connections. The writers `afterStart` got still work then, so
 * this is where a service it started stops, and writes what it holds.
 *
 * It shares the time limit of core's step that writes buffered data: what it has not finished by
 * then is given up on, and the stop goes on to close the connections. A throw is reported, and
 * the stop exits with 1.
 *
 * A stop can come before `afterStart` has run, during startup or while Butler SOS waits for a
 * valid config. The hook runs then too, and must do nothing for what was never started. It can
 * also come while `afterStart` is still running.
 *
 * Before a config reload starts the services again, the hook runs the same way, with `reason`
 * `'reload'`, and `afterStart` runs again afterwards. What it stops then is started again there.
 *
 * @callback BeforeStop
 * @param {{signal: AbortSignal, reason: 'stop'|'reload'}} run - `signal` aborts when the step's
 *     time is up, so that work the hook started can give up rather than run on unseen. `reason`
 *     says whether Butler SOS is stopping, or restarting its services for a reloaded config.
 * @returns {void|Promise<void>}
 */

/**
 * What `afterStart` gets: everything in {@link StartContext}, and a writer for each of core's
 * outputs that is on. A writer for an output that is off, or whose client was not created, is
 * undefined, so an extension asks `if (context.influxdb)` rather than reading the config again.
 *
 * @typedef {object} AfterStartContext
 * @property {ReadOnlyConfig} config - As in {@link StartContext}.
 * @property {{clientCert: string, clientCertKey: string, clientCertCA: string}} certificates - As
 *     in {@link StartContext}.
 * @property {object} logger - As in {@link StartContext}.
 * @property {object} options - As in {@link StartContext}.
 * @property {string} appVersion - As in {@link StartContext}.
 * @property {boolean} isSea - As in {@link StartContext}.
 * @property {boolean} configValid - As in {@link StartContext}. Always true here: `afterStart`
 *     does not run on a config that is not valid.
 * @property {ConfigError[]} configErrors - As in {@link StartContext}. Always empty
 *     here.
 * @property {CheckConfig|undefined} checkConfig - As in {@link StartContext}.
 * @property {{writePoints: (points: object[]) => Promise<void>}|undefined} influxdb - Writes points
 *     given as `{measurement, tags, fields, timestamp}` to the configured InfluxDB, whichever
 *     version, with core's batching and retries. See `src/lib/extension-writers.js`.
 * @property {{publish: (topic: string, payload: unknown, options?: {retain?: boolean}) =>
 *     Promise<void>}|undefined} mqtt - Publishes under `Butler-SOS.mqttConfig.baseTopic`, a payload
 *     that is not a string or Buffer as JSON.
 * @property {{changedSettings: string[]}|undefined} reload - Undefined at startup. After a config
 *     reload, the settings that changed, as dotted paths such as `Butler-SOS.logLevel`, frozen.
 *     Their names only: read the values from `config`.
 */

/**
 * The settings core has resolved by the time `beforeStart` runs, handed over so an extension reads
 * them rather than parsing the config file again.
 *
 * @typedef {object} StartContext
 * @property {ReadOnlyConfig} config - The whole loaded config: the file as verified, with defaults
 *     applied and command-line overrides folded in, including any contributed settings. It reads
 *     the settings Butler SOS runs on at the time, so after a config reload, the new ones. When
 *     `configValid` is false, it is what could be loaded of a config that failed its checks,
 *     without defaults or overrides, or nothing at all: every `has` is then false.
 * @property {{clientCert: string, clientCertKey: string, clientCertCA: string}} certificates - The
 *     absolute paths core resolved for the client certificates, so an extension does not repeat
 *     the path rules for source, SEA and Docker runs. Each is undefined when `configValid` is
 *     false.
 * @property {object} logger - Core's winston logger, so an extension's lines share its format,
 *     level and destinations.
 * @property {object} options - The parsed command line, including contributed options.
 * @property {string} appVersion - Butler SOS's version.
 * @property {boolean} isSea - Whether this is a packaged single-executable build.
 * @property {boolean} configValid - Whether the config passed its checks. False only under
 *     `--on-invalid-config wait`, as otherwise Butler SOS exits on a config that is not valid.
 * @property {ConfigError[]} configErrors - What is wrong with the config, in the order of the
 *     file, frozen. Empty when `configValid` is true.
 * @property {CheckConfig|undefined} checkConfig - Runs the config checks on settings that are not
 *     saved yet, for example on a setup page before it saves them. It is there whether or not
 *     `configValid` is true. Optional: added without a new seam version, so it is undefined in a
 *     core that predates it, and an extension tests for it before calling it.
 */

/**
 * Runs every check `--check-config` runs, on a config given as YAML text: the schema, including
 * the settings this build contributes, then the application checks. Core's own config, and the
 * file it was loaded from, are left as they are.
 *
 * It writes nothing to disk, prints and logs nothing, and never throws or exits: text that is not
 * valid YAML comes back as a problem, with an excerpt of the text that leaves the values out. No
 * secret's value appears in a problem or a warning. An app names host that cannot be looked up
 * from here is a warning, not a problem, as under `--check-config`, and the lookup is given up on
 * after 5 seconds.
 *
 * @callback CheckConfig
 * @param {string} text - The whole config, as YAML text, as it would be saved.
 * @returns {Promise<{valid: boolean, errors: ConfigError[], warnings: string[]}>} Whether the
 *     config passes, every problem found in the order of the text (empty when `valid` is true),
 *     and what `--check-config` would print as warnings, which do not make it invalid.
 */

/**
 * One problem with the config, as the startup report prints it.
 *
 * @typedef {object} ConfigError
 * @property {string|null} path - The setting, as a dotted path such as
 *     `Butler-SOS.influxdbConfig.port`, or null when the problem is with the file as a whole.
 * @property {number|null} line - 1-based line in the config file, or null when not known.
 * @property {number|null} column - 1-based column in the config file, or null when not known.
 * @property {string} message - What is wrong and what is allowed.
 * @property {string} [snippet] - From `checkConfig` only, for text that is not valid YAML: an
 *     excerpt of the text around the problem, with the values left out.
 */

/**
 * A read-only view of the loaded config.
 *
 * @typedef {object} ReadOnlyConfig
 * @property {(path: string) => unknown} get - The value at a dotted path, e.g.
 *     `'Butler-SOS.influxdbConfig.enable'`, as a copy: changing it changes nothing in core. Throws
 *     for a path that is not set, as `config.get` does.
 * @property {(path: string) => boolean} has - Whether a dotted path is set.
 */

/**
 * The keys of {@link StartContext}, in the order {@link createStartContext} builds them.
 *
 * A test asserts the built context against this list, so a key cannot be added to or dropped from
 * the context without the contract - and this list - saying so.
 */
export const START_CONTEXT_KEYS = Object.freeze([
    'config',
    'certificates',
    'logger',
    'options',
    'appVersion',
    'isSea',
    'configValid',
    'configErrors',
    'checkConfig',
]);

/**
 * The keys of {@link AfterStartContext}, in the order {@link createAfterStartContext} builds them:
 * the start context's, then the writers. Pinned like {@link START_CONTEXT_KEYS}.
 */
export const AFTER_START_CONTEXT_KEYS = Object.freeze([
    ...START_CONTEXT_KEYS,
    'influxdb',
    'mqtt',
    'reload',
]);

/**
 * Check the two mistakes in a description that would otherwise be silent.
 *
 * The description is trusted rather than schema-validated. It is a value written by whoever built
 * the binary, and it was checked against {@link import('./version.js').SEAM_VERSION} when the bundle
 * was made. What is caught here is a hook that is not a function - which would otherwise surface
 * only at the moment core calls it - and an option that is not an option.
 *
 * @param {SeamDescription|undefined|null} extensions - The description.
 *
 * @returns {void} Nothing. Returns normally for a usable description, including an empty one.
 *
 * @throws {Error} When a hook is not a function, or an option contribution carries no option.
 */
const assertDescription = (extensions) => {
    const { options = [], hooks = {} } = extensions ?? {};

    for (const [name, hook] of Object.entries(hooks)) {
        if (hook !== undefined && typeof hook !== 'function') {
            throw new Error(
                `Extension hook '${name}' must be a function, but the description carries a ${typeof hook}.`
            );
        }
    }

    for (const contribution of options) {
        if (typeof contribution?.option?.attributeName !== 'function') {
            throw new Error(
                'Extension option contributions must each carry a Commander Option as `option`.'
            );
        }
    }
};

/**
 * Add a description's command-line options to the root command.
 *
 * Called by `initCommandLine` before `program.parse`, which is the first time core reads the
 * description, so the description's shape is checked here too. An empty description adds nothing,
 * so a build with no extensions behaves exactly as it would if this function were never called.
 *
 * @param {import('commander').Command} program - The root command, with core's own options added.
 * @param {SeamDescription|undefined|null} extensions - What to add. Describing nothing is normal.
 *
 * @returns {void} Nothing. The command is modified in place.
 *
 * @throws {Error} When the description is malformed (see {@link assertDescription}), or when an
 *     option clashes with one core declares: Commander refuses a second option of the same name.
 */
export const applyOptions = (program, extensions) => {
    assertDescription(extensions);

    for (const { option } of extensions?.options ?? []) {
        program.addOption(option);
    }
};

/**
 * The config file schema with a description's settings merged in.
 *
 * Core verifies the config file, and fills in its defaults, against one schema. Contributed settings
 * go into that same schema, under `Butler-SOS`, so they are verified and defaulted exactly as core's
 * own are. A build without the description ignores such a setting, as it ignores any key under
 * `Butler-SOS` it does not know.
 *
 * Pure: the base schema is not modified. With an empty description the result equals the base.
 *
 * @param {object} baseSchema - Core's config file schema.
 * @param {SeamDescription|undefined|null} extensions - The description.
 *
 * @returns {object} The schema to verify against: a copy of the base when anything is contributed,
 *     the base itself when nothing is.
 *
 * @throws {Error} When a contributed setting has a name core already uses. Core's settings are never
 *     replaced or widened by a description.
 */
export const applyConfigSchema = (baseSchema, extensions) => {
    const contributed = Object.entries(extensions?.configSchema ?? {});

    if (contributed.length === 0) {
        return baseSchema;
    }

    const schema = structuredClone(baseSchema);
    const properties = schema.properties['Butler-SOS'].properties;

    for (const [name, fragment] of contributed) {
        if (Object.hasOwn(properties, name)) {
            throw new Error(
                `Extension config setting 'Butler-SOS.${name}' is already defined by Butler SOS. A description may add settings, never replace one.`
            );
        }

        properties[name] = structuredClone(fragment);
    }

    return schema;
};

/**
 * A read-only view of a loaded config object.
 *
 * Read-only so that a hook cannot change what core then connects to. `get` returns a copy rather
 * than the live value, because node-config's objects are mutable while Butler SOS starts up.
 *
 * @param {{get: (path: string) => unknown, has: (path: string) => boolean}} config - The loaded
 *     config, as `globals.config` holds it.
 *
 * @returns {ReadOnlyConfig} The view.
 */
export const readOnlyConfig = (config) =>
    Object.freeze({
        /**
         * The value at a dotted path, as a copy.
         *
         * @param {string} path - A dotted path, e.g. `'Butler-SOS.influxdbConfig.enable'`.
         * @returns {unknown} A copy of the value.
         */
        get: (path) => structuredClone(config.get(path)),
        /**
         * Whether a dotted path is set.
         *
         * @param {string} path - A dotted path.
         * @returns {boolean} True when it is set.
         */
        has: (path) => config.has(path),
    });

/**
 * Build the context `beforeStart` gets, from the settings singleton as it stands at that point.
 *
 * @param {object} settings - The globals singleton, part way through `init()`: config loaded,
 *     logging up, certificate paths resolved - or, on a config that is not valid, only the first
 *     two, with `configValid` false and `configErrors` set.
 * @param {object} [services] - What core hands over beyond its settings. Passed in, because this
 *     module imports nothing from the rest of Butler SOS.
 * @param {CheckConfig} [services.checkConfig] - Core's config check on text.
 *
 * @returns {StartContext} The context, frozen.
 */
export const createStartContext = (settings, { checkConfig } = {}) =>
    Object.freeze({
        config: readOnlyConfig(settings.config),
        certificates: Object.freeze({
            clientCert: settings.certPath,
            clientCertKey: settings.keyPath,
            clientCertCA: settings.caPath,
        }),
        logger: settings.logger,
        options: Object.freeze({ ...settings.options }),
        appVersion: settings.appVersion,
        isSea: settings.isSea === true,
        configValid: settings.configValid !== false,
        configErrors: Object.freeze(
            (settings.configErrors ?? []).map(({ path, line, column, message }) =>
                Object.freeze({ path, line, column, message })
            )
        ),
        checkConfig: typeof checkConfig === 'function' ? checkConfig : undefined,
    });

/**
 * Run a description's `beforeStart` hook, if it has one.
 *
 * @param {SeamDescription|undefined|null} extensions - The description, which may describe no
 *     hooks at all.
 * @param {StartContext} context - What core has resolved, from {@link createStartContext}.
 *
 * @returns {Promise<void>} Resolves when the hook has finished, at once when there is none - the
 *     committed default's case.
 */
export const runBeforeStart = async (extensions, context) => {
    await extensions?.hooks?.beforeStart?.(context);
};

/**
 * Whether a description has an `afterStart` hook, so core builds its writers only when one will use
 * them. The stock build has none.
 *
 * @param {SeamDescription|undefined|null} extensions - The description.
 *
 * @returns {boolean} True when there is a hook to run.
 */
export const hasAfterStart = (extensions) => typeof extensions?.hooks?.afterStart === 'function';

/**
 * Build the context `afterStart` gets.
 *
 * @param {StartContext} startContext - From {@link createStartContext}, built once core's services
 *     have started.
 * @param {{influxdb?: object, mqtt?: object}} writers - Core's writers, from
 *     `src/lib/extension-writers.js`, each undefined when its output is off.
 * @param {{changedSettings: string[]}} [reload] - After a config reload, the settings that
 *     changed. Undefined at startup.
 *
 * @returns {AfterStartContext} The context, frozen.
 */
export const createAfterStartContext = (startContext, writers = {}, reload = undefined) =>
    Object.freeze({
        ...startContext,
        influxdb: writers.influxdb,
        mqtt: writers.mqtt,
        reload: reload
            ? Object.freeze({ changedSettings: Object.freeze([...reload.changedSettings]) })
            : undefined,
    });

/**
 * Run a description's `afterStart` hook, if it has one, without letting it stop Butler SOS.
 *
 * @param {SeamDescription|undefined|null} extensions - The description.
 * @param {AfterStartContext} context - From {@link createAfterStartContext}.
 * @param {(err: unknown) => void} report - Told once if the hook throws. Core logs it, redacted.
 *
 * @returns {Promise<void>} Resolves when the hook has finished or failed, at once when there is
 *     none.
 */
export const runAfterStart = async (extensions, context, report) => {
    try {
        await extensions?.hooks?.afterStart?.(context);
    } catch (err) {
        report(err);
    }
};

/**
 * Whether a description has a `beforeStop` hook, so core adds a stop for it only when there is
 * one. The stock build has none.
 *
 * @param {SeamDescription|undefined|null} extensions - The description.
 *
 * @returns {boolean} True when there is a hook to run.
 */
export const hasBeforeStop = (extensions) => typeof extensions?.hooks?.beforeStop === 'function';

/**
 * Run a description's `beforeStop` hook, if it has one.
 *
 * @param {SeamDescription|undefined|null} extensions - The description.
 * @param {{signal: AbortSignal, reason: 'stop'|'reload'}} run - The stop step's signal, and why
 *     it runs, handed to the hook.
 *
 * @returns {Promise<void>} Resolves when the hook has finished, at once when there is none.
 *
 * @throws {unknown} What the hook throws, so that the stop step reports it and the stop exits
 *     with 1.
 */
export const runBeforeStop = async (extensions, run) => {
    await extensions?.hooks?.beforeStop?.(
        Object.freeze({ signal: run.signal, reason: run.reason })
    );
};

/**
 * Whether an error is an ordinary failure, to be reported as its message alone.
 *
 * Duck-typed on `expected === true` rather than on a class, because an extensions module cannot
 * import one of core's: it is a separate package, built into the bundle, not a dependency of it.
 *
 * @param {unknown} err - What was thrown.
 *
 * @returns {boolean} True for an error that says it is expected.
 */
export const isExpectedFailure = (err) => err?.expected === true;

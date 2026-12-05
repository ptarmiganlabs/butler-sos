import { jest, describe, expect, test, beforeEach, afterEach } from '@jest/globals';
import path from 'node:path';

/**
 * Wiring tests for initConfig.
 *
 * The config-utils helpers were thoroughly unit-tested while nothing verified that initConfig
 * actually calls them: replacing the `normalizeNullableArrays(...)` call with `[]` left the
 * entire 1481-test suite green, so issue #1450 would have reproduced for every read site
 * outside verifyAppConfig with CI reporting success. These tests exist to make that mutation
 * fail. If they are ever rewritten, check them the same way — delete the call in
 * config-loader.js and confirm this file goes red.
 */

// A config tree shaped like the shipped template: nullable lists present but null, including
// one nested inside an array element, which only a schema-and-config walk can reach.
const configTree = {
    'Butler-SOS': {
        logEvents: {
            tags: null,
            categorise: { rules: null },
        },
        serversToMonitor: {
            serverTagsDefinition: null,
            servers: [{ serverName: 'S1', headers: null }],
        },
        influxdbConfig: { enable: true, maxBatchSize: 20000 },
    },
};

const testSchema = {
    type: 'object',
    properties: {
        'Butler-SOS': {
            type: 'object',
            properties: {
                logEvents: {
                    type: 'object',
                    properties: {
                        tags: { type: ['array', 'null'] },
                        categorise: {
                            type: 'object',
                            properties: { rules: { type: ['array', 'null'] } },
                        },
                    },
                },
                serversToMonitor: {
                    type: 'object',
                    properties: {
                        serverTagsDefinition: { type: ['array', 'null'] },
                        servers: {
                            // ['array', 'null'], matching the real schema. An earlier fixture
                            // said plain 'array' here, and the nested-normalisation test below
                            // passed against it while the real shape — a nullable array whose
                            // elements hold nullable lists — was broken in production code.
                            type: ['array', 'null'],
                            items: {
                                type: 'object',
                                properties: { headers: { type: ['array', 'null'] } },
                            },
                        },
                    },
                },
                influxdbConfig: {
                    type: 'object',
                    properties: {
                        enable: { type: 'boolean' },
                        maxBatchSize: {
                            type: 'integer',
                            default: 1000,
                            minimum: 1,
                            maximum: 10000,
                        },
                    },
                },
            },
        },
    },
};

jest.unstable_mockModule('config', () => ({ default: configTree }));
jest.unstable_mockModule('../../config-file-schema.js', () => ({ default: testSchema }));
jest.unstable_mockModule('../../sea-wrapper.js', () => ({
    default: { isSea: () => false, initialize: () => {} },
}));
jest.unstable_mockModule('../../config-file-verify.js', () => ({
    verifyConfigFileSchema: jest.fn().mockResolvedValue({ valid: true, errors: [] }),
    verifyAppConfig: jest.fn().mockResolvedValue({ valid: true, errors: [] }),
}));

const { initConfig } = await import('../config-loader.js');
const { verifyConfigFileSchema, verifyAppConfig } = await import('../../config-file-verify.js');

/**
 * Builds the minimal settings object initConfig expects.
 *
 * @returns {object} Settings stand-in.
 */
function makeSettings() {
    return {
        // skipConfigVerification keeps the test off the real schema validator and
        // verifyAppConfig; the normalisation under test runs before both branches.
        options: { skipConfigVerification: true },
        isSea: false,
        checkFileExistsSync: () => true,
    };
}

describe('initConfig config normalisation wiring', () => {
    let originalTree;

    beforeEach(() => {
        jest.clearAllMocks();
        originalTree = JSON.parse(JSON.stringify(configTree));
        jest.spyOn(console, 'info').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        // initConfig mutates the shared module-level tree in place, exactly as it does to the
        // real node-config singleton. Restore it so tests stay order-independent.
        Object.assign(configTree, originalTree);
    });

    test('turns every null list in the loaded config into an empty list', async () => {
        const settings = makeSettings();

        await initConfig(settings);

        const butler = settings.config['Butler-SOS'];
        expect(butler.logEvents.tags).toEqual([]);
        expect(butler.logEvents.categorise.rules).toEqual([]);
        expect(butler.serversToMonitor.serverTagsDefinition).toEqual([]);
    });

    test('normalises a null list nested inside an array element', async () => {
        // The case a schema-path walk could not reach: seven real settings live under
        // logEvents.enginePerformanceMonitor.monitorFilter.appSpecific.app[].
        const settings = makeSettings();

        await initConfig(settings);

        expect(settings.config['Butler-SOS'].serversToMonitor.servers[0].headers).toEqual([]);
    });

    test('reports what it normalised', async () => {
        const settings = makeSettings();

        await initConfig(settings);

        expect(console.info).toHaveBeenCalledWith(
            expect.stringContaining('Treating 4 empty config setting(s) as empty lists')
        );
    });

    test('replaces an out-of-range maxBatchSize with the schema default and warns', async () => {
        // Passing an invalid value through is not neutral — NaN or a string empties the batch
        // writers' retry ladder so every InfluxDB write silently discards its data, and 0
        // collapses batching into a single unretried write. An earlier revision only reported
        // the value; review showed unvalidated values also arrive via node-config merge layers
        // (local.yaml, NODE_CONFIG), not just --skipConfigVerification.
        const settings = makeSettings();

        await initConfig(settings);

        expect(settings.config['Butler-SOS'].influxdbConfig.maxBatchSize).toBe(1000);
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('is invalid'));
    });

    test('applies the schema default at info level when maxBatchSize is absent', async () => {
        // Absence is the case that matters most: 24 modules read this path with a bare
        // config.get(), and node-config throws for an absent path. It is info, not warn —
        // filling a documented default is routine, not a problem to alert on.
        delete configTree['Butler-SOS'].influxdbConfig.maxBatchSize;
        const settings = makeSettings();

        await initConfig(settings);

        expect(settings.config['Butler-SOS'].influxdbConfig.maxBatchSize).toBe(1000);
        expect(console.info).toHaveBeenCalledWith(expect.stringContaining('not specified'));
        expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining('not specified'));
    });

    test('normalises even when config verification is skipped', async () => {
        // --skipConfigVerification bypasses both verifiers, so normalisation must not live
        // inside either of them. It previously did, which is how the maxBatchSize default
        // ended up unreachable in the one mode where it mattered.
        const settings = makeSettings();
        settings.options.skipConfigVerification = true;

        await initConfig(settings);

        expect(settings.config['Butler-SOS'].logEvents.tags).toEqual([]);
        expect(settings.configValid).toBe(true);
        expect(settings.configErrors).toEqual([]);
    });
});

/** A problem as the config checks return it. */
const portProblem = {
    path: 'Butler-SOS.influxdbConfig.port',
    line: 12,
    column: 9,
    message: 'is "8086a", but must be a number.',
};

describe('initConfig on a config that is not valid', () => {
    let errorSpy;
    let exitSpy;
    let originalTree;

    beforeEach(() => {
        jest.clearAllMocks();
        originalTree = JSON.parse(JSON.stringify(configTree));
        jest.spyOn(console, 'info').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
        exitSpy = jest.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`process.exit(${code})`);
        });
    });

    afterEach(() => {
        Object.assign(configTree, originalTree);
        errorSpy.mockRestore();
        exitSpy.mockRestore();
    });

    /**
     * Settings that run both checks.
     *
     * @param {object} [options] - Command-line options to add.
     * @returns {object} Settings stand-in.
     */
    function checkedSettings(options = {}) {
        const settings = makeSettings();
        settings.options = { skipConfigVerification: false, ...options };
        return settings;
    }

    test('by default, prints one report and exits 1 when the file check fails', async () => {
        const settings = checkedSettings();
        verifyConfigFileSchema.mockResolvedValueOnce({ valid: false, errors: [portProblem] });

        await expect(initConfig(settings)).rejects.toThrow('process.exit(1)');

        expect(verifyConfigFileSchema).toHaveBeenCalledWith(settings.configFile);
        expect(verifyAppConfig).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        const report = errorSpy.mock.calls[0][0];
        expect(report).toContain(`Config file ${settings.configFile} has 1 problem:`);
        expect(report).toMatch(/line 12, col 9 +Butler-SOS\.influxdbConfig\.port\n/);
        expect(report.split('\n').pop()).toBe(
            'Fix this and start Butler SOS again. Run with --help for the command-line options.'
        );
    });

    test('gives verifyAppConfig the config file, and by default exits 1 when it fails', async () => {
        // The file is passed so that its problems can be given line numbers.
        const settings = checkedSettings();
        verifyAppConfig.mockResolvedValueOnce({ valid: false, errors: [portProblem] });

        await expect(initConfig(settings)).rejects.toThrow('process.exit(1)');

        expect(verifyAppConfig).toHaveBeenCalledWith(settings.config, {
            configFile: settings.configFile,
            unresolvedHostIsWarning: false,
            log: console,
        });
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toContain('Butler-SOS.influxdbConfig.port');
    });

    test('names the full path, and where a relative one was resolved from, when the file does not exist', async () => {
        // The message used to be just "Specified config file does not exist", which left the
        // user to work out which directory a relative path had been resolved from.
        const settings = checkedSettings({ configfile: 'src/config/production.yaml' });
        settings.checkFileExistsSync = () => false;

        await expect(initConfig(settings)).rejects.toThrow('process.exit(1)');

        const full = path.resolve('src/config/production.yaml');
        expect(verifyConfigFileSchema).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy.mock.calls[0][0]).toContain(
            `There is no config file at ${full}. "src/config/production.yaml" was resolved from the current directory, ${process.cwd()}.`
        );
    });

    test('refuses a config file whose name does not end in .yaml', async () => {
        const settings = checkedSettings({ configfile: 'production.yml' });

        await expect(initConfig(settings)).rejects.toThrow('process.exit(1)');

        expect(errorSpy.mock.calls[0][0]).toContain('The file name must end in .yaml.');
    });

    test('reports a config node-config cannot load as one problem', async () => {
        // Under --skip-config-verification nothing has parsed the file before node-config does.
        // A config that fails to load gets the same report as any other problem.
        const settings = makeSettings();
        settings.options = { skipConfigVerification: true, onInvalidConfig: 'exit' };
        const cause = new Error('Cannot parse config file');
        jest.resetModules();
        jest.unstable_mockModule('config', () => {
            throw cause;
        });
        try {
            const { initConfig: freshInitConfig } = await import('../config-loader.js');

            await expect(freshInitConfig(settings)).rejects.toThrow('process.exit(1)');

            expect(errorSpy.mock.calls[0][0]).toContain(
                'The config could not be loaded: Cannot parse config file'
            );
        } finally {
            jest.unstable_mockModule('config', () => ({ default: configTree }));
        }
    });

    test('in a packaged build, reports a YAML syntax error with its line and column', async () => {
        // A packaged build parses the file itself before the check runs. That parse used to end
        // Butler SOS with "SEA: Failed to load or parse config file", without the position.
        const fs = await import('node:fs');
        const os = await import('node:os');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-sea-'));
        const file = path.join(dir, 'production.yaml');
        fs.writeFileSync(file, 'Butler-SOS:\n    logLevel: info\n   fileLogging: true\n');
        const settings = checkedSettings({ configfile: file });
        jest.resetModules();
        jest.unstable_mockModule('../../sea-wrapper.js', () => ({
            default: { isSea: () => true, initialize: () => {} },
        }));
        const { initConfig: seaInitConfig } = await import('../config-loader.js');

        try {
            await expect(seaInitConfig(settings)).rejects.toThrow('process.exit(1)');

            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0]).toContain(
                'line 3, col 4  The file is not valid YAML: bad indentation of a mapping entry.'
            );
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
            jest.unstable_mockModule('../../sea-wrapper.js', () => ({
                default: { isSea: () => false, initialize: () => {} },
            }));
        }
    });

    describe('with --check-config', () => {
        test('says the config is valid and exits 0, without going on to start', async () => {
            const settings = checkedSettings({ checkConfig: true, loglevel: 'debug' });

            await expect(initConfig(settings)).rejects.toThrow('process.exit(0)');

            expect(verifyConfigFileSchema).toHaveBeenCalled();
            // A host the check cannot look up is a warning there, not a problem.
            expect(verifyAppConfig).toHaveBeenCalledWith(settings.config, {
                configFile: settings.configFile,
                unresolvedHostIsWarning: true,
                log: console,
            });
            expect(console.info).toHaveBeenCalledWith(
                `CHECK CONFIG: The config file ${settings.configFile} is valid.`
            );
            // Nothing after the check ran: the command-line log level was not applied.
            expect(configTree['Butler-SOS'].logLevel).toBeUndefined();
        });

        test('prints the report and exits 1 when a check fails, even if told to wait', async () => {
            const settings = checkedSettings({ checkConfig: true, onInvalidConfig: 'wait' });
            verifyAppConfig.mockResolvedValueOnce({ valid: false, errors: [portProblem] });

            await expect(initConfig(settings)).rejects.toThrow('process.exit(1)');

            const report = errorSpy.mock.calls[0][0];
            expect(report).toContain('has 1 problem:');
            expect(report.split('\n').pop()).toBe('Fix this and run the check again.');
        });
    });

    describe('with --on-invalid-config wait', () => {
        test('does not exit when the file check fails, and loads what it can', async () => {
            const settings = checkedSettings({ onInvalidConfig: 'wait' });
            verifyConfigFileSchema.mockResolvedValueOnce({
                valid: false,
                errors: [portProblem, { ...portProblem, path: 'Butler-SOS.logLevel' }],
            });

            await initConfig(settings);

            expect(exitSpy).not.toHaveBeenCalled();
            expect(settings.configValid).toBe(false);
            expect(settings.configErrors).toHaveLength(2);
            expect(verifyAppConfig).not.toHaveBeenCalled();
            // node-config could load the file, so a startup step can look at it. It is not
            // normalised or defaulted: it failed its checks.
            expect(settings.config).toBe(configTree);
            expect(settings.config['Butler-SOS'].logEvents.tags).toBeNull();
            expect(settings.isSea).toBe(false);
            expect(settings.execPath).toBe(process.cwd());

            expect(errorSpy).toHaveBeenCalledTimes(1);
            expect(errorSpy.mock.calls[0][0].split('\n').pop()).toBe(
                'Fix these and restart Butler SOS. Until then it starts none of its services.'
            );
        });

        test('does not exit when the app check fails', async () => {
            const settings = checkedSettings({ onInvalidConfig: 'wait' });
            verifyAppConfig.mockResolvedValueOnce({ valid: false, errors: [portProblem] });

            await initConfig(settings);

            expect(exitSpy).not.toHaveBeenCalled();
            expect(settings.configValid).toBe(false);
            expect(settings.configErrors).toEqual([portProblem]);
            expect(settings.config).toBe(configTree);
        });

        test('holds an empty config when there is no config file', async () => {
            // "A missing config file is a case of its own: the same start, with one error."
            const settings = checkedSettings({
                onInvalidConfig: 'wait',
                configfile: '/nowhere/production.yaml',
            });
            settings.checkFileExistsSync = () => false;

            await initConfig(settings);

            expect(exitSpy).not.toHaveBeenCalled();
            expect(settings.configValid).toBe(false);
            expect(settings.configErrors).toEqual([
                {
                    path: null,
                    line: null,
                    column: null,
                    message: `There is no config file at ${path.resolve('/nowhere/production.yaml')}.`,
                },
            ]);
            expect(settings.config.has('Butler-SOS.logLevel')).toBe(false);
            expect(() => settings.config.get('Butler-SOS.logLevel')).toThrow(
                'Configuration property "Butler-SOS.logLevel" is not defined'
            );
        });
    });
});

describe('reloading the config', () => {
    let loader;
    let verify;

    beforeEach(async () => {
        jest.clearAllMocks();
        jest.spyOn(console, 'info').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        // The module as the mocks set up at the top give it, whatever an earlier test reset.
        loader = await import('../config-loader.js');
        verify = await import('../../config-file-verify.js');
        verify.verifyConfigFileSchema.mockResolvedValue({ valid: true, errors: [] });
        verify.verifyAppConfig.mockResolvedValue({ valid: true, errors: [] });
    });

    /**
     * Settings for a reload, with the config Butler SOS runs on, and node-config's loader giving
     * the file as it is now.
     *
     * @param {object} [options] - Command-line options.
     * @param {object} [fileTree] - The config file as it is now.
     * @returns {object} Settings stand-in.
     */
    function reloadSettings(options = {}, fileTree = JSON.parse(JSON.stringify(configTree))) {
        const config = JSON.parse(JSON.stringify(configTree));
        Object.defineProperty(config, 'util', {
            value: {
                loadFileConfigs: jest.fn(() => fileTree),
                attachProtoDeep: jest.fn((obj) => obj),
            },
        });
        return {
            options: { skipConfigVerification: false, ...options },
            configFile: '/config/production.yaml',
            config,
        };
    }

    /** Where the lines about defaults go. */
    const log = { info: jest.fn(), warn: jest.fn() };

    test('gives the file as it is now, made ready as at startup', async () => {
        const settings = reloadSettings();

        const { config, problems } = await loader.loadConfigForReload(settings, log);

        expect(problems).toEqual([]);
        expect(settings.config.util.attachProtoDeep).toHaveBeenCalledWith(config);
        expect(config['Butler-SOS'].logEvents.tags).toEqual([]);
        expect(config['Butler-SOS'].serversToMonitor.servers[0].headers).toEqual([]);
        expect(verify.verifyConfigFileSchema).toHaveBeenCalledWith('/config/production.yaml');
        expect(verify.verifyAppConfig).toHaveBeenCalledWith(config, expect.anything());
    });

    test('leaves the config Butler SOS runs on as it is', async () => {
        const settings = reloadSettings();
        const before = JSON.parse(JSON.stringify(settings.config));

        await loader.loadConfigForReload(settings, log);

        expect(JSON.parse(JSON.stringify(settings.config))).toEqual(before);
    });

    test('gives only the problems, and loads nothing, when the file check fails', async () => {
        const problem = { path: 'Butler-SOS.logLevel', message: 'must be one of the levels' };
        verify.verifyConfigFileSchema.mockResolvedValue({ valid: false, errors: [problem] });
        const settings = reloadSettings();

        await expect(loader.loadConfigForReload(settings, log)).resolves.toEqual({
            problems: [problem],
        });
        expect(settings.config.util.loadFileConfigs).not.toHaveBeenCalled();
    });

    test('gives only the problems when the app check fails', async () => {
        const problem = { message: 'The Qlik Sense host cannot be found' };
        verify.verifyAppConfig.mockResolvedValue({ valid: false, errors: [problem] });

        await expect(loader.loadConfigForReload(reloadSettings(), log)).resolves.toEqual({
            problems: [problem],
        });
    });

    test('skips both checks under --skip-config-verification', async () => {
        const { problems } = await loader.loadConfigForReload(
            reloadSettings({ skipConfigVerification: true }),
            log
        );

        expect(problems).toEqual([]);
        expect(verify.verifyConfigFileSchema).not.toHaveBeenCalled();
        expect(verify.verifyAppConfig).not.toHaveBeenCalled();
    });

    test('reports a config node-config cannot load as one problem', async () => {
        const settings = reloadSettings();
        settings.config.util.loadFileConfigs.mockImplementation(() => {
            throw new Error('Cannot parse config file');
        });

        const { config, problems } = await loader.loadConfigForReload(settings, log);

        expect(config).toBeUndefined();
        expect(problems).toHaveLength(1);
        expect(problems[0].message).toContain(
            'The config could not be loaded: Cannot parse config file'
        );
    });

    test("keeps the command line's log level and New Relic accounts", async () => {
        const settings = reloadSettings({
            loglevel: 'debug',
            newRelicAccountName: ['Account'],
            newRelicAccountId: ['123'],
            newRelicApiKey: ['key'],
        });

        const { config } = await loader.loadConfigForReload(settings, log);

        expect(config['Butler-SOS'].logLevel).toBe('debug');
        expect(config['Butler-SOS'].thirdPartyToolsCredentials.newRelic).toEqual([
            { accountName: 'Account', accountId: '123', insertApiKey: 'key' },
        ]);
    });
});

describe('newRelicAccountsFromCommandLine', () => {
    let newRelicAccountsFromCommandLine;

    beforeEach(async () => {
        ({ newRelicAccountsFromCommandLine } = await import('../config-loader.js'));
    });

    test('gives nothing when no account is given', () => {
        expect(newRelicAccountsFromCommandLine({})).toBeUndefined();
        expect(newRelicAccountsFromCommandLine(undefined)).toBeUndefined();
    });

    test('gives nothing when there are not as many names, IDs and API keys', () => {
        expect(
            newRelicAccountsFromCommandLine({
                newRelicAccountName: ['A', 'B'],
                newRelicAccountId: ['1', '2'],
                newRelicApiKey: ['key'],
            })
        ).toBeUndefined();
    });

    test('pairs each name with its ID and API key', () => {
        expect(
            newRelicAccountsFromCommandLine({
                newRelicAccountName: ['A', 'B'],
                newRelicAccountId: ['1', '2'],
                newRelicApiKey: ['keyA', 'keyB'],
            })
        ).toEqual([
            { accountName: 'A', accountId: '1', insertApiKey: 'keyA' },
            { accountName: 'B', accountId: '2', insertApiKey: 'keyB' },
        ]);
    });
});

describe('replaceConfigContents', () => {
    let replaceConfigContents;

    beforeEach(async () => {
        ({ replaceConfigContents } = await import('../config-loader.js'));
    });

    test('gives the same object the new settings, and drops the removed ones', () => {
        const current = { a: { x: 1 }, removed: true };
        const get = () => 'get';
        Object.defineProperty(current, 'get', { value: get });
        const held = current;

        replaceConfigContents(current, { a: { x: 2 }, added: true });

        expect(held).toBe(current);
        expect(current).toEqual({ a: { x: 2 }, added: true });
        expect(current.get).toBe(get);
    });
});

describe('initConfig and the config file watch', () => {
    test('takes the fingerprint of the config file before it reads the file', async () => {
        const fs = await import('node:fs');
        const os = await import('node:os');
        const { fileFingerprint } = await import('../../util/file-fingerprint.js');
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-fingerprint-'));
        const file = path.join(dir, 'production.yaml');
        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: info\n');
        const { NODE_CONFIG_DIR, NODE_ENV } = process.env;
        jest.spyOn(console, 'info').mockImplementation(() => {});
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { initConfig: loaderInitConfig } = await import('../config-loader.js');
        const settings = makeSettings();
        settings.options = { skipConfigVerification: true, configfile: file };
        const before = fileFingerprint(file);

        try {
            await loaderInitConfig(settings);

            expect(settings.configFileFingerprint).toBe(before);
            expect(settings.configFileFingerprint).toEqual(expect.any(String));
        } finally {
            for (const [name, value] of Object.entries({ NODE_CONFIG_DIR, NODE_ENV })) {
                if (value === undefined) {
                    delete process.env[name];
                } else {
                    process.env[name] = value;
                }
            }
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
});

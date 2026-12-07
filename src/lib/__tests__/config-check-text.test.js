import {
    describe,
    test,
    expect,
    jest,
    beforeAll,
    afterAll,
    beforeEach,
    afterEach,
} from '@jest/globals';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dump, load } from 'js-yaml';

// checkConfigText: the config checks an extension runs on settings that are not saved yet, through
// `checkConfig` in its hooks' context. It must find exactly what `--check-config` finds on the same
// text, and do it without writing, printing, logging, throwing or hanging, and without showing a
// secret's value. Settings contributed through `#extensions` are covered in
// config-check-text-extensions.test.js.

// Host name lookups are under the test's control: a lookup that fails, and one that never answers.
// The configs compared with `--check-config` name hosts by IP address, so neither side looks up.
const mockLookup = jest.fn();
jest.unstable_mockModule('node:dns/promises', () => ({
    default: { lookup: mockLookup },
    lookup: mockLookup,
}));

// A running Butler SOS has a logger, which writes to the console and the log file. The check must
// not use it.
const mockLogger = {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    verbose: jest.fn(),
    debug: jest.fn(),
};
jest.unstable_mockModule('../../globals.js', () => ({ default: { logger: mockLogger } }));

const { checkConfigText, verifyConfigFileSchema, CHECK_CONFIG_HOST_LOOKUP_TIMEOUT_MS } =
    await import('../config-file-verify.js');
const { renderConfigReport } = await import('../config-error-format.js');
const { isSecretConfigPath } = await import('../secret-patterns.js');
const { default: configFileSchema } = await import('../config-file-schema.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const entryPoint = path.join(repoRoot, 'src/butler-sos.js');
const templateText = fs.readFileSync(
    path.join(repoRoot, 'src/config/production_template.yaml'),
    'utf8'
);

/**
 * The shipped template with its placeholders filled in: a valid config. The app names host is
 * this machine, so the check connects to it and is refused at once, rather than looking it up.
 */
const validText = templateText.replaceAll('<IP or FQDN>', '127.0.0.1');

/**
 * The valid config, changed, as YAML text.
 *
 * @param {(butler: object) => void} change - Changes the `Butler-SOS` section in place.
 * @returns {string} The changed config.
 */
function changed(change) {
    const data = load(validText);
    change(data['Butler-SOS']);
    return dump(data, { lineWidth: -1 });
}

describe('checkConfigText', () => {
    let dir;
    let fileCount = 0;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-check-config-text-'));
    });

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    beforeEach(() => {
        mockLookup.mockReset();
        mockLookup.mockRejectedValue(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }));
        Object.values(mockLogger).forEach((fn) => fn.mockClear());
    });

    describe('finds what --check-config finds on the same text', () => {
        /**
         * Runs Butler SOS with `--check-config` on the text, saved as a file.
         *
         * @param {string} text - The config.
         * @returns {{file: string, status: number|null, stdout: string, stderr: string}} The file it
         *     was saved as, and how the check ended.
         */
        function checkConfigCli(text) {
            fileCount += 1;
            const file = path.join(dir, `check-${fileCount}.yaml`);
            fs.writeFileSync(file, text);

            const env = { ...process.env };
            delete env.NODE_ENV;
            delete env.NODE_CONFIG;
            delete env.NODE_CONFIG_DIR;
            const result = spawnSync(process.execPath, [entryPoint, '--check-config', '-c', file], {
                cwd: repoRoot,
                env,
                encoding: 'utf8',
                timeout: 60000,
            });
            return { file, status: result.status, stdout: result.stdout, stderr: result.stderr };
        }

        /**
         * The warnings `--check-config` printed: what it wrote to stderr before its report.
         *
         * @param {string} stderr - What it wrote to stderr.
         * @param {string} file - The config file, which the report names.
         * @returns {string[]} The warning lines.
         */
        function cliWarnings(stderr, file) {
            const reportStart = stderr.indexOf(`Config file ${file} has `);
            const before = reportStart === -1 ? stderr : stderr.slice(0, reportStart);
            return before
                .split('\n')
                .filter((line) => line.trim() !== '' && !line.startsWith('(node:'));
        }

        /**
         * Checks the text both ways, and expects the same outcome.
         *
         * @param {string} text - The config.
         * @returns {Promise<object>} What checkConfigText gave.
         */
        async function expectSameAsCli(text) {
            const result = await checkConfigText(text);
            const cli = checkConfigCli(text);

            expect(cli.status).toBe(result.valid ? 0 : 1);
            expect(result.warnings).toEqual(cliWarnings(cli.stderr, cli.file));
            if (result.valid) {
                expect(result.errors).toEqual([]);
                expect(cli.stdout).toContain(`CHECK CONFIG: The config file ${cli.file} is valid.`);
            } else {
                // The report `--check-config` prints, up to its closing line, written from the
                // problems checkConfigText found. Those call the text the config, where the
                // report calls it the file.
                const asFile = result.errors.map((error) => ({
                    ...error,
                    message: error.message.replace(/^The config /, 'The file '),
                }));
                const report = renderConfigReport(cli.file, asFile, {
                    closing: () => '',
                }).trimEnd();
                expect(cli.stderr).toContain(report);
            }
            return result;
        }

        test('a valid config', async () => {
            const result = await expectSameAsCli(validText);

            expect(result.valid).toBe(true);
            // The app names host is refused: a warning, as from --check-config.
            expect(result.warnings).toEqual([
                expect.stringContaining('Butler-SOS.appNames.hostIP="127.0.0.1" resolves'),
            ]);
        });

        test('a config with problems in the schema', async () => {
            const result = await expectSameAsCli(
                changed((butler) => {
                    butler.logLevel = 'chatty';
                    butler.heartbeat.enable = true;
                    butler.heartbeat.remoteUrll = butler.heartbeat.remoteURL;
                    delete butler.heartbeat.remoteURL;
                    butler.influxdbConfig.port = 'eight thousand';
                })
            );

            expect(result.valid).toBe(false);
            expect(result.errors.map((error) => error.path)).toEqual(
                expect.arrayContaining([
                    'Butler-SOS.logLevel',
                    'Butler-SOS.heartbeat.remoteUrll',
                    'Butler-SOS.influxdbConfig.port',
                ])
            );
            for (const error of result.errors) {
                expect(error).toEqual(
                    expect.objectContaining({
                        line: expect.any(Number),
                        column: expect.any(Number),
                        message: expect.any(String),
                    })
                );
            }
        });

        test('a config with problems between settings', async () => {
            const result = await expectSameAsCli(
                changed((butler) => {
                    butler.anonTelemetry = true;
                    butler.systemInfo.enable = false;
                    butler.serversToMonitor.serverTagsDefinition = ['region'];
                    butler.serversToMonitor.servers[0].serverTags = {
                        region: 'north',
                        env: 'prod',
                    };
                    butler.serversToMonitor.servers[1].serverTags = null;
                })
            );

            expect(result.valid).toBe(false);
            expect(result.errors.map((error) => error.path)).toEqual([
                'Butler-SOS.anonTelemetry',
                'Butler-SOS.serversToMonitor.servers[0].serverTags.env',
                'Butler-SOS.serversToMonitor.servers[1].serverTags',
            ]);
        });

        test('a config without a setting it must have', async () => {
            const result = await expectSameAsCli(
                changed((butler) => {
                    delete butler.influxdbConfig.maxBatchSize;
                })
            );

            expect(result.valid).toBe(false);
            expect(result.errors.map((error) => error.path)).toEqual([
                'Butler-SOS.influxdbConfig.maxBatchSize',
            ]);
        });

        test('text that is not valid YAML', async () => {
            const result = await expectSameAsCli(
                validText.replace('logLevel:', 'logLevel:\n  - list\n not: indented')
            );

            expect(result.valid).toBe(false);
            expect(result.errors).toHaveLength(1);
            expect(result.errors[0].snippet).toContain('(Values are left out');
        });

        test('empty text', async () => {
            const result = await expectSameAsCli('');

            expect(result.valid).toBe(false);
            expect(result.errors[0].message).toMatch(/^The config is not valid YAML: /);
        });

        test('a document with nothing in it', async () => {
            const result = await expectSameAsCli('---\n');

            expect(result.errors).toEqual([
                {
                    path: null,
                    line: null,
                    column: null,
                    message: 'The config is empty. It must contain the Butler-SOS section.',
                },
            ]);
        });
    });

    describe('writes, prints and logs nothing', () => {
        const writers = [
            [fs, 'writeFile'],
            [fs, 'writeFileSync'],
            [fs, 'appendFile'],
            [fs, 'appendFileSync'],
            [fs, 'createWriteStream'],
            [fs, 'mkdir'],
            [fs, 'mkdirSync'],
            [fs, 'copyFile'],
            [fs, 'copyFileSync'],
            [fs, 'rename'],
            [fs, 'renameSync'],
            [fsPromises, 'writeFile'],
            [fsPromises, 'appendFile'],
            [fsPromises, 'mkdir'],
            [fsPromises, 'copyFile'],
            [fsPromises, 'rename'],
            [process.stdout, 'write'],
            [process.stderr, 'write'],
            [console, 'log'],
            [console, 'info'],
            [console, 'warn'],
            [console, 'error'],
            [console, 'debug'],
        ];
        let spies;
        const savedEnv = {};

        beforeEach(() => {
            // The schema check prints a debug line in development. Not here.
            for (const name of ['NODE_ENV', 'DEBUG_CONFIG_VALIDATION'])
                savedEnv[name] = process.env[name];
            process.env.NODE_ENV = 'development';
            process.env.DEBUG_CONFIG_VALIDATION = 'true';
            spies = writers.map(([object, method]) => jest.spyOn(object, method));
        });

        afterEach(() => {
            spies.forEach((spy) => spy.mockRestore());
            for (const [name, value] of Object.entries(savedEnv)) {
                if (value === undefined) delete process.env[name];
                else process.env[name] = value;
            }
        });

        test.each([
            ['a valid config', validText],
            ['a config with problems in the schema', changed((b) => (b.logLevel = 'chatty'))],
            [
                'a config with problems between settings',
                changed((b) => {
                    b.anonTelemetry = true;
                    b.systemInfo.enable = false;
                }),
            ],
            ['a host that cannot be looked up', changed((b) => (b.appNames.hostIP = 'qs.invalid'))],
            ['text that is not valid YAML', 'Butler-SOS:\n  logLevel: [\n'],
            ['empty text', ''],
            ['no text at all', undefined],
        ])('%s', async (_label, text) => {
            const result = await checkConfigText(text);

            // Restored before expecting, so a failure can be reported.
            const calls = spies.map((spy, i) => [writers[i][1], spy.mock.calls.length]);
            spies.forEach((spy) => spy.mockRestore());

            expect(result).toEqual(
                expect.objectContaining({ valid: expect.any(Boolean), errors: expect.any(Array) })
            );
            expect(calls.filter(([, count]) => count > 0)).toEqual([]);
            for (const fn of Object.values(mockLogger)) expect(fn).not.toHaveBeenCalled();
        });
    });

    describe('looks up the app names host as --check-config does', () => {
        test('a host that cannot be looked up is a warning, not a problem', async () => {
            const result = await checkConfigText(
                changed((b) => (b.appNames.hostIP = 'qs.invalid'))
            );

            expect(mockLookup).toHaveBeenCalledWith('qs.invalid', { family: 4 });
            expect(result.valid).toBe(true);
            expect(result.errors).toEqual([]);
            expect(result.warnings).toEqual([
                expect.stringContaining(
                    'Butler-SOS.appNames.hostIP="qs.invalid" does not resolve to an IPv4 address from here'
                ),
            ]);
            expect(mockLogger.warn).not.toHaveBeenCalled();
        });

        test('a slow lookup is given up on, and is a warning', async () => {
            const text = changed((b) => (b.appNames.hostIP = 'slow.example.com'));
            // Loads what the check loads, so that only the lookup is left to wait for.
            await checkConfigText(validText);

            jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
            try {
                mockLookup.mockReturnValue(new Promise(() => {}));
                let settled = false;
                const pending = checkConfigText(text).finally(() => {
                    settled = true;
                });

                await jest.advanceTimersByTimeAsync(CHECK_CONFIG_HOST_LOOKUP_TIMEOUT_MS - 1);
                expect(mockLookup).toHaveBeenCalledWith('slow.example.com', { family: 4 });
                expect(settled).toBe(false);

                await jest.advanceTimersByTimeAsync(1);
                const result = await pending;

                expect(result.valid).toBe(true);
                expect(result.warnings).toEqual([
                    expect.stringContaining(
                        'Butler-SOS.appNames.hostIP="slow.example.com" could not be looked up within 5 seconds'
                    ),
                ]);
            } finally {
                jest.useRealTimers();
            }
        });

        test('a lookup that throws rather than rejects is a warning', async () => {
            mockLookup.mockImplementation(() => {
                throw new Error('resolver exploded');
            });

            const result = await checkConfigText(
                changed((b) => (b.appNames.hostIP = 'boom.example.com'))
            );

            expect(result.valid).toBe(true);
            expect(result.warnings).toEqual([expect.stringContaining('does not resolve')]);
        });
    });

    describe('never throws', () => {
        test.each([
            ['undefined', undefined],
            ['null', null],
            ['a number', 42],
            ['an object', { 'Butler-SOS': {} }],
            ['a Buffer', Buffer.from(validText)],
        ])('given %s rather than text, it says so', async (_label, input) => {
            const result = await checkConfigText(input);

            expect(result).toEqual({
                valid: false,
                errors: [
                    {
                        path: null,
                        line: null,
                        column: null,
                        message: expect.stringMatching(/^The config must be given as YAML text/),
                    },
                ],
                warnings: [],
            });
        });

        test.each([
            ['an unclosed list', 'Butler-SOS:\n  logLevel: [info\n'],
            ['a tab for indentation', 'Butler-SOS:\n\tlogLevel: info\n'],
            ['a duplicated key', 'Butler-SOS:\n  logLevel: info\n  logLevel: debug\n'],
            ['an unknown tag', 'Butler-SOS: !nope\n  logLevel: info\n'],
        ])('text with %s is a problem with a line, a column and an excerpt', async (_l, text) => {
            const result = await checkConfigText(text);

            expect(result.valid).toBe(false);
            expect(result.errors).toEqual([
                expect.objectContaining({
                    path: null,
                    line: expect.any(Number),
                    column: expect.any(Number),
                    message: expect.stringMatching(/^The config is not valid YAML: /),
                    snippet: expect.stringContaining('(Values are left out'),
                }),
            ]);
        });

        test.each([
            ['a list', '- one\n- two\n'],
            ['a single value', 'just text\n'],
            ['a mapping without Butler-SOS', 'Something-else:\n  logLevel: info\n'],
            ['only a comment', '# nothing here\n'],
        ])('text that is %s is a problem', async (_label, text) => {
            const result = await checkConfigText(text);

            expect(result.valid).toBe(false);
            expect(result.errors.length).toBeGreaterThan(0);
        });
    });

    describe("never shows a secret's value", () => {
        const SENTINELS = {
            text: 'S3NT1NEL-text',
            number: 987654321,
            list: 'S3NT1NEL-list',
            object: 'S3NT1NEL-object',
        };
        const SHAPES = [
            ['a number', SENTINELS.number],
            ['a list', [SENTINELS.list]],
            ['a section', { nested: SENTINELS.object }],
            ['text', SENTINELS.text],
        ];

        /**
         * Every setting in the schema that holds a credential, as a dotted path with `[0]` for a
         * list entry.
         *
         * @returns {string[]} The settings.
         */
        function secretSettingsInSchema() {
            const found = new Set();
            const branches = ['allOf', 'anyOf', 'oneOf', 'then', 'else'];
            /**
             * Walks a schema node.
             *
             * @param {object} node - The node.
             * @param {string} at - Its dotted path.
             */
            const walk = (node, at) => {
                if (!node || typeof node !== 'object') return;
                if (isSecretConfigPath(at) || node.format === 'password' || node.writeOnly) {
                    found.add(at);
                }
                for (const branch of branches) [node[branch]].flat().forEach((n) => walk(n, at));
                for (const [key, child] of Object.entries(node.properties ?? {})) {
                    walk(child, at ? `${at}.${key}` : key);
                }
                if (node.items) walk(node.items, `${at}[0]`);
            };
            walk(configFileSchema, '');
            // The ones under a secret section are secret because the section is.
            return [...found].filter(
                (setting) => ![...found].some((other) => setting.startsWith(`${other}.`))
            );
        }

        // Every credential in the schema, and the custom headers sent to Qlik Sense, whose names
        // the administrator chooses.
        const SECRET_SETTINGS = [
            ...secretSettingsInSchema(),
            'Butler-SOS.serversToMonitor.servers[0].headers.Authorization',
        ];

        test('the probe covers every credential the schema has', () => {
            // A floor, so that a change to how secrets are found cannot make this vacuous.
            expect(SECRET_SETTINGS).toEqual(
                expect.arrayContaining([
                    'Butler-SOS.thirdPartyToolsCredentials.newRelic[0].insertApiKey',
                    'Butler-SOS.cert.clientCertPassphrase',
                    'Butler-SOS.newRelic.event.header[0].value',
                    'Butler-SOS.newRelic.metric.header[0].value',
                    'Butler-SOS.influxdbConfig.v1Config.auth.password',
                    'Butler-SOS.influxdbConfig.v2Config.token',
                    'Butler-SOS.influxdbConfig.v3Config.token',
                    'Butler-SOS.auditEvents.apiToken',
                    'Butler-SOS.auditEvents.tls.passphrase',
                    'Butler-SOS.auditEvents.destination.influxdb.metadata.v1Config.auth.password',
                    'Butler-SOS.auditEvents.destination.influxdb.metadata.v2Config.token',
                    'Butler-SOS.auditEvents.destination.influxdb.metadata.v3Config.token',
                ])
            );
        });

        /**
         * Puts a value at a setting, making the sections and lists on the way, and turns on each
         * section on the way that has an `enable`, so that the schema checks it.
         *
         * @param {object} data - The whole config.
         * @param {string} setting - The setting, as a dotted path with `[0]` for a list entry.
         * @param {unknown} value - The value.
         */
        function putAt(data, setting, value) {
            const segments = setting
                .replaceAll(/\[(\d+)\]/g, '.$1')
                .split('.')
                .map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment));
            let node = data;
            segments.slice(0, -1).forEach((segment, i) => {
                if (node[segment] === null || typeof node[segment] !== 'object') {
                    node[segment] = typeof segments[i + 1] === 'number' ? [] : {};
                }
                node = node[segment];
                if (!Array.isArray(node) && typeof node.enable === 'boolean') node.enable = true;
            });
            node[segments.at(-1)] = value;
        }

        /**
         * Every sentinel, as it would appear in a message.
         *
         * @param {object} result - What the check gave.
         */
        function expectNoSentinel(result) {
            const shown = JSON.stringify(result);
            expect(shown).not.toContain('S3NT1NEL');
            expect(shown).not.toContain(String(SENTINELS.number));
        }

        describe.each(SECRET_SETTINGS)('%s', (setting) => {
            test.each(SHAPES)('given %s', async (_shape, value) => {
                const data = load(validText);
                putAt(data, setting, value);

                const result = await checkConfigText(dump(data, { lineWidth: -1 }));

                expectNoSentinel(result);
            });

            test('the probe reaches the setting: a wrong shape is a problem with it', async () => {
                const data = load(validText);
                putAt(data, setting, SENTINELS.number);

                const result = await checkConfigText(dump(data, { lineWidth: -1 }));

                const problem = result.errors.find((error) => error.path === setting);
                if (setting.includes('.headers.')) {
                    // A custom header takes any value, so there is nothing to report about it.
                    expect(problem).toBeUndefined();
                } else {
                    expect(problem.message).toMatch(
                        /^is a secret value \(not shown\), but must be/
                    );
                }
            });
        });

        test.each([
            ['Butler-SOS.auditEvents.apiTokn'],
            ['Butler-SOS.influxdbConfig.v2Config.tokn'],
            ['Butler-SOS.cert.clientCertPasphrase'],
        ])('a misspelled credential, %s, is a problem without its value', async (setting) => {
            const data = load(validText);
            putAt(data, setting, SENTINELS.text);

            const result = await checkConfigText(dump(data, { lineWidth: -1 }));

            expect(result.errors.map((error) => error.path)).toContain(setting);
            expectNoSentinel(result);
        });

        // A value written where a section of credentials belongs is likely to be one of them:
        // every section above a credential, given text, a number or a list. The InfluxDB
        // sections are probed under each version, as each version's conditional defines its own
        // section without what is in it.
        describe('a value given in place of a section of credentials', () => {
            const CONTAINER_SHAPES = [
                ['text', SENTINELS.text],
                ['a header', `Bearer ${SENTINELS.text}`],
                ['several lines', `token: ${SENTINELS.text}\npassword: ${SENTINELS.text}`],
                ['a number', SENTINELS.number],
                ['a list', [SENTINELS.list]],
            ];

            /**
             * Every section above a credential, as a dotted path with `[0]` for a list entry.
             *
             * @returns {string[]} The sections.
             */
            function sectionsAboveCredentials() {
                const sections = new Set();
                for (const setting of SECRET_SETTINGS) {
                    const ends = [...setting.matchAll(/[.[]/g)].map((match) => match.index);
                    for (const end of ends) sections.add(setting.slice(0, end));
                }
                return [...sections].sort();
            }

            /**
             * The InfluxDB versions to probe a section under: its own when it is one version's
             * section or inside one, all three when it holds them.
             *
             * @param {string} section - The section.
             * @returns {Array<number|null>} The versions; null when the version does not matter.
             */
            function versionsFor(section) {
                const own = section.match(/\.v([123])Config(\.|$)/);
                if (own) return [Number(own[1])];
                return section.includes('influxdb') ? [1, 2, 3] : [null];
            }

            const CASES = sectionsAboveCredentials().flatMap((section) =>
                versionsFor(section).flatMap((version) =>
                    CONTAINER_SHAPES.map(([shape, value]) => [section, version, shape, value])
                )
            );

            test('the probe covers the sections the review found leaking', () => {
                const probed = CASES.map(([section, version]) => `${section} v${version}`);
                expect(probed).toEqual(
                    expect.arrayContaining([
                        'Butler-SOS.influxdbConfig v1',
                        'Butler-SOS.influxdbConfig v2',
                        'Butler-SOS.influxdbConfig v3',
                        'Butler-SOS.influxdbConfig.v1Config v1',
                        'Butler-SOS.influxdbConfig.v1Config.auth v1',
                        'Butler-SOS.influxdbConfig.v2Config v2',
                        'Butler-SOS.influxdbConfig.v3Config v3',
                        'Butler-SOS.auditEvents.destination.influxdb.metadata.v3Config v3',
                        'Butler-SOS.serversToMonitor.servers[0].headers vnull',
                    ])
                );
            });

            test.each(CASES)(
                '%s, InfluxDB version %p, given %s',
                async (section, version, shape, value) => {
                    const data = load(validText);
                    if (version !== null) {
                        data['Butler-SOS'].influxdbConfig.version = version;
                        if (section.includes('auditEvents')) {
                            putAt(
                                data,
                                'Butler-SOS.auditEvents.destination.influxdb.metadata.version',
                                version
                            );
                        }
                    }
                    putAt(data, section, value);
                    const text = dump(data, { lineWidth: -1 });

                    fileCount += 1;
                    const file = path.join(dir, `section-${fileCount}.yaml`);
                    fs.writeFileSync(file, text);
                    const checked = await checkConfigText(text);
                    const atStartup = await verifyConfigFileSchema(file);

                    expectNoSentinel(checked);
                    expectNoSentinel(atStartup);
                    if (!Array.isArray(value)) {
                        // Text or a number where a section or list belongs: the probe reached it.
                        const problem = checked.errors.find((error) => error.path === section);
                        expect(problem.message).toMatch(
                            /^is a secret value \(not shown\), but must be/
                        );
                    }
                }
            );
        });

        test('a YAML error on the line of a credential leaves its value out of the excerpt', async () => {
            const text = [
                'Butler-SOS:',
                '  influxdbConfig:',
                `    v2Config:`,
                `      token: ${SENTINELS.text}`,
                `     org: [${SENTINELS.list}`,
                `      bucket: ${SENTINELS.object}`,
                '',
            ].join('\n');

            const result = await checkConfigText(text);

            expect(result.valid).toBe(false);
            expect(result.errors[0].snippet).toBeDefined();
            expectNoSentinel(result);
        });
    });
});

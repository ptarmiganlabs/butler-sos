import { describe, test, expect, jest, beforeAll, afterAll, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dump, load } from 'js-yaml';

// checkConfigText in a build whose extensions contribute settings: they are checked exactly as at
// startup, and a description that breaks the check comes back as a problem rather than a throw.

const CONTRIBUTED_SCHEMA = {
    exampleSetting: {
        type: 'object',
        properties: {
            enable: { type: 'boolean' },
            threshold: { type: 'number', minimum: 0 },
            accessCode: { type: 'string', writeOnly: true },
        },
        required: ['enable'],
        additionalProperties: false,
    },
};

// Mutable, so that a test can give the build a description that breaks the check.
const mockExtensions = { seamVersion: 3, options: [], configSchema: CONTRIBUTED_SCHEMA, hooks: {} };
jest.unstable_mockModule('#extensions', () => ({ extensions: mockExtensions }));
jest.unstable_mockModule('../../globals.js', () => ({ default: { logger: undefined } }));

const { checkConfigText, verifyConfigFileSchema } = await import('../config-file-verify.js');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const validText = fs
    .readFileSync(path.join(repoRoot, 'src/config/production_template.yaml'), 'utf8')
    .replaceAll('<IP or FQDN>', '127.0.0.1');

/**
 * The template, valid, with the contributed setting as given.
 *
 * @param {unknown} exampleSetting - The contributed setting's value; undefined leaves it out.
 * @returns {string} The config, as YAML text.
 */
function withContributed(exampleSetting) {
    const data = load(validText);
    if (exampleSetting !== undefined) data['Butler-SOS'].exampleSetting = exampleSetting;
    return dump(data, { lineWidth: -1 });
}

describe('checkConfigText with settings contributed through #extensions', () => {
    let dir;
    let fileCount = 0;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-check-config-text-ext-'));
    });

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    afterEach(() => {
        mockExtensions.configSchema = CONTRIBUTED_SCHEMA;
    });

    describe('checks them as startup does', () => {
        /**
         * Checks the text with checkConfigText, and saved as a file with the startup check.
         *
         * @param {string} text - The config.
         * @returns {Promise<{checked: object, atStartup: object}>} Both outcomes.
         */
        async function checkBothWays(text) {
            fileCount += 1;
            const file = path.join(dir, `check-${fileCount}.yaml`);
            fs.writeFileSync(file, text);
            return {
                checked: await checkConfigText(text),
                atStartup: await verifyConfigFileSchema(file),
            };
        }

        test('a valid contributed setting passes', async () => {
            const { checked, atStartup } = await checkBothWays(
                withContributed({ enable: true, threshold: 3, accessCode: 'let-me-in' })
            );

            expect(atStartup).toEqual({ valid: true, errors: [] });
            expect(checked.valid).toBe(true);
            expect(checked.errors).toEqual([]);
        });

        test.each([
            ['a value of the wrong type', { enable: 'yes', threshold: 3 }],
            ['a value out of range', { enable: true, threshold: -1 }],
            ['a setting it does not define', { enable: true, threshhold: 3 }],
            ['a setting missing', { threshold: 3 }],
            ['a credential of the wrong type', { enable: true, accessCode: 4242 }],
            ['text in place of the section', 'on'],
        ])('%s is the same problem as at startup', async (_label, exampleSetting) => {
            const { checked, atStartup } = await checkBothWays(withContributed(exampleSetting));

            expect(atStartup.valid).toBe(false);
            expect(checked.valid).toBe(false);
            expect(checked.errors).toEqual(atStartup.errors);
            expect(checked.errors.some((e) => e.path.startsWith('Butler-SOS.exampleSetting'))).toBe(
                true
            );
            expect(JSON.stringify(checked)).not.toContain('4242');
        });
    });

    describe('comes back with a problem, never a throw, when the check itself fails', () => {
        test('a contributed schema the validator refuses', async () => {
            mockExtensions.configSchema = {
                exampleSetting: { type: 'object', notAKeyword: true },
            };

            const result = await checkConfigText(withContributed({ enable: true }));

            expect(result).toEqual({
                valid: false,
                errors: [
                    {
                        path: null,
                        line: null,
                        column: null,
                        message: expect.stringMatching(/^Butler SOS could not check the file: /),
                    },
                ],
                warnings: [],
            });
        });

        test('a contributed setting core already defines', async () => {
            mockExtensions.configSchema = { logLevel: { type: 'string' } };

            const result = await checkConfigText(withContributed(undefined));

            expect(result.valid).toBe(false);
            expect(result.errors).toEqual([
                expect.objectContaining({
                    path: null,
                    message: expect.stringContaining("'Butler-SOS.logLevel' is already defined"),
                }),
            ]);
        });

        test('a failure after the schema check, with what it says redacted', async () => {
            // Passes the schema check, then fails when the schema is built again for the defaults.
            let reads = 0;
            Object.defineProperty(mockExtensions, 'configSchema', {
                configurable: true,
                enumerable: true,
                get() {
                    reads += 1;
                    if (reads > 1) throw new Error('could not connect with password=hunter2');
                    return CONTRIBUTED_SCHEMA;
                },
            });

            try {
                const result = await checkConfigText(withContributed({ enable: true }));

                expect(result.valid).toBe(false);
                expect(result.errors).toEqual([
                    {
                        path: null,
                        line: null,
                        column: null,
                        message: expect.stringMatching(/^Butler SOS could not check the config: /),
                    },
                ]);
                expect(JSON.stringify(result)).not.toContain('hunter2');
            } finally {
                Object.defineProperty(mockExtensions, 'configSchema', {
                    configurable: true,
                    enumerable: true,
                    writable: true,
                    value: CONTRIBUTED_SCHEMA,
                });
            }
        });
    });
});

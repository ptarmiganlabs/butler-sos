import { describe, test, expect } from '@jest/globals';
import { default as Ajv } from 'ajv';
import ajvKeywords from 'ajv-keywords';
import ajvFormats from 'ajv-formats';
import { load } from 'js-yaml';

import {
    closestSetting,
    createPositionLocator,
    formatAjvErrors,
    misreadValue,
    pointerToSegments,
    reasonWithoutValues,
    renderConfigReport,
    settingProblem,
    toDottedPath,
    yamlSyntaxProblem,
} from '../config-error-format.js';
import { applyConfigSchema } from '../extensions/apply.js';

// The formatter is tested against real AJV output, with the options the config file check uses,
// so a change in what AJV reports shows up here rather than in front of an administrator.

const schema = {
    type: 'object',
    properties: {
        'Butler-SOS': {
            type: 'object',
            properties: {
                logLevel: { type: 'string', enum: ['error', 'warn', 'info'] },
                port: { type: 'integer', default: 8086 },
                nullableList: { type: ['array', 'null'] },
                enable: { type: 'boolean' },
                interval: { type: 'number', minimum: 1, maximum: 60 },
                ratio: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1 },
                host: { type: 'string', format: 'hostname' },
                address: { type: 'string', format: 'ipv4' },
                url: { type: 'string', format: 'uri' },
                code: { type: 'string', pattern: '^[A-Z]{3}$' },
                region: {
                    type: 'string',
                    pattern: '^[A-Z]{3}$',
                    description: 'Region code used for routing',
                },
                name: { type: 'string', minLength: 1 },
                label: { type: 'string', minLength: 3, pattern: '^[a-z]+$' },
                mode: { type: 'string', const: 'fixed' },
                tags: { type: 'array', minItems: 1, uniqueItems: true },
                entries: { type: 'array', minItems: 3, uniqueItems: true },
                apiToken: { type: 'string' },
                certPin: { type: ['string', 'null'], format: 'password' },
                signingValue: { type: 'string', writeOnly: true },
                secretStore: {
                    type: 'object',
                    properties: { value: { type: 'string', enum: ['a', 'b'] } },
                },
                database: {
                    type: 'object',
                    properties: {
                        name: { type: 'string' },
                        auth: {
                            type: 'object',
                            properties: { password: { type: 'string' } },
                        },
                    },
                },
                pins: { type: 'array', items: { type: 'string', format: 'password' } },
                store: {
                    type: 'object',
                    properties: {
                        version: { type: 'number' },
                        connection: {
                            type: 'object',
                            properties: { token: { type: 'string' } },
                        },
                    },
                    // As the InfluxDB settings do: each version's branch says only that its
                    // section is a section.
                    allOf: [
                        {
                            if: { properties: { version: { const: 2 } } },
                            then: {
                                properties: { connection: { type: 'object' } },
                                required: ['connection'],
                            },
                        },
                    ],
                },
                serversToMonitor: {
                    type: 'object',
                    properties: {
                        servers: {
                            type: 'array',
                            items: {
                                type: 'object',
                                properties: {
                                    headers: {
                                        type: 'object',
                                        additionalProperties: { type: 'string' },
                                    },
                                },
                            },
                        },
                    },
                },
                hostIP: {
                    type: 'string',
                    anyOf: [
                        { format: 'ipv4' },
                        { pattern: '^[a-z][a-z0-9.-]*$', description: 'a host name' },
                    ],
                },
                target: { oneOf: [{ type: 'number' }, { type: 'integer' }] },
                heartbeat: {
                    type: 'object',
                    properties: {
                        enable: { type: 'boolean' },
                        remoteURL: { type: 'string' },
                        frequency: { type: 'string' },
                    },
                    required: ['enable', 'remoteURL'],
                    additionalProperties: false,
                },
                feature: {
                    type: 'object',
                    properties: { enable: { type: 'boolean' }, port: { type: 'number' } },
                    if: { properties: { enable: { const: true } } },
                    then: { properties: { port: { type: 'number' } }, required: ['port'] },
                },
                servers: {
                    type: 'array',
                    items: {
                        type: 'object',
                        properties: { host: { type: 'string', format: 'hostname' } },
                    },
                },
            },
            required: ['logLevel'],
            additionalProperties: false,
        },
    },
    required: ['Butler-SOS'],
};

/**
 * Compiles a schema with the AJV options and plugins the config file check uses.
 *
 * @param {object} against - The schema.
 * @returns {import('ajv').ValidateFunction} The validator.
 */
function compile(against) {
    const ajv = new Ajv({ strict: true, allErrors: true, verbose: true });
    ajvKeywords(ajv);
    ajvFormats(ajv);
    return ajv.compile(against);
}

/**
 * Validates YAML text against a schema the way the config file check does, and formats the errors.
 *
 * @param {string} text - The YAML text.
 * @param {object} [against] - The schema; the test schema above by default.
 * @returns {object[]} The formatted problems.
 */
function check(text, against = schema) {
    const validate = compile(against);
    const data = load(text);
    validate(data);
    return formatAjvErrors(validate.errors ?? [], {
        data,
        schema: against,
        locate: createPositionLocator(text),
    });
}

/**
 * Builds the YAML text for a Butler-SOS section with the given lines under it.
 *
 * @param {...string} lines - Lines under `Butler-SOS:`, already indented by two spaces.
 * @returns {string} The YAML text. `logLevel: info` is always the first setting, on line 2.
 */
const yaml = (...lines) => ['Butler-SOS:', '  logLevel: info', ...lines, ''].join('\n');

describe('config-error-format', () => {
    describe('per-keyword wording', () => {
        test('enum lists the allowed values', () => {
            expect(check(['Butler-SOS:', '  logLevel: chatty', ''].join('\n'))).toEqual([
                {
                    path: 'Butler-SOS.logLevel',
                    line: 2,
                    column: 3,
                    message: 'is "chatty", but must be one of: "error", "warn", "info".',
                },
            ]);
        });

        test('type shows the value found, the type expected and an example', () => {
            const [problem] = check(yaml('  port: 8086a'));
            expect(problem.path).toBe('Butler-SOS.port');
            expect(problem.message).toBe(
                'is "8086a", but must be a whole number, for example 8086.'
            );
        });

        test('type points out a number in quotes', () => {
            const [problem] = check(yaml('  port: "8086"'));
            expect(problem.message).toBe(
                'is "8086", but must be a whole number, for example 8086. Remove the quotes around it.'
            );
        });

        test('type names each allowed type, and true or false for booleans', () => {
            const problems = check(yaml('  nullableList: 5', '  enable: "yes"'));
            expect(problems.map((p) => [p.path, p.message])).toEqual([
                ['Butler-SOS.nullableList', 'is 5, but must be a list or empty.'],
                ['Butler-SOS.enable', 'is "yes", but must be true or false.'],
            ]);
        });

        test('required names the missing setting and the section it goes in', () => {
            const problems = check(yaml('  heartbeat:', '    enable: true'));
            expect(problems).toEqual([
                {
                    path: 'Butler-SOS.heartbeat.remoteURL',
                    // The missing setting has no line of its own, so the section's line is given.
                    line: 3,
                    column: 3,
                    message: 'is missing. Add it under Butler-SOS.heartbeat.',
                },
            ]);
        });

        test('required at the top level of the file', () => {
            expect(check('Other: 1\n', { ...schema, additionalProperties: true })).toEqual([
                {
                    path: 'Butler-SOS',
                    line: null,
                    column: null,
                    message: 'is missing. Add it at the top level of the file.',
                },
            ]);
        });

        test('minimum, maximum, exclusiveMinimum and exclusiveMaximum give the range', () => {
            expect(check(yaml('  interval: 0')).map((p) => p.message)).toEqual([
                'is 0, but must be at least 1.',
            ]);
            expect(check(yaml('  interval: 61')).map((p) => p.message)).toEqual([
                'is 61, but must be at most 60.',
            ]);
            expect(check(yaml('  ratio: 0')).map((p) => p.message)).toEqual([
                'is 0, but must be greater than 0.',
            ]);
            expect(check(yaml('  ratio: 1')).map((p) => p.message)).toEqual([
                'is 1, but must be less than 1.',
            ]);
        });

        test('format says what is expected, with an example', () => {
            expect(check(yaml('  host: "not a host!"')).map((p) => p.message)).toEqual([
                'is "not a host!", but must be a host name, for example qlik.example.com.',
            ]);
            // The example is from the range reserved for documentation, never a real host.
            expect(check(yaml('  address: 10.0.0')).map((p) => p.message)).toEqual([
                'is "10.0.0", but must be an IPv4 address, for example 192.0.2.10.',
            ]);
            expect(check(yaml('  url: not a url')).map((p) => p.message)).toEqual([
                'is "not a url", but must be a full URL, for example https://example.com/path.',
            ]);
        });

        test('pattern shows a short pattern', () => {
            expect(check(yaml('  code: ab')).map((p) => p.message)).toEqual([
                'is "ab", but must be text of the form ^[A-Z]{3}$.',
            ]);
        });

        test("a setting's own description is not taken for what its pattern means", () => {
            // On a setting, `description` describes the setting. Only an anyOf/oneOf alternative's
            // description says what the alternative accepts.
            expect(check(yaml('  region: abc')).map((p) => p.message)).toEqual([
                'is "abc", but must be text of the form ^[A-Z]{3}$.',
            ]);
        });

        test('minLength of 1 says the value is empty', () => {
            expect(check(yaml('  name: ""')).map((p) => p.message)).toEqual([
                'is empty, but must have a value.',
            ]);
        });

        test('const says the one allowed value', () => {
            expect(check(yaml('  mode: free')).map((p) => p.message)).toEqual([
                'is "free", but must be "fixed".',
            ]);
        });

        test('minItems counts the entries', () => {
            expect(check(yaml('  tags: []')).map((p) => p.message)).toEqual([
                'has 0 entries, but must have at least 1 entry.',
            ]);
        });

        test("keywords without wording of their own keep AJV's message", () => {
            const [problem] = check(yaml('  tags: [a, a]'));
            expect(problem.path).toBe('Butler-SOS.tags');
            expect(problem.line).toBe(3);
            expect(problem.message).toMatch(/^must NOT have duplicate items/);
        });
    });

    describe('misspelt settings', () => {
        test('a misspelt setting is named, with the setting it was meant to be', () => {
            // AJV reports this one mistake twice: remoteUrll is not allowed, and remoteURL is
            // missing. It is one message.
            const problems = check(
                yaml('  heartbeat:', '    enable: true', '    remoteUrll: http://example.com')
            );
            expect(problems).toEqual([
                {
                    path: 'Butler-SOS.heartbeat.remoteUrll',
                    line: 5,
                    column: 5,
                    message:
                        'is not a known setting. Did you mean "remoteURL"? "remoteURL" is required.',
                },
            ]);
        });

        test('a setting with no close match is not given a suggestion', () => {
            const problems = check(
                yaml(
                    '  heartbeat:',
                    '    enable: true',
                    '    remoteURL: http://example.com',
                    '    somethingElse: 1'
                )
            );
            expect(problems).toEqual([
                {
                    path: 'Butler-SOS.heartbeat.somethingElse',
                    line: 6,
                    column: 5,
                    message: 'is not a known setting. Check the spelling, or remove it.',
                },
            ]);
        });

        test('a setting already in the file is not suggested again', () => {
            const problems = check(
                yaml(
                    '  heartbeat:',
                    '    enable: true',
                    '    remoteURL: http://example.com',
                    '    remoteURLL: http://example.com'
                )
            );
            expect(problems.map((p) => p.message)).toEqual([
                'is not a known setting. Check the spelling, or remove it.',
            ]);
        });

        test('closestSetting ignores case and refuses distant names', () => {
            expect(closestSetting('remoteurl', ['enable', 'remoteURL'])).toBe('remoteURL');
            expect(closestSetting('enabel', ['enable', 'remoteURL'])).toBe('enable');
            expect(closestSetting('xyz', ['enable', 'remoteURL'])).toBeNull();
            expect(closestSetting('anything', [])).toBeNull();
            // Two edits in a four-letter name is a different word, not a misspelling.
            expect(closestSetting('host', ['port'])).toBeNull();
            expect(closestSetting('pot', ['port'])).toBe('port');
        });
    });

    describe('collapsing', () => {
        test('the branches of an anyOf become one message listing what each accepts', () => {
            expect(check(yaml('  hostIP: NOT_A_HOST'))).toEqual([
                {
                    path: 'Butler-SOS.hostIP',
                    line: 3,
                    column: 3,
                    message: 'is "NOT_A_HOST", but must be an IPv4 address or a host name.',
                },
            ]);
        });

        test('a oneOf that no branch matches becomes one message', () => {
            expect(check(yaml('  target: true')).map((p) => p.message)).toEqual([
                'is true, but must be a number or a whole number.',
            ]);
        });

        test('a oneOf that several branches match says so', () => {
            expect(check(yaml('  target: 5')).map((p) => p.message)).toEqual([
                'is 5, which matches more than one of the allowed forms. It must match exactly one.',
            ]);
        });

        test('an if/then failure is reported by what the then part requires, once', () => {
            expect(check(yaml('  feature:', '    enable: true'))).toEqual([
                {
                    path: 'Butler-SOS.feature.port',
                    line: 3,
                    column: 3,
                    message: 'is missing. Add it under Butler-SOS.feature.',
                },
            ]);
        });

        test('exact duplicates are reported once', () => {
            const text = yaml('  logLevel2: x');
            const validate = compile(schema);
            const data = load(text);
            validate(data);
            const once = formatAjvErrors(validate.errors, { data });
            const twice = formatAjvErrors([...validate.errors, ...validate.errors], { data });
            expect(twice).toEqual(once);
        });

        test('several problems with one setting become one message', () => {
            const problems = check(yaml('  label: A'));
            expect(problems).toHaveLength(1);
            expect(problems[0].message).toBe(
                'is "A", but must be at least 3 characters long, and must be text of the form ^[a-z]+$.'
            );
        });

        test('messages about one setting that start differently are joined as sentences', () => {
            const problems = check(yaml('  entries: [a, a]'));
            expect(problems).toHaveLength(1);
            expect(problems[0].message).toMatch(
                /^has 2 entries, but must have at least 3 entries\. Also, it must NOT have duplicate items/
            );
        });
    });

    describe('paths and positions', () => {
        test('a list item is written with its index and located in the file', () => {
            const problems = check(
                yaml('  servers:', '    - host: good.example.com', '    - host: "bad host!"')
            );
            expect(problems).toEqual([
                {
                    path: 'Butler-SOS.servers[1].host',
                    line: 5,
                    column: 7,
                    message:
                        'is "bad host!", but must be a host name, for example qlik.example.com.',
                },
            ]);
        });

        test('problems are sorted by line', () => {
            const problems = check(yaml('  mode: free', '  code: ab', '  interval: 0'));
            expect(problems.map((p) => p.line)).toEqual([3, 4, 5]);
        });

        test('pointerToSegments decodes escaped characters', () => {
            expect(pointerToSegments('/Butler-SOS/a~1b/c~0d')).toEqual([
                'Butler-SOS',
                'a/b',
                'c~d',
            ]);
            expect(pointerToSegments('')).toEqual([]);
        });

        test('toDottedPath writes list indexes in brackets', () => {
            const data = { 'Butler-SOS': { servers: [{ host: 'a' }] } };
            expect(toDottedPath(['Butler-SOS', 'servers', '0', 'host'], data)).toBe(
                'Butler-SOS.servers[0].host'
            );
            expect(toDottedPath(['Butler-SOS', 'servers', 0, 'host'])).toBe(
                'Butler-SOS.servers[0].host'
            );
            expect(toDottedPath([])).toBeNull();
        });

        test('the locator gives null for settings not in the file, and for text it cannot use', () => {
            const locate = createPositionLocator(yaml('  port: 1'));
            expect(locate(['Butler-SOS', 'port'])).toEqual({ line: 3, column: 3 });
            expect(locate(['Butler-SOS', 'nothere'])).toBeNull();
            expect(locate([])).toBeNull();
            expect(createPositionLocator(undefined)(['Butler-SOS'])).toBeNull();
        });

        test('settingProblem locates a setting outside the schema, or its section', () => {
            const locate = createPositionLocator(yaml('  heartbeat:', '    enable: true'));
            expect(
                settingProblem(['Butler-SOS', 'heartbeat', 'enable'], 'is odd.', locate)
            ).toEqual({
                path: 'Butler-SOS.heartbeat.enable',
                line: 4,
                column: 5,
                message: 'is odd.',
            });
            expect(
                settingProblem(['Butler-SOS', 'heartbeat', 'missing'], 'is missing.', locate)
            ).toMatchObject({ line: 3, column: 3 });
        });
    });

    describe('settings with no space after the colon', () => {
        // In braces or quotes YAML takes `password:abc` for one long name, and the report names
        // each setting it does not know.
        test.each([
            ['a colon', '{enable: true, "remoteURL:73519246": }'],
            ['an equals sign', '{enable: true, remoteURL=73519246}'],
        ])('are named without what follows %s, and with how to write them', (_label, section) => {
            const problems = check(yaml(`  heartbeat: ${section}`));
            expect(problems).toHaveLength(1);
            expect(problems[0]).toMatchObject({
                path: 'Butler-SOS.heartbeat.remoteURL',
                line: 3,
                message:
                    'is not written as a setting. Write its name, a colon, a space and then its value. "remoteURL" is required.',
            });
        });

        test('are named without what follows a space when the name is that of a credential', () => {
            const [problem] = check(
                yaml('  heartbeat: {enable: true, remoteURL: a, token 73519246}')
            );
            expect(problem.path).toBe('Butler-SOS.heartbeat.token');
            expect(problem.message).not.toContain('73519246');
        });

        test('get the setting they were meant to be when the name is misspelt too', () => {
            const [problem] = check(yaml('  heartbeat: {enable: true, "remoteUrll:73519246": }'));
            expect(problem.path).toBe('Butler-SOS.heartbeat.remoteUrll');
            expect(problem.message).toBe(
                'is not written as a setting. Write its name, a colon, a space and then its value. Did you mean the setting "remoteURL"? "remoteURL" is required.'
            );
        });

        test('are two problems when two of them have the same name', () => {
            const problems = check(
                yaml(
                    '  heartbeat:',
                    '    enable: true',
                    '    remoteURL: a',
                    '    "pin:73519246": 1',
                    '    "pin:11223344": 1'
                )
            );
            expect(problems.map(({ path, line }) => [path, line])).toEqual([
                ['Butler-SOS.heartbeat.pin', 6],
                ['Butler-SOS.heartbeat.pin', 7],
            ]);
        });

        test('are shown as ... when they have no name', () => {
            const [problem] = check(
                yaml('  heartbeat: {enable: true, remoteURL: a, ":73519246": 1}')
            );
            expect(problem.path).toBe('Butler-SOS.heartbeat....');
        });

        test("a setting whose name holds a space or is the administrator's own stays whole", () => {
            const [unknown] = check(
                yaml('  heartbeat: {enable: true, remoteURL: a, my setting: 1}')
            );
            expect(unknown.path).toBe('Butler-SOS.heartbeat.my setting');
            expect(unknown.message).toBe(
                'is not a known setting. Check the spelling, or remove it.'
            );

            // The names of server tags are chosen in the config, and may have a colon in them.
            const [tag] = check(
                yaml('  serversToMonitor: {servers: [{headers: {"site:main": 5}}]}')
            );
            expect(tag.path).toBe('Butler-SOS.serversToMonitor.servers[0].headers.site:main');
        });
    });

    describe('YAML syntax errors', () => {
        test('are one problem with the line, the column and what the parser expected', () => {
            let parseError;
            try {
                load('Butler-SOS:\n  logLevel: info\n fileLogging: true\n');
            } catch (err) {
                parseError = err;
            }
            const problem = yamlSyntaxProblem(
                parseError,
                'Butler-SOS:\n  logLevel: info\n fileLogging: true\n'
            );
            expect(problem).toEqual({
                path: null,
                line: 3,
                column: 2,
                message: 'The file is not valid YAML: bad indentation of a mapping entry.',
                snippet: [
                    '1 | Butler-SOS:',
                    '2 |   logLevel: ...',
                    '3 |  fileLogging: ...',
                    '  |  ^',
                    '(Values are left out, because the file may hold passwords.)',
                ].join('\n'),
            });
        });

        test('leave every value, and commented-out lines, out of the excerpt', () => {
            // The excerpt goes to the log. A syntax error next to a password must not print it.
            const excerptFor = (lines) => {
                const text = [...lines, ''].join('\n');
                try {
                    load(text);
                } catch (err) {
                    return yamlSyntaxProblem(err, text);
                }
                throw new Error('expected a YAML syntax error');
            };

            const nearPassword = excerptFor([
                'Butler-SOS:',
                '  # password: old-secret',
                '  password: hunter2secret',
                ' oops: true',
            ]);
            expect(nearPassword.line).toBe(4);
            expect(nearPassword.snippet).not.toMatch(/hunter2secret|old-secret/);
            expect(nearPassword.snippet).toContain('2 |   # ...');
            expect(nearPassword.snippet).toContain('3 |   password: ...');

            const nearList = excerptFor([
                'Butler-SOS:',
                '  servers:',
                '    - host: qlik.example.com',
                ' oops: true',
            ]);
            expect(nearList.snippet).not.toContain('qlik.example.com');
            expect(nearList.snippet).toContain('2 |   servers:');
            expect(nearList.snippet).toContain('3 |     - host: ...');

            const nearName = excerptFor([
                'Butler-SOS:',
                '  "password:hunter2secret": 1',
                '  "quoted-name": 1',
                ' oops: true',
            ]);
            expect(nearName.snippet).not.toContain('hunter2secret');
            expect(nearName.snippet).toContain('2 |   ...');
            expect(nearName.snippet).toContain('3 |   "quoted-name": ...');

            // The end of a text in quotes that goes on from the line before.
            const nearQuote = excerptFor([
                'Butler-SOS:',
                '  password: "abc',
                '    hunter2secret": 1',
                ' oops: true',
            ]);
            expect(nearQuote.snippet).not.toContain('hunter2secret');
        });

        /**
         * The problem for a config whose password is written as given.
         *
         * @param {string} value - What follows `password: ` in the file.
         * @returns {object} The problem.
         */
        const problemWithPassword = (value) => {
            const text = `Butler-SOS:\n  password: ${value}\n  port: 1\n`;
            try {
                load(text);
            } catch (err) {
                return yamlSyntaxProblem(err, text);
            }
            throw new Error('expected a YAML syntax error');
        };

        // js-yaml quotes the value in its reason for each of these.
        test.each([
            ['!hunter2secret', '!', 'unknown scalar tag'],
            ['!!hunter2secret', '!', 'unknown scalar tag'],
            ['!<hunter2secret>', '!', 'unknown scalar tag'],
            ['!hunter2secret [a]', '!', 'unknown sequence tag'],
            ['!hunter2secret {a: b}', '!', 'unknown mapping tag'],
            ['!hunter2secret!abc', '!', 'undeclared tag handle'],
            ['!hunter2secret^abc', '!', 'tag name cannot contain such characters'],
            ['*hunter2secret', '*', 'unidentified alias'],
        ])(
            'for the value %s leave the value out, and say to use quotes',
            (value, start, reason) => {
                const problem = problemWithPassword(value);
                expect(problem.message).toBe(
                    `The file is not valid YAML: ${reason}. The value starts with "${start}", which has a meaning of its own in YAML. If it is meant as text, such as a password, put it in single quotes.`
                );
                // The start of the value, although js-yaml gives the end of some of them.
                expect(problem).toMatchObject({ line: 2, column: 13 });
                expect(problem.snippet).not.toContain('hunter2secret');
            }
        );

        test.each(['@', '%', '`', '|', '>'])(
            'for a value that starts with %s, say to use quotes',
            (start) => {
                const problem = problemWithPassword(`${start}hunter2secret`);
                expect(problem.message).toContain(` The value starts with "${start}", which has `);
                expect(problem.message).not.toContain('hunter2secret');
            }
        );

        test('say nothing about quotes for a value that is text', () => {
            expect(problemWithPassword('hunter2secret: !abc').message).not.toContain('quotes');
            expect(problemWithPassword('a, !b: hunter2secret').message).not.toContain('quotes');
            expect(problemWithPassword("'a'hunter2secret").message).not.toContain('quotes');
            // The end of a list, not the start of a value.
            expect(problemWithPassword('[a,\n    b\n  ]hunter2secret').message).not.toContain(
                'quotes'
            );
        });

        test('find the value among entries in braces, and after a list dash', () => {
            const text = 'auth: {user: foo, password: *hunter2secret}\n';
            const list = 'pins:\n  - !hunter2secret\n';
            for (const [content, line, column] of [
                [text, 1, 29],
                [list, 2, 5],
                ['pins: [a, *hunter2secret]\n', 1, 11],
            ]) {
                let parseError;
                try {
                    load(content);
                } catch (err) {
                    parseError = err;
                }
                expect(yamlSyntaxProblem(parseError, content)).toMatchObject({ line, column });
            }
        });

        test('take an error without a position, or without the text', () => {
            expect(yamlSyntaxProblem(new Error('Unresolved alias: hunter2secret'))).toEqual({
                path: null,
                line: null,
                column: null,
                message: 'The file is not valid YAML: Unresolved alias.',
            });
            const err = {
                reason: 'unidentified alias "hunter2secret"',
                mark: { line: 0, column: 3 },
            };
            expect(yamlSyntaxProblem(err)).toEqual({
                path: null,
                line: 1,
                column: 4,
                message: 'The file is not valid YAML: unidentified alias.',
            });
        });

        // What js-yaml and the `yaml` package can say, with `hunter2` where they quote the file.
        test.each([
            [
                'cannot resolve a node with !<!hunter2> explicit tag',
                'cannot resolve a node with ... explicit tag',
            ],
            [
                'there is a previously declared suffix for "!hunter2!" tag handle',
                'there is a previously declared suffix for ... tag handle',
            ],
            ['unidentified alias "a"hunter2"b"', 'unidentified alias'],
            ['Could not resolve tag: !hunter2', 'Could not resolve tag'],
            [
                'Unresolved alias (the anchor must be set before the alias): hunter2',
                'Unresolved alias (the anchor must be set before the alias)',
            ],
            [
                'Block scalar header includes extra characters: |hunter2',
                'Block scalar header includes extra characters',
            ],
            ['Invalid escape sequence \\hunter2', 'Invalid escape sequence'],
            ['The !hunter2! tag has no suffix', 'The ... tag has no suffix'],
            ['Unknown directive %hunter2', 'Unknown directive'],
            [
                'Unexpected scalar token in YAML stream: "hunter2"',
                'Unexpected scalar token in YAML stream',
            ],
            // Nothing is quoted in these.
            ['bad indentation of a mapping entry', 'bad indentation of a mapping entry'],
            ['Missing , or : between flow map items', 'Missing , or : between flow map items'],
            ['duplication of %YAML directive', 'duplication of %YAML directive'],
            ["expected ':' after a mapping key", "expected ':' after a mapping key"],
        ])('the reason %s has no text from the file', (reason, expected) => {
            expect(reasonWithoutValues(reason)).toBe(expected);
        });
    });

    describe('values YAML reads as something else', () => {
        test.each([
            ['  password: !hunter2secret', 13, 13, '!'],
            ['  password: {{hunter2secret}}', 14, 13, '{'],
        ])('%s is described with what it starts with', (text, from, column, start) => {
            expect(misreadValue(text, 1, from)).toEqual({
                column,
                message: `The value is not read as it is written. It starts with "${start}", which has a meaning of its own in YAML. If it is meant as text, such as a password, put it in single quotes.`,
            });
        });

        test('a position where no such value starts is kept', () => {
            expect(misreadValue('a: b', 1, 4)).toEqual({
                column: 4,
                message: 'The value is not read as it is written. Put it in single quotes.',
            });
            expect(misreadValue('a: b', 9, 1).column).toBe(1);
        });
    });

    describe('secrets', () => {
        // The report goes to the console and from there into service and container logs. A typo in
        // a credential must not put the credential there.
        test.each([
            ['a setting whose name looks like a credential', '  apiToken: 73519246', 'apiToken'],
            ["a setting the schema marks with format: 'password'", '  certPin: 1234', 'certPin'],
            ['a setting the schema marks writeOnly', '  signingValue: 42', 'signingValue'],
        ])('the value of %s is not shown', (_label, line, name) => {
            const [problem] = check(yaml(line));
            expect(problem.path).toBe(`Butler-SOS.${name}`);
            expect(problem.message).toMatch(/^is a secret value \(not shown\), but must be text/);
            expect(problem.message).not.toMatch(/\d{2,}/);
        });

        test('a value inside a section whose name looks like a credential is not shown', () => {
            const [problem] = check(yaml('  secretStore:', '    value: leaked'));
            expect(problem.message).toBe(
                'is a secret value (not shown), but must be one of: "a", "b".'
            );
        });

        test('the value of a server header is not shown, whatever the header is called', () => {
            const [problem] = check(
                yaml(
                    '  serversToMonitor:',
                    '    servers:',
                    '      - headers:',
                    '          Cookie: 12345'
                )
            );
            expect(problem.path).toBe('Butler-SOS.serversToMonitor.servers[0].headers.Cookie');
            expect(problem.message).toBe('is a secret value (not shown), but must be text.');
        });

        // A value written where a section or list of credentials belongs is likely to be one.
        test.each([
            [
                "a server's headers",
                ['  serversToMonitor:', '    servers:', '      - headers: Bearer 73519246'],
                'Butler-SOS.serversToMonitor.servers[0].headers',
            ],
            ['a section with a credential in it', ['  database: 73519246'], 'Butler-SOS.database'],
            [
                'a section of credentials',
                ['  database:', '    auth: admin:73519246'],
                'Butler-SOS.database.auth',
            ],
            ['a list of credentials', ['  pins: 73519246'], 'Butler-SOS.pins'],
            [
                'a section a conditional defines without what is in it',
                ['  store:', '    version: 2', '    connection: token 73519246'],
                'Butler-SOS.store.connection',
            ],
        ])('a value given in place of %s is not shown', (_label, lines, setting) => {
            const [problem] = check(yaml(...lines));
            expect(problem.path).toBe(setting);
            expect(problem.message).toMatch(/^is a secret value \(not shown\), but must be /);
            expect(problem.message).not.toContain('73519246');
        });

        test('a section used under two settings is checked under each', () => {
            // A contributed schema may reuse one section. Headers are credentials only under a
            // server, so the copy under the other setting must not hide the one under a server.
            const server = { type: 'object', properties: { headers: { type: 'object' } } };
            const reused = {
                type: 'object',
                properties: {
                    'Butler-SOS': {
                        type: 'object',
                        properties: {
                            mirror: { type: 'object', properties: { entry: server } },
                            serversToMonitor: {
                                type: 'object',
                                properties: { servers: { type: 'array', items: server } },
                            },
                        },
                    },
                },
            };

            const [problem] = check('Butler-SOS: Bearer 73519246\n', reused);
            expect(problem.path).toBe('Butler-SOS');
            expect(problem.message).toMatch(/^is a secret value \(not shown\), but must be /);
        });

        test('a setting named with digits is found where a conditional defines it', () => {
            const byYear = {
                type: 'object',
                properties: {
                    'Butler-SOS': {
                        type: 'object',
                        properties: {
                            archive: {
                                type: 'object',
                                properties: {
                                    version: { type: 'number' },
                                    2024: {
                                        type: 'object',
                                        properties: { token: { type: 'string' } },
                                    },
                                },
                                allOf: [
                                    {
                                        if: { properties: { version: { const: 2 } } },
                                        then: {
                                            properties: { 2024: { type: 'object' } },
                                            required: ['2024'],
                                        },
                                    },
                                ],
                            },
                        },
                    },
                },
            };

            const [problem] = check(
                yaml('  archive:', '    version: 2', "    '2024': token 73519246"),
                byYear
            );
            expect(problem.path).toBe('Butler-SOS.archive.2024');
            expect(problem.message).toMatch(/^is a secret value \(not shown\), but must be /);
            expect(problem.message).not.toContain('73519246');
        });

        // An address that is not valid cannot be taken apart, so where its password is cannot be
        // told, and the whole of it is left out.
        test.each([
            'http://admin:hunter2secret@monitor .local/x',
            'admin:hunter2secret@monitor.local/some path',
            'monitor.local/ping?token=hunter2secret',
            'monitor .local#hunter2secret',
            'http://admin:a@b/hunter2secret@monitor .local',
            'http://admin:a#hunter2secret@monitor .local',
            'monitor.local/hunter2secret',
        ])('the URL %s is not shown', (address) => {
            const [problem] = check(yaml(`  url: "${address}"`));
            expect(problem.message).toBe(
                'is a value that may have a password in it (not shown), but must be a full URL, for example https://example.com/path.'
            );
        });

        test.each(['http://influx.local', 'admin:hunter2secret@influx.local:8086', 'influx:8086'])(
            'the address %s in place of a host name is not shown, and the message says what to leave out',
            (address) => {
                const [name] = check(yaml(`  host: "${address}"`));
                expect(name.message).toBe(
                    'is a value that may have a password in it (not shown), but must be a host name, for example qlik.example.com. Leave out http://, the port and the path.'
                );
                const [ip] = check(yaml(`  address: "${address}"`));
                expect(ip.message).toBe(
                    'is a value that may have a password in it (not shown), but must be an IPv4 address, for example 192.0.2.10. Leave out http://, the port and the path.'
                );
                const [either] = check(yaml(`  hostIP: "${address}"`));
                expect(either.message).toBe(
                    'is a value that may have a password in it (not shown), but must be an IPv4 address or a host name.'
                );
            }
        );

        test('a host name that is not valid is still shown', () => {
            const [problem] = check(yaml('  host: my server'));
            expect(problem.message).toBe(
                'is "my server", but must be a host name, for example qlik.example.com.'
            );
        });

        test.each([
            'http://admin:hunter2secret@monitor.local',
            'http://monitor.local/hunter2secret',
            'admin:hunter2secret@monitor',
            'ping?token=hunter2secret',
            'ping&access-token=hunter2secret',
        ])('the address %s in a setting for something else is not shown', (address) => {
            const [problem] = check(yaml(`  code: "${address}"`));
            expect(problem.message).toBe(
                'is a value that may have a password in it (not shown), but must be text of the form ^[A-Z]{3}$.'
            );
        });

        test('a setting whose error comes without its schema is still taken for a credential', () => {
            const error = { keyword: 'type', instancePath: '/a/token', params: { type: 'number' } };
            const [problem] = formatAjvErrors([
                { ...error, schemaPath: '#/type', data: 'hunter2secret' },
            ]);
            expect(problem.message).toBe('is a secret value (not shown), but must be a number.');
        });

        test('an ordinary setting still shows its value', () => {
            expect(check(yaml('  code: ab'))[0].message).toContain('"ab"');
        });

        test('a value in place of a section without credentials is still shown', () => {
            expect(check(yaml('  heartbeat: on-the-hour'))[0].message).toContain('"on-the-hour"');
        });
    });

    describe('settings contributed through the extension seam', () => {
        test('get the same messages, suggestions and lines as core settings', () => {
            // A build can add settings under Butler-SOS. The formatter knows nothing about them in
            // advance: everything it says comes from the schema the file was checked against.
            const extended = applyConfigSchema(schema, {
                configSchema: {
                    exampleSetting: {
                        type: 'object',
                        properties: {
                            enable: { type: 'boolean' },
                            threshold: { type: 'number', minimum: 0 },
                        },
                        additionalProperties: false,
                    },
                },
            });

            const problems = check(
                yaml('  exampleSetting:', '    enable: true', '    threshhold: 5'),
                extended
            );
            expect(problems).toEqual([
                {
                    path: 'Butler-SOS.exampleSetting.threshhold',
                    line: 5,
                    column: 5,
                    message: 'is not a known setting. Did you mean "threshold"?',
                },
            ]);

            expect(
                check(yaml('  exampleSetting:', '    threshold: -1'), extended).map((p) => [
                    p.path,
                    p.message,
                ])
            ).toEqual([['Butler-SOS.exampleSetting.threshold', 'is -1, but must be at least 0.']]);
        });
    });

    describe('renderConfigReport', () => {
        test('gives a heading with the count, each problem, and one closing line', () => {
            const report = renderConfigReport('/opt/butler-sos/config/production.yaml', [
                { path: null, line: null, column: null, message: 'The file is odd.' },
                {
                    path: 'Butler-SOS.heartbeat.remoteUrll',
                    line: 17,
                    column: 9,
                    message: 'is not a known setting. Did you mean "remoteURL"?',
                },
                {
                    path: 'Butler-SOS.influxdbConfig.port',
                    line: 142,
                    column: 9,
                    message: 'is "8086a", but must be a number.',
                },
            ]);

            expect(report).toBe(
                [
                    'Config file /opt/butler-sos/config/production.yaml has 3 problems:',
                    '',
                    '                   The file is odd.',
                    '',
                    '  line 17, col 9   Butler-SOS.heartbeat.remoteUrll',
                    '                   is not a known setting. Did you mean "remoteURL"?',
                    '',
                    '  line 142, col 9  Butler-SOS.influxdbConfig.port',
                    '                   is "8086a", but must be a number.',
                    '',
                    'Fix these and start Butler SOS again. Run with --help for the command-line options.',
                ].join('\n')
            );
        });

        test('uses the singular for one problem, and includes a snippet', () => {
            const report = renderConfigReport(null, [
                {
                    path: null,
                    line: 3,
                    column: 2,
                    message: 'The file is not valid YAML: bad indentation of a mapping entry.',
                    snippet: ' 3 |  fileLogging: true\n------^\n',
                },
            ]);

            expect(report).toBe(
                [
                    'The config has 1 problem:',
                    '',
                    '  line 3, col 2  The file is not valid YAML: bad indentation of a mapping entry.',
                    '                  3 |  fileLogging: true',
                    '                 ------^',
                    '',
                    'Fix this and start Butler SOS again. Run with --help for the command-line options.',
                ].join('\n')
            );
            expect(report).not.toMatch(/\n\s+at /);
        });
    });
});

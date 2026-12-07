import { describe, test, expect, jest } from '@jest/globals';
import { Command, Option } from 'commander';
import { default as Ajv } from 'ajv';

import {
    AFTER_START_CONTEXT_KEYS,
    START_CONTEXT_KEYS,
    applyConfigSchema,
    applyOptions,
    createAfterStartContext,
    createStartContext,
    hasAfterStart,
    hasBeforeStop,
    isExpectedFailure,
    readOnlyConfig,
    runAfterStart,
    runBeforeStart,
    runBeforeStop,
} from '../apply.js';

/**
 * A schema shaped like core's: settings under `Butler-SOS`, which accepts keys it does not know.
 *
 * A fixture rather than the real schema: `config-schemas/index.js` reaches `globals.js` through
 * `host-utils.js`, and importing it first, as a test would, runs that cycle in an order the
 * application never does.
 */
const coreConfigFileSchema = Object.freeze({
    type: 'object',
    properties: {
        'Butler-SOS': {
            type: 'object',
            properties: {
                logLevel: { type: 'string' },
                influxdbConfig: { type: 'object' },
            },
            required: ['logLevel'],
            additionalProperties: true,
        },
    },
    required: ['Butler-SOS'],
    additionalProperties: false,
});

/** Every way a build can describe nothing. Each must behave as if the seam were not there. */
const NOTHING = [
    ['the committed shape', { seamVersion: 2, options: [], configSchema: {}, hooks: {} }],
    ['an empty object', {}],
    ['undefined', undefined],
    ['null', null],
];

/**
 * A root command shaped like Butler SOS's, with one core option.
 *
 * @returns {Command} The command.
 */
const program = () =>
    new Command().name('butler-sos').option('-c, --configfile <file>', 'path to config file');

/**
 * A minimal stand-in for node-config's object.
 *
 * @param {object} tree - The config values.
 * @returns {{get: (path: string) => unknown, has: (path: string) => boolean}} get/has over dotted paths.
 */
const fakeConfig = (tree) => {
    const at = (path) => path.split('.').reduce((node, key) => node?.[key], tree);

    return {
        get: (path) => {
            const value = at(path);
            if (value === undefined)
                throw new Error(`Configuration property "${path}" is not defined`);
            return value;
        },
        has: (path) => at(path) !== undefined,
    };
};

describe('applyOptions', () => {
    test.each(NOTHING)('adds nothing for %s', (_name, description) => {
        const root = program();
        const before = root.options.map((o) => o.long);

        applyOptions(root, description);

        expect(root.options.map((o) => o.long)).toEqual(before);
    });

    test('adds a contributed option to the root command, where parse sees it', () => {
        const root = program().exitOverride();

        applyOptions(root, { options: [{ option: new Option('--extra-file <path>', 'extra') }] });
        root.parse(['node', 'butler-sos', '-c', 'x.yaml', '--extra-file', '/tmp/e'], {
            from: 'node',
        });

        expect(root.opts()).toEqual({ configfile: 'x.yaml', extraFile: '/tmp/e' });
        expect(root.helpInformation()).toContain('--extra-file <path>');
    });

    test('refuses a hook that is not a function', () => {
        expect(() => applyOptions(program(), { hooks: { beforeStart: 'later' } })).toThrow(
            "Extension hook 'beforeStart' must be a function, but the description carries a string."
        );
    });

    test('accepts a hook that is explicitly undefined', () => {
        expect(() => applyOptions(program(), { hooks: { beforeStart: undefined } })).not.toThrow();
    });

    test('refuses a contribution that carries no Commander option', () => {
        expect(() => applyOptions(program(), { options: [{ option: '--extra' }] })).toThrow(
            'must each carry a Commander Option'
        );
    });

    test('refuses an option that clashes with one core declares', () => {
        expect(() =>
            applyOptions(program(), {
                options: [{ option: new Option('-c, --configfile <file>', 'again') }],
            })
        ).toThrow();
    });
});

describe('applyConfigSchema', () => {
    test.each(NOTHING)('returns the core schema itself for %s', (_name, description) => {
        expect(applyConfigSchema(coreConfigFileSchema, description)).toBe(coreConfigFileSchema);
    });

    test('adds contributed settings under Butler-SOS, and leaves the core schema alone', () => {
        const fragment = {
            type: 'object',
            properties: { enable: { type: 'boolean', default: false } },
            additionalProperties: false,
        };
        const before = structuredClone(coreConfigFileSchema);

        const merged = applyConfigSchema(coreConfigFileSchema, {
            configSchema: { extra: fragment },
        });

        expect(merged.properties['Butler-SOS'].properties.extra).toEqual(fragment);
        expect(merged.properties['Butler-SOS'].properties.extra).not.toBe(fragment);
        expect(coreConfigFileSchema).toEqual(before);
        expect(Object.keys(merged.properties['Butler-SOS'].properties)).toEqual([
            ...Object.keys(coreConfigFileSchema.properties['Butler-SOS'].properties),
            'extra',
        ]);
    });

    test('refuses a setting core already defines', () => {
        expect(() =>
            applyConfigSchema(coreConfigFileSchema, {
                configSchema: { logLevel: { type: 'string' } },
            })
        ).toThrow(
            "Extension config setting 'Butler-SOS.logLevel' is already defined by Butler SOS."
        );
    });

    test('gives a schema that strict AJV compiles and that checks the contributed setting', () => {
        const merged = applyConfigSchema(
            {
                type: 'object',
                properties: {
                    'Butler-SOS': {
                        type: 'object',
                        properties: { logLevel: { type: 'string' } },
                        additionalProperties: true,
                    },
                },
            },
            {
                configSchema: {
                    extra: {
                        type: 'object',
                        properties: { enable: { type: 'boolean' } },
                        additionalProperties: false,
                    },
                },
            }
        );
        const validate = new Ajv({ strict: true, allErrors: true }).compile(merged);

        expect(validate({ 'Butler-SOS': { extra: { enable: true } } })).toBe(true);
        expect(validate({ 'Butler-SOS': { extra: { enable: 'yes' } } })).toBe(false);
        expect(validate({ 'Butler-SOS': { extra: { other: 1 } } })).toBe(false);
    });
});

describe('the start context', () => {
    const settings = {
        config: fakeConfig({
            'Butler-SOS': { influxdbConfig: { enable: true, host: 'influx.local' } },
        }),
        certPath: '/certs/client.pem',
        keyPath: '/certs/client_key.pem',
        caPath: '/certs/root.pem',
        logger: { info: jest.fn() },
        options: { configfile: 'production.yaml' },
        appVersion: '15.1.3',
        isSea: false,
        mqttClient: 'not part of the context',
    };

    test('has exactly the keys the contract lists, in order', () => {
        expect(Object.keys(createStartContext(settings))).toEqual([...START_CONTEXT_KEYS]);
        expect(Object.isFrozen(START_CONTEXT_KEYS)).toBe(true);
    });

    test('carries what core resolved', () => {
        const context = createStartContext(settings);

        expect(context.certificates).toEqual({
            clientCert: '/certs/client.pem',
            clientCertKey: '/certs/client_key.pem',
            clientCertCA: '/certs/root.pem',
        });
        expect(context.logger).toBe(settings.logger);
        expect(context.options).toEqual({ configfile: 'production.yaml' });
        expect(context.appVersion).toBe('15.1.3');
        expect(context.isSea).toBe(false);
        expect(context.configValid).toBe(true);
        expect(context.configErrors).toEqual([]);
    });

    test("carries core's config check when core hands it over", () => {
        const checkConfig = jest.fn();

        expect(createStartContext(settings, { checkConfig }).checkConfig).toBe(checkConfig);
    });

    test('leaves the config check undefined, and keeps its key, when there is none', () => {
        // Optional, so that an extension built for this seam version tests for it before calling.
        for (const services of [undefined, {}, { checkConfig: 'not a function' }]) {
            const context = createStartContext(settings, services);

            expect(Object.keys(context)).toContain('checkConfig');
            expect(context.checkConfig).toBeUndefined();
        }
    });

    test('says when the config is not valid, and carries its problems', () => {
        // Under --on-invalid-config wait the hook runs on a config it must not trust. It is told so,
        // and given the problems as the startup report prints them, without the file excerpt.
        const problem = {
            path: 'Butler-SOS.influxdbConfig.port',
            line: 12,
            column: 9,
            message: 'is "8086", but must be a number.',
            snippet: '   12 | port: ...',
        };
        const context = createStartContext({
            ...settings,
            certPath: undefined,
            keyPath: undefined,
            caPath: undefined,
            configValid: false,
            configErrors: [problem],
        });

        expect(context.configValid).toBe(false);
        expect(context.configErrors).toEqual([
            {
                path: 'Butler-SOS.influxdbConfig.port',
                line: 12,
                column: 9,
                message: 'is "8086", but must be a number.',
            },
        ]);
        expect(Object.isFrozen(context.configErrors)).toBe(true);
        expect(Object.isFrozen(context.configErrors[0])).toBe(true);
        expect(context.certificates.clientCert).toBeUndefined();
    });

    test('lets an extension read any of core config', () => {
        const { config } = createStartContext(settings);

        expect(config.get('Butler-SOS.influxdbConfig.host')).toBe('influx.local');
        expect(config.has('Butler-SOS.influxdbConfig.enable')).toBe(true);
        expect(config.has('Butler-SOS.mqttConfig')).toBe(false);
        expect(() => config.get('Butler-SOS.mqttConfig')).toThrow('is not defined');
    });

    test('cannot be used to change what core then connects to', () => {
        const context = createStartContext(settings);

        context.config.get('Butler-SOS.influxdbConfig').host = 'elsewhere';

        expect(settings.config.get('Butler-SOS.influxdbConfig.host')).toBe('influx.local');
        expect(Object.isFrozen(context)).toBe(true);
        expect(Object.isFrozen(context.config)).toBe(true);
        expect(Object.isFrozen(context.certificates)).toBe(true);
        expect(Object.isFrozen(context.options)).toBe(true);
    });

    test('works over the real config package', async () => {
        const view = readOnlyConfig({ get: () => ({ a: [1, 2] }), has: () => true });

        expect(view.get('x')).toEqual({ a: [1, 2] });
    });
});

describe('runBeforeStart', () => {
    test.each(NOTHING)('resolves at once for %s', async (_name, description) => {
        await expect(runBeforeStart(description, {})).resolves.toBeUndefined();
    });

    test('awaits the hook with the context', async () => {
        const order = [];
        const context = { marker: true };
        const beforeStart = jest.fn(async (received) => {
            await new Promise((resolve) => setTimeout(resolve, 1));
            order.push(received);
        });

        await runBeforeStart({ hooks: { beforeStart } }, context);

        expect(order).toEqual([context]);
        expect(beforeStart).toHaveBeenCalledTimes(1);
    });

    test('passes a throw on, so startup stops', async () => {
        const refusal = Object.assign(new Error('not today'), { expected: true });

        await expect(
            runBeforeStart({ hooks: { beforeStart: () => Promise.reject(refusal) } }, {})
        ).rejects.toBe(refusal);
    });
});

describe('the after-start context', () => {
    const start = Object.freeze({
        config: readOnlyConfig({ get: () => 1, has: () => true }),
        certificates: Object.freeze({ clientCert: 'c', clientCertKey: 'k', clientCertCA: 'ca' }),
        logger: { info: jest.fn() },
        options: Object.freeze({}),
        appVersion: '15.3.0',
        isSea: true,
        configValid: true,
        configErrors: Object.freeze([]),
        checkConfig: undefined,
    });

    test('has the start context keys, then the writers, as the contract lists them', () => {
        const writers = { influxdb: { writePoints: jest.fn() }, mqtt: { publish: jest.fn() } };
        const context = createAfterStartContext(start, writers);

        expect(Object.keys(context)).toEqual([...AFTER_START_CONTEXT_KEYS]);
        expect(AFTER_START_CONTEXT_KEYS.slice(0, START_CONTEXT_KEYS.length)).toEqual([
            ...START_CONTEXT_KEYS,
        ]);
        expect(context.influxdb).toBe(writers.influxdb);
        expect(context.mqtt).toBe(writers.mqtt);
        expect(context.config).toBe(start.config);
        expect(Object.isFrozen(context)).toBe(true);
        expect(Object.isFrozen(AFTER_START_CONTEXT_KEYS)).toBe(true);
    });

    test('carries the config check from the start context', () => {
        const checkConfig = jest.fn();
        const context = createAfterStartContext(Object.freeze({ ...start, checkConfig }), {});

        expect(context.checkConfig).toBe(checkConfig);
    });

    test('leaves a writer undefined when its output is off, and keeps its key', () => {
        const context = createAfterStartContext(start, { influxdb: undefined });

        expect(Object.keys(context)).toEqual([...AFTER_START_CONTEXT_KEYS]);
        expect(context.influxdb).toBeUndefined();
        expect(context.mqtt).toBeUndefined();
    });

    test('has no reload at startup', () => {
        expect(createAfterStartContext(start, {}).reload).toBeUndefined();
    });

    test('names the settings that changed after a config reload, as a frozen copy', () => {
        const changedSettings = ['Butler-SOS.logLevel'];
        const context = createAfterStartContext(start, {}, { changedSettings });
        changedSettings.push('Butler-SOS.later');

        expect(context.reload).toEqual({ changedSettings: ['Butler-SOS.logLevel'] });
        expect(Object.isFrozen(context.reload)).toBe(true);
        expect(Object.isFrozen(context.reload.changedSettings)).toBe(true);
    });
});

describe('hasAfterStart', () => {
    test.each(NOTHING)('is false for %s', (_name, description) => {
        expect(hasAfterStart(description)).toBe(false);
    });

    test('is false for a description with only a beforeStart hook', () => {
        expect(hasAfterStart({ hooks: { beforeStart: () => {} } })).toBe(false);
    });

    test('is true for a description with an afterStart hook', () => {
        expect(hasAfterStart({ hooks: { afterStart: () => {} } })).toBe(true);
    });
});

describe('runAfterStart', () => {
    test.each(NOTHING)(
        'resolves at once for %s, and reports nothing',
        async (_name, description) => {
            const report = jest.fn();

            await expect(runAfterStart(description, {}, report)).resolves.toBeUndefined();
            expect(report).not.toHaveBeenCalled();
        }
    );

    test('awaits the hook with the context', async () => {
        const order = [];
        const context = { marker: true };
        const afterStart = jest.fn(async (received) => {
            await new Promise((resolve) => setTimeout(resolve, 1));
            order.push(received);
        });

        await runAfterStart({ hooks: { afterStart } }, context, jest.fn());

        expect(order).toEqual([context]);
        expect(afterStart).toHaveBeenCalledTimes(1);
    });

    test.each([
        [
            'throws',
            () => {
                throw new Error('broke');
            },
        ],
        ['rejects', () => Promise.reject(new Error('broke'))],
    ])(
        'reports a hook that %s once, and resolves, so Butler SOS keeps running',
        async (_name, afterStart) => {
            const report = jest.fn();

            await expect(
                runAfterStart({ hooks: { afterStart } }, {}, report)
            ).resolves.toBeUndefined();
            expect(report).toHaveBeenCalledTimes(1);
            expect(report.mock.calls[0][0].message).toBe('broke');
        }
    );
});

describe('hasBeforeStop', () => {
    test.each(NOTHING)('is false for %s', (_name, description) => {
        expect(hasBeforeStop(description)).toBe(false);
    });

    test('is false for a description with only an afterStart hook', () => {
        expect(hasBeforeStop({ hooks: { afterStart: () => {} } })).toBe(false);
    });

    test('is true for a description with a beforeStop hook', () => {
        expect(hasBeforeStop({ hooks: { beforeStop: () => {} } })).toBe(true);
    });
});

describe('runBeforeStop', () => {
    const run = { signal: new AbortController().signal, reason: 'stop' };

    test.each(NOTHING)('resolves at once for %s', async (_name, description) => {
        await expect(runBeforeStop(description, run)).resolves.toBeUndefined();
    });

    test('awaits the hook', async () => {
        const order = [];
        const beforeStop = jest.fn(async () => {
            await new Promise((resolve) => setTimeout(resolve, 1));
            order.push('stopped');
        });

        await runBeforeStop({ hooks: { beforeStop } }, run);

        expect(order).toEqual(['stopped']);
        expect(beforeStop).toHaveBeenCalledTimes(1);
    });

    test("tells the hook its step's signal and why it runs, and nothing else", async () => {
        const beforeStop = jest.fn();
        const controller = new AbortController();

        await runBeforeStop(
            { hooks: { beforeStop } },
            { signal: controller.signal, reason: 'reload', extra: 'not for the hook' }
        );

        const [given] = beforeStop.mock.calls[0];
        expect(given).toEqual({ signal: controller.signal, reason: 'reload' });
        expect(Object.isFrozen(given)).toBe(true);
    });

    test('passes on what the hook throws, so that the stop exits with 1', async () => {
        const beforeStop = () => Promise.reject(new Error('broke'));

        await expect(runBeforeStop({ hooks: { beforeStop } }, run)).rejects.toThrow('broke');
    });
});

describe('isExpectedFailure', () => {
    test.each([
        [Object.assign(new Error('x'), { expected: true }), true],
        [new Error('x'), false],
        [Object.assign(new Error('x'), { expected: 'yes' }), false],
        [undefined, false],
        ['a string', false],
    ])('%p is expected: %p', (err, expected) => {
        expect(isExpectedFailure(err)).toBe(expected);
    });
});

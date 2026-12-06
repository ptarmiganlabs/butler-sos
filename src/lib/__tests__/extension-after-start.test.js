import { describe, test, expect, jest, beforeEach } from '@jest/globals';

// What a variant build's `afterStart` step is given, at startup and after a config reload. It is
// started from `startServices`, which runs it with the reload it was started for.

const mockAfterStart = jest.fn();
const mockExtensions = {
    seamVersion: 3,
    options: [],
    configSchema: {},
    hooks: { afterStart: mockAfterStart },
};
jest.unstable_mockModule('#extensions', () => ({ extensions: mockExtensions }));

const mockWriters = { influxdb: { writePoints: jest.fn() }, mqtt: undefined };
jest.unstable_mockModule('../extension-writers.js', () => ({
    createExtensionWriters: jest.fn(() => mockWriters),
}));
jest.unstable_mockModule('../../globals.js', () => ({ default: { logger: undefined } }));

const { runExtensionAfterStart } = await import('../extension-after-start.js');
const { checkConfigText } = await import('../config-file-verify.js');

/**
 * The globals singleton as `startServices` hands it over: config loaded and services started.
 *
 * @returns {object} The globals.
 */
function startedGlobals() {
    return {
        config: { get: () => 'info', has: () => true },
        certPath: '/certs/client.pem',
        keyPath: '/certs/client_key.pem',
        caPath: '/certs/root.pem',
        logger: { error: jest.fn() },
        options: {},
        appVersion: '15.6.1',
        isSea: false,
        configValid: true,
        configErrors: [],
        getErrorMessage: (err) => err.message,
    };
}

describe('runExtensionAfterStart', () => {
    beforeEach(() => {
        mockAfterStart.mockReset();
        mockExtensions.hooks = { afterStart: mockAfterStart };
    });

    test("at startup, the step gets core's config check and writers, and no reload", async () => {
        await runExtensionAfterStart(startedGlobals(), undefined);

        expect(mockAfterStart).toHaveBeenCalledTimes(1);
        const [context] = mockAfterStart.mock.calls[0];
        expect(context.checkConfig).toBe(checkConfigText);
        expect(context.influxdb).toBe(mockWriters.influxdb);
        expect(context.mqtt).toBeUndefined();
        expect(context.reload).toBeUndefined();
    });

    test("after a config reload, the step gets core's config check and what changed", async () => {
        await runExtensionAfterStart(startedGlobals(), {
            changedSettings: ['Butler-SOS.logLevel'],
        });

        const [context] = mockAfterStart.mock.calls[0];
        expect(context.checkConfig).toBe(checkConfigText);
        expect(context.reload).toEqual({ changedSettings: ['Butler-SOS.logLevel'] });
    });

    test('the config check the step gets works', async () => {
        mockAfterStart.mockImplementation(async (context) => {
            mockAfterStart.result = await context.checkConfig('Butler-SOS:\n  logLevel: [\n');
        });

        await runExtensionAfterStart(startedGlobals(), undefined);

        expect(mockAfterStart.result).toEqual(
            expect.objectContaining({ valid: false, warnings: [] })
        );
    });

    test('a failing step is reported once, redacted, and does not stop Butler SOS', async () => {
        mockAfterStart.mockRejectedValue(new Error('could not connect with password=hunter2'));
        const globals = startedGlobals();

        await expect(runExtensionAfterStart(globals, undefined)).resolves.toBeUndefined();

        expect(globals.logger.error).toHaveBeenCalledTimes(1);
        const [line] = globals.logger.error.mock.calls[0];
        expect(line).toMatch(/^EXTENSIONS: The step after startup failed/);
        expect(line).not.toContain('hunter2');
    });

    test('a build without the step runs nothing', async () => {
        mockExtensions.hooks = {};

        await runExtensionAfterStart(startedGlobals(), undefined);

        expect(mockAfterStart).not.toHaveBeenCalled();
    });
});

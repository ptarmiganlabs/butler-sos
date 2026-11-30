import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import net from 'node:net';

/** The host and port the config visualisation server is configured with, per test. */
const configured = { host: '127.0.0.1', port: 0 };

jest.unstable_mockModule('../../globals.js', () => ({
    default: {
        logger: {
            error: jest.fn(),
            warn: jest.fn(),
            info: jest.fn(),
            verbose: jest.fn(),
            debug: jest.fn(),
            silly: jest.fn(),
        },
        config: {
            get: jest.fn((key) => {
                if (key === 'Butler-SOS.configVisualisation.host') return configured.host;
                if (key === 'Butler-SOS.configVisualisation.port') return configured.port;
                return undefined;
            }),
            has: jest.fn(() => false),
        },
        // The SEA branch only registers routes, so no static folder is read from disk.
        isSea: true,
        getLoggingLevel: jest.fn(() => 'info'),
        getErrorMessage: jest.fn((err) => err.message),
    },
}));

const globals = (await import('../../globals.js')).default;
const { setupConfigVisServer, hostAndPort } = await import('../config-visualise.js');

/**
 * Waits for a promise, or fails with a message of its own after a while, rather than leave the
 * test to Jest's timeout.
 *
 * @param {Promise} promise - What to wait for.
 * @param {number} ms - How long to wait.
 * @param {string} message - Why the test fails when it takes longer.
 * @returns {Promise} What the promise resolves with.
 */
function within(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

describe('setupConfigVisServer, when its port is taken', () => {
    let blocker;
    let exitSpy;
    let server;

    beforeEach(async () => {
        jest.clearAllMocks();
        blocker = net.createServer();
        await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve));
        configured.port = blocker.address().port;
    });

    afterEach(async () => {
        exitSpy?.mockRestore();
        await server?.close();
        server = undefined;
        await new Promise((resolve) => blocker.close(resolve));
    });

    test('names the configured host and port, not "null", and exits with code 1', async () => {
        const exited = new Promise((resolve) => {
            exitSpy = jest.spyOn(process, 'exit').mockImplementation((code) => resolve(code));
        });

        server = await setupConfigVisServer(globals.logger, globals.config);

        expect(await within(exited, 2000, 'process.exit was not called within 2 s')).toBe(1);
        const messages = globals.logger.error.mock.calls.map(([message]) => message);
        expect(messages).toHaveLength(1);
        expect(messages[0]).toContain(
            `CONFIG VIS: Could not set up config visualisation server on 127.0.0.1:${configured.port}.`
        );
        expect(messages[0]).toContain('EADDRINUSE');
        expect(messages[0]).not.toContain('null');
        expect(globals.logger.info).not.toHaveBeenCalledWith(
            expect.stringContaining('Config visualisation server listening on')
        );
    });
});

describe('hostAndPort', () => {
    test('joins a host name or IPv4 address and a port with a colon', () => {
        expect(hostAndPort('localhost', 3100)).toBe('localhost:3100');
        expect(hostAndPort('127.0.0.1', 3100)).toBe('127.0.0.1:3100');
    });

    test('puts an IPv6 address in brackets, so the port is not read as part of it', () => {
        expect(hostAndPort('::1', 3100)).toBe('[::1]:3100');
        expect(hostAndPort('::', '3100')).toBe('[::]:3100');
    });
});

import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// #1546: the config page handler used to log the whole rendered page at debug level. With
// `obfuscate: false` that page holds every secret in the config, so each page load wrote them
// all to the log.

/** A credential in the config. It must reach the page, which is what obfuscate: false asks for, and never the log. */
const SECRET = 'NRAK-SENTINEL-CONFIGVIS';

/** The repository root, where the real `static/configvis/index.html` template lives. */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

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
                if (key === 'Butler-SOS.configVisualisation.host') return '127.0.0.1';
                if (key === 'Butler-SOS.configVisualisation.port') return 0;
                if (key === 'Butler-SOS.configVisualisation.obfuscate') return false;
                return undefined;
            }),
            has: jest.fn(() => false),
            // The un-obfuscated page is built from the config object's own data.
            'Butler-SOS': {
                thirdPartyToolsCredentials: {
                    newRelic: [{ accountName: 'a', accountId: '1', insertApiKey: SECRET }],
                },
            },
        },
        // Running from source, so the page is built from the real template on disk.
        isSea: false,
        appBasePath: repoRoot,
        getLoggingLevel: jest.fn(() => 'info'),
        getErrorMessage: jest.fn((err) => err.message),
    },
}));

const globals = (await import('../../globals.js')).default;
const { setupConfigVisServer } = await import('../config-visualise.js');

/**
 * Everything passed to any method of the mocked logger, as one string.
 *
 * @returns {string} The arguments of every logger call, one call per line.
 */
const allLoggedText = () =>
    Object.values(globals.logger)
        .flatMap((method) => method.mock.calls)
        .map((args) =>
            args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' ')
        )
        .join('\n');

describe('config visualisation page, with obfuscate off', () => {
    let server;
    let exitSpy;

    // setupConfigVisServer calls process.exit(1) when it cannot listen. The request below goes
    // through inject(), which needs no socket, so a failed listen must not end the Jest worker.
    beforeEach(() => {
        exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
    });

    afterEach(async () => {
        await server?.close();
        server = undefined;
        exitSpy.mockRestore();
    });

    test('serves the un-masked config, but logs only the page length', async () => {
        server = await setupConfigVisServer(globals.logger, globals.config);

        const res = await server.inject({ method: 'GET', url: '/' });

        // The handler rendered the page with the secret in it, so it reached the line that
        // used to log the page. Without this, a request that failed early would pass vacuously.
        expect(res.statusCode).toBe(200);
        expect(res.body).toContain(SECRET);

        expect(allLoggedText()).not.toContain(SECRET);
        expect(globals.logger.debug).toHaveBeenCalledWith(
            `CONFIG VIS: Rendered config page, ${res.body.length} characters`
        );
    });
});

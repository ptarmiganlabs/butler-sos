import { jest, describe, test, expect, beforeEach } from '@jest/globals';
import pngjs from 'pngjs';

const { PNG } = pngjs;

const mockAxios = {
    request: jest.fn(),
};

const mockFsPromises = {
    mkdir: jest.fn(),
    writeFile: jest.fn(),
};

const mockGlobals = {
    config: {
        get: jest.fn(),
    },
};

const mockCertUtils = {
    createCertificateOptions: jest.fn(),
    getCertificates: jest.fn(),
};

// node:fs (sync) is used in audit-screenshots.js for exactly one purpose: writing the
// pre-crop / composite debug images. Mocking it lets the debug-gating tests below assert
// on whether those writes happen at all.
const mockFsSync = {
    existsSync: jest.fn(),
    mkdirSync: jest.fn(),
    writeFileSync: jest.fn(),
};

jest.unstable_mockModule('axios', () => ({
    default: mockAxios,
}));

jest.unstable_mockModule('node:fs/promises', () => ({
    default: mockFsPromises,
    mkdir: mockFsPromises.mkdir,
    writeFile: mockFsPromises.writeFile,
}));

jest.unstable_mockModule('../../globals.js', () => ({
    default: mockGlobals,
}));

jest.unstable_mockModule('../cert-utils.js', () => ({
    createCertificateOptions: mockCertUtils.createCertificateOptions,
    getCertificates: mockCertUtils.getCertificates,
}));

jest.unstable_mockModule('node:fs', () => ({
    default: mockFsSync,
    existsSync: mockFsSync.existsSync,
    mkdirSync: mockFsSync.mkdirSync,
    writeFileSync: mockFsSync.writeFileSync,
}));

/**
 * Builds a logger whose level checks report debug as disabled.
 *
 * @returns {object} Logger with jest.fn() methods.
 */
function quietLogger() {
    return {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        isLevelEnabled: jest.fn().mockReturnValue(false),
    };
}

describe('audit-screenshots', () => {
    beforeEach(async () => {
        jest.clearAllMocks();
        jest.useRealTimers();

        const { clearScreenshotSessionCache } =
            await import('../audit-screenshot-session-cache.js');
        clearScreenshotSessionCache({ cleanup: false });

        mockGlobals.config.get.mockImplementation((key) => {
            if (key === 'Butler-SOS.serversToMonitor.rejectUnauthorized') return false;
            throw new Error(`Unexpected config.get key: ${key}`);
        });

        mockCertUtils.createCertificateOptions.mockReturnValue({
            CertificatePassphrase: null,
        });

        mockCertUtils.getCertificates.mockReturnValue({
            cert: Buffer.from('cert'),
            key: Buffer.from('key'),
            ca: Buffer.from('ca'),
        });

        mockFsPromises.mkdir.mockResolvedValue();
        mockFsPromises.writeFile.mockResolvedValue();
    });

    test('retries download with backoff when screenshot is not yet available (404 -> 200)', async () => {
        // Replace setTimeout with an immediate callback so the 500 ms backoff does not block.
        const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn) => {
            fn();
            return 0;
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        let callCount = 0;
        mockAxios.request.mockImplementation(async (req) => {
            callCount += 1;

            if (callCount === 1) {
                return {
                    status: 404,
                    headers: { 'content-type': 'text/plain' },
                    data: Buffer.from('not found'),
                };
            }

            return {
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: Buffer.from('png-bytes'),
            };
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                eventId: 'evt-retry',
                timestamp: '2025-01-01T00:00:00.000Z',
                payload: {
                    context: {
                        user: 'LAB\\test-user',
                        appId: 'app-1',
                        appName: 'Test App',
                        sheetId: 'sheet-1',
                        sheetName: 'Sheet 1',
                    },
                    event: {
                        objectId: 'obj-1',
                        screenshotUrl: 'https://example.com/screenshot.png',
                        type: 'screenshot',
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockAxios.request).toHaveBeenCalledTimes(2);
        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('retrying attempt=2/3'));
        expect(logger.error).not.toHaveBeenCalled();

        setTimeoutSpy.mockRestore();
    });

    test('downloads screenshot without auth and writes file', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: Buffer.from('png-bytes'),
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                timestamp: '2025-01-01T00:00:00.000Z',
                eventId: 'evt-1',
                correlationId: 'corr-1',
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockAxios.request).toHaveBeenCalledTimes(1);
        expect(mockAxios.request.mock.calls[0][0].url).toBe('https://example.com/screenshot.png');

        expect(mockFsPromises.mkdir).toHaveBeenCalledTimes(1);
        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);

        const writtenPath = mockFsPromises.writeFile.mock.calls[0][0];
        expect(writtenPath).toContain('screenshots/audit');
        expect(writtenPath).toContain('20250101T000000.000Z_evt-1_corr-1.png');

        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('downloads screenshot with qpsTicket auth by appending qlikTicket', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        mockAxios.request.mockImplementation(async (req) => {
            if (typeof req.url === 'string' && req.url.includes('/qps/ticket?Xrfkey=')) {
                return {
                    status: 201,
                    data: {
                        Ticket: 'TICKET123',
                    },
                };
            }

            return {
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: Buffer.from('png-bytes'),
            };
        });

        await downloadScreenshot(
            'https://qlik.example.com/sense/app/screenshot.png?foo=bar',
            {
                timestamp: '2025-01-01T00:00:00.000Z',
                eventId: 'evt-2',
                correlationId: 'corr-2',
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                auth: {
                    mode: 'qpsTicket',
                    qps: {
                        host: 'qlik.example.com',
                        port: 4243,
                        userDirectory: 'LAB',
                        userId: 'butler-sos',
                        ticketTimeoutMs: 5000,
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockAxios.request).toHaveBeenCalledTimes(2);

        const ticketReq = mockAxios.request.mock.calls[0][0];
        expect(ticketReq.method).toBe('post');
        expect(ticketReq.url).toContain('https://qlik.example.com:4243/qps/ticket?Xrfkey=');
        expect(ticketReq.headers['X-Qlik-Xrfkey']).toBeTruthy();
        expect(ticketReq.httpsAgent).toBeDefined();

        const screenshotReq = mockAxios.request.mock.calls[1][0];
        expect(screenshotReq.method).toBe('get');
        expect(screenshotReq.url).toContain('foo=bar');
        expect(screenshotReq.url).toContain('qlikTicket=TICKET123');
        expect(screenshotReq.httpsAgent).toBeDefined();

        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('reuses cached qpsTicket session cookie when session cache is enabled', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        mockAxios.request.mockImplementation(async (req) => {
            if (req.method === 'post') {
                return {
                    status: 201,
                    data: {
                        Ticket: 'TICKET123',
                    },
                };
            }

            return {
                status: 200,
                headers: {
                    'content-type': 'image/png',
                    'set-cookie': ['X-Qlik-Session-qlik=SESSION123; Path=/; HttpOnly'],
                },
                data: Buffer.from('png-bytes'),
            };
        });

        const config = {
            enable: true,
            downloadTimeoutMs: 15000,
            auth: {
                mode: 'qpsTicket',
                qps: {
                    host: 'qlik.example.com',
                    port: 4243,
                    userDirectory: 'LAB',
                    userId: 'butler-sos',
                    ticketTimeoutMs: 5000,
                },
                sessionCache: {
                    enable: true,
                    ttlSeconds: 120,
                    maxEntries: 10,
                },
            },
            storageTargets: [
                {
                    enable: true,
                    type: 'flat',
                    directory: 'screenshots/audit',
                },
            ],
        };

        await downloadScreenshot(
            'https://qlik.example.com/sense/app/screenshot.png?foo=bar',
            { timestamp: '2025-01-01T00:00:00.000Z', eventId: 'evt-cache-1' },
            config,
            logger
        );
        await downloadScreenshot(
            'https://qlik.example.com/sense/app/screenshot.png?foo=bar',
            { timestamp: '2025-01-01T00:00:01.000Z', eventId: 'evt-cache-2' },
            config,
            logger
        );

        const postCalls = mockAxios.request.mock.calls.filter(([req]) => req.method === 'post');
        const getCalls = mockAxios.request.mock.calls.filter(([req]) => req.method === 'get');
        const deleteCalls = mockAxios.request.mock.calls.filter(([req]) => req.method === 'delete');

        expect(postCalls).toHaveLength(1);
        expect(getCalls).toHaveLength(2);
        expect(deleteCalls).toHaveLength(0);
        expect(getCalls[0][0].url).toContain('qlikTicket=TICKET123');
        expect(getCalls[1][0].url).toBe(
            'https://qlik.example.com/sense/app/screenshot.png?foo=bar'
        );
        expect(getCalls[1][0].headers).toEqual({ Cookie: 'X-Qlik-Session-qlik=SESSION123' });
        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(2);
        expect(
            logger.info.mock.calls.some(([message]) =>
                String(message).includes(
                    'AUDIT API: Established cached screenshot QPS session after acquiring a new ticket'
                )
            )
        ).toBe(true);
        expect(
            logger.info.mock.calls.some(([message]) => String(message).includes('SESSION123'))
        ).toBe(false);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('evicts stale cached session and retries with a fresh QPS ticket', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        let ticketCounter = 0;
        mockAxios.request.mockImplementation(async (req) => {
            if (req.method === 'post') {
                ticketCounter += 1;
                return {
                    status: 201,
                    data: {
                        Ticket: `TICKET${ticketCounter}`,
                    },
                };
            }

            if (req.method === 'delete') {
                return {
                    status: 204,
                    headers: {},
                    data: null,
                };
            }

            if (req.headers?.Cookie === 'X-Qlik-Session-qlik=SESSION123') {
                return {
                    status: 401,
                    headers: { 'content-type': 'text/plain' },
                    data: Buffer.from('unauthorized'),
                };
            }

            return {
                status: 200,
                headers: {
                    'content-type': 'image/png',
                    'set-cookie': [
                        `X-Qlik-Session-qlik=SESSION${ticketCounter}23; Path=/; HttpOnly`,
                    ],
                },
                data: Buffer.from('png-bytes'),
            };
        });

        const config = {
            enable: true,
            downloadTimeoutMs: 15000,
            auth: {
                mode: 'qpsTicket',
                qps: {
                    host: 'qlik.example.com',
                    port: 4243,
                    userDirectory: 'LAB',
                    userId: 'butler-sos',
                    ticketTimeoutMs: 5000,
                },
                sessionCache: {
                    enable: true,
                    ttlSeconds: 120,
                    maxEntries: 10,
                },
            },
            storageTargets: [
                {
                    enable: true,
                    type: 'flat',
                    directory: 'screenshots/audit',
                },
            ],
        };

        await downloadScreenshot(
            'https://qlik.example.com/sense/app/screenshot.png',
            { timestamp: '2025-01-01T00:00:00.000Z', eventId: 'evt-stale-1' },
            config,
            logger
        );
        await downloadScreenshot(
            'https://qlik.example.com/sense/app/screenshot.png',
            { timestamp: '2025-01-01T00:00:01.000Z', eventId: 'evt-stale-2' },
            config,
            logger
        );

        const postCalls = mockAxios.request.mock.calls.filter(([req]) => req.method === 'post');
        const deleteCalls = mockAxios.request.mock.calls.filter(([req]) => req.method === 'delete');
        const freshTicketGet = mockAxios.request.mock.calls.find(
            ([req]) => req.method === 'get' && req.url.includes('qlikTicket=TICKET2')
        );

        expect(postCalls).toHaveLength(2);
        expect(deleteCalls).toHaveLength(1);
        expect(freshTicketGet).toBeDefined();
        expect(logger.info).toHaveBeenCalledWith(
            expect.stringContaining('cached Qlik session rejected')
        );
        expect(
            logger.info.mock.calls.some(([message]) =>
                String(message).includes('AUDIT API: Removed cached screenshot QPS session')
            )
        ).toBe(true);
        expect(
            logger.info.mock.calls.some(([message]) => String(message).includes('SESSION123'))
        ).toBe(false);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    describe('debug image writes are gated on debug log level', () => {
        /**
         * Builds a PNG larger than the crop rectangle, so cropPngBuffer does real work.
         *
         * @returns {Buffer} Encoded PNG buffer.
         */
        function makeOversizedPng() {
            const png = new PNG({ width: 40, height: 40 });
            for (let i = 0; i < png.data.length; i += 4) {
                png.data[i] = 10;
                png.data[i + 1] = 10;
                png.data[i + 2] = 10;
                png.data[i + 3] = 255;
            }
            return PNG.sync.write(png);
        }

        /**
         * Downloads a screenshot that triggers the crop path.
         *
         * @param {object} logger Logger double to pass through to downloadScreenshot.
         * @returns {Promise<void>} Resolves when the download has completed.
         */
        async function downloadWithCrop(logger) {
            const { downloadScreenshot } = await import('../audit-screenshots.js');

            mockAxios.request.mockResolvedValue({
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: makeOversizedPng(),
            });

            await downloadScreenshot(
                'https://example.com/screenshot.png',
                {
                    timestamp: '2025-12-22T12:34:56.000Z',
                    eventId: 'evt-crop',
                    correlationId: 'corr-crop',
                    payload: {
                        event: {
                            screenshotUrl: 'https://example.com/screenshot.png',
                            crop: { top: 0, left: 0, width: 20, height: 20 },
                        },
                    },
                },
                {
                    enable: true,
                    downloadTimeoutMs: 15000,
                    storageTargets: [
                        { enable: true, type: 'flat', directory: 'screenshots/audit' },
                    ],
                },
                logger
            );
        }

        test('writes no debug image when the log level is above debug', async () => {
            // A real winston logger is always passed in production, so the old `if (logger)`
            // guard was always true: every cropped screenshot wrote PNGs to disk at any log
            // level. isLevelEnabled reporting false must suppress that entirely.
            const logger = quietLogger();

            await downloadWithCrop(logger);

            expect(mockFsSync.writeFileSync).not.toHaveBeenCalled();
            expect(mockFsSync.mkdirSync).not.toHaveBeenCalled();
            expect(logger.isLevelEnabled).toHaveBeenCalledWith('debug');
        });

        test('writes the pre-crop debug image when debug is enabled', async () => {
            const logger = {
                debug: jest.fn(),
                info: jest.fn(),
                warn: jest.fn(),
                error: jest.fn(),
                isLevelEnabled: jest.fn().mockReturnValue(true),
            };
            mockFsSync.existsSync.mockReturnValue(false);

            await downloadWithCrop(logger);

            expect(mockFsSync.writeFileSync).toHaveBeenCalled();
            const writtenPath = mockFsSync.writeFileSync.mock.calls[0][0];
            expect(writtenPath).toContain('pre-crop-');
            expect(writtenPath).toContain('.png');
        });

        test('writes no debug image when the logger cannot report its level', async () => {
            // Test doubles and partially initialised loggers must fail closed, not open.
            const logger = {
                debug: jest.fn(),
                info: jest.fn(),
                warn: jest.fn(),
                error: jest.fn(),
            };

            await downloadWithCrop(logger);

            expect(mockFsSync.writeFileSync).not.toHaveBeenCalled();
        });
    });

    describe('crop fast path avoids decoding when no work is needed', () => {
        /**
         * Downloads a PNG of the given size with the given crop rectangle.
         *
         * @param {number} w - Source image width.
         * @param {number} h - Source image height.
         * @param {object|null} crop - Crop rectangle to send on the payload.
         * @param {object} [logger] - Logger handed to downloadScreenshot.
         * @param {(png: Buffer) => Buffer} [transform] - Applied to the encoded PNG before it
         *   is served as the download.
         * @returns {Promise<Buffer>} The buffer that was written to storage.
         */
        async function downloadAndGetStored(
            w,
            h,
            crop,
            logger = quietLogger(),
            transform = (png) => png
        ) {
            const { downloadScreenshot } = await import('../audit-screenshots.js');

            const png = new PNG({ width: w, height: h });
            for (let i = 0; i < png.data.length; i += 4) {
                png.data[i] = 30;
                png.data[i + 1] = 60;
                png.data[i + 2] = 90;
                png.data[i + 3] = 255;
            }
            const srcBuffer = transform(PNG.sync.write(png));

            mockAxios.request.mockResolvedValue({
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: srcBuffer,
            });

            await downloadScreenshot(
                'https://example.com/screenshot.png',
                {
                    timestamp: '2025-12-22T12:34:56.000Z',
                    eventId: 'evt-fast',
                    correlationId: 'corr-fast',
                    payload: {
                        event: { screenshotUrl: 'https://example.com/screenshot.png', crop },
                    },
                },
                {
                    enable: true,
                    downloadTimeoutMs: 15000,
                    storageTargets: [
                        { enable: true, type: 'flat', directory: 'screenshots/audit' },
                    ],
                },
                logger
            );

            return mockFsPromises.writeFile.mock.calls[0][1];
        }

        test('returns the original bytes untouched when the render already matches the crop', async () => {
            const stored = await downloadAndGetStored(20, 20, {
                top: 0,
                left: 0,
                width: 20,
                height: 20,
            });

            const out = PNG.sync.read(stored);
            expect(out.width).toBe(20);
            expect(out.height).toBe(20);
        });

        test('still crops when the render is larger than the crop rectangle', async () => {
            // The fast path must not swallow real cropping work.
            const stored = await downloadAndGetStored(40, 40, {
                top: 0,
                left: 0,
                width: 20,
                height: 20,
            });

            const out = PNG.sync.read(stored);
            expect(out.width).toBe(20);
            expect(out.height).toBe(20);
        });

        test('handles a fractional scrollTop without throwing', async () => {
            // Element.scrollTop is a double; at non-100% browser zoom it is fractional.
            // Fractional values are floored rather than rejected, so this must still crop.
            const stored = await downloadAndGetStored(40, 40, {
                top: 0.5,
                left: 0.25,
                width: 20,
                height: 20,
                scrollTop: 10.75,
                scrollAreaOffsetY: 5.5,
            });

            const out = PNG.sync.read(stored);
            expect(Number.isInteger(out.width)).toBe(true);
            expect(Number.isInteger(out.height)).toBe(true);
            expect(out.width).toBeLessThanOrEqual(20);
        });

        test('stores the screenshot uncropped when crop is null', async () => {
            // Audit.qs sends crop: null from its fallback capture paths. That means "no crop",
            // like an absent field -- not a malformed rectangle that makes the crop throw.
            // This pins download behaviour the schema change relies on; it passed before the
            // schema accepted null, and the API tests are what cover the change itself.
            const logger = quietLogger();
            const stored = await downloadAndGetStored(40, 40, null, logger);

            const out = PNG.sync.read(stored);
            expect(out.width).toBe(40);
            expect(out.height).toBe(40);
            expect(logger.warn).not.toHaveBeenCalled();
        });

        test('skips the scroll composite when scrollTop lies beyond the rendered image', async () => {
            // Audit.qs makes the render taller by the scroll offset, so a scrollTop beyond the
            // image only arrives when the Printing Service returned less than was asked for.
            // The composite is then skipped and the standard crop still applies. Like the
            // null-crop test above, this pins existing behaviour that accepting large scroll
            // offsets relies on.
            const logger = quietLogger();
            const stored = await downloadAndGetStored(
                40,
                40,
                {
                    top: 0,
                    left: 0,
                    width: 20,
                    height: 20,
                    scrollTop: 1797798,
                    scrollAreaOffsetY: 5,
                },
                logger
            );

            const out = PNG.sync.read(stored);
            expect(out.width).toBe(20);
            expect(out.height).toBe(20);
            expect(logger.warn).not.toHaveBeenCalled();
        });

        test.each([
            // A flat render compresses far below the 50 MB download cap yet can decode to
            // gigabytes. Just over the budget, so a decode attempt (were the check missing)
            // stays affordable.
            [
                'above the decode budget',
                5000,
                4001,
                'AUDIT API: Screenshot stored as downloaded, untrimmed: image is 5000x4001 (20005000 pixels), above the decode budget',
            ],
            // A zero dimension passes a pixel count; pngjs would still size its inflate limit
            // from the other dimension.
            [
                'with a zero width',
                0,
                20,
                'AUDIT API: Screenshot stored as downloaded, untrimmed: PNG header gives 0x20; not decoded',
            ],
        ])(
            'stores an image %s as downloaded, without decoding it',
            async (_label, width, height, message) => {
                // The chunk headers are checked first, so the crop is refused by that check,
                // not by the decode -- which here would fail on the stale header CRC instead.
                const logger = quietLogger();
                let served;
                const stored = await downloadAndGetStored(
                    20,
                    20,
                    { top: 0, left: 0, width: 10, height: 10 },
                    logger,
                    (png) => {
                        served = Buffer.from(png);
                        served.writeUInt32BE(width, 16);
                        served.writeUInt32BE(height, 20);
                        return served;
                    }
                );

                expect(Buffer.compare(stored, served)).toBe(0);
                // One warning, worded as the deliberate refusal it is, not as a failure.
                expect(logger.warn).toHaveBeenCalledTimes(1);
                expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(message));
            }
        );

        test('still composites when scrollTop is set', async () => {
            const stored = await downloadAndGetStored(40, 40, {
                top: 0,
                left: 0,
                width: 40,
                height: 40,
                scrollTop: 10,
                scrollAreaOffsetY: 5,
            });

            // Scroll compositing removes the scrolled-past rows, so the result is shorter
            // than the source even though the crop rectangle matches the source size.
            const out = PNG.sync.read(stored);
            expect(out.height).toBeLessThan(40);
        });
    });

    test('stores an image above the decode budget without a metadata copy', async () => {
        // With crop: null the crop step never runs, so the metadata step is the only decode, and
        // it must refuse by the budget: the main file is stored as downloaded, and the separate
        // _metadata copy is not written.
        const { downloadScreenshot } = await import('../audit-screenshots.js');
        const logger = quietLogger();

        const src = new PNG({ width: 20, height: 10 });
        src.data.fill(255);
        const served = Buffer.from(PNG.sync.write(src));
        served.writeUInt32BE(5000, 16);
        served.writeUInt32BE(4001, 20);

        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: served,
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                timestamp: '2025-12-22T12:34:56.000Z',
                eventId: 'evt-budget',
                correlationId: 'corr-budget',
                payload: {
                    event: {
                        screenshotUrl: 'https://example.com/screenshot.png',
                        crop: null,
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                addInImageMetadata: { enable: true, fields: { date: true, eventId: true } },
                storageTargets: [{ enable: true, type: 'flat', directory: 'screenshots/audit' }],
            },
            logger
        );

        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(mockFsPromises.writeFile.mock.calls[0][0]).not.toContain('_metadata');
        expect(Buffer.compare(mockFsPromises.writeFile.mock.calls[0][1], served)).toBe(0);
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining(
                'AUDIT API: Screenshot _metadata copy not written: image is 5000x4001 (20005000 pixels), above the decode budget'
            )
        );
    });

    test('logs one refusal when an oversized image needed both a crop and a metadata copy', async () => {
        // The crop step refuses first. The metadata step would refuse the same bytes for the
        // same reason, so it is skipped and the one warning says the copy was not written.
        const { downloadScreenshot } = await import('../audit-screenshots.js');
        const logger = quietLogger();

        const src = new PNG({ width: 20, height: 10 });
        src.data.fill(255);
        const served = Buffer.from(PNG.sync.write(src));
        served.writeUInt32BE(5000, 16);
        served.writeUInt32BE(4001, 20);

        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: served,
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                timestamp: '2025-12-22T12:34:56.000Z',
                eventId: 'evt-budget-both',
                correlationId: 'corr-budget-both',
                payload: {
                    event: {
                        screenshotUrl: 'https://example.com/screenshot.png',
                        crop: { top: 0, left: 0, width: 10, height: 10 },
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                addInImageMetadata: { enable: true, fields: { date: true, eventId: true } },
                storageTargets: [{ enable: true, type: 'flat', directory: 'screenshots/audit' }],
            },
            logger
        );

        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(Buffer.compare(mockFsPromises.writeFile.mock.calls[0][1], served)).toBe(0);
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining(
                'AUDIT API: Screenshot stored as downloaded, untrimmed and without its _metadata copy: image is 5000x4001 (20005000 pixels), above the decode budget'
            )
        );
    });

    test('adds metadata header to PNG screenshot when enabled', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        const srcPng = new PNG({ width: 20, height: 10 });
        for (let y = 0; y < srcPng.height; y += 1) {
            for (let x = 0; x < srcPng.width; x += 1) {
                const idx = (srcPng.width * y + x) << 2;
                srcPng.data[idx] = 255;
                srcPng.data[idx + 1] = 0;
                srcPng.data[idx + 2] = 0;
                srcPng.data[idx + 3] = 255;
            }
        }
        const srcBuffer = PNG.sync.write(srcPng);

        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: srcBuffer,
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                timestamp: '2025-12-22T12:34:56.000Z',
                eventId: 'evt-1',
                correlationId: 'corr-1',
                payload: {
                    context: {
                        user: 'LAB\\test-user',
                        appId: 'app-1',
                        appName: 'Test App',
                        sheetId: 'sheet-1',
                        sheetName: 'Sheet 1',
                    },
                    event: {
                        objectId: 'obj-1',
                        screenshotUrl: 'https://example.com/screenshot.png',
                        type: 'screenshot',
                        format: 'png',
                        width: 20,
                        height: 10,
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                addInImageMetadata: {
                    enable: true,
                    fields: {
                        date: true,
                        eventId: true,
                        correlationId: true,
                        user: true,
                        appId: true,
                        appName: true,
                        sheetName: true,
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(2);

        const firstWrittenPath = mockFsPromises.writeFile.mock.calls[0][0];
        const firstWrittenBuffer = mockFsPromises.writeFile.mock.calls[0][1];
        expect(firstWrittenPath).toContain('screenshots/audit');
        expect(firstWrittenPath).toContain('.png');

        const secondWrittenPath = mockFsPromises.writeFile.mock.calls[1][0];
        const secondWrittenBuffer = mockFsPromises.writeFile.mock.calls[1][1];
        expect(secondWrittenPath).toContain('screenshots/audit');
        expect(secondWrittenPath).toContain('_metadata');

        const originalPng = PNG.sync.read(firstWrittenBuffer);
        expect(originalPng.width).toBe(srcPng.width);
        expect(originalPng.height).toBe(srcPng.height);

        const outPng = PNG.sync.read(secondWrittenBuffer);
        expect(outPng.height).toBeGreaterThan(srcPng.height);
        expect(outPng.width).toBeGreaterThanOrEqual(srcPng.width);

        // Verify header contains black text pixels (not just background).
        const headerHeight = outPng.height - srcPng.height;
        let blackPixels = 0;
        for (let y = 0; y < headerHeight; y += 1) {
            for (let x = 0; x < outPng.width; x += 1) {
                const idx = (outPng.width * y + x) << 2;
                if (
                    outPng.data[idx] === 0 &&
                    outPng.data[idx + 1] === 0 &&
                    outPng.data[idx + 2] === 0 &&
                    outPng.data[idx + 3] === 255
                ) {
                    blackPixels += 1;
                }
            }
        }
        expect(blackPixels).toBeGreaterThan(10);

        expect(logger.error).not.toHaveBeenCalled();
    });

    test('downloads screenshot with userTicket auth using payload user and URL-derived virtual proxy', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        mockAxios.request.mockImplementation(async (req) => {
            if (typeof req.url === 'string' && req.url.includes('/qps/analytics/ticket?Xrfkey=')) {
                return {
                    status: 201,
                    data: {
                        Ticket: 'USER_TICKET_123',
                    },
                };
            }

            return {
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: Buffer.from('png-bytes'),
            };
        });

        await downloadScreenshot(
            'https://qlik.example.com/analytics/tempcontent/screenshot.png?foo=bar',
            {
                timestamp: '2025-01-01T00:00:00.000Z',
                eventId: 'evt-user-ticket',
                correlationId: 'corr-user-ticket',
                payload: {
                    context: {
                        user: 'UserDirectory=LAB; UserId=goran',
                    },
                    event: {
                        objectId: 'obj-1',
                        screenshotUrl:
                            'https://qlik.example.com/analytics/tempcontent/screenshot.png?foo=bar',
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                auth: {
                    mode: 'userTicket',
                    qps: {
                        host: 'qlik.example.com',
                        port: 4243,
                        ticketTimeoutMs: 5000,
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockAxios.request).toHaveBeenCalledTimes(2);

        const ticketReq = mockAxios.request.mock.calls[0][0];
        expect(ticketReq.method).toBe('post');
        expect(ticketReq.url).toContain('https://qlik.example.com:4243/qps/analytics/ticket');
        expect(ticketReq.data).toMatchObject({
            UserDirectory: 'LAB',
            UserId: 'goran',
        });

        const screenshotReq = mockAxios.request.mock.calls[1][0];
        expect(screenshotReq.url).toContain('qlikTicket=USER_TICKET_123');
        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('uses default QPS endpoint for userTicket when screenshot URL has no virtual proxy prefix', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        mockAxios.request.mockImplementation(async (req) => {
            if (typeof req.url === 'string' && req.url.includes('/qps/ticket?Xrfkey=')) {
                return {
                    status: 201,
                    data: {
                        Ticket: 'DEFAULT_PROXY_TICKET',
                    },
                };
            }

            return {
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: Buffer.from('png-bytes'),
            };
        });

        await downloadScreenshot(
            'https://qlik.example.com/tempcontent/screenshot.png?foo=bar',
            {
                timestamp: '2025-01-01T00:00:00.000Z',
                eventId: 'evt-user-ticket-default-proxy',
                correlationId: 'corr-user-ticket-default-proxy',
                payload: {
                    context: {
                        user: 'UserDirectory=LAB; UserId=goran',
                    },
                    event: {
                        objectId: 'obj-1',
                        screenshotUrl:
                            'https://qlik.example.com/tempcontent/screenshot.png?foo=bar',
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                auth: {
                    mode: 'userTicket',
                    qps: {
                        host: 'qlik.example.com',
                        port: 4243,
                        ticketTimeoutMs: 5000,
                        defaultVirtualProxy: 'analytics',
                        userDirectoryMappings: [
                            {
                                userDirectory: 'LAB',
                                virtualProxy: 'analytics',
                            },
                        ],
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockAxios.request).toHaveBeenCalledTimes(2);

        const ticketReq = mockAxios.request.mock.calls[0][0];
        expect(ticketReq.method).toBe('post');
        expect(ticketReq.url).toContain('https://qlik.example.com:4243/qps/ticket?Xrfkey=');
        expect(ticketReq.url).not.toContain('/qps/analytics/ticket');
        expect(ticketReq.data).toMatchObject({
            UserDirectory: 'LAB',
            UserId: 'goran',
        });
        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('skips userTicket auth when payload user cannot be parsed for QPS', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        const result = await downloadScreenshot(
            'https://qlik.example.com/tempcontent/screenshot.png',
            {
                timestamp: '2025-01-01T00:00:00.000Z',
                eventId: 'evt-unparseable-user',
                payload: {
                    context: {
                        user: 'user@example.com',
                    },
                    event: {},
                },
            },
            {
                enable: true,
                auth: {
                    mode: 'userTicket',
                    qps: {
                        host: 'qlik.example.com',
                        port: 4243,
                        ticketTimeoutMs: 5000,
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(result).toBeNull();
        expect(mockAxios.request).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('payload context user could not be parsed')
        );
    });

    describe('sign-in limits', () => {
        /**
         * Downloads one screenshot, with Qlik Sense answering every request.
         *
         * @param {object} [options] What differs from an ordinary event.
         * @param {string} [options.url] Screenshot URL in the event.
         * @param {string} [options.user] User identity in the event.
         * @param {'userTicket' | 'qpsTicket' | 'none'} [options.mode] The `auth.mode` setting.
         * @param {object} [options.userTicket] The `auth.userTicket` settings.
         * @param {string[]} [options.allowedHosts] The allowed image download hosts.
         * @param {string} [options.redirectTo] Where the first answer redirects to, if it does.
         * @returns {Promise<{ result: object | null, logger: object, ticketRequests: object[], imageUrls: string[] }>} The outcome.
         */
        async function downloadAsEventUser({
            url = 'https://qlik.example.com/tempcontent/abc/screenshot.png?serverNodeId=node-1',
            user = 'UserDirectory=LAB; UserId=goran',
            mode = 'userTicket',
            userTicket,
            allowedHosts = ['qlik.example.com'],
            redirectTo,
        } = {}) {
            const { downloadScreenshot } = await import('../audit-screenshots.js');
            const logger = quietLogger();
            let redirected = false;

            mockAxios.request.mockImplementation(async (req) => {
                if (req.method === 'post') return { status: 201, data: { Ticket: 'TICKET' } };
                if (redirectTo && !redirected) {
                    redirected = true;
                    return {
                        status: 302,
                        headers: {
                            location: redirectTo,
                            'set-cookie': ['X-Qlik-Session-HTTP=SESSION; Path=/'],
                        },
                    };
                }
                return {
                    status: 200,
                    headers: { 'content-type': 'image/png' },
                    data: Buffer.from('png-bytes'),
                };
            });

            const result = await downloadScreenshot(
                url,
                {
                    timestamp: '2025-01-01T00:00:00.000Z',
                    eventId: 'evt-1',
                    payload: { context: { user }, event: { selectionTxnId: 'txn-1' } },
                },
                {
                    enable: true,
                    auth: {
                        mode,
                        qps: {
                            host: 'qlik.example.com',
                            port: 4243,
                            ticketTimeoutMs: 5000,
                            ...(mode === 'qpsTicket' && { userDirectory: 'LAB', userId: 'svc' }),
                        },
                        ...(userTicket === undefined ? {} : { userTicket }),
                    },
                    allowedImageDownloadHosts: allowedHosts,
                    storageTargets: [{ enable: true, type: 'flat', directory: 'screenshots' }],
                },
                logger
            );

            return {
                result,
                logger,
                ticketRequests: mockAxios.request.mock.calls
                    .map(([req]) => req)
                    .filter((req) => req.method === 'post'),
                imageUrls: mockAxios.request.mock.calls
                    .map(([req]) => req)
                    .filter((req) => req.method === 'get')
                    .map((req) => req.url),
            };
        }

        test.each([
            ['the repository service', '/qrs/app/full'],
            ['the repository service on a virtual proxy', '/analytics/qrs/user'],
            ['the hub', '/hub/my/work'],
            ['a path that climbs out of the temporary content', '/tempcontent/../qrs/app/full'],
            ['an encoded path separator', '/tempcontent/..%2fqrs%2fapp%2ffull'],
        ])('requests no ticket when the URL is for %s', async (_name, path) => {
            const { result, logger } = await downloadAsEventUser({
                url: `https://qlik.example.com${path}`,
            });

            expect(result).toBeNull();
            expect(mockAxios.request).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledTimes(1);
            expect(logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('is not for a temporary image in Qlik Sense')
            );
        });

        test('stores a screenshot from the api path for temporary content', async () => {
            const { result, ticketRequests } = await downloadAsEventUser({
                url: 'https://qlik.example.com/analytics/api/v1/tempcontent/abc/screenshot.png',
            });

            expect(result).not.toBeNull();
            expect(ticketRequests).toHaveLength(1);
            expect(ticketRequests[0].url).toContain('/qps/analytics/ticket?');
        });

        test.each([
            ['http', 'http://qlik.example.com/tempcontent/abc.png', 'does not start with https'],
            [
                'a port that is not listed',
                'https://qlik.example.com:8080/tempcontent/abc.png',
                'uses port 8080, which allowedImageDownloadHosts does not list',
            ],
        ])('requests no ticket when the URL is for %s', async (_name, url, reason) => {
            const { result, logger } = await downloadAsEventUser({ url });

            expect(result).toBeNull();
            expect(mockAxios.request).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledTimes(1);
            expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(reason));
        });

        test('stores a screenshot from a port that is listed', async () => {
            const { result, logger, ticketRequests } = await downloadAsEventUser({
                url: 'https://qlik.example.com:4747/tempcontent/abc.png',
                allowedHosts: ['qlik.example.com', 'qlik.example.com:4747'],
            });

            expect(result).not.toBeNull();
            expect(ticketRequests).toHaveLength(1);
            expect(logger.warn).not.toHaveBeenCalled();
        });

        test.each([
            ['/qrs/app/full', 'is not for a temporary image'],
            ['https://qlik.example.com/internal_forms_authentication/', 'is not for a temporary'],
            ['/tempcontent/../qrs/app/full', 'is not for a temporary image'],
            ['http://qlik.example.com/tempcontent/abc.png', 'does not start with https'],
            ['https://qlik.example.com:8080/tempcontent/abc.png', 'uses port 8080'],
        ])('does not follow a redirect to %s', async (redirectTo, reason) => {
            const { result, logger, ticketRequests, imageUrls } = await downloadAsEventUser({
                redirectTo,
            });

            expect(result).toBeNull();
            expect(ticketRequests).toHaveLength(1);
            expect(imageUrls).toHaveLength(1);
            expect(logger.warn).toHaveBeenCalledTimes(1);
            expect(logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('redirect blocked reason=ticket-limit')
            );
            expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(reason));
            // The session that the first answer opened is closed all the same.
            expect(mockAxios.request.mock.calls.map(([req]) => req.method)).toContain('delete');
        });

        test('follows a redirect to a temporary image', async () => {
            const { result, logger, imageUrls } = await downloadAsEventUser({
                redirectTo: '/analytics/tempcontent/abc/screenshot.png',
            });

            expect(result).not.toBeNull();
            expect(imageUrls[1]).toBe(
                'https://qlik.example.com/analytics/tempcontent/abc/screenshot.png'
            );
            expect(logger.warn).not.toHaveBeenCalled();
        });

        describe('with the fixed user of qpsTicket', () => {
            const mode = 'qpsTicket';

            test.each([
                [
                    'http',
                    'http://qlik.example.com/tempcontent/abc.png',
                    'does not start with https',
                ],
                [
                    'a port that is not listed',
                    'https://qlik.example.com:8080/tempcontent/abc.png',
                    'uses port 8080, which allowedImageDownloadHosts does not list',
                ],
            ])('requests no ticket when the URL is for %s', async (_name, url, reason) => {
                const { result, logger } = await downloadAsEventUser({ mode, url });

                expect(result).toBeNull();
                expect(mockAxios.request).not.toHaveBeenCalled();
                expect(logger.warn).toHaveBeenCalledTimes(1);
                expect(logger.warn).toHaveBeenCalledWith(
                    expect.stringContaining('auth mode is qpsTicket, but the screenshot URL')
                );
                expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(reason));
            });

            test.each([
                ['a port that is listed', 'https://qlik.example.com:4747/tempcontent/abc.png'],
                ['another path', 'https://qlik.example.com/content/default/image.png'],
            ])('stores a screenshot from %s', async (_name, url) => {
                const { result, logger, ticketRequests } = await downloadAsEventUser({
                    mode,
                    url,
                    allowedHosts: ['qlik.example.com', 'qlik.example.com:4747'],
                });

                expect(result).not.toBeNull();
                expect(ticketRequests).toHaveLength(1);
                expect(logger.warn).not.toHaveBeenCalled();
            });

            test.each([
                ['http://qlik.example.com/tempcontent/abc.png', 'does not start with https'],
                ['https://qlik.example.com:8080/tempcontent/abc.png', 'uses port 8080'],
            ])('does not follow a redirect to %s', async (redirectTo, reason) => {
                const { result, logger, imageUrls } = await downloadAsEventUser({
                    mode,
                    redirectTo,
                });

                expect(result).toBeNull();
                expect(imageUrls).toHaveLength(1);
                expect(logger.warn).toHaveBeenCalledTimes(1);
                expect(logger.warn).toHaveBeenCalledWith(
                    expect.stringContaining('redirect blocked reason=ticket-limit')
                );
                expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(reason));
            });

            test('follows a redirect to another path', async () => {
                const { result, imageUrls } = await downloadAsEventUser({
                    mode,
                    redirectTo: '/content/default/image.png',
                });

                expect(result).not.toBeNull();
                expect(imageUrls).toHaveLength(2);
            });
        });

        test('has no limits on the port or on http when it does not sign in', async () => {
            const { result, logger, imageUrls } = await downloadAsEventUser({
                mode: 'none',
                url: 'http://qlik.example.com:8080/a.png',
                redirectTo: 'http://qlik.example.com:8081/b.png',
            });

            expect(result).not.toBeNull();
            expect(imageUrls).toHaveLength(2);
            expect(logger.warn).not.toHaveBeenCalled();
        });

        test.each([
            ['refused', 'LAB\\go\nerror: made up'],
            ['not understood', 'go\nerror: made up'],
        ])('logs a user name that is %s on one line', async (_name, user) => {
            const { result, logger } = await downloadAsEventUser({ user });

            expect(result).toBeNull();
            expect(logger.warn).toHaveBeenCalledTimes(1);
            const message = logger.warn.mock.calls[0][0];
            expect(message).toContain(String.raw`go\u000aerror: made up`);
            expect(message).not.toContain('\n');
        });

        test.each([
            'UserDirectory=INTERNAL; UserId=sa_repository',
            'internal\\sa_api',
            'INTERNAL; UserId=sa_scheduler',
        ])("requests no ticket for Qlik Sense's own account %s", async (user) => {
            const { result, logger } = await downloadAsEventUser({ user });

            expect(result).toBeNull();
            expect(mockAxios.request).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledTimes(1);
            expect(logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('user directory INTERNAL')
            );
        });

        test('requests no ticket for a user whose directory is not listed', async () => {
            const { result, logger } = await downloadAsEventUser({
                user: 'UserDirectory=ADMINS; UserId=goran',
                userTicket: { allowedUserDirectories: ['LAB', 'PARTNERS'] },
            });

            expect(result).toBeNull();
            expect(mockAxios.request).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledTimes(1);
            expect(logger.warn).toHaveBeenCalledWith(
                expect.stringContaining('allowedUserDirectories')
            );
        });

        test('stores the screenshot of a user whose directory is listed', async () => {
            const { result, logger, ticketRequests } = await downloadAsEventUser({
                userTicket: { allowedUserDirectories: ['partners', 'lab'] },
            });

            expect(result).not.toBeNull();
            expect(ticketRequests).toHaveLength(1);
            expect(ticketRequests[0].data).toEqual({ UserDirectory: 'LAB', UserId: 'goran' });
            expect(logger.warn).not.toHaveBeenCalled();
        });

        test('stores the screenshot of any ordinary user when no directories are listed', async () => {
            const { result, logger, ticketRequests } = await downloadAsEventUser({
                user: 'ACME\\anna',
            });

            expect(result).not.toBeNull();
            expect(ticketRequests).toHaveLength(1);
            expect(ticketRequests[0].data).toEqual({ UserDirectory: 'ACME', UserId: 'anna' });
            expect(logger.warn).not.toHaveBeenCalled();
        });
    });

    describe('a cached session that Qlik Sense has ended', () => {
        const SIGN_IN_PAGE = 'https://qlik.example.com:4244/windows_authentication/?targetId=1';

        /**
         * Builds a Qlik Sense that gives out tickets and sessions, and sends requests without
         * either to its sign-in page.
         *
         * @param {string[]} allowedHosts The allowed image download hosts.
         * @param {'userTicket' | 'qpsTicket'} mode The `auth.mode` setting.
         * @returns {Promise<object>} The requests, the log, and functions to download a screenshot,
         *   end the sessions and answer the next downloads with something else.
         */
        async function startQlikSense(allowedHosts, mode) {
            const { downloadScreenshot } = await import('../audit-screenshots.js');
            const logger = quietLogger();
            const sessions = new Set();
            const answers = [];
            let acceptsTickets = true;
            let tickets = 0;

            mockAxios.request.mockImplementation(async (req) => {
                if (req.method === 'post') {
                    tickets += 1;
                    return { status: 201, data: { Ticket: `TICKET${tickets}` } };
                }
                if (req.method === 'delete') return { status: 204, headers: {}, data: null };
                if (req.url.startsWith('https://qlik.example.com:4244/')) {
                    return { status: 401, headers: {}, data: null };
                }
                if (answers.length > 0) return answers.shift();

                const hasTicket = req.url.includes('qlikTicket=') && acceptsTickets;
                if (!hasTicket && !sessions.has(req.headers?.Cookie)) {
                    return { status: 302, headers: { location: SIGN_IN_PAGE }, data: null };
                }
                const headers = { 'content-type': 'image/png' };
                if (hasTicket) {
                    const cookie = `X-Qlik-Session-HTTP=SESSION${tickets}`;
                    sessions.add(cookie);
                    headers['set-cookie'] = [`${cookie}; Path=/; HttpOnly`];
                }
                return { status: 200, headers, data: Buffer.from('png-bytes') };
            });

            const config = {
                enable: true,
                auth: {
                    mode,
                    qps: {
                        host: 'qlik.example.com',
                        port: 4243,
                        ticketTimeoutMs: 5000,
                        ...(mode === 'qpsTicket' && { userDirectory: 'LAB', userId: 'svc' }),
                    },
                    sessionCache: { enable: true, ttlSeconds: 120, maxEntries: 10 },
                },
                allowedImageDownloadHosts: allowedHosts,
                storageTargets: [{ enable: true, type: 'flat', directory: 'screenshots' }],
            };

            return {
                logger,
                answers,
                download: () =>
                    downloadScreenshot(
                        'https://qlik.example.com/tempcontent/abc/screenshot.png',
                        {
                            timestamp: '2025-01-01T00:00:00.000Z',
                            eventId: 'evt-1',
                            payload: { context: { user: 'LAB\\goran' }, event: {} },
                        },
                        config,
                        logger
                    ),
                endSessions: () => sessions.clear(),
                refuseTickets: () => {
                    acceptsTickets = false;
                },
                requests: (method) =>
                    mockAxios.request.mock.calls
                        .map(([req]) => req)
                        .filter((req) => req.method === method),
            };
        }

        test.each([
            ['qpsTicket', 'port is not listed', ['qlik.example.com']],
            ['userTicket', 'port is not listed', ['qlik.example.com']],
            ['qpsTicket', 'host is listed for another port', ['qlik.example.com:443']],
            ['userTicket', 'host is listed for another port', ['qlik.example.com:443']],
        ])(
            'is replaced with %s when the sign-in page is refused as its %s',
            async (mode, _name, allowedHosts) => {
                const qlik = await startQlikSense(allowedHosts, mode);
                expect(await qlik.download()).not.toBeNull();
                qlik.endSessions();

                expect(await qlik.download()).not.toBeNull();
                expect(qlik.requests('post')).toHaveLength(2);
                expect(qlik.requests('delete')).toHaveLength(1);
                expect(qlik.requests('delete')[0].url).toContain('/session/SESSION1?');
                expect(qlik.requests('get').map((req) => req.url)).not.toContain(SIGN_IN_PAGE);
                expect(qlik.logger.info).toHaveBeenCalledWith(
                    expect.stringContaining('cached Qlik session rejected')
                );
                expect(qlik.logger.warn).not.toHaveBeenCalled();

                // The new session is used from then on.
                expect(await qlik.download()).not.toBeNull();
                expect(qlik.requests('post')).toHaveLength(2);
            }
        );

        test('is replaced only once when the new ticket is refused too', async () => {
            const qlik = await startQlikSense(['qlik.example.com'], 'qpsTicket');
            expect(await qlik.download()).not.toBeNull();
            qlik.endSessions();
            qlik.refuseTickets();

            expect(await qlik.download()).toBeNull();
            expect(qlik.requests('post')).toHaveLength(2);
            expect(qlik.logger.warn).toHaveBeenCalledTimes(1);
            expect(qlik.logger.warn).toHaveBeenCalledWith(
                expect.stringMatching(
                    /redirect blocked reason=ticket-limit: the redirect URL uses port 4244.*httpStatus=302 location=https:\/\/qlik\.example\.com:4244\//
                )
            );
        });

        test('is not kept when it is refused in the last attempt', async () => {
            const qlik = await startQlikSense(['qlik.example.com'], 'qpsTicket');
            expect(await qlik.download()).not.toBeNull();
            qlik.endSessions();

            // Skips the waits between attempts. The session is cached before this, as the timer
            // that ends it would run at once too.
            const setTimeoutSpy = jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn) => {
                fn();
                return 0;
            });
            try {
                const unavailable = { status: 503, headers: {}, data: null };
                qlik.answers.push(unavailable, unavailable);

                expect(await qlik.download()).toBeNull();
                expect(qlik.logger.warn).toHaveBeenCalledTimes(1);
                expect(qlik.logger.warn).toHaveBeenCalledWith(
                    expect.stringContaining('redirect blocked reason=ticket-limit')
                );
                expect(qlik.requests('delete')).toHaveLength(1);

                expect(await qlik.download()).not.toBeNull();
                expect(qlik.requests('post')).toHaveLength(2);
            } finally {
                setTimeoutSpy.mockRestore();
            }
        });
    });

    test('adds viewing duration to metadata header when enabled', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        const srcPng = new PNG({ width: 20, height: 10 });
        const srcBuffer = PNG.sync.write(srcPng);

        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: srcBuffer,
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                timestamp: '2025-12-22T12:34:56.000Z',
                eventId: 'evt-1',
                correlationId: 'corr-1',
                payload: {
                    context: {
                        user: 'LAB\\test-user',
                    },
                    event: {
                        objectId: 'obj-1',
                        screenshotUrl: 'https://example.com/screenshot.png',
                        type: 'screenshot',
                        format: 'png',
                        width: 20,
                        height: 10,
                        duration: 5500, // 5.5 seconds
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                addInImageMetadata: {
                    enable: true,
                    fields: {
                        viewingDuration: true,
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(2);

        const secondWrittenBuffer = mockFsPromises.writeFile.mock.calls[1][1];
        const outPng = PNG.sync.read(secondWrittenBuffer);

        // The header should be present.
        expect(outPng.height).toBeGreaterThan(srcPng.height);

        expect(logger.error).not.toHaveBeenCalled();
    });

    test('expands PNG width to fit long (capped) metadata values', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        const srcPng = new PNG({ width: 20, height: 10 });
        for (let y = 0; y < srcPng.height; y += 1) {
            for (let x = 0; x < srcPng.width; x += 1) {
                const idx = (srcPng.width * y + x) << 2;
                srcPng.data[idx] = 0;
                srcPng.data[idx + 1] = 0;
                srcPng.data[idx + 2] = 255;
                srcPng.data[idx + 3] = 255;
            }
        }
        const srcBuffer = PNG.sync.write(srcPng);

        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: srcBuffer,
        });

        await downloadScreenshot(
            'https://example.com/screenshot.png',
            {
                timestamp: '2025-12-22T12:34:56.000Z',
                eventId: 'evt-1',
                correlationId: 'corr-1',
                payload: {
                    context: {
                        user: 'LAB\\test-user',
                        appId: 'app-1',
                        appName: 'A'.repeat(220),
                        sheetName: 'SHEET',
                    },
                    event: {
                        type: 'screenshot',
                    },
                },
            },
            {
                enable: true,
                downloadTimeoutMs: 15000,
                addInImageMetadata: {
                    enable: true,
                    fields: {
                        appName: true,
                    },
                },
                storageTargets: [
                    {
                        enable: true,
                        type: 'flat',
                        directory: 'screenshots/audit',
                    },
                ],
            },
            logger
        );

        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(2);
        const writtenBuffer = mockFsPromises.writeFile.mock.calls[1][1];
        const outPng = PNG.sync.read(writtenBuffer);

        expect(outPng.width).toBeGreaterThan(srcPng.width);
        expect(outPng.height).toBeGreaterThan(srcPng.height);

        expect(logger.error).not.toHaveBeenCalled();
    });
});

describe('audit-screenshots SSRF protection', () => {
    beforeEach(async () => {
        jest.clearAllMocks();

        const { clearScreenshotSessionCache } =
            await import('../audit-screenshot-session-cache.js');
        clearScreenshotSessionCache({ cleanup: false });
    });

    const logger = {
        info: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
    };

    const baseConfig = {
        enable: true,
        downloadTimeoutMs: 5000,
        storageTargets: [{ enable: true, type: 'flat', directory: '/tmp/screenshots' }],
    };

    test('rejects file:// URLs to prevent SSRF', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const result = await downloadScreenshot(
            'file:///etc/passwd',
            { eventId: 'evt-1', correlationId: 'corr-1' },
            baseConfig,
            logger
        );

        expect(result).toBeNull();
        expect(mockAxios.request).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining("URL scheme 'file:' is not allowed")
        );
    });

    test('rejects ftp:// URLs to prevent SSRF', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const result = await downloadScreenshot(
            'ftp://internal.server/file',
            { eventId: 'evt-2', correlationId: 'corr-2' },
            baseConfig,
            logger
        );

        expect(result).toBeNull();
        expect(mockAxios.request).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining("URL scheme 'ftp:' is not allowed")
        );
    });

    test('rejects non-URL strings to prevent SSRF', async () => {
        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const result = await downloadScreenshot(
            'not-a-valid-url',
            { eventId: 'evt-3', correlationId: 'corr-3' },
            baseConfig,
            logger
        );

        expect(result).toBeNull();
        expect(mockAxios.request).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('URL is not a valid absolute URL')
        );
    });

    test('allows https:// URLs', async () => {
        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: Buffer.alloc(0),
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        // The actual save will fail here (empty buffer → png parse error), but the
        // SSRF check must NOT block the request. We only care that axios.request was called.
        await downloadScreenshot(
            'https://qliksense.example.com/screenshot.png',
            { eventId: 'evt-4', correlationId: 'corr-4', payload: { event: {} } },
            baseConfig,
            logger
        );

        expect(mockAxios.request).toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining('URL scheme'));
    });

    test('allows http:// URLs', async () => {
        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: Buffer.alloc(0),
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        await downloadScreenshot(
            'http://qliksense.example.com/screenshot.png',
            { eventId: 'evt-5', correlationId: 'corr-5', payload: { event: {} } },
            baseConfig,
            logger
        );

        expect(mockAxios.request).toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining('URL scheme'));
    });

    test('passes maxRedirects: 0 to axios to prevent redirect-induced SSRF', async () => {
        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: Buffer.alloc(0),
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        await downloadScreenshot(
            'https://qliksense.example.com/screenshot.png',
            { eventId: 'evt-6', correlationId: 'corr-6', payload: { event: {} } },
            baseConfig,
            logger
        );

        expect(mockAxios.request).toHaveBeenCalled();
        const callArgs = mockAxios.request.mock.calls[0][0];
        expect(callArgs.maxRedirects).toBe(0);
    });

    test('follows allowed screenshot redirects manually and carries Qlik session cookie', async () => {
        let callCount = 0;
        mockAxios.request.mockImplementation(async () => {
            callCount += 1;

            if (callCount === 1) {
                return {
                    status: 302,
                    headers: {
                        location: '/redirected/screenshot.png',
                        'set-cookie': ['X-Qlik-Session-qlik=SESSION123; Path=/; HttpOnly'],
                    },
                    data: Buffer.alloc(0),
                };
            }

            return {
                status: 200,
                headers: { 'content-type': 'image/png' },
                data: Buffer.from('png-bytes'),
            };
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        await downloadScreenshot(
            'https://qliksense.example.com/screenshot.png?foo=bar',
            { eventId: 'evt-redirect', correlationId: 'corr-redirect', payload: { event: {} } },
            { ...baseConfig, allowedImageDownloadHosts: ['qliksense.example.com'] },
            logger
        );

        expect(mockAxios.request).toHaveBeenCalledTimes(2);
        expect(mockAxios.request.mock.calls[0][0].maxRedirects).toBe(0);
        expect(mockAxios.request.mock.calls[1][0].url).toBe(
            'https://qliksense.example.com/redirected/screenshot.png'
        );
        expect(mockAxios.request.mock.calls[1][0].headers).toEqual({
            Cookie: 'X-Qlik-Session-qlik=SESSION123',
        });
        expect(mockFsPromises.writeFile).toHaveBeenCalledTimes(1);
        expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('following redirect'));
        expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining('redirect blocked'));
    });

    test('blocks screenshot redirects to hosts outside allowedImageDownloadHosts', async () => {
        mockAxios.request.mockResolvedValue({
            status: 302,
            headers: { location: 'https://internal.example.local/screenshot.png' },
            data: Buffer.alloc(0),
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const result = await downloadScreenshot(
            'https://qliksense.example.com/screenshot.png',
            {
                eventId: 'evt-redirect-blocked',
                correlationId: 'corr-redirect-blocked',
                payload: { event: {} },
            },
            { ...baseConfig, allowedImageDownloadHosts: ['qliksense.example.com'] },
            logger
        );

        expect(result).toBeNull();
        expect(mockAxios.request).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('redirect blocked reason=host-not-allowed')
        );
    });

    test('blocks screenshot redirects when allowedImageDownloadHosts is explicitly empty', async () => {
        mockAxios.request.mockResolvedValue({
            status: 302,
            headers: { location: '/redirected/screenshot.png' },
            data: Buffer.alloc(0),
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        const result = await downloadScreenshot(
            'https://qliksense.example.com/screenshot.png',
            {
                eventId: 'evt-empty-redirect-list',
                correlationId: 'corr-empty-redirect-list',
                payload: { event: {} },
            },
            { ...baseConfig, allowedImageDownloadHosts: [] },
            logger
        );

        expect(result).toBeNull();
        expect(mockAxios.request).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
            expect.stringContaining('redirect blocked reason=host-not-allowed')
        );
    });

    test('passes maxContentLength to axios to bound downloaded image size', async () => {
        mockAxios.request.mockResolvedValue({
            status: 200,
            headers: { 'content-type': 'image/png' },
            data: Buffer.alloc(0),
        });

        const { downloadScreenshot } = await import('../audit-screenshots.js');

        await downloadScreenshot(
            'https://qliksense.example.com/screenshot.png',
            { eventId: 'evt-7', correlationId: 'corr-7', payload: { event: {} } },
            baseConfig,
            logger
        );

        expect(mockAxios.request).toHaveBeenCalled();
        const callArgs = mockAxios.request.mock.calls[0][0];
        // 50 MB = 50 * 1024 * 1024
        expect(callArgs.maxContentLength).toBeGreaterThan(0);
        expect(callArgs.maxContentLength).toBeLessThanOrEqual(50 * 1024 * 1024);
    });
});

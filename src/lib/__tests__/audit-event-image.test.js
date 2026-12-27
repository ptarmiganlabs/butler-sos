import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import pngjs from 'pngjs';

const { PNG } = pngjs;

/**
 * The route that takes a screenshot event together with its image, tested over real HTTP with the
 * server as Butler SOS sets it up, and the real screenshot storage. Only the config, the log and the event destinations are stand-ins.
 */

const SCREENSHOTS = 'Butler-SOS.auditEvents.destination.screenshots';
/** @type {Record<string, unknown>} */
let config = {};
const logger = {
    debug: jest.fn(),
    verbose: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    isLevelEnabled: jest.fn().mockReturnValue(false),
};
const mockGlobals = {
    logger,
    config: {
        has: jest.fn((key) => key in config),
        get: jest.fn((key) => config[key]),
    },
    /**
     * Turns an error into text for the log.
     *
     * @param {unknown} err The error.
     * @returns {string} Its message.
     */
    getErrorMessage: (err) => (err instanceof Error ? err.message : String(err)),
    getLoggingLevel: () => 'info',
    appVersion: '15.9.0',
    auditEventsQueueManager: null,
};
const writeAuditEventToDestinations = jest.fn();

jest.unstable_mockModule('../../globals.js', () => ({ default: mockGlobals }));
jest.unstable_mockModule('../audit-destinations/index.js', () => ({
    writeAuditEventToDestinations,
}));

const { setupAuditEventsApiServer, stopAuditEventsApiServer } =
    await import('../audit-events-api.js');
const {
    createImageRoom,
    createReceivedImages,
    IMAGE_UPLOAD_BODY_LIMIT,
    MAX_IMAGE_BYTES,
    MAX_IMAGE_MEMORY_BYTES,
    readImageUpload,
} = await import('../audit-event-image.js');

const TXN = 'b0000000-0000-4000-8000-000000000001';
let directory;
let base;
/** @type {http.Server} */
let httpServer;

/**
 * Makes a PNG where every pixel says where it is, so that a wrong crop shows.
 *
 * @param {number} width Width in pixels.
 * @param {number} height Height in pixels.
 * @param {number} [deflateLevel] 0 stores the pixels uncompressed, for a large file.
 * @returns {Buffer} The PNG.
 */
function png(width, height, deflateLevel = 9) {
    const image = new PNG({ width, height });
    for (let i = 0; i < width * height; i += 1) {
        image.data.set([i % width, Math.floor(i / width), (i * 7) % 251, 255], i * 4);
    }
    return PNG.sync.write(image, { deflateLevel });
}

/**
 * Makes the envelope of a screenshot event.
 *
 * @param {object} [event] Fields to add to `payload.event`.
 * @param {object} [envelope] Fields to add to the envelope.
 * @returns {object} The envelope.
 */
function envelopeOf(event = {}, envelope = {}) {
    return {
        schemaVersion: 1,
        eventId: randomUUID(),
        correlationId: TXN,
        timestamp: '2026-12-18T10:00:00.000Z',
        type: 'screenshot.image.received',
        source: { kind: 'qlik-sense-extension', name: 'audit-qs', version: '0.7.0' },
        payload: {
            context: { user: 'LAB\\goran', appName: 'App' },
            event: { objectId: 'abc', selectionTxnId: TXN, crop: null, ...event },
        },
        ...envelope,
    };
}

/**
 * Sends an event with its image, as a browser does.
 *
 * @param {object | string} envelope The envelope, or the text to send in its place.
 * @param {Buffer} image The image.
 * @param {Record<string, string>} [headers] Headers to add.
 * @returns {Promise<{ status: number, body: object }>} The answer.
 */
async function sendImage(envelope, image, headers = {}) {
    const form = new FormData();
    form.append('envelope', typeof envelope === 'string' ? envelope : JSON.stringify(envelope));
    form.append('image', new Blob([image], { type: 'image/png' }), 'capture.png');
    const res = await fetch(`${base}/api/v1/audit-event-image`, {
        method: 'POST',
        body: form,
        headers: { 'X-Audit-QS-Version': '0.7.0', ...headers },
    });
    return { status: res.status, body: await res.json() };
}

/**
 * Sends an event as JSON, without an image.
 *
 * @param {object} envelope The envelope.
 * @param {string} [route] The route.
 * @returns {Promise<{ status: number, body: object }>} The answer.
 */
async function sendJson(envelope, route = '/api/v1/audit-event') {
    const res = await fetch(`${base}${route}`, {
        method: 'POST',
        body: JSON.stringify(envelope),
        headers: { 'Content-Type': 'application/json', 'X-Audit-QS-Version': '0.7.0' },
    });
    return { status: res.status, body: await res.json() };
}

/**
 * Asks the server what it can do.
 *
 * @returns {Promise<object>} The `capabilities` of the connection test's answer.
 */
async function capabilities() {
    return (await (await fetch(`${base}/api/v1/test-connection`)).json()).capabilities;
}

/**
 * Starts the audit API, on a port that is free.
 *
 * @param {string} [apiToken] The API token it asks for, if any.
 * @returns {Promise<void>}
 */
async function start(apiToken = '') {
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve));

    Object.assign(config, {
        'Butler-SOS.auditEvents.enable': true,
        'Butler-SOS.auditEvents.host': '127.0.0.1',
        'Butler-SOS.auditEvents.port': port,
        'Butler-SOS.auditEvents.apiToken': apiToken,
        'Butler-SOS.auditEvents.cors.allowedOrigins': ['*'],
        'Butler-SOS.auditEvents.rateLimit': { enable: true, maxPerMinute: 300 },
    });
    const createServer = jest.spyOn(http, 'createServer');
    await setupAuditEventsApiServer();
    httpServer = createServer.mock.results[0].value;
    createServer.mockRestore();
    // Left out of what the tests look at: the server's own start-up lines.
    logger.warn.mockClear();
    base = `http://127.0.0.1:${port}`;
}

/**
 * A stand-in for the audit events queue, which runs its events when told to.
 *
 * @returns {object} The queue, with the events that wait in `waiting`.
 */
function heldQueue() {
    const waiting = [];
    return {
        waiting,
        checkRateLimit: jest.fn(() => true),
        handleRateLimitDrop: jest.fn(),
        handleSizeDrop: jest.fn(),
        addToQueue: jest.fn(async (run) => {
            waiting.push(run);
            return true;
        }),
    };
}

beforeEach(async () => {
    jest.clearAllMocks();
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'audit-event-image-'));
    config = {
        [`${SCREENSHOTS}.enable`]: true,
        [`${SCREENSHOTS}.storageTargets`]: [{ enable: true, type: 'flat', directory }],
    };
    mockGlobals.auditEventsQueueManager = null;
});

afterEach(async () => {
    jest.restoreAllMocks();
    const stopped = stopAuditEventsApiServer();
    // The rest of a refused upload may still be arriving, and a stop would wait for it.
    httpServer?.closeAllConnections();
    await stopped;
    await fs.rm(directory, { recursive: true, force: true });
});

describe('an event with its image', () => {
    test('is stored under the name a downloaded screenshot gets, and recorded with its path', async () => {
        await start();
        const image = png(40, 30);
        const envelope = envelopeOf({ objectData: { objectType: 'kpi' } });

        const res = await sendImage(envelope, image);

        expect(res).toMatchObject({
            status: 202,
            body: { status: 'accepted', outcome: 'processed' },
        });
        const file = path.join(
            directory,
            `20261218T100000.000Z_${envelope.eventId}_${envelope.correlationId}.png`
        );
        expect(await fs.readdir(directory)).toEqual([path.basename(file)]);
        expect((await fs.readFile(file)).equals(image)).toBe(true);
        expect(writeAuditEventToDestinations.mock.calls).toEqual([
            [envelope, { screenshot: { savedPaths: [file] } }],
        ]);
    });

    test('is cropped and gets its metadata copy exactly as a downloaded one', async () => {
        config[`${SCREENSHOTS}.addInImageMetadata`] = { enable: true, eventId: true, user: true };
        config[`${SCREENSHOTS}.allowedImageDownloadHosts`] = ['127.0.0.1'];
        const image = png(60, 90);
        const sense = http.createServer((_req, res) => {
            res.writeHead(200, { 'Content-Type': 'image/png' }).end(image);
        });
        await new Promise((resolve) => sense.listen(0, '127.0.0.1', resolve));
        await start();
        const crop = { top: 5, left: 3, width: 50, height: 40 };
        const eventId = randomUUID();
        const read = async () => {
            const files = (await fs.readdir(directory)).sort();
            return Promise.all(
                files.map(async (f) => [
                    f,
                    (await fs.readFile(path.join(directory, f))).toString('base64'),
                ])
            );
        };

        const link = envelopeOf(
            { crop, screenshotUrl: `http://127.0.0.1:${sense.address().port}/tempcontent/x.png` },
            { eventId, type: 'screenshot.url.received' }
        );
        expect((await sendJson(link)).status).toBe(202);
        const downloaded = await read();
        await Promise.all(downloaded.map(([f]) => fs.rm(path.join(directory, f))));
        expect((await sendImage(envelopeOf({ crop }, { eventId }), image)).status).toBe(202);
        const received = await read();
        sense.close();

        expect(downloaded).toHaveLength(2);
        expect(received).toEqual(downloaded);
        const stored = PNG.sync.read(Buffer.from(received[0][1], 'base64'));
        expect([stored.width, stored.height, ...stored.data.subarray(0, 2)]).toEqual([
            50, 40, 3, 5,
        ]);
    });

    test('is stored without allowedImageDownloadHosts, because nothing is downloaded', async () => {
        await start();

        await sendImage(envelopeOf(), png(4, 4));

        expect(await fs.readdir(directory)).toHaveLength(1);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('may be larger than the 1 MiB that a JSON event is limited to', async () => {
        await start();
        const image = Buffer.concat([png(4, 4), Buffer.alloc(3 * 1024 * 1024)]);

        expect((await sendImage(envelopeOf(), image)).status).toBe(202);

        const [file] = await fs.readdir(directory);
        expect((await fs.stat(path.join(directory, file))).size).toBe(image.length);
    });

    test('is recorded without a file when screenshots are switched off', async () => {
        config[`${SCREENSHOTS}.enable`] = false;
        await start();
        const envelope = envelopeOf();

        expect((await sendImage(envelope, png(4, 4))).status).toBe(202);

        expect(await fs.readdir(directory)).toEqual([]);
        expect(writeAuditEventToDestinations.mock.calls).toEqual([[envelope, {}]]);
    });

    test('is still recorded when its image can not be written, after three attempts', async () => {
        await start();
        const writeFile = jest.spyOn(fs, 'writeFile').mockRejectedValue(new Error('disk full'));
        const envelope = envelopeOf();

        expect((await sendImage(envelope, png(4, 4))).status).toBe(202);

        expect(writeFile).toHaveBeenCalledTimes(3);
        expect(logger.error.mock.calls.flat().join()).toContain('could not be stored after 3');
        expect(writeAuditEventToDestinations.mock.calls).toEqual([[envelope, {}]]);
    });

    test('is written on a later attempt when the first one fails', async () => {
        await start();
        jest.spyOn(fs, 'writeFile').mockRejectedValueOnce(new Error('busy'));

        await sendImage(envelopeOf(), png(4, 4));

        expect(await fs.readdir(directory)).toHaveLength(1);
        expect(logger.error).not.toHaveBeenCalled();
    });

    test('never has its image written to the log', async () => {
        logger.isLevelEnabled.mockReturnValue(true);
        await start();

        await sendImage(envelopeOf(), png(200, 200, 0));

        const longest = Math.max(
            ...Object.values(logger)
                .flatMap((log) => log.mock.calls.flat())
                .map((line) => String(line).length)
        );
        expect(longest).toBeLessThan(2000);
        logger.isLevelEnabled.mockReturnValue(false);
    });
});

describe('an upload that can not be used', () => {
    test.each([
        [
            'is not a PNG',
            () => [envelopeOf(), Buffer.from('<html>Sign in</html>')],
            422,
            'not a PNG',
        ],
        ['is empty', () => [envelopeOf(), Buffer.alloc(0)], 422, 'not a PNG'],
        [
            'is a PNG of no size',
            () => {
                const image = png(4, 4);
                image.writeUInt32BE(0, 16);
                return [envelopeOf(), image];
            },
            422,
            'not a PNG',
        ],
        [
            'is too large',
            () => [envelopeOf(), Buffer.alloc(MAX_IMAGE_BYTES + 1)],
            413,
            'image is larger',
        ],
        [
            'comes with an envelope that is too large',
            () => [envelopeOf({ filler: 'x'.repeat(1024 * 1024) }), png(4, 4)],
            413,
            'envelope is larger',
        ],
        ['comes with an envelope that is not JSON', () => ['{', png(4, 4)], 400, 'not valid JSON'],
    ])('an image that %s', async (_name, build, status, reason) => {
        await start();

        const res = await sendImage(...build());

        expect(res.status).toBe(status);
        expect(res.body).toMatchObject({ status: 'error', outcome: 'dropped' });
        expect(res.body.reason).toContain(reason);
        expect(logger.warn.mock.calls.flat().join()).toContain(reason);
        expect(await fs.readdir(directory)).toEqual([]);
        expect(writeAuditEventToDestinations).not.toHaveBeenCalled();
    });

    test.each([
        ['a body that is cut off', 'multipart/form-data; boundary=x', '--x\r\nContent-Dispo'],
        ['no boundary', 'multipart/form-data', 'x'],
        ['no parts', 'multipart/form-data; boundary=x', '--x--\r\n'],
        [
            'two images',
            'multipart/form-data; boundary=x',
            ['envelope"', 'image"; filename="a"', 'image"; filename="b"']
                .map((n) => `--x\r\nContent-Disposition: form-data; name="${n}\r\n\r\n{}\r\n`)
                .join('') + '--x--\r\n',
        ],
        [
            'an image sent as text',
            'multipart/form-data; boundary=x',
            ['envelope"', 'image"']
                .map((n) => `--x\r\nContent-Disposition: form-data; name="${n}\r\n\r\n{}\r\n`)
                .join('') + '--x--\r\n',
        ],
        [
            'an envelope sent as a file',
            'multipart/form-data; boundary=x',
            ['envelope"; filename="a"', 'image"; filename="b"']
                .map((n) => `--x\r\nContent-Disposition: form-data; name="${n}\r\n\r\n{}\r\n`)
                .join('') + '--x--\r\n',
        ],
    ])('%s is answered with 400', async (_name, contentType, body) => {
        expect(await readImageUpload(Buffer.from(body), contentType, JSON.parse)).toEqual({
            problem: { statusCode: 400, reason: expect.any(String) },
        });
    });

    test.each([
        ['eventId is not a UUID', envelopeOf({}, { eventId: 'x' }), 422],
        ['the crop has no width', envelopeOf({ crop: { width: 0, height: 4 } }), 422],
        ['selectionTxnId is missing', envelopeOf({ selectionTxnId: undefined }), 422],
        ['there is no event', envelopeOf({}, { payload: {} }), 422],
        ['the timestamp is missing', envelopeOf({}, { timestamp: undefined }), 400],
        ['it is another event type', envelopeOf({}, { type: 'event.bookmark' }), 422],
        ['it is the link event', envelopeOf({}, { type: 'screenshot.url.received' }), 422],
    ])('the envelope is checked like any other event: %s', async (_name, envelope, status) => {
        await start();

        expect((await sendImage(envelope, png(4, 4))).status).toBe(status);

        expect(await fs.readdir(directory)).toEqual([]);
        expect(writeAuditEventToDestinations).not.toHaveBeenCalled();
    });

    test('is refused from an Audit.qs version that is not compatible', async () => {
        await start();

        const res = await sendImage(envelopeOf(), png(4, 4), { 'X-Audit-QS-Version': '0.9.0' });

        expect(res).toMatchObject({
            status: 422,
            body: { reason: 'Incompatible Audit.qs version' },
        });
    });
});

describe('an envelope that is JSON, but no event', () => {
    test.each([
        ['null', 'null'],
        ['a list', '[]'],
        ['a text', '"x"'],
        ['a number', '5'],
    ])('is refused when it is %s', async (_name, envelope) => {
        await start();

        const res = await sendImage(envelope, png(4, 4));

        expect(res).toMatchObject({ status: 400, body: { outcome: 'dropped' } });
        expect(writeAuditEventToDestinations).not.toHaveBeenCalled();
    });

    test.each([
        ['__proto__', '{"__proto__":{"x":1},'],
        ['constructor.prototype', '{"constructor":{"prototype":{"x":1}},'],
    ])('is refused on both routes when it has a %s key', async (_name, key) => {
        await start();
        const text = key + JSON.stringify(envelopeOf()).slice(1);

        expect((await sendImage(text, png(4, 4))).status).toBe(400);
        const json = await fetch(`${base}/api/v1/audit-event`, {
            method: 'POST',
            body: text,
            headers: { 'Content-Type': 'application/json' },
        });
        expect(json.status).toBe(400);
        expect(writeAuditEventToDestinations).not.toHaveBeenCalled();
    });
});

test('parts that Butler SOS does not know are ignored, in any order', async () => {
    await start();
    const form = new FormData();
    form.append('note', 'x');
    form.append('image', new Blob([png(4, 4)], { type: 'image/png' }), 'capture.png');
    form.append('other', new Blob([Buffer.from('<html>')]), 'other.html');
    form.append('envelope', JSON.stringify(envelopeOf()));

    const res = await fetch(`${base}/api/v1/audit-event-image`, { method: 'POST', body: form });

    expect(res.status).toBe(202);
    expect(await fs.readdir(directory)).toHaveLength(1);
    expect(writeAuditEventToDestinations).toHaveBeenCalledTimes(1);
});

describe('the routes keep to their own bodies and event types', () => {
    test('the JSON route refuses the image event type, which has no image there', async () => {
        await start();

        expect((await sendJson(envelopeOf())).status).toBe(422);
        expect(writeAuditEventToDestinations).not.toHaveBeenCalled();
    });

    test('the JSON route refuses a multipart body, and the image route a JSON one', async () => {
        await start();
        const form = new FormData();
        form.append('envelope', JSON.stringify(envelopeOf()));

        const multipart = await fetch(`${base}/api/v1/audit-event`, { method: 'POST', body: form });

        expect(multipart.status).toBe(400);
        expect((await sendJson(envelopeOf(), '/api/v1/audit-event-image')).status).toBe(400);
    });

    test('both answer a bad envelope alike, with the security headers', async () => {
        await start();
        const form = new FormData();
        form.append('envelope', '{}');
        form.append('image', new Blob([png(4, 4)]), 'capture.png');

        const answers = await Promise.all([
            fetch(`${base}/api/v1/audit-event`, {
                method: 'POST',
                body: '{}',
                headers: { 'Content-Type': 'application/json' },
            }),
            fetch(`${base}/api/v1/audit-event-image`, { method: 'POST', body: form }),
        ]);

        for (const res of answers) {
            expect(res.status).toBe(400);
            expect(res.headers.get('x-content-type-options')).toBe('nosniff');
            expect(await res.json()).toMatchObject({
                outcome: 'dropped',
                reason: 'Schema validation failed',
            });
        }
    });

    test('both count towards the same rate limit', async () => {
        await start();
        const statuses = [];
        for (let i = 0; i < 151; i += 1) {
            statuses.push((await sendJson({})).status, (await sendImage('{', png(1, 1))).status);
        }
        expect(statuses.slice(0, 300).every((status) => status === 400)).toBe(true);
        expect(statuses.slice(300)).toEqual([429, 429]);
    });
});

describe('the API token', () => {
    test('is needed, and is checked before the body is read', async () => {
        await start('secret');
        // A body that would be refused with 400 if it were read.
        const send = (headers) =>
            fetch(`${base}/api/v1/audit-event-image`, {
                method: 'POST',
                body: 'x',
                headers: { 'Content-Type': 'multipart/form-data; boundary=x', ...headers },
            });

        expect((await send({})).status).toBe(401);
        expect((await send({ Authorization: 'Bearer wrong' })).status).toBe(401);
        expect((await send({ Authorization: 'Bearer secret' })).status).toBe(400);
    });

    test('lets the upload through when it is right', async () => {
        await start('secret');

        const res = await sendImage(envelopeOf(), png(4, 4), { Authorization: 'Bearer secret' });

        expect(res.status).toBe(202);
    });

    test('is not asked for in the preflight request a browser sends first', async () => {
        await start('secret');

        const res = await fetch(`${base}/api/v1/audit-event-image`, {
            method: 'OPTIONS',
            headers: {
                Origin: 'https://sense.example.com',
                'Access-Control-Request-Method': 'POST',
                'Access-Control-Request-Headers': 'authorization,x-audit-qs-version',
            },
        });

        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-headers')).toContain('x-audit-qs-version');
    });
});

describe('the connection test tells Audit.qs whether images are taken', () => {
    test('with the largest size, when they would be stored', async () => {
        await start();
        expect(await capabilities()).toEqual({
            auditEventImage: { maxImageBytes: MAX_IMAGE_BYTES },
        });
    });

    test.each([
        ['screenshots are switched off', { [`${SCREENSHOTS}.enable`]: false }],
        ['there is nowhere to store them', { [`${SCREENSHOTS}.storageTargets`]: null }],
        [
            'every place to store them is switched off',
            {
                [`${SCREENSHOTS}.storageTargets`]: [
                    { enable: false, type: 'flat', directory: 'x' },
                ],
            },
        ],
    ])('not when %s', async (_name, settings) => {
        Object.assign(config, settings);
        await start();
        expect(await capabilities()).toEqual({});
    });
});

describe('an event that is sent twice', () => {
    test('is stored once when its image came the first time', async () => {
        await start();
        const envelope = envelopeOf();
        const link = {
            ...envelope,
            type: 'screenshot.url.received',
            payload: {
                ...envelope.payload,
                event: { ...envelope.payload.event, screenshotUrl: 'https://sense/x.png' },
            },
        };

        const statuses = [
            (await sendImage(envelope, png(4, 4))).status,
            (await sendImage(envelope, png(4, 4))).status,
            (await sendJson(link)).status,
        ];

        expect(statuses).toEqual([202, 202, 202]);
        expect(writeAuditEventToDestinations).toHaveBeenCalledTimes(1);
    });

    test('is taken with its image when only its link came before', async () => {
        await start();
        const envelope = envelopeOf();
        const link = envelopeOf(
            { screenshotUrl: 'https://sense/x.png' },
            { eventId: envelope.eventId, type: 'screenshot.url.received' }
        );

        await sendJson(link);
        await sendImage(envelope, png(4, 4));

        expect(await fs.readdir(directory)).toHaveLength(1);
        expect(writeAuditEventToDestinations).toHaveBeenCalledTimes(2);

        // The same through the queue.
        mockGlobals.auditEventsQueueManager = heldQueue();
        link.eventId = randomUUID();
        await sendJson(link);
        await sendImage({ ...envelope, eventId: link.eventId }, png(4, 4));

        expect(mockGlobals.auditEventsQueueManager.waiting).toHaveLength(2);
    });

    test.each([
        ['the queue was full', async () => false],
        [
            'the queue failed',
            async () => {
                throw new Error('queue');
            },
        ],
    ])('is taken the second time when %s the first time', async (_name, addToQueue) => {
        const queue = heldQueue();
        queue.addToQueue.mockImplementationOnce(addToQueue);
        mockGlobals.auditEventsQueueManager = queue;
        await start();
        const envelope = envelopeOf();

        expect((await sendImage(envelope, png(4, 4))).status).toBeGreaterThanOrEqual(500);
        expect((await sendImage(envelope, png(4, 4))).status).toBe(202);

        expect(queue.waiting).toHaveLength(1);
    });

    test('is taken the second time when handling it failed the first time', async () => {
        await start();
        writeAuditEventToDestinations.mockRejectedValueOnce(new Error('destination'));
        const envelope = envelopeOf();

        expect((await sendImage(envelope, png(4, 4))).status).toBe(500);
        expect((await sendImage(envelope, png(4, 4))).status).toBe(202);
        expect(writeAuditEventToDestinations).toHaveBeenCalledTimes(2);
    });

    test('is remembered for a while, and not for ever', () => {
        const now = jest.spyOn(Date, 'now').mockReturnValue(0);
        const received = createReceivedImages();
        received.add('a');
        now.mockReturnValue(10 * 60_000);
        received.add('b');
        expect([received.has('a'), received.has('b'), received.has('c')]).toEqual([
            true,
            true,
            false,
        ]);

        now.mockReturnValue(16 * 60_000);
        expect([received.has('a'), received.has('b')]).toEqual([false, true]);

        for (let i = 0; i < 10_000; i += 1) received.add(`n${i}`);
        expect([received.has('b'), received.has('n0'), received.has('n9999')]).toEqual([
            false,
            true,
            true,
        ]);
    });
});

describe('text from the event, in the log', () => {
    /** A line break and the two other kinds that some programs show as one, before a made-up line. */
    const BREAK = '\n\u0085\u2028error: made up';
    /** Text in every field that the event may have any text in, and in the names of fields. */
    const event = {
        objectId: `abc${BREAK}`,
        dataStateId: `1${BREAK}`,
        width: `400${BREAK}`,
        height: `300${BREAK}`,
        title: `Sales${BREAK}`,
        objectData: { objectType: `table${BREAK}`, dimensions: [{ label: `Year${BREAK}` }] },
        [`field${BREAK}`]: 1,
    };
    const payload = {
        context: {
            user: `LAB\\goran${BREAK}`,
            appName: `App${BREAK}`,
            sheetId: `s${BREAK}`,
            sheetName: `Sheet${BREAK}`,
        },
        event: { ...envelopeOf().payload.event, ...event },
        [`part${BREAK}`]: 1,
    };

    beforeEach(() => logger.isLevelEnabled.mockReturnValue(true));
    afterEach(() => logger.isLevelEnabled.mockReturnValue(false));

    /**
     * Everything that has been logged.
     *
     * @returns {string[]} One text for each call to the logger.
     */
    const logged = () =>
        ['debug', 'verbose', 'info', 'warn', 'error'].flatMap((level) =>
            logger[level].mock.calls.map((args) => args.map(String).join(' '))
        );

    /** Checks that the made-up line was logged, and never as a line of its own. */
    function expectOneLineEach() {
        expect(logged().some((line) => line.includes('error: made up'))).toBe(true);
        expect(logged().filter((line) => /[\p{Cc}\u2028\u2029]/u.test(line))).toEqual([]);
    }

    test.each([
        ['is stored', 202, {}, {}],
        ['is stored with its metadata copy', 202, {}, { addInImageMetadata: true }],
        ['is not stored, as screenshots are switched off', 202, {}, { enable: false }],
        ['has a type that is not known', 422, { type: `event.x${BREAK}` }, {}],
        ['has an id that is not a UUID', 422, { eventId: `1${BREAK}` }, {}],
        [
            'has an app id that is not a UUID',
            422,
            { payload: { ...payload, context: { appId: `1${BREAK}` } } },
            {},
        ],
        [
            'comes from a version that is not known',
            422,
            {
                source: {
                    kind: 'qlik-sense-extension',
                    name: 'audit-qs',
                    version: `0.9.0${BREAK}`,
                },
            },
            {},
        ],
        [
            'has a payload that is not valid',
            422,
            { payload: { ...payload, event: { ...event, selectionTxnId: `1${BREAK}` } } },
            {},
        ],
        ['has no payload', 400, { payload: undefined, [`part${BREAK}`]: 1 }, {}],
    ])('stays on one line when the event %s', async (_name, status, envelope, settings) => {
        await start();
        if (settings.enable === false) config[`${SCREENSHOTS}.enable`] = false;
        if (settings.addInImageMetadata) {
            config[`${SCREENSHOTS}.addInImageMetadata`] = {
                enable: true,
                user: true,
                appName: true,
                sheetName: true,
            };
        }

        // Without the header, the version is taken from the event.
        const res = await sendImage(
            envelopeOf({}, { correlationId: `c${BREAK}`, payload, ...envelope }),
            png(4, 4),
            { 'X-Audit-QS-Version': '' }
        );

        expect(res.status).toBe(status);
        expectOneLineEach();
    });

    test('stays on one line when the image can not be written', async () => {
        await start();
        jest.spyOn(fs, 'writeFile').mockRejectedValue(new Error('disk full'));

        await sendImage(envelopeOf({}, { payload }), png(4, 4));

        expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('disk full'));
        expectOneLineEach();
    }, 10_000);

    test.each([
        ['selection.state.changed', { details: { field: `Year${BREAK}` } }],
        ['app.model.validated', {}],
        ['screenshot.url.received', { screenshotUrl: 'https://sense.example.com/a.png' }],
        ['event.unsupported.visualization', { vizType: `x${BREAK}`, trigger: `t${BREAK}` }],
        ['object.view.duration', { durationMs: 1, enteredAt: `a${BREAK}`, leftAt: `b${BREAK}` }],
        [`event.custom`, {}],
    ])('stays on one line on the JSON route too, for %s', async (type, fields) => {
        await start();

        await sendJson(
            envelopeOf(
                {},
                { type, payload: { ...payload, event: { ...payload.event, ...fields } } }
            )
        );

        expectOneLineEach();
    });

    test('stays on one line when the body is not JSON', async () => {
        await start();

        const res = await fetch(`${base}/api/v1/audit-event`, {
            method: 'POST',
            body: `{"type": "x",${BREAK}`,
            headers: { 'Content-Type': 'application/json' },
        });

        expect(res.status).toBe(400);
        expect(logged().filter((line) => /[\p{Cc}\u2028\u2029]/u.test(line))).toEqual([]);
    });

    test('stays on one line on the JSON route too, when the event is refused', async () => {
        await start();

        const res = await sendJson(
            envelopeOf({}, { type: `event.x${BREAK}`, eventId: `1${BREAK}`, payload })
        );

        expect(res.status).toBe(422);
        expectOneLineEach();
    });
});

describe('images that wait in the queue', () => {
    test('take no more room once they have been handled, also without a queue', async () => {
        config[`${SCREENSHOTS}.enable`] = false;
        await start();
        const image = Buffer.concat([png(4, 4), Buffer.alloc(MAX_IMAGE_BYTES - 1000)]);
        const statuses = new Set();

        for (let bytes = 0; bytes <= MAX_IMAGE_MEMORY_BYTES; bytes += image.length) {
            statuses.add((await sendImage(envelopeOf(), image)).status);
        }

        expect([...statuses]).toEqual([202]);
    });

    test('are counted in bytes, and refused with 503 when there are too many', async () => {
        const queue = heldQueue();
        mockGlobals.auditEventsQueueManager = queue;
        await start();
        const image = Buffer.concat([png(4, 4), Buffer.alloc(MAX_IMAGE_BYTES - 1000)]);
        const room = Math.floor(MAX_IMAGE_MEMORY_BYTES / image.length);

        // One that the queue turns away takes no room.
        queue.addToQueue.mockResolvedValueOnce(false);
        expect((await sendImage(envelopeOf(), image)).body.reason).toBe('Event queue is full');
        for (let i = 0; i < room; i += 1) {
            expect((await sendImage(envelopeOf(), image)).status).toBe(202);
        }
        const refused = envelopeOf();
        expect(await sendImage(refused, image)).toMatchObject({
            status: 503,
            body: { outcome: 'dropped', reason: 'Too many images waiting' },
        });
        // In the queue's metrics, like the other events that never got into it.
        expect(queue.handleSizeDrop).toHaveBeenCalledTimes(1);
        // Events without an image still get in.
        expect((await sendJson(envelopeOf({}, { type: 'event.bookmark' }))).status).toBe(202);

        // Room again once one has been handled, whether or not that went well.
        writeAuditEventToDestinations.mockRejectedValueOnce(new Error('destination'));
        await expect(queue.waiting.shift()()).rejects.toThrow('destination');
        expect((await sendImage(refused, image)).status).toBe(202);
        expect((await sendImage(envelopeOf(), image)).status).toBe(503);
    }, 30_000);
});

/**
 * Starts an upload that doesn't end: the headers, and a first piece of the body.
 *
 * @param {string} size The header that says how large the body is, or that it comes in pieces.
 * @returns {Promise<net.Socket>} The connection.
 */
async function startUpload(size) {
    const socket = net.connect(Number(new URL(base).port), '127.0.0.1');
    // The tests end it from either side.
    socket.on('error', () => undefined);
    await new Promise((resolve) => socket.once('connect', resolve));
    const part = '--x\r\nContent-Disposition: form-data; name="envelope"\r\n\r\n{';
    const chunked = size.startsWith('Transfer-Encoding');
    socket.write(
        'POST /api/v1/audit-event-image HTTP/1.1\r\nHost: x\r\nX-Audit-QS-Version: 0.7.0\r\n' +
            `Content-Type: multipart/form-data; boundary=x\r\n${size}\r\n\r\n` +
            (chunked ? `${part.length.toString(16)}\r\n${part}\r\n` : part)
    );
    return socket;
}

/**
 * Waits until something holds, for at most two seconds.
 *
 * @param {() => Promise<boolean>} holds Tells whether it does.
 * @returns {Promise<boolean>} Whether it did in the end.
 */
async function eventually(holds) {
    for (let i = 0; i < 40; i += 1) {
        if (await holds()) return true;
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return false;
}

describe('uploads that are arriving', () => {
    test.each([
        ['say how large they are', `Content-Length: ${MAX_IMAGE_BYTES}`, MAX_IMAGE_BYTES],
        ['do not say how large they are', 'Transfer-Encoding: chunked', IMAGE_UPLOAD_BODY_LIMIT],
    ])('take room before they are read, when they %s', async (_name, size, bytes) => {
        await start();
        const room = Math.floor(MAX_IMAGE_MEMORY_BYTES / bytes);
        const sockets = await Promise.all(Array.from({ length: room }, () => startUpload(size)));
        // What is left is less than one of them, and the next upload asks for more than that.
        const image = Buffer.concat([png(4, 4), Buffer.alloc(MAX_IMAGE_BYTES - 1000)]);
        const isRefused = async () => (await sendImage(envelopeOf(), image)).status === 503;

        expect(await eventually(isRefused)).toBe(true);
        expect(logger.warn.mock.calls.flat().join()).toContain(
            'Dropped audit event with image - Too many images waiting'
        );
        // Events without an image still get in.
        expect((await sendJson(envelopeOf({}, { type: 'event.bookmark' }))).status).toBe(202);

        // The room comes back when the users give up.
        sockets.forEach((socket) => socket.destroy());
        expect(await eventually(async () => !(await isRefused()))).toBe(true);
    });

    test('are asked for the token first, also when there is no room', async () => {
        await start('secret');
        const room = Math.floor(MAX_IMAGE_MEMORY_BYTES / MAX_IMAGE_BYTES);
        const headers = `Authorization: Bearer secret\r\nContent-Length: ${MAX_IMAGE_BYTES}`;
        await Promise.all(Array.from({ length: room }, () => startUpload(headers)));
        const image = Buffer.concat([png(4, 4), Buffer.alloc(MAX_IMAGE_BYTES - 1000)]);
        const statusWith = async (token) =>
            (await sendImage(envelopeOf(), image, { Authorization: `Bearer ${token}` })).status;

        expect(await eventually(async () => (await statusWith('secret')) === 503)).toBe(true);
        expect(await statusWith('wrong')).toBe(401);
    });

    test('have a minute to arrive', async () => {
        await start();

        expect(httpServer.requestTimeout).toBe(60_000);
    });

    test('are refused when they end while Butler SOS is stopping, and taken after a restart', async () => {
        const queue = heldQueue();
        mockGlobals.auditEventsQueueManager = queue;
        await start();
        const envelope = envelopeOf();
        const form = new FormData();
        form.append('envelope', JSON.stringify(envelope));
        form.append('image', new Blob([png(4, 4)]), 'capture.png');
        const upload = new Response(form);
        const body = Buffer.from(await upload.arrayBuffer());
        const socket = net.connect(Number(new URL(base).port), '127.0.0.1');
        let answer = '';
        socket.on('data', (data) => {
            answer += data;
        });
        socket.write(
            'POST /api/v1/audit-event-image HTTP/1.1\r\nHost: x\r\nX-Audit-QS-Version: 0.7.0\r\n' +
                `Content-Type: ${upload.headers.get('content-type')}\r\n` +
                `Content-Length: ${body.length}\r\n\r\n`
        );
        socket.write(body.subarray(0, 100));
        await new Promise((resolve) => setTimeout(resolve, 50));

        const stopped = stopAuditEventsApiServer();
        await new Promise((resolve) => setTimeout(resolve, 50));
        socket.write(body.subarray(100));

        expect(await eventually(async () => answer.includes('Butler SOS is stopping'))).toBe(true);
        expect(answer).toMatch(/^HTTP\/1\.1 503 /);
        expect(queue.waiting).toHaveLength(0);
        socket.destroy();
        await stopped;

        await start();
        expect((await sendImage(envelope, png(4, 4))).status).toBe(202);
        expect(queue.waiting).toHaveLength(1);
    });

    test.each([
        ['ends early', (socket) => socket.end()],
        ['is torn down', (socket) => socket.resetAndDestroy()],
    ])('leave nothing behind when the connection %s', async (_name, stop) => {
        await start();
        const socket = await startUpload('Content-Length: 5000');
        await new Promise((resolve) => setTimeout(resolve, 50));
        stop(socket);

        const isLogged = async () =>
            logger.verbose.mock.calls.flat().join().includes('Connection closed before');
        expect(await eventually(isLogged)).toBe(true);
        // A user who closes the page is nothing to warn about.
        expect(logger.warn).not.toHaveBeenCalled();
        expect(logger.error).not.toHaveBeenCalled();
        expect(await fs.readdir(directory)).toEqual([]);
        expect(writeAuditEventToDestinations).not.toHaveBeenCalled();
        expect((await sendImage(envelopeOf(), png(4, 4))).status).toBe(202);
    });
});

describe('the memory for images', () => {
    test('is given out up to its limit, and comes back once', () => {
        const room = createImageRoom(100);
        const giveBackFirst = room.take(60);

        expect(room.take(41)).toBeNull();
        const giveBackSecond = room.take(40);
        expect(room.held()).toBe(100);

        giveBackFirst();
        giveBackFirst();
        expect(room.held()).toBe(40);
        giveBackSecond();
        expect(room.held()).toBe(0);
    });
});

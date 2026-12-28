import {
    jest,
    describe,
    test,
    expect,
    beforeAll,
    beforeEach,
    afterAll,
    afterEach,
} from '@jest/globals';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import RealFastify from 'fastify';
import pngjs from 'pngjs';

const { PNG } = pngjs;

/**
 * What a client that keeps its connection open gets from the audit events API while Butler SOS
 * stops, tested over real connections with the server as Butler SOS sets it up. Only the config,
 * the log, the queue and the event destinations are stand-ins.
 *
 * A request is held until the stop has begun, by the server's first hook or by the queue, so no
 * test depends on how fast anything is.
 */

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

/** The server under test, as Butler SOS made it. */
let server;
/** Where a request waits, if anywhere: at the server's first hook, or in the queue. */
let gates = {};

/**
 * Makes a gate that holds a request until it is opened.
 *
 * @returns {{ pass: () => Promise<void>, reached: Promise<void>, open: () => void }} The gate:
 *     `pass` is what the request waits for, and `reached` resolves when one has come to it.
 */
function createGate() {
    const reached = Promise.withResolvers();
    const opened = Promise.withResolvers();
    return {
        pass: () => {
            reached.resolve();
            return opened.promise;
        },
        reached: reached.promise,
        open: opened.resolve,
    };
}

jest.unstable_mockModule('../../globals.js', () => ({ default: mockGlobals }));
jest.unstable_mockModule('../audit-destinations/index.js', () => ({
    writeAuditEventToDestinations: jest.fn(),
}));
jest.unstable_mockModule('fastify', () => ({
    /**
     * Makes the real server, with a hook before all others where a test can hold a request.
     *
     * @param {object} options The server's options.
     * @returns {import('fastify').FastifyInstance} The server.
     */
    default: (options) => {
        server = RealFastify(options);
        server.addHook('onRequest', async () => gates.firstHook?.pass());
        return server;
    },
}));

const { setupAuditEventsApiServer, stopAuditEventsApiServer } =
    await import('../audit-events-api.js');

const TXN = 'b0000000-0000-4000-8000-000000000001';
const TOKEN = 'secret';
let directory;
/** @type {net.Socket[]} */
let sockets = [];

/**
 * Makes a certificate for `localhost` that is its own issuer, and its key, and saves both.
 *
 * @param {string} folder Where to save them.
 * @returns {Promise<{ enable: boolean, cert: string, key: string }>} The API's TLS settings.
 */
async function createTlsSettings(folder) {
    const der = (tag, ...parts) => {
        const content = Buffer.concat(parts);
        const { length } = content;
        const size = length < 128 ? [length] : [0x82, length >> 8, length & 0xff];
        return Buffer.concat([Buffer.from([tag, ...size]), content]);
    };
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const ecdsaWithSha256 = der(0x30, der(0x06, Buffer.from('2a8648ce3d040302', 'hex')));
    const commonName = [
        der(0x06, Buffer.from('550403', 'hex')),
        der(0x0c, Buffer.from('localhost')),
    ];
    const name = der(0x30, der(0x31, der(0x30, ...commonName)));
    const validity = ['200101000000Z', '490101000000Z'].map((t) => der(0x17, Buffer.from(t)));
    const content = der(
        0x30,
        der(0x02, Buffer.from([1])),
        ecdsaWithSha256,
        name,
        der(0x30, ...validity),
        name,
        publicKey.export({ type: 'spki', format: 'der' })
    );
    const signature = crypto.sign('sha256', content, privateKey);
    const certificate = der(0x30, content, ecdsaWithSha256, der(0x03, Buffer.from([0]), signature));

    const settings = {
        enable: true,
        cert: path.join(folder, 'cert.pem'),
        key: path.join(folder, 'key.pem'),
    };
    await fs.writeFile(
        settings.cert,
        `-----BEGIN CERTIFICATE-----\n${certificate.toString('base64')}\n-----END CERTIFICATE-----\n`
    );
    await fs.writeFile(settings.key, privateKey.export({ type: 'pkcs8', format: 'pem' }));
    return settings;
}

/**
 * Makes the envelope of an audit event.
 *
 * @param {object} [fields] Fields to add or replace.
 * @returns {object} The envelope.
 */
function envelopeOf(fields = {}) {
    return {
        schemaVersion: 1,
        eventId: crypto.randomUUID(),
        correlationId: TXN,
        timestamp: '2026-12-28T10:00:00.000Z',
        type: 'event.bookmark',
        source: { kind: 'qlik-sense-extension', name: 'audit-qs', version: '0.7.0' },
        payload: { context: { user: 'LAB\\goran', appName: 'App' }, event: {} },
        ...fields,
    };
}

/**
 * Writes a request out as it goes over the connection.
 *
 * @param {string} methodAndPath The method and the path.
 * @param {Record<string, string>} [headers] Headers to add or replace.
 * @param {Buffer | string} [body] The body.
 * @returns {Buffer} The request.
 */
function requestOf(methodAndPath, headers = {}, body = '') {
    const all = {
        Host: 'localhost',
        Authorization: `Bearer ${TOKEN}`,
        'X-Audit-QS-Version': '0.7.0',
        ...(body.length > 0 ? { 'Content-Length': Buffer.byteLength(body) } : {}),
        ...headers,
    };
    const lines = Object.entries(all).map(([name, value]) => `${name}: ${value}`);
    return Buffer.concat([
        Buffer.from(`${[`${methodAndPath} HTTP/1.1`, ...lines].join('\r\n')}\r\n\r\n`),
        Buffer.from(body),
    ]);
}

/**
 * Writes out a request that sends an event as JSON.
 *
 * @param {object | string} envelope The envelope, or the text to send in its place.
 * @param {Record<string, string>} [headers] Headers to add or replace.
 * @returns {Buffer} The request.
 */
function eventRequest(envelope, headers = {}) {
    return requestOf(
        'POST /api/v1/audit-event',
        { 'Content-Type': 'application/json', ...headers },
        typeof envelope === 'string' ? envelope : JSON.stringify(envelope)
    );
}

/**
 * Writes out a request that sends an event together with its image.
 *
 * @returns {Promise<Buffer>} The request.
 */
async function imageRequest() {
    const event = { objectId: 'abc', selectionTxnId: TXN, crop: null };
    const envelope = envelopeOf({
        type: 'screenshot.image.received',
        payload: { context: { user: 'LAB\\goran', appName: 'App' }, event },
    });
    const form = new FormData();
    form.append('envelope', JSON.stringify(envelope));
    form.append('image', new Blob([PNG.sync.write(new PNG({ width: 4, height: 4 }))]), 'c.png');
    const upload = new Response(form);
    return requestOf(
        'POST /api/v1/audit-event-image',
        { 'Content-Type': upload.headers.get('content-type') },
        Buffer.from(await upload.arrayBuffer())
    );
}

/**
 * A stand-in for the audit events queue.
 *
 * @param {object} [behaviour] What to do in another way than take every event.
 * @returns {object} The queue.
 */
function queueThat(behaviour = {}) {
    return {
        checkRateLimit: () => true,
        handleRateLimitDrop: async () => {},
        handleSizeDrop: async () => {},
        addToQueue: async () => true,
        ...behaviour,
    };
}

/**
 * Every kind of answer the API gives.
 *
 * - `request` makes the request that gets the answer.
 * - `queue` holds the request in the queue, for the answers that are decided there. All others are
 *   held before the server has done anything with them.
 * - `duringStop` is the status in a stop, where it is not the same as at other times.
 */
const ANSWERS = [
    {
        name: 'an accepted event',
        status: 202,
        request: () => eventRequest(envelopeOf()),
        queue: () => ({ addToQueue: async () => (await gates.queue?.pass(), true) }),
    },
    {
        name: 'an accepted event with its image',
        status: 202,
        request: imageRequest,
        queue: () => ({ addToQueue: async () => (await gates.queue?.pass(), true) }),
    },
    {
        name: 'an event that finds the queue full',
        status: 503,
        request: () => eventRequest(envelopeOf()),
        queue: () => ({ addToQueue: async () => (await gates.queue?.pass(), false) }),
    },
    {
        name: 'an event over the rate limit of the queue',
        status: 429,
        request: () => eventRequest(envelopeOf()),
        queue: () => ({
            checkRateLimit: () => false,
            handleRateLimitDrop: async () => gates.queue?.pass(),
        }),
    },
    {
        name: 'an event that arrives in full after the stop has begun',
        status: 202,
        duringStop: 503,
        request: () => eventRequest(envelopeOf()),
    },
    {
        name: 'an event with its image that arrives in full after the stop has begun',
        status: 202,
        duringStop: 503,
        request: imageRequest,
    },
    {
        name: 'an event that lacks required fields',
        status: 400,
        request: () => eventRequest({ schemaVersion: 1 }),
    },
    {
        name: 'an event with an ID that is not a UUID',
        status: 422,
        request: () => eventRequest(envelopeOf({ eventId: 'not-a-uuid' })),
    },
    {
        name: 'a wrong token',
        status: 401,
        request: () => eventRequest(envelopeOf(), { Authorization: 'Bearer wrong' }),
    },
    {
        name: 'a client over the HTTP rate limit',
        status: 429,
        request: () => eventRequest(envelopeOf()),
        maxPerMinute: 0,
    },
    {
        name: 'the connection test',
        status: 200,
        request: () => requestOf('GET /api/v1/test-connection'),
    },
    {
        name: "a browser's CORS preflight",
        status: 204,
        request: () =>
            requestOf('OPTIONS /api/v1/audit-event', {
                Origin: 'https://sense.example.com',
                'Access-Control-Request-Method': 'POST',
            }),
    },
    {
        name: 'a path that does not exist',
        status: 404,
        request: () => requestOf('GET /api/v1/nothing-here'),
    },
];

/**
 * Starts the audit events API on a free port, as Butler SOS does.
 *
 * @param {object} [options] Options.
 * @param {object} [options.tlsSettings] The API's TLS settings. Without them it uses plain HTTP.
 * @param {number} [options.maxPerMinute] The HTTP rate limit.
 * @returns {Promise<void>}
 */
async function start({ tlsSettings, maxPerMinute = 300 } = {}) {
    config = {
        'Butler-SOS.auditEvents.enable': true,
        'Butler-SOS.auditEvents.host': '127.0.0.1',
        'Butler-SOS.auditEvents.port': 0,
        'Butler-SOS.auditEvents.apiToken': TOKEN,
        'Butler-SOS.auditEvents.cors.allowedOrigins': ['*'],
        'Butler-SOS.auditEvents.rateLimit': { enable: true, maxPerMinute },
        ...(tlsSettings ? { 'Butler-SOS.auditEvents.tls': tlsSettings } : {}),
    };
    await setupAuditEventsApiServer();
}

/**
 * Connects to the API as a client that never closes the connection itself, not even its own half
 * of it when the server has closed the other.
 *
 * @returns {Promise<{ send: (request: Buffer) => Promise<{ status: number, headers: Headers, body: string }> }>}
 *     The client. `send` resolves when the whole answer has arrived, and rejects if it is cut off.
 */
async function connect() {
    const { port } = server.server.address();
    const isTls = server.server instanceof tls.Server;
    const options = { port, host: '127.0.0.1', allowHalfOpen: true };
    const socket = isTls
        ? tls.connect({
              ...options,
              servername: 'localhost',
              ca: await fs.readFile(config['Butler-SOS.auditEvents.tls'].cert),
          })
        : net.connect(options);
    sockets.push(socket);
    await new Promise((resolve, reject) => {
        socket.once(isTls ? 'secureConnect' : 'connect', resolve);
        socket.once('error', reject);
    });

    return {
        send: (request) =>
            new Promise((resolve, reject) => {
                let received = '';
                const cutOff = () =>
                    reject(new Error(`The connection ended before the whole answer: ${received}`));
                const read = (data) => {
                    received += data;
                    const end = received.indexOf('\r\n\r\n');
                    if (end === -1) return;
                    const [statusLine, ...lines] = received.slice(0, end).split('\r\n');
                    const headers = new Headers(lines.map((line) => line.split(/: (.*)/s, 2)));
                    const body = received.slice(end + 4);
                    if (body.length < Number(headers.get('content-length') ?? 0)) return;
                    socket.off('data', read).off('end', cutOff).off('error', reject);
                    resolve({ status: Number(statusLine.split(' ')[1]), headers, body });
                };
                socket.on('data', read).once('end', cutOff).once('error', reject);
                socket.write(request);
            }),
    };
}

/**
 * Waits for a promise, or fails with a message of its own after a while. The limit is far above
 * what the work takes, and far below the 72 seconds for which the server keeps an unused
 * connection.
 *
 * @param {Promise<unknown>} promise What to wait for.
 * @param {string} message Why the test fails when it takes longer.
 * @returns {Promise<unknown>} What the promise resolves with.
 */
function within(promise, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), 3000);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Begins to stop the API, as a stop of Butler SOS does.
 *
 * @returns {Promise<{ stopped: Promise<void> }>} Once the API refuses new connections. `stopped`
 *     resolves when it has closed.
 */
async function beginStop() {
    const stopped = stopAuditEventsApiServer();
    while (server.server.listening) {
        await new Promise((resolve) => setImmediate(resolve));
    }
    return { stopped };
}

/**
 * Sends a request, begins the stop while it is being answered, and then lets the answer come.
 *
 * @param {object} answer The answer to get, from {@link ANSWERS}.
 * @param {() => Buffer | Promise<Buffer>} answer.request Makes the request.
 * @param {() => object} [answer.queue] Makes what the queue does, when it holds the request.
 * @returns {Promise<{ status: number, headers: Headers, body: string }>} The answer, once the API
 *     has closed too, with the client's connection still there.
 */
async function getAnswerDuringStop({ request, queue }) {
    const held = createGate();
    mockGlobals.auditEventsQueueManager = queueThat(queue?.());
    const client = await connect();
    const bytes = await request();
    // Set only when the client is connected, so that nothing else can be held.
    gates = queue ? { queue: held } : { firstHook: held };

    const answered = client.send(bytes);
    // Reported by the wait for the answer below. Until then, a failure is not an unhandled one.
    answered.catch(() => {});
    await within(held.reached, 'The request never came to where it is held');
    const { stopped } = await beginStop();
    held.open();

    const answer = await within(answered, 'No answer came');
    await within(stopped, 'The API did not close: it waits for the connection the client keeps');
    return answer;
}

beforeAll(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'audit-events-api-stop-'));
});

afterAll(async () => {
    await fs.rm(directory, { recursive: true, force: true });
});

beforeEach(() => {
    jest.clearAllMocks();
    mockGlobals.auditEventsQueueManager = queueThat();
    gates = {};
});

afterEach(async () => {
    const stopped = stopAuditEventsApiServer();
    sockets.forEach((socket) => socket.destroy());
    sockets = [];
    await stopped;
});

describe.each(['HTTP', 'HTTPS'])('the audit events API over %s', (protocol) => {
    let tlsSettings;

    beforeAll(async () => {
        tlsSettings = protocol === 'HTTPS' ? await createTlsSettings(directory) : undefined;
    });

    test.each(ANSWERS)(
        'answers $name during a stop, and closes at once although the client keeps its connection',
        async (answer) => {
            await start({ tlsSettings, maxPerMinute: answer.maxPerMinute });

            const { status, headers, body } = await getAnswerDuringStop(answer);

            expect(status).toBe(answer.duringStop ?? answer.status);
            expect(headers.get('connection')).toBe('close');
            if (answer.duringStop) {
                expect(JSON.parse(body).reason).toBe('Butler SOS is stopping');
            }
            expect(logger.info).toHaveBeenCalledWith('AUDIT API: Stopped');
        }
    );

    test.each(ANSWERS)(
        'keeps the connection open after it answers $name outside a stop',
        async (answer) => {
            await start({ tlsSettings, maxPerMinute: answer.maxPerMinute });
            mockGlobals.auditEventsQueueManager = queueThat(answer.queue?.());
            const client = await connect();

            for (let i = 0; i < 2; i += 1) {
                const { status, headers } = await within(
                    client.send(await answer.request()),
                    'No answer came'
                );
                expect(status).toBe(answer.status);
                expect(headers.get('connection')).toBe('keep-alive');
            }
        }
    );

    test('keeps connections open again when it starts after a stop, as a config reload does', async () => {
        const [accepted] = ANSWERS;
        await start({ tlsSettings });
        expect((await getAnswerDuringStop(accepted)).status).toBe(202);

        gates = {};
        await start({ tlsSettings });
        const client = await connect();

        for (let i = 0; i < 2; i += 1) {
            const { status, headers } = await within(
                client.send(accepted.request()),
                'No answer came'
            );
            expect(status).toBe(202);
            expect(headers.get('connection')).toBe('keep-alive');
        }
    });
});

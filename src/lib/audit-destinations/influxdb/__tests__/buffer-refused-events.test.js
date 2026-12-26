import { jest, describe, test, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import http from 'node:http';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { setLogger } from '@influxdata/influxdb-client';

/**
 * The audit buffer with the real InfluxDB clients and the real batch writer, against a local HTTP
 * server that stands in for InfluxDB v1, v2 and v3.
 *
 * One event that InfluxDB refuses for good used to put its whole batch back in the buffer, every
 * time, so that the buffer never emptied and every event in it was sent again at each flush.
 */

const DESTINATION = 'Butler-SOS.auditEvents.destination';
const REFUSED = 'refused-by-influxdb';

const config = new Map();
const logger = {
    debug: jest.fn(),
    verbose: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
};
const errorTracker = { incrementError: jest.fn(async () => {}) };

jest.unstable_mockModule(path.resolve('src/globals.js'), () => ({
    default: {
        config: { has: (key) => config.has(key), get: (key) => config.get(key) },
        logger,
        errorTracker,
        getErrorMessage: (err) => err?.message ?? String(err),
        auditEventsQueueManager: {
            addToQueue: async (job) => {
                if (queueIsFull) return false;
                void job();
                return true;
            },
        },
    },
}));

const buffer = await import('../buffer.js');
const { closeAuditInfluxClient } = await import('../shared/client.js');
const { takeDroppedEvents } = await import('../../shared/dropped-events.js');

let server;
let version;
/** The lines of each write request, in the order they came in. */
let requests = [];
/** The event IDs that the stand-in has stored. */
let stored = [];
/** When set, the HTTP status that every write is answered with. */
let answerAllWith = null;
/** When set, the HTTP status that a write with a refused event is answered with, as a whole. */
let refuseWholeWith = null;
/** When set, the error in the partial write that every write is answered with. */
let partialWriteAnswer = null;
/** Whether the stand-in has reached the limit on tag values that InfluxDB v1 has. */
let limitReached = false;
/** Drops the flushes that a full batch asks for, so that each test flushes when it wants to. */
let queueIsFull = true;

const eventIdOf = (line) => /eventId=([^, ]+)/.exec(line)?.[1];

/**
 * Answers a write the way InfluxDB does. v1 stores what it can of a request; v2 and v3 refuse the
 * request when they refuse one of its lines.
 *
 * @param {string[]} lines - The lines of the request
 *
 * @returns {{ status: number, body?: object }} The answer
 */
function answerWrite(lines) {
    if (answerAllWith) {
        return { status: answerAllWith, body: { error: 'no', message: 'no' } };
    }

    if (partialWriteAnswer) return { status: 400, body: { error: partialWriteAnswer } };

    if (limitReached) {
        const reason = `max-values-per-tag limit exceeded (100000/100000): measurement="audit_event" tag="eventId" value="${eventIdOf(lines[0])}"`;
        return {
            status: 400,
            body: { error: `partial write: ${reason} dropped=${lines.length}` },
        };
    }

    const bad = lines.filter((line) => line.includes(REFUSED));
    const good = lines.filter((line) => !line.includes(REFUSED));

    if (bad.length === 0) {
        stored.push(...good.map(eventIdOf));
        return { status: 204 };
    }
    if (refuseWholeWith) {
        return { status: refuseWholeWith, body: { error: 'refused', message: 'refused' } };
    }
    if (version !== 1) {
        // InfluxDB quotes the line it cannot take
        return { status: 400, body: { code: 'invalid', message: `unable to parse '${bad[0]}'` } };
    }

    stored.push(...good.map(eventIdOf));
    const reason = `unable to parse '${bad[0]}': bad timestamp`;
    return {
        status: 400,
        body: { error: good.length > 0 ? `partial write: ${reason} dropped=0` : reason },
    };
}

beforeAll(async () => {
    // The v2 client logs failed writes itself; keep that out of the test output
    setLogger({ error: () => {}, warn: () => {} });

    server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (chunk) => {
            chunks.push(chunk);
        });
        req.on('end', () => {
            const reply = (status, body) => {
                res.writeHead(status, { 'content-type': 'application/json' });
                res.end(body ? JSON.stringify(body) : '');
            };
            if (req.url.startsWith('/api/v2/orgs')) {
                reply(200, { orgs: [{ id: 'o1', name: 'org' }] });
                return;
            }
            if (req.url.startsWith('/api/v2/buckets')) {
                reply(200, { buckets: [{ id: 'b1', name: 'bucket' }] });
                return;
            }

            let body = Buffer.concat(chunks);
            if (req.headers['content-encoding'] === 'gzip') {
                body = gunzipSync(body);
            }
            const lines = body.toString('utf8').split('\n').filter(Boolean);
            requests.push(lines);
            const { status, body: answer } = answerWrite(lines);
            reply(status, answer);
        });
    });
    await new Promise((resolve) => {
        server.listen(0, '127.0.0.1', resolve);
    });
});

afterAll(async () => {
    buffer._resetState();
    await closeAuditInfluxClient();
    server.closeAllConnections();
    await new Promise((resolve) => {
        server.close(resolve);
    });
});

/**
 * Points the audit destination at the stand-in, as one InfluxDB version.
 *
 * @param {number} influxVersion - InfluxDB major version
 * @param {number} [maxBatchSize] - Maximum number of points per request
 * @param {object} [settings] - More settings for the destination
 *
 * @returns {void}
 */
function useInfluxVersion(influxVersion, maxBatchSize = 1000, settings = {}) {
    version = influxVersion;
    config.clear();
    config.set(`${DESTINATION}.enable`, true);
    config.set(`${DESTINATION}.influxdb.metadata.measurementName`, 'audit_event');
    config.set(`${DESTINATION}.influxdb.metadata`, {
        host: '127.0.0.1',
        port: server.address().port,
        version: influxVersion,
        maxBatchSize,
        writeFrequency: 3_600_000,
        v1Config: { auth: { enable: false }, dbName: 'audit' },
        v2Config: { org: 'org', bucket: 'bucket', token: 'test', retentionDuration: '10d' },
        v3Config: { database: 'audit', token: 'test' },
        ...settings,
    });
}

/**
 * Buffers one audit event.
 *
 * @param {string} eventId - The event's ID
 * @param {object} [context] - What the event says about where it happened
 *
 * @returns {void}
 */
function addEvent(eventId, context = { sheetId: 'sheet-1' }) {
    buffer.bufferAuditInfluxEvent({
        eventId,
        timestamp: '2026-12-25T12:00:00.000Z',
        type: 'selection.state.changed',
        payload: { context, event: {} },
    });
}

/**
 * Buffers a number of ordinary audit events.
 *
 * @param {string} prefix - What their IDs start with
 * @param {number} count - How many
 *
 * @returns {string[]} Their IDs
 */
function addEvents(prefix, count) {
    const ids = Array.from({ length: count }, (_, i) => `${prefix}-${i}`);
    ids.forEach((id) => addEvent(id));
    return ids;
}

/**
 * Reads how many events have been counted as dropped for InfluxDB since the last time.
 *
 * @returns {{ bufferFull: number, refused: number }} The counts, by reason
 */
function droppedInMetrics() {
    const { influxdbBufferFull, influxdbRefused } = takeDroppedEvents();
    return { bufferFull: influxdbBufferFull, refused: influxdbRefused };
}

const logged = (level) => logger[level].mock.calls.map(([message]) => message);

describe.each([1, 2, 3])('audit events for InfluxDB v%i', (influxVersion) => {
    beforeEach(() => {
        jest.clearAllMocks();
        buffer._resetState();
        requests = [];
        stored = [];
        answerAllWith = null;
        refuseWholeWith = null;
        limitReached = false;
        takeDroppedEvents();
        useInfluxVersion(influxVersion);
    });

    test('drops an event InfluxDB refuses for good, and stores all the others', async () => {
        const first = addEvents('first', 20);
        addEvent('odd', { sheetId: REFUSED });
        await buffer.flushNow();

        expect([...new Set(stored)].sort()).toEqual([...first].sort());
        expect(logged('warn').join('\n')).toMatch(
            influxVersion === 1
                ? /AUDIT INFLUX BUFFER: InfluxDB stored the write but dropped some of 21 point\(s\)/
                : /AUDIT INFLUX BUFFER: InfluxDB refused 1 of 21 point\(s\)/
        );
        expect(logged('error').join('\n')).not.toContain('will retry');
        expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 1 });

        // The next flush sends the new events, and nothing from the first
        requests = [];
        const second = addEvents('second', 5);
        await buffer.flushNow();
        expect(requests).toHaveLength(1);
        expect(requests[0].map(eventIdOf)).toEqual(second);
    });

    test.each([413, 422])('drops an event InfluxDB refuses with %i', async (status) => {
        const others = addEvents('other', 5);
        addEvent('odd', { sheetId: REFUSED });
        refuseWholeWith = status;
        await buffer.flushNow();

        expect([...stored].sort()).toEqual(others);
        expect(logged('warn').join('\n')).toContain('InfluxDB refused 1 of 6 point(s)');
        expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 1 });
        expect(logged('error').join('\n')).not.toContain('will retry');

        requests = [];
        await buffer.flushNow();
        expect(requests).toEqual([]);
    });

    test('keeps an event that only it is answered 403 for, and stores the others', async () => {
        const others = addEvents('other', 5);
        addEvent('odd', { sheetId: REFUSED });
        refuseWholeWith = 403;
        await buffer.flushNow();

        expect([...stored].sort()).toEqual(others);
        expect(logged('error').at(-1)).toContain('will retry 1 of 6 point(s) later');
        expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 0 });
    });

    test('is not misled by text in a refused event that reads like a network error', async () => {
        const others = addEvents('other', 5);
        addEvent('odd', { sheetId: REFUSED, sheetName: 'ECONNREFUSED and timeout' });
        await buffer.flushNow();

        expect([...new Set(stored)].sort()).toEqual(others);
        expect(logged('error').join('\n')).not.toContain('could not be reached');

        requests = [];
        await buffer.flushNow();
        expect(requests).toEqual([]);
    });

    test('a refused event does not make a stop fail', async () => {
        addEvents('good', 3);
        addEvent('odd', { sheetId: REFUSED });

        await expect(buffer.stopAuditInfluxBuffer()).resolves.toBeUndefined();
    });

    test.each([400, 401, 403, 404])(
        'keeps all events when InfluxDB answers everything with %i',
        async (status) => {
            const ids = addEvents('kept', 12);
            answerAllWith = status;
            await buffer.flushNow();

            expect(stored).toEqual([]);
            expect(logged('error').at(-1)).toContain('will retry 12 of 12 point(s) later');
            expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 0 });
            expect(logged('verbose').join('\n')).not.toContain('Write succeeded');
            expect(errorTracker.incrementError).toHaveBeenCalledTimes(1);
            expect(errorTracker.incrementError).toHaveBeenCalledWith(
                `INFLUXDB_V${influxVersion}_WRITE`,
                'audit-events',
                { module: 'AUDIT_EVENTS' },
                expect.any(Error)
            );

            answerAllWith = null;
            requests = [];
            await buffer.flushNow();
            expect(requests).toHaveLength(1);
            expect(stored).toEqual(ids);
        }
    );

    test.each([401, 404])('stops after one request that is answered with %i', async (status) => {
        useInfluxVersion(influxVersion, 5);
        addEvents('kept', 12);
        answerAllWith = status;
        await buffer.flushNow();

        expect(requests).toHaveLength(1);
        expect(logged('error')).toHaveLength(1);
    });

    test('keeps events that arrive during a failing flush after the older ones', async () => {
        addEvents('old', 3);
        answerAllWith = 401;
        const flushing = buffer.flushNow();
        addEvent('new');
        await flushing;

        answerAllWith = null;
        await buffer.flushNow();
        expect(stored).toEqual(['old-0', 'old-1', 'old-2', 'new']);
    });

    test('keeps a full batch of 1000 events that InfluxDB did not take', async () => {
        const ids = addEvents('full', 1000);
        answerAllWith = 401;
        await buffer.flushNow();
        expect(logged('verbose').join('\n')).not.toContain('Flushed');

        answerAllWith = null;
        await buffer.flushNow();
        expect(stored).toEqual(ids);
    });

    test('sends only the events again that were not written, before newer ones', async () => {
        useInfluxVersion(influxVersion, 2);
        addEvents('e', 6);

        // The first request is taken, and all after it are turned away
        const { push } = requests;
        requests.push = function pushAndClose(lines) {
            answerAllWith = this.length > 0 ? 401 : null;
            return push.call(this, lines);
        };
        await buffer.flushNow();
        expect(stored).toEqual(['e-0', 'e-1']);

        requests = [];
        answerAllWith = null;
        addEvent('newer');
        await buffer.flushNow();
        expect(requests.flat().map(eventIdOf)).toEqual(['e-2', 'e-3', 'e-4', 'e-5', 'newer']);
    });

    describe('when the events that wait reach the limit on memory', () => {
        // With chart data of 1 MB in each event, 9 fit in 10 MB
        const addLargeEvents = (prefix, count, context = {}) =>
            Array.from({ length: count }, (_, i) => {
                const eventId = `${prefix}-${i}`;
                addEvent(eventId, { sheetName: 'x'.repeat(1024 * 1024), ...context });
                return eventId;
            });

        // Adds up the log lines: there is at most one a minute, also across these tests
        const droppedInLog = () =>
            logged('error')
                .map((line) => /AUDIT INFLUX BUFFER: Dropped (\d+) audit event/.exec(line))
                .filter(Boolean)
                .reduce((sum, [, count]) => sum + Number(count), 0);

        beforeEach(() => {
            useInfluxVersion(influxVersion, 1000, { maxBufferSizeMB: 10 });
        });

        test('drops the oldest, and stores the others when InfluxDB is back', async () => {
            answerAllWith = 401;
            const ids = addLargeEvents('outage', 7);
            await buffer.flushNow();
            ids.push(...addLargeEvents('later', 5));
            await buffer.flushNow();

            answerAllWith = null;
            await buffer.flushNow();
            expect(stored).toEqual(ids.slice(3));

            expect(droppedInLog()).toBe(3);
            expect(droppedInMetrics()).toEqual({ bufferFull: 3, refused: 0 });
        });

        test('drops the oldest also when they are being written as new ones come in', async () => {
            answerAllWith = 401;
            const ids = addLargeEvents('sending', 9);
            const flushing = buffer.flushNow();
            ids.push(...addLargeEvents('meanwhile', 4));
            await flushing;

            answerAllWith = null;
            await buffer.flushNow();
            expect(stored).toEqual(ids.slice(4));
            expect(droppedInLog()).toBe(4);
        });

        test('writes the events at half the limit, so that none are dropped', async () => {
            queueIsFull = false;
            const ids = [];
            for (let round = 0; round < 4; round++) {
                ids.push(...addLargeEvents(`round-${round}`, 5));
                for (let i = 0; i < 200 && stored.length < ids.length; i++) {
                    await new Promise((resolve) => {
                        setTimeout(resolve, 5);
                    });
                }
            }
            queueIsFull = true;

            expect(stored).toEqual(ids);
            expect(logged('error')).toEqual([]);
        });

        test('says how many were dropped also when the stop cannot write the others', async () => {
            answerAllWith = 401;
            addLargeEvents('outage', 12);

            await expect(buffer.stopAuditInfluxBuffer()).rejects.toThrow(
                'audit InfluxDB: 9 buffered point(s) lost'
            );
            expect(droppedInLog()).toBe(3);
        });

        test('is not stuck when InfluxDB refuses every event that waits', async () => {
            addLargeEvents('odd', 9, { sheetId: REFUSED });
            answerAllWith = 400;
            await buffer.flushNow();
            expect(logged('error').at(-1)).toContain('will retry 9 of 9 point(s) later');

            // InfluxDB takes the new event, which shows that the reason lies with the old ones
            answerAllWith = null;
            addEvent('good');
            await buffer.flushNow();
            expect([...new Set(stored)]).toEqual(['good']);
            // InfluxDB v1 answers "dropped=0" for events it cannot read, which counts as one
            expect(droppedInMetrics()).toEqual({
                bufferFull: 0,
                refused: influxVersion === 1 ? 1 : 9,
            });

            requests = [];
            await buffer.flushNow();
            expect(requests).toEqual([]);
        });
    });

    test('says so when an event has no values to store, and does not send it', async () => {
        addEvent('empty', { appName: 'Sales' });
        addEvent('good');
        await buffer.flushNow();

        expect(stored).toEqual(['good']);
        expect(logged('warn')).toEqual([
            'AUDIT INFLUX BUFFER: Audit event empty has no values that InfluxDB can store, and is not written to InfluxDB',
        ]);
        expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 1 });
    });
});

test('InfluxDB v1 at its limit on tag values: keeps the events until the limit is raised', async () => {
    jest.clearAllMocks();
    buffer._resetState();
    requests = [];
    stored = [];
    answerAllWith = null;
    refuseWholeWith = null;
    limitReached = false;
    useInfluxVersion(1, 2);

    // The limit is reached after the first request
    const ids = addEvents('e', 6);
    const { push } = requests;
    requests.push = function pushAndClose(lines) {
        limitReached = this.length > 0;
        return push.call(this, lines);
    };
    await buffer.flushNow();
    expect(stored).toEqual(['e-0', 'e-1']);
    expect(requests).toHaveLength(2);
    expect(logged('error')).toEqual([
        expect.stringMatching(/will retry 4 of 6 point\(s\) later: .*max-values-per-tag limit/),
    ]);
    expect(errorTracker.incrementError).toHaveBeenCalledTimes(1);

    requests = [];
    limitReached = false;
    await buffer.flushNow();
    expect(stored).toEqual(ids);
});

test('InfluxDB v1 gets no line breaks, so that one event is always one line', async () => {
    jest.clearAllMocks();
    buffer._resetState();
    requests = [];
    answerAllWith = null;
    useInfluxVersion(1);

    addEvent('odd', { appName: 'Sales\nother', sheetId: 'sheet-1', sheetName: 'Sheet\r\none' });
    await buffer.flushNow();

    expect(requests).toHaveLength(1);
    expect(requests[0]).toHaveLength(1);
    expect(requests[0][0]).toContain('appName=Sales\\ other');
    expect(requests[0][0]).toContain('sheetName="Sheet one"');
});

test('InfluxDB v1 says how many events it dropped: the queue metrics have that number', async () => {
    jest.clearAllMocks();
    buffer._resetState();
    takeDroppedEvents();
    requests = [];
    useInfluxVersion(1);
    addEvents('e', 6);

    partialWriteAnswer = 'partial write: points beyond retention policy dropped=4';
    await buffer.flushNow();
    partialWriteAnswer = null;

    expect(logged('warn').join('\n')).toContain('dropped 4 of 6 point(s)');
    expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 4 });
});

test.each([
    ['a small number', 'dropped=5000'],
    ['more digits than a number holds', `dropped=${'9'.repeat(400)}`],
    ['the wording of InfluxDB 1.12', 'dropped=7 for database: audit for retention policy: autogen'],
])(
    'InfluxDB v1 quotes an event that looks like its own count, %s: counts what InfluxDB dropped',
    async (_, sheetName) => {
        jest.clearAllMocks();
        buffer._resetState();
        takeDroppedEvents();
        requests = [];
        stored = [];
        useInfluxVersion(1);
        addEvent('good');
        addEvent('odd', { sheetId: REFUSED, sheetName });

        await buffer.flushNow();

        expect(stored).toEqual(['good']);
        expect(logged('warn').join('\n')).toContain('dropped some of 2 point(s)');
        expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 1 });
    }
);

test('InfluxDB v1 says it dropped more events than it was sent: counts those it was sent', async () => {
    jest.clearAllMocks();
    buffer._resetState();
    takeDroppedEvents();
    requests = [];
    useInfluxVersion(1);
    addEvents('e', 6);

    partialWriteAnswer = 'partial write: points beyond retention policy dropped=4000';
    await buffer.flushNow();
    partialWriteAnswer = null;

    expect(logged('warn').join('\n')).toContain('dropped 6 of 6 point(s)');
    expect(droppedInMetrics()).toEqual({ bufferFull: 0, refused: 6 });
});

describe('when a config reload has changed the settings for the audit InfluxDB', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        buffer._resetState();
        takeDroppedEvents();
        requests = [];
        stored = [];
        useInfluxVersion(1);
    });

    test('counts and logs the events that waited and are dropped', async () => {
        addEvents('old', 6);
        useInfluxVersion(1, 1000, { measurementName: 'other' });
        addEvent('new');
        addEvent('newer');

        expect(logged('warn')).toEqual([
            'AUDIT INFLUX BUFFER: Destination config changed; dropped 6 audit event(s) that were waiting to be written with the old config. They are lost.',
        ]);
        expect(takeDroppedEvents()).toMatchObject({
            influxdbBufferFull: 0,
            influxdbRefused: 0,
            influxdbConfigChanged: 6,
        });

        await buffer.flushNow();
        expect(stored).toEqual(['new', 'newer']);
    });

    test('says nothing when all events had been written', async () => {
        addEvents('old', 6);
        await buffer.flushNow();
        useInfluxVersion(1, 1000, { measurementName: 'other' });
        addEvent('new');

        expect(logged('warn')).toEqual([]);
        expect(takeDroppedEvents()).toMatchObject({ influxdbConfigChanged: 0 });
    });
});

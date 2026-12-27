/**
 * Feeds sessions with known IDs through the tracker into every output, and looks for the IDs in
 * everything that comes out.
 */
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mqttPacket from 'mqtt-packet';
import { Tracker } from '../src/model.js';
import { hashSessionId } from '../src/session-id.js';
import { consoleOutput } from '../src/outputs/console.js';
import { webOutput } from '../src/outputs/web.js';
import { webhookOutput } from '../src/outputs/webhook.js';
import { mqttOutput } from '../src/outputs/mqtt.js';

const LIMIT = {
    sessions: 2,
    windowSeconds: 360,
    warnAt: 1,
    criticalAt: 2,
    refusalGraceSeconds: 20,
    excludeUsers: [],
};
const T0 = Date.parse('2026-12-27T08:00:00Z');
// Made-up IDs, one for each thing that can happen to a session
const IDS = {
    licensed: 'aaaaaaaa-1111-4222-8333-444444444444',
    refused: 'bbbbbbbb-1111-4222-8333-555555555555',
    ended: 'cccccccc-1111-4222-8333-666666666666',
    recordOnly: 'dddddddd-1111-4222-8333-777777777777',
    notAGuid: 'made-up-session-id',
};
const ALLOC = new Map([
    ['at-1', { key: 'corp\\anna', userDirectory: 'CORP', userId: 'anna', kind: 'professional' }],
]);
const sess = (sessionId) => ({
    sessionId,
    userDirectory: 'CORP',
    userId: 'anna',
    proxyHost: 'node1',
    proxyNode: 'Central',
    virtualProxy: 'sales',
});
const rec = (sessionId, sec) => ({
    sessionId,
    accessTypeId: 'at-1',
    kind: 'professional',
    createdDate: new Date(T0 + sec * 1000).toISOString(),
    latestActivity: new Date(T0 + sec * 1000).toISOString(),
});

/** Every result of a short run in which each kind of event with a session ID happens. */
function results() {
    const t = new Tracker(LIMIT, 15);
    const { licensed, refused, ended, recordOnly, notAGuid } = IDS;
    const old = rec(recordOnly, -100);
    const at = (sec, sessions, records) =>
        t.update({
            at: T0 + sec * 1000,
            sessions: sessions.map(sess),
            records,
            allocations: ALLOC,
            qpsOk: true,
            licencesOk: true,
            errors: [],
        });
    const recs = [old, rec(licensed, 14), rec(ended, 14)];
    return [
        at(0, [], [old]),
        at(15, [licensed, refused, ended, notAGuid], recs),
        at(45, [licensed, refused, ended, notAGuid], recs),
        at(60, [licensed, refused, notAGuid], recs),
        at(75, [licensed, notAGuid], recs),
    ];
}

/** Fails when one of the IDs, or the first part of one, is in the text. */
function assertNoIds(text) {
    assert.ok(text.length > 0, 'nothing came out');
    for (const id of Object.values(IDS))
        assert.ok(!text.includes(id.slice(0, 8)), `${id} is in: ${text.slice(0, 2000)}`);
}

afterEach(() => mock.restoreAll());

test('the tracker keeps the real IDs to itself, and gives out one hash per session', () => {
    const all = results();
    const events = all.flatMap((r) => r.events);
    const hashes = (type) => events.filter((e) => e.type === type).map((e) => e.sessionId);
    const h = hashSessionId;
    assert.deepEqual(hashes('licensed').sort(), [h(IDS.licensed), h(IDS.ended)].sort());
    assert.deepEqual(hashes('refused').sort(), [h(IDS.refused), h(IDS.notAGuid)].sort());
    assert.deepEqual(hashes('session-ended'), [h(IDS.ended), h(IDS.refused)]);
    const u = all.at(-1).users.find((x) => x.userId === 'anna');
    assert.deepEqual(u.timeline.map((e) => e.sessionId).sort(), Object.values(IDS).map(h).sort());
    assert.deepEqual(
        u.openSessions.map((e) => e.sessionId).sort(),
        [h(IDS.licensed), h(IDS.notAGuid)].sort()
    );
    assertNoIds(JSON.stringify(all));
});

test('the console prints hashes', () => {
    const lines = [];
    for (const m of ['log', 'error']) mock.method(console, m, (line) => lines.push(line));
    const out = consoleOutput({ table: true });
    for (const r of results()) out.handle(r);
    mock.restoreAll();
    const text = lines.join('\n');
    assert.ok(text.includes(`new session ${hashSessionId(IDS.refused)} on node1 /sales`), text);
    assert.ok(text.includes(`session ${hashSessionId(IDS.ended)} closed`), text);
    assertNoIds(text);
});

test('MQTT messages hold hashes', async () => {
    // As much of a broker as the monitor needs: it accepts everything, and keeps what is published
    const messages = [];
    const broker = net.createServer((socket) => {
        const parser = mqttPacket.parser();
        const reply = (packet) => socket.write(mqttPacket.generate(packet));
        parser.on('packet', (p) => {
            if (p.cmd === 'connect')
                reply({ cmd: 'connack', returnCode: 0, sessionPresent: false });
            if (p.cmd === 'subscribe')
                reply({ cmd: 'suback', messageId: p.messageId, granted: [0] });
            if (p.cmd === 'publish')
                messages.push({ topic: p.topic, payload: p.payload.toString() });
        });
        socket.on('data', (d) => parser.parse(d));
        socket.on('error', () => {});
    });
    broker.listen(0, '127.0.0.1');
    await once(broker, 'listening');
    const out = mqttOutput({
        url: `mqtt://127.0.0.1:${broker.address().port}`,
        topicRoot: 'sense',
        publishUserState: true,
    });
    try {
        await out.ready;
        for (const r of results()) out.handle(r);
        await out.close();
    } finally {
        broker.close();
    }
    const refused = messages
        .filter((m) => m.topic === 'sense/refused')
        .map((m) => JSON.parse(m.payload).sessionId);
    assert.deepEqual(refused.sort(), [IDS.refused, IDS.notAGuid].map(hashSessionId).sort());
    assert.ok(messages.some((m) => m.topic === 'sense/user/CORP/anna'));
    assertNoIds(JSON.stringify(messages));
});

test('webhook posts hold hashes', async () => {
    const bodies = [];
    const server = http.createServer(async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        bodies.push(body);
        res.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const out = webhookOutput({ url: `http://127.0.0.1:${server.address().port}/` });
    for (const r of results()) out.handle(r);
    await out.close();
    server.close();
    const refused = bodies.map((b) => JSON.parse(b)).filter((e) => e.type === 'refused');
    assert.ok(refused.some((e) => e.sessionId === hashSessionId(IDS.refused)));
    assertNoIds(bodies.join('\n'));
});

test('the page gets hashes: its state, its live updates and the timelines', async () => {
    const port = 38000 + Math.floor(Math.random() * 900);
    const out = webOutput({ host: '127.0.0.1', port, timelineMinutes: 30, title: '' }, 'x', 15, {
        endSession: async () => ({ ok: true, message: '' }),
    });
    await out.ready;
    const base = `http://127.0.0.1:${port}`;
    try {
        const [first, ...rest] = results();
        out.handle(first);
        const live = await fetch(`${base}/events`);
        for (const r of rest) out.handle(r);
        const reader = live.body.getReader();
        let stream = '';
        while (!stream.includes('session-ended'))
            stream += Buffer.from((await reader.read()).value).toString();
        await reader.cancel();
        const state = await (await fetch(`${base}/api/state`)).text();
        const timeline = await (await fetch(`${base}/api/timeline?user=corp%5Canna`)).text();
        assert.ok(state.includes(hashSessionId(IDS.refused)));
        assert.ok(timeline.includes(hashSessionId(IDS.recordOnly)));
        assertNoIds(stream);
        assertNoIds(state);
        assertNoIds(timeline);
    } finally {
        await out.close();
    }
});

test('the whole monitor, on the simulated site: no session ID gets out, and End works', async () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    // Started from an empty folder, so that nobody's config.yaml is read
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'session-monitor-'));
    const port = 37000 + Math.floor(Math.random() * 900);
    const child = spawn(
        process.execPath,
        [
            path.join(root, 'src/index.js'),
            '--simulate',
            '40',
            '--allow-session-delete',
            '--no-open',
            '--port',
            String(port),
        ],
        { cwd }
    );
    const base = `http://127.0.0.1:${port}`;
    let printed = '';
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => (printed += d));
    const until = async (what, get) => {
        for (const stop = Date.now() + 20000; Date.now() < stop;) {
            const got = await get().catch(() => null);
            if (got) return got;
            await new Promise((r) => setTimeout(r, 100));
        }
        assert.fail(`${what} took too long; printed:\n${printed}`);
    };
    const get = async (p) => {
        const r = await fetch(`${base}${p}`);
        return r.ok ? r.text() : null;
    };
    try {
        const state = await until('the first state', () => get('/api/state'));
        const { users } = JSON.parse(state);
        const timelineOf = (u) =>
            get(`/api/timeline?user=${encodeURIComponent(`${u.userDirectory}\\${u.userId}`)}`);
        const timelines = await Promise.all(users.map(timelineOf));
        const i = timelines.findIndex((x) => JSON.parse(x).openSessions.length);
        const hash = JSON.parse(timelines[i]).openSessions[0].sessionId;
        assert.match(hash, /^[0-9a-f]{16}$/);

        const r = await fetch(`${base}/api/end-session?id=${hash}`, {
            method: 'POST',
            headers: { 'X-Session-Monitor': 'end-session' },
        });
        const answer = await r.text();
        assert.equal(r.status, 200, answer);
        await until('the ended session', async () => {
            const now = await timelineOf(users[i]);
            return !JSON.parse(now).openSessions.some((e) => e.sessionId === hash);
        });
        assert.ok(printed.includes(`ended proxy session ${hash} of `), printed);

        // The simulated site's IDs are GUIDs, and nothing else there is
        const all = [state, ...timelines, answer, printed].join('\n');
        assert.doesNotMatch(all, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i);
    } finally {
        child.kill('SIGKILL');
        await once(child, 'exit');
        fs.rmSync(cwd, { recursive: true, force: true });
    }
});

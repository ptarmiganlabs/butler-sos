import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endProxySession } from '../src/end-session.js';
import { hashSessionId } from '../src/session-id.js';
import { Tracker } from '../src/model.js';

const ID = 'aaaaaaaa-1111-4222-8333-444444444444';
const HASH = '5ef00c0fb4d39eda';
const LIMIT = {
    sessions: 5,
    windowSeconds: 360,
    warnAt: 4,
    criticalAt: 5,
    refusalGraceSeconds: 20,
    excludeUsers: [],
};
const targets = [
    { host: 'node1', port: 4243, nodeName: 'Central', prefix: 'sales' },
    { host: 'node1', port: 4243, nodeName: 'Central', prefix: '' },
    { host: 'node2', port: 4243, nodeName: 'Rim', prefix: 'sales' },
];
const sess = (sessionId, virtualProxy = 'sales', proxyHost = 'node1') => ({
    sessionId,
    userDirectory: 'CORP',
    userId: 'anna',
    proxyHost,
    proxyNode: 'Central',
    virtualProxy,
});

/** A monitor that has seen these sessions; `ended` holds what was sent to Sense, `lines` the log. */
function monitor(sessions, { fail } = {}) {
    const tracker = new Tracker(LIMIT, 15);
    const poll = (at, list) =>
        tracker.update({
            at,
            sessions: list,
            records: [],
            allocations: new Map(),
            qpsOk: true,
            licencesOk: true,
            errors: [],
        });
    poll(0, sessions);
    const ended = [];
    const lines = [];
    const client = {
        endSession: async (...args) => {
            ended.push(args);
            if (fail) throw new Error(fail);
        },
    };
    const env = { tracker, site: null, client, targets, log: (line) => lines.push(line) };
    return { tracker, poll, ended, lines, env };
}

test('the page names a session by its hash, and the real ID goes to Sense', async () => {
    const m = monitor([sess(ID), sess('another-session')]);
    const r = await endProxySession(HASH, m.env);
    assert.equal(r.ok, true);
    assert.deepEqual(m.ended, [['node1', 4243, 'sales', ID]]);
    assert.equal(r.message, 'Ended session 5ef00c0f of CORP\\anna.');
    assert.deepEqual(m.lines, [
        `ended proxy session ${HASH} of CORP\\anna on node1/sales (from the page)`,
    ]);
});

test('a session on the root virtual proxy is ended there', async () => {
    const m = monitor([sess(ID, '/')]);
    assert.equal((await endProxySession(HASH, m.env)).ok, true);
    assert.deepEqual(m.ended, [['node1', 4243, '', ID]]);
});

test('a session is ended where the latest poll saw it, not where it was first seen', async () => {
    for (const [virtualProxy, proxyHost, sentTo] of [
        ['sales', 'node2', ['node2', 4243, 'sales', ID]],
        ['/', 'node1', ['node1', 4243, '', ID]],
    ]) {
        const m = monitor([sess(ID, 'sales', 'node1')]);
        m.poll(15000, [sess(ID, virtualProxy, proxyHost)]);
        assert.equal((await endProxySession(HASH, m.env)).ok, true);
        assert.deepEqual(m.ended, [sentTo]);
    }
});

test('an ID that is not a GUID is ended too', async () => {
    const m = monitor([sess('made-up-session-id')]);
    assert.equal((await endProxySession('fc5617793cbd9b89', m.env)).ok, true);
    assert.deepEqual(m.ended, [['node1', 4243, 'sales', 'made-up-session-id']]);
});

test('an unknown hash is refused, and so is a real ID', async () => {
    const m = monitor([sess(ID)]);
    for (const what of [hashSessionId('not-seen'), ID, '', undefined]) {
        const r = await endProxySession(what, m.env);
        assert.equal(r.ok, false);
        assert.equal(r.message, 'That session is not open, or has already ended.');
    }
    assert.deepEqual(m.ended, []);
    assert.deepEqual(m.lines, []);
});

test('a hash that two sessions share is refused, also when one of them has ended', async () => {
    const m = monitor([sess(ID), sess('another-session')]);
    // No two IDs with the same hash are known, so give one session the hash of the other
    m.tracker.sessions.get('another-session').idHash = HASH;
    for (const list of [[sess(ID), sess('another-session')], [sess(ID)]]) {
        m.poll(15000, list);
        const r = await endProxySession(HASH, m.env);
        assert.equal(r.ok, false);
        assert.match(r.message, /More than one session/);
    }
    assert.deepEqual(m.ended, []);
});

test('a session that has ended, or is only known from its licence record, is not sent to Sense', async () => {
    const m = monitor([sess(ID)]);
    m.poll(15000, []);
    assert.equal((await endProxySession(HASH, m.env)).ok, false);
    m.tracker.sessions.set('r', { sessionId: 'r', idHash: hashSessionId('r'), recordOnly: true });
    assert.equal((await endProxySession(hashSessionId('r'), m.env)).ok, false);
    assert.deepEqual(m.ended, []);
});

test('an ID that would change the address it is sent to is refused', async () => {
    for (const id of ['../user/CORP/anna', 'a/b', 'a?b', 'a%2Fb', '..', 'a b']) {
        const m = monitor([sess(id)]);
        const r = await endProxySession(hashSessionId(id), m.env);
        assert.equal(r.ok, false, id);
        assert.ok(!r.message.includes(id), r.message);
        assert.deepEqual(m.ended, [], id);
    }
});

test('a proxy that is no longer polled gets no request', async () => {
    const m = monitor([sess(ID, 'sales', 'node9')]);
    const r = await endProxySession(HASH, m.env);
    assert.deepEqual(r, { ok: false, message: 'The proxy node9/sales is not being polled now.' });
    assert.deepEqual(m.ended, []);
});

test('when Sense refuses, the page and the log get the reason, with the hash', async () => {
    const m = monitor([sess(ID)], { fail: 'DELETE … -> 403 no' });
    const r = await endProxySession(HASH, m.env);
    assert.deepEqual(r, { ok: false, message: 'Sense refused: DELETE … -> 403 no' });
    assert.deepEqual(m.lines, [
        `ending session ${HASH} of CORP\\anna on node1/sales failed: DELETE … -> 403 no`,
    ]);
});

test('on the simulated site the session is ended there', async () => {
    const m = monitor([sess(ID)]);
    const ended = [];
    const site = { endSession: (id) => ended.push(id) };
    assert.equal((await endProxySession(HASH, { ...m.env, site, client: null })).ok, true);
    assert.deepEqual(ended, [ID]);
});

import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { EventEmitter } from 'node:events';
import { SenseClient } from '../src/sense.js';

const ID = 'aaaaaaaa-1111-4222-8333-444444444444';
const HASH = '5ef00c0fb4d39eda';
const OTHER = 'made-up-session-id';
const HASH_OTHER = 'fc5617793cbd9b89';

afterEach(() => mock.restoreAll());

/** A client without certificates: https.request() is replaced, so nothing is sent. */
function client() {
    const c = Object.create(SenseClient.prototype);
    return Object.assign(c, {
        cfg: { repositoryHost: 'sense.example.com', repositoryPort: 4242 },
        timeoutMs: 1000,
        xrf: 'x'.repeat(16),
        clockOffsetMs: 0,
        userHeader: 'UserDirectory=INTERNAL; UserId=sa_api',
    });
}

/**
 * Lets the next request end in the given way, and returns the options it was sent with.
 *
 * @param {'timeout' | 'aborted' | {status: number, body: string}} how How it ends.
 * @returns {object[]} The options of each request, filled as they are sent.
 */
function answer(how) {
    const sent = [];
    mock.method(https, 'request', (options, onResponse) => {
        sent.push(options);
        const req = new EventEmitter();
        req.destroy = (err) => req.emit('error', err);
        req.end = () => {
            if (how === 'timeout') return req.emit('timeout');
            const res = Object.assign(new EventEmitter(), {
                headers: {},
                statusCode: how.status ?? 200,
            });
            onResponse(res);
            if (how === 'aborted') return res.emit('aborted');
            res.emit('data', Buffer.from(how.body));
            res.emit('end');
        };
        return req;
    });
    return sent;
}

const long = (id) => `${'x'.repeat(190)}${id}`;
for (const [id, hash] of [
    [ID, HASH],
    [OTHER, HASH_OTHER],
]) {
    for (const [name, how] of [
        ['times out', 'timeout'],
        ['is cut off', 'aborted'],
        ['is refused', { status: 404, body: `No session ${id} here` }],
        ['is refused with a long answer', { status: 500, body: long(id) }],
    ])
        test(`the real ID goes to Sense, but not into the error when ending ${id} ${name}`, async () => {
            const sent = answer(how);
            const err = await client()
                .endSession('node1', 4243, 'sales', id)
                .then(
                    () => assert.fail('should have failed'),
                    (e) => e
                );
            assert.match(sent[0].path, new RegExp(`^/qps/sales/session/${id}\\?xrfkey=`));
            assert.equal(sent[0].method, 'DELETE');
            assert.ok(err.message.includes(`/qps/sales/session/${hash}`), err.message);
            // Nor a part of it, where a long answer is cut
            assert.ok(!err.message.includes(id.slice(0, 8)), err.message);
        });
}

test('errors when reading Sense hold no session ID from its answer', async () => {
    for (const how of [
        { status: 500, body: `Session ${ID} is broken` },
        { status: 500, body: long(ID) },
        // JSON.parse quotes the text around the place where it stops
        { status: 200, body: `{"SessionId":"${ID}"x` },
        { status: 200, body: `${OTHER}` },
    ]) {
        answer(how);
        const err = await client()
            .qps('node1', 4243, '/sales/session')
            .then(
                () => assert.fail('should have failed'),
                (e) => e
            );
        assert.ok(err.message.includes('/qps/sales/session'), err.message);
        for (const part of [ID.slice(0, 8), ID.slice(-8), OTHER.slice(0, 6)])
            assert.ok(!err.message.includes(part), err.message);
        mock.restoreAll();
    }
});

test('a failed read of sessions leaves out what Sense answered, as an ID there can have any form', async () => {
    const usage = "/license/professionalaccessusage/full?filter=latestActivity ge '2026-12-27'";
    for (const read of [
        (c) => c.qps('node1', 4243, '/sales/session'),
        (c) => c.qps('node1', 4243, '/session'),
        (c) => c.qrs(usage),
    ]) {
        answer({ status: 500, body: `No session ${OTHER}` });
        const err = await read(client()).then(
            () => assert.fail('should have failed'),
            (e) => e
        );
        assert.match(err.message, /-> 500/);
        assert.ok(!err.message.includes(OTHER), err.message);
        mock.restoreAll();
    }
});

test('other failed reads still tell what Sense answered', async () => {
    answer({ status: 400, body: 'Bad filter' });
    await assert.rejects(client().qrs('/proxyservice/full'), /-> 400 Bad filter$/);
});

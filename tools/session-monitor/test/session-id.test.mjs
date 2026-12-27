import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashSessionId, hashSessionIdsInText } from '../src/session-id.js';

// Made-up IDs, and their hashes computed with `shasum -a 256`. Butler SOS gives the same ones.
const ID = 'aaaaaaaa-1111-4222-8333-444444444444';
const HASH = '5ef00c0fb4d39eda';
const OTHER = 'made-up-session-id';
const HASH_OTHER = 'fc5617793cbd9b89';

test('a session ID is hashed as Butler SOS does it', () => {
    assert.equal(hashSessionId(ID), HASH);
    assert.equal(hashSessionId(OTHER), HASH_OTHER);
});

test('without a session ID there is nothing to hash', () => {
    for (const none of ['', null, undefined]) assert.equal(hashSessionId(none), none);
});

test('in a text, the given ID and every GUID are hashed, and the rest stays', () => {
    const text = `DELETE /qps/x/session/${OTHER} -> 404 No session ${OTHER} or ${ID.toUpperCase()}`;
    assert.equal(
        hashSessionIdsInText(text, OTHER),
        `DELETE /qps/x/session/${HASH_OTHER} -> 404 No session ${HASH_OTHER} or ${hashSessionId(ID.toUpperCase())}`
    );
    assert.equal(hashSessionIdsInText(`GET /qps/x/session: ${ID}`), `GET /qps/x/session: ${HASH}`);
    assert.equal(hashSessionIdsInText('GET /qrs timed out'), 'GET /qrs timed out');
});

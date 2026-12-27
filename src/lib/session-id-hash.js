/**
 * Replaces Qlik Sense proxy session IDs with a hash, before they are stored, sent or logged.
 *
 * The ID of a proxy session works as the user's session cookie: anyone who has the ID of a session
 * that is still open, and can reach the proxy, can act as its user. The hash can't be turned back
 * into the ID. It still tells sessions apart, and the same ID always gives the same hash, so a
 * session has one value wherever Butler SOS writes it.
 *
 * The hash is the first 16 hex characters of the SHA-256 of the ID, in lower case. Administrators
 * compute it themselves, to find a session from Sense's own logs, so changing it breaks what the
 * documentation tells them to do.
 */

import { createHash } from 'node:crypto';

/** How many hex characters of the SHA-256 are kept. */
const HASH_LENGTH = 16;

/**
 * Values that stand where a session ID would, and mean that there is none: nothing, Sense's '0' for
 * activity without a user, Butler SOS's own '-1', and log4net's text for a missing property.
 */
const NOT_A_SESSION_ID = new Set(['', '0', '-1', '(null)']);

const GUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * What stands before a GUID in a text that calls it a session. The repeats have an upper limit, so
 * that a long text can't make the search slow: log events arrive over UDP and can hold anything.
 */
const BEFORE_SESSION_ID = [
    // `session`, `SessionId`, `session_id`, or the cookie: `X-Qlik-Session-sales-HTTPS=`
    String.raw`session(?:[ _-]?id|-[\w-]{1,64}(?=\s{0,3}[=:]))?`,
    // `session with id <id>`, `Session ID is <id>`
    String.raw`(?:\s{1,3}(?:with\s{1,3}id|is))?`,
    // `SessionId: <id>`, `"SessionId":"<id>"`, `session '<id>'`, `/session/<id>`. The quotes have
    // backslashes when the text holds JSON inside a string.
    String.raw`\\{0,2}["']?\s{0,3}[:=/]?\s{0,3}\\{0,2}["'({[]?`,
].join('');

/** A session ID in a text: one GUID, or the two that the cookie can hold, with a colon between. */
const SESSION_GUIDS = `${GUID}(?::${GUID})?`;

/**
 * Finds the session IDs in a text. The proxy's own wording, `for session '<id>'`, comes first: it
 * shows where the ID starts and ends, so an ID of any kind is recognised there. Everywhere else it
 * must be a GUID.
 */
const SESSION_IN_TEXT = new RegExp(
    String.raw`(for session ')([^';\s]{1,512})(?=')|(${BEFORE_SESSION_ID})(${SESSION_GUIDS})`,
    'gi'
);

/** Matches the two GUIDs of a cookie, which are hashed one by one. */
const TWO_GUIDS = new RegExp(`^${GUID}:${GUID}$`, 'i');

/**
 * Hashes a proxy session ID.
 *
 * @param {string|number|null|undefined} sessionId - The ID, as Sense gave it
 *
 * @returns {string|number|null|undefined} The hash. A value that isn't an ID, such as an empty
 *     string or '0', is returned as it is.
 */
export function hashSessionId(sessionId) {
    if (sessionId === undefined || sessionId === null) return sessionId;

    const text = String(sessionId);
    if (NOT_A_SESSION_ID.has(text)) return sessionId;

    return createHash('sha256').update(text).digest('hex').slice(0, HASH_LENGTH);
}

/**
 * Hashes the session IDs in a free text, such as the message of a log event.
 *
 * Only GUIDs that the text itself calls a session are recognised, and whatever the proxy quotes in
 * `for session '<id>'`. Any other GUID, such as an app's, is left as it is.
 *
 * A text doesn't say whether it means a proxy session or a session in the engine, whose ID is no
 * cookie. Both are hashed: an ID hashed for nothing does less harm than a cookie let through.
 *
 * @param {string} text - The text
 *
 * @returns {string} The text, with each session ID replaced by its hash
 */
export function hashSessionIdsInText(text) {
    return text.replace(SESSION_IN_TEXT, (_match, beforeQuoted, quoted, beforeGuids, guids) => {
        const id = quoted ?? guids;
        const hash = TWO_GUIDS.test(id)
            ? id.split(':').map(hashSessionId).join(':')
            : hashSessionId(id);
        return `${beforeQuoted ?? beforeGuids}${hash}`;
    });
}

/**
 * Turns a session, or a list of them, as the proxy returns them into JSON with hashed IDs.
 *
 * Only the values of `SessionId` change. The names, their order and the rest of the content are
 * what `JSON.stringify()` gives.
 *
 * @param {object|Array|string} sessions - One session, the proxy's whole reply, or the reply's text
 *     when it wasn't valid JSON
 * @param {number} [space] - Spaces to indent each level by. Left out, the JSON is on one line.
 *
 * @returns {string} The JSON
 */
export function sessionsToJson(sessions, space) {
    if (typeof sessions === 'string') return JSON.stringify(hashSessionIdsInText(sessions));

    return JSON.stringify(
        sessions,
        (key, value) => (key === 'SessionId' ? hashSessionId(value) : value),
        space
    );
}

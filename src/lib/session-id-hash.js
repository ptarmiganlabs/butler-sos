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

/**
 * How long a value must be to be taken for an ID when it is no GUID and only its place suggests that
 * it is one. Words that stand there in place of an ID, such as `none` or `unknown`, are shorter.
 */
export const SHORTEST_OTHER_ID = 16;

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
 * must be a GUID, or have a clear label: see LABELLED_ID.
 */
const SESSION_IN_TEXT = new RegExp(
    String.raw`(for session ')([^';\s]{1,512})(?=')|(${BEFORE_SESSION_ID})(${SESSION_GUIDS})`,
    'gi'
);

/**
 * Finds an ID of any kind after a label that only a session ID can follow: `SessionId:`,
 * `session_id=`, `"SessionId":"`, or the cookie, `X-Qlik-Session-sales-HTTPS=`. The word `session`
 * alone is not enough, since an ordinary word can follow it. The ID is on the same line, and goes on
 * to what ends a value in a text, in JSON or in a URL.
 */
const LABELLED_ID = new RegExp(
    [
        String.raw`((?:session[ _-]?id\\{0,2}["']?[ \t]{0,3}[:=]`,
        String.raw`|(?<=x-qlik-)session(?:-[\w-]{1,64})?[ \t]{0,3}=)`,
        String.raw`[ \t]{0,3}(?:\\{0,2}["'])?)`,
        String.raw`([^\s"'\x60;,&\\(){}[\]<>]{${SHORTEST_OTHER_ID},512})`,
    ].join(''),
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
 * Hashes the IDs that follow a clear label.
 *
 * This runs on the pieces of text around the IDs that SESSION_IN_TEXT found. In one search for both,
 * a label without a value would take the next word for its ID, and an ID right behind that word
 * would be missed.
 *
 * @param {string} text - A piece of text
 *
 * @returns {string} The text, with each labelled ID replaced by its hash
 */
function hashLabelledIds(text) {
    return text.replace(LABELLED_ID, (_match, label, id) => label + hashSessionId(id));
}

/**
 * Hashes the session IDs in a free text, such as the message of a log event.
 *
 * Three things are recognised: whatever the proxy quotes in `for session '<id>'`, a GUID that the
 * text itself calls a session, and any value of 16 characters or more after a clear label, such as
 * `SessionId:`. Any other GUID, such as an app's, is left as it is.
 *
 * A text doesn't say whether it means a proxy session or a session in the engine, whose ID is no
 * cookie. Both are hashed: an ID hashed for nothing does less harm than a cookie let through.
 *
 * @param {string} text - The text
 *
 * @returns {string} The text, with each session ID replaced by its hash
 */
export function hashSessionIdsInText(text) {
    let hashed = '';
    let end = 0;
    for (const match of text.matchAll(SESSION_IN_TEXT)) {
        const [all, beforeQuoted, quoted, beforeGuids, guids] = match;
        const id = quoted ?? guids;
        hashed += hashLabelledIds(text.slice(end, match.index) + (beforeQuoted ?? beforeGuids));
        hashed += TWO_GUIDS.test(id)
            ? id.split(':').map(hashSessionId).join(':')
            : hashSessionId(id);
        end = match.index + all.length;
    }
    return hashed + hashLabelledIds(text.slice(end));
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

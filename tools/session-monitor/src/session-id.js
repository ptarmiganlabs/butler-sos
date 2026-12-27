/**
 * Hashes session IDs. While a session is open, its ID works as the user's session cookie, so the
 * monitor keeps the IDs to itself: the page, the console, the webhook and MQTT get the hash.
 *
 * It is the hash that Butler SOS uses, so a session has the same value in both.
 */
import { createHash } from 'node:crypto';

/** How many hex characters of the SHA-256 are kept. */
const HASH_LENGTH = 16;

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * @param {string | null | undefined} sessionId A session ID, as Sense gave it.
 * @returns {string | null | undefined} Its hash; without an ID, the value as it is.
 */
export function hashSessionId(sessionId) {
    if (sessionId == null || sessionId === '') return sessionId;
    return createHash('sha256').update(String(sessionId)).digest('hex').slice(0, HASH_LENGTH);
}

/**
 * Hashes the session IDs in a text about a request to Sense, such as an error. It doesn't say which
 * of the GUIDs in it are session IDs, so all of them are hashed.
 *
 * @param {string} text The text.
 * @param {string} [sessionId] The session the request was about: its ID need not be a GUID.
 * @returns {string} The text, with each ID replaced by its hash.
 */
export function hashSessionIdsInText(text, sessionId) {
    const rest = sessionId ? text.replaceAll(sessionId, hashSessionId(sessionId)) : text;
    return rest.replace(GUID, (id) => hashSessionId(id));
}

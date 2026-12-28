/**
 * Common utility functions for log event handlers
 */

import globals from '../../../../globals.js';
import { sanitizeField } from '../../../udp-queue-manager.js';
import {
    hashSessionId,
    hashSessionIdsInText,
    SHORTEST_OTHER_ID,
} from '../../../session-id-hash.js';

/**
 * Regular expression that matches the hyphenated ISO8601 date format used by most QSEoW services.
 * Matches patterns like "2021-11-09T15:37:26.028+0200", with an offset on either side of UTC.
 *
 * @type {RegExp}
 */
const isoDateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{4}$/;

/**
 * Regular expression that matches the compact ISO8601 date format used by some QSEoW services.
 * Matches patterns like "20211109T153726.028+0200" (no dashes or colons in the date/time part), with
 * an offset on either side of UTC.
 *
 * @type {RegExp}
 */
const isoDateCompactRegex = /^\d{8}T\d{6}\.\d{3}[+-]\d{4}$/;

/**
 * Regular expression that matches the local timestamp format used in QSEoW log fields.
 * Matches patterns like "2021-11-09 15:37:26,028" (space separator, comma before milliseconds).
 *
 * @type {RegExp}
 */
const localTimestampRegex = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},\d{3}$/;

/**
 * Regular expression that matches UUID format strings.
 * Matches standard UUID patterns like "550e8400-e29b-41d4-a716-446655440000".
 *
 * @type {RegExp}
 */
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Matches a part that could be a session ID of another kind: long enough, and without spaces. */
const possibleIdRegex = new RegExp(String.raw`^\S{${SHORTEST_OTHER_ID},}$`);

/** How many parts an engine log event has, when its message text holds no semicolon. */
const ENGINE_EVENT_PARTS = 19;

/** Where the proxy session ID is in such an engine log event. */
const ENGINE_PROXY_SESSION_ID = 9;

/** Where the proxy session ID is in a QIX performance log event. */
const QIX_PERF_PROXY_SESSION_ID = 8;

/**
 * Hashes the proxy session ID in the parts of a log event.
 *
 * Engine and QIX performance events carry one; the parts of any other event are returned as they
 * are. In an engine event the ID comes after the message text. The parts are separated by
 * semicolons, so each semicolon in that text moves the ID one part further on, to where another
 * field is expected. The ID is hashed there too.
 *
 * A semicolon in a field after the ID, such as the user ID, looks the same as one in the text, so an
 * ID that is no GUID can't be found for sure then. `forLogLine` hashes everything that could be the
 * ID, so that the whole event can be logged. That can take a long word of the text or a user name
 * with it, so it is not for parts that fields are read from.
 *
 * @param {Array<string>} msgParts - The parts of the event, starting with its source
 * @param {object} [options] - Options
 * @param {boolean} [options.forLogLine] - Set when the parts are only used in Butler SOS's own log
 * @returns {Array<string>} A copy of the parts, with the ID hashed
 */
export function hashProxySessionIdPart(msgParts, { forLogLine = false } = {}) {
    const parts = [...msgParts];
    const source = parts[0].toLowerCase().replaceAll('/', '');

    let first;
    let last;
    if (source === 'qseow-engine') {
        first = ENGINE_PROXY_SESSION_ID;
        last = first + Math.max(0, parts.length - ENGINE_EVENT_PARTS);
    } else if (source === 'qseow-qix-perf') {
        first = QIX_PERF_PROXY_SESSION_ID;
        last = first;
    } else {
        return parts;
    }

    // With semicolons in the text, or in a field after the ID, the ID is somewhere from first to
    // last. It is nearly always a GUID, so hash every GUID there. An ID of another kind can only be
    // told by where it is when the semicolons are in the text, so hash that part whatever it holds.
    const idRegex = forLogLine ? possibleIdRegex : uuidRegex;
    for (let i = first; i < last; i++) {
        if (idRegex.test(parts[i])) parts[i] = hashSessionId(parts[i]);
    }
    // An event that was cut short has no such part
    if (last < parts.length) parts[last] = hashSessionId(parts[last]);

    return parts;
}

/**
 * Hashes the session IDs in a log event as it arrived over UDP, so that it can be logged.
 *
 * @param {string} rawEvent - The event's text
 * @returns {string} The text, with the session IDs hashed and the rest as it was
 */
export function hashSessionIdsInRawEvent(rawEvent) {
    const parts = hashSessionIdsInText(rawEvent).split(';');
    return hashProxySessionIdPart(parts, { forLogLine: true }).join(';');
}

/**
 * Mentions in the debug log when an event has fewer fields than the shipped log appenders send.
 *
 * @param {string} eventType - What to start the log line with, such as "LOG EVENT"
 * @param {string} source - The source of the event
 * @param {number} received - How many fields the event has
 * @param {number} expected - How many fields the shipped log appenders send
 * @returns {void}
 */
export function logMissingFields(eventType, source, received, expected) {
    if (received < expected) {
        globals.logger.debug(
            `${eventType}: Event from ${source} has ${received} of ${expected} fields. Leaving the missing ones empty.`
        );
    }
}

/**
 * Reads the ISO8601 timestamp of a log event, `%longIso8601date` in the log appender files.
 *
 * @param {string} [part] - The part of the event that holds it
 * @returns {string} The timestamp, or an empty text when the part is not one
 */
export function readIsoTimestamp(part) {
    return isoDateRegex.test(part) || isoDateCompactRegex.test(part) ? part : '';
}

/**
 * Reads the local timestamp of a log event, `%date` in the log appender files.
 *
 * @param {string} [part] - The part of the event that holds it
 * @returns {string} The timestamp, or an empty text when the part is not one
 */
export function readLocalTimestamp(part) {
    return isoDateRegex.test(part) || localTimestampRegex.test(part) ? part : '';
}

/**
 * Formats and normalizes user directory and user ID fields in log events.
 *
 * This function ensures consistent representation of user information across different
 * log event sources by either combining separate user directory and ID fields into a
 * full user name, or splitting a full user name into its component parts.
 *
 * @param {object} msgObj - The message object to update
 * @param {string} [msgObj.user_directory] - The user directory component
 * @param {string} [msgObj.user_id] - The user ID component
 * @param {string} [msgObj.user_full] - The combined user name in "directory\id" format
 * @returns {void} - The function updates the provided object directly
 */
export function formatUserFields(msgObj) {
    // Different log events deliver QSEoW user directory/user differently.
    // Create fields that are consistent across all log events
    if (msgObj.user_directory !== '' && msgObj.user_id !== '') {
        // User directory and user id available in separate fields.
        // Combine them into a single field
        msgObj.user_full = `${msgObj.user_directory}\\${msgObj.user_id}`;
    } else if (
        msgObj.user_full &&
        msgObj.user_full !== '' &&
        msgObj.user_directory === '' &&
        msgObj.user_id === '' &&
        msgObj.user_full.includes('\\')
    ) {
        // Combined user directory/id field is available.
        // Split it into separate fields
        msgObj.user_directory = msgObj.user_full.split('\\')[0];
        msgObj.user_id = msgObj.user_full.split('\\')[1];
    } else {
        msgObj.user_full = '';
    }
}

/**
 * Process a generic 16-field QSEoW log event message produced by the proxy
 * and repository services.
 *
 * Both services emit log lines with an identical 16-position field layout, so
 * the per-handler processors can delegate to this shared parser.
 *
 * Message parts:
 * 0:  Message type. Example: /qseow-proxy/ or /qseow-repository/
 * 1:  Row number
 * 2:  ISO8601 formatted timestamp. Example: 20211109T153726.028+0200
 * 3:  Local timezone timestamp. Example: 2021-11-09 15:37:26,028
 * 4:  Log level. Possible values are: WARN, ERROR, FATAL
 * 5:  Hostname where the log event occurred
 * 6:  QSEoW subsystem where log event occurred
 * 7:  Windows username running the originating QSEoW service
 * 8:  Message
 * 9:  Exception message (empty unless an exception/fault occurred)
 * 10: QSEoW user directory associated with the event
 * 11: QSEoW user id associated with the event
 * 12: Command carried out when log event occurred
 * 13: Result code for command
 * 14: Origin of log event
 * 15: Context where the log event occurred
 *
 * @param {Array} msg - The message parts
 * @returns {object} Processed message object
 */
export function processGenericLogEvent(msg) {
    globals.logger.verbose(`LOG EVENT: ${msg[0]}:${msg[5]}:${msg[4]}, ${msg[6]}, Msg: ${msg[8]}`);

    const msgObj = {
        source: sanitizeField(msg[0], 100),
        log_row: Number.isInteger(parseInt(msg[1], 10)) ? parseInt(msg[1], 10) : -1,
        ts_iso: readIsoTimestamp(msg[2]),
        ts_local: readLocalTimestamp(msg[3]),
        level: sanitizeField(msg[4], 20),
        host: sanitizeField(msg[5], 100),
        subsystem: sanitizeField(msg[6], 200),
        windows_user: sanitizeField(msg[7], 100),
        message: sanitizeField(msg[8], 1000),
        exception_message: sanitizeField(msg[9], 1000),
        user_directory: sanitizeField(msg[10], 100),
        user_id: sanitizeField(msg[11], 100),
        command: sanitizeField(msg[12], 200),
        result_code: sanitizeField(msg[13], 50),
        origin: sanitizeField(msg[14], 200),
        context: sanitizeField(msg[15], 200),
    };

    formatUserFields(msgObj);

    return msgObj;
}

export { isoDateRegex, isoDateCompactRegex, localTimestampRegex, uuidRegex };

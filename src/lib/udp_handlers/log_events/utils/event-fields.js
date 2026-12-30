/**
 * Puts the fields of a log event together again after the event was split at its semicolons.
 *
 * Qlik Sense sends an event as one line of text, with a semicolon between the fields, and doesn't
 * mark a semicolon that is part of a field. Such a semicolon splits its field in two and moves every
 * later field one place on, so that the user lands where the task is expected, and so on.
 */

import { uuidRegex } from './common-utils.js';
import { hashSessionId, SHORTEST_OTHER_ID } from '../../../session-id-hash.js';

/** How many fields the shipped log appenders send, by the source of the event. */
export const FIELDS_IN_EVENT = {
    'qseow-engine': 19,
    'qseow-proxy': 16,
    'qseow-repository': 16,
    'qseow-scheduler': 18,
    'qseow-qix-perf': 26,
};

/**
 * Where the message text is, in the events that have one. No field before it holds a semicolon, and
 * neither does the one that is there in an engine performance event, the proxy session ID.
 */
const MESSAGE = 8;

/** Where the proxy session ID is in an engine event, and the user ID that comes after it. */
const ENGINE_PROXY_SESSION_ID = 9;
const ENGINE_USER_ID = 11;

/** Matches a part that could be a session ID that is no GUID: long enough, and without spaces. */
const possibleIdRegex = new RegExp(String.raw`^\S{${SHORTEST_OTHER_ID},}$`);

/**
 * Tells whether a field holds nothing.
 *
 * @param {string} value - The value of the field
 * @returns {boolean} True for an empty value, and for what Sense sends in its place
 */
function isMissing(value) {
    return value === '' || value === '(null)';
}

/**
 * Tells whether a value is what Sense sends as an ID: a GUID, or one of the values for no ID.
 *
 * @param {string} value - The value of the field
 * @returns {boolean} True for a GUID or no ID
 */
function isId(value) {
    return isMissing(value) || ['0', '-1'].includes(value) || uuidRegex.test(value);
}

/**
 * Tells whether a value starts with a date and a `T`, as the timestamps in an event do.
 *
 * @param {string} value - The value of the field
 * @returns {boolean} True for a timestamp
 */
function isIsoTimestamp(value) {
    return /^\d{4}-?\d{2}-?\d{2}T/.test(value);
}

/**
 * Tells how far a value is from what stands in the place of the proxy session ID. An ID is a GUID,
 * unless the site has its own way to make them. Any long word could be such an ID.
 *
 * @param {string} value - The value of the field
 * @returns {number} 0 for a GUID or no ID, 0.5 for what could be another kind of ID, otherwise 1
 */
function sessionIdMisfit(value) {
    if (isId(value)) return 0;
    return possibleIdRegex.test(value) ? 0.5 : 1;
}

/**
 * Tells whether only one of the user directory and the user ID is there. Sense sends both or none.
 *
 * @param {Array<string>} fields - The fields of the event
 * @returns {boolean} True if one of the two is missing
 */
function isHalfAUser(fields) {
    return isMissing(fields[10]) !== isMissing(fields[11]);
}

/**
 * Compares the fields of an engine event with their usual form.
 *
 * @param {Array<string>} fields - The fields of the event
 * @returns {Array<boolean|number>} True, or up to 1, for each field that has another form
 */
function engineMisfits(fields) {
    return [
        sessionIdMisfit(fields[ENGINE_PROXY_SESSION_ID]),
        isHalfAUser(fields),
        !isIsoTimestamp(fields[12]),
        !isIsoTimestamp(fields[15]),
    ];
}

/**
 * Compares the fields of a proxy or repository event with their usual form.
 *
 * @param {Array<string>} fields - The fields of the event
 * @returns {Array<boolean>} True for each field that has another form
 */
function proxyAndRepositoryMisfits(fields) {
    const resultCode = fields[13];
    return [isHalfAUser(fields), !isMissing(resultCode) && !/^-?\d+$/.test(resultCode)];
}

/**
 * Compares the fields of a scheduler event with their usual form.
 *
 * @param {Array<string>} fields - The fields of the event
 * @returns {Array<boolean>} True for each field that has another form
 */
function schedulerMisfits(fields) {
    const [directory, userId, userFull, , , ...ids] = fields.slice(10);
    const isUserFull = isMissing(directory)
        ? userFull.includes('\\')
        : userFull.toLowerCase() === `${directory}\\${userId}`.toLowerCase();
    return [
        isHalfAUser(fields),
        !isMissing(userFull) && !isUserFull,
        ...ids.map((id) => !isId(id)),
    ];
}

/**
 * What is known about the events that have a message text.
 *
 * - `texts`: the fields that hold a text or a name, so that a semicolon without a space can be in
 *   them. The exception text is not here, as nothing tells it from the message.
 * - `misfits`: compares the fields that have a form of their own with that form.
 */
const LAYOUTS = {
    'qseow-engine': { texts: [MESSAGE, ENGINE_USER_ID], misfits: engineMisfits },
    'qseow-proxy': { texts: [MESSAGE], misfits: proxyAndRepositoryMisfits },
    'qseow-repository': { texts: [MESSAGE], misfits: proxyAndRepositoryMisfits },
    'qseow-scheduler': { texts: [MESSAGE, 13, 14], misfits: schedulerMisfits },
};

/**
 * Joins the parts that start with a space to the part before them, from the left, until the event
 * has the right number of fields.
 *
 * @param {Array<string>} parts - The parts of the event
 * @param {number} extra - How many parts there are too many
 * @returns {{starts: Array<number>, unspaced: number}} The first part of each field, and how many
 *     parts there still are too many
 */
function joinAtSpaces(parts, extra) {
    let unspaced = extra;
    const starts = [];
    for (let i = 0; i < parts.length; i++) {
        if (unspaced > 0 && i > MESSAGE && /^\s/.test(parts[i])) {
            unspaced--;
        } else {
            starts.push(i);
        }
    }
    return { starts, unspaced };
}

/**
 * Tells from which part on an engine event can hold a proxy session ID that is no GUID, other than
 * the part that is read as the ID. Such an ID looks like any word.
 *
 * @param {object} best - The way the event is read
 * @param {Array<object>} readings - All the ways it could be read, as in readEventFields()
 * @returns {number} The part, or Infinity when it is clear where the ID is
 */
function doubtFrom(best, readings) {
    const [fromFront, allInMessage] = readings;
    // The times are in their usual places, so there are only extra fields at the end
    if (best === fromFront && best.misfit < 1) return Infinity;
    if (best.misfit > 0) return ENGINE_PROXY_SESSION_ID;

    if (best === allInMessage) {
        // Without anything in the place of the ID, a word of the text could be the ID
        const hasNoId = isMissing(best.fields[ENGINE_PROXY_SESSION_ID]);
        return hasNoId ? ENGINE_PROXY_SESSION_ID : Infinity;
    }
    // All of them are in the user ID. The user directory is only sure when the text has none either.
    const isInPlace = best.starts[ENGINE_PROXY_SESSION_ID] === ENGINE_PROXY_SESSION_ID;
    return isInPlace ? best.starts[ENGINE_USER_ID] : ENGINE_PROXY_SESSION_ID;
}

/**
 * Hashes the parts of an engine event that could be its proxy session ID, in case the event is read
 * wrongly and the ID is about to become part of another field.
 *
 * With semicolons in the text or in the user ID, the ID can be in any of the parts from its usual
 * place to as many further on as there are extra parts. A GUID is hashed wherever it stands there.
 *
 * An ID of another kind is no further on than where it is if all semicolons without a space are in
 * the text, unless the event was sent with other fields than usual. The part in that place is always
 * hashed. Where there is doubt, so is every other part that could be an ID. That can take words of
 * the text with it, but an ID let through does more harm than a word that is lost.
 *
 * @param {Array<string>} parts - The parts of the event
 * @param {number} extra - How many parts there are too many
 * @param {object} best - The way the event is read
 * @param {Array<object>} readings - All the ways it could be read, as in readEventFields()
 * @returns {Array<string>} The parts. The one that is read as the ID is left as it is.
 */
function hashOtherSessionIdParts(parts, extra, best, readings) {
    const first = ENGINE_PROXY_SESSION_ID;
    const [, allInMessage] = readings;
    const last = allInMessage.starts[first];
    // More than the ID has another form when the event was sent with other fields
    const inDoubtTo = best.misfit > 1 ? first + extra : last;
    const inDoubtFrom = doubtFrom(best, readings);

    return parts.map((part, i) => {
        if (i < first || i > first + extra || i === best.starts[first]) return part;

        const canBeId =
            uuidRegex.test(part) ||
            i === last ||
            (i >= inDoubtFrom && i <= inDoubtTo && !/\s/.test(part));
        return canBeId ? hashSessionId(part) : part;
    });
}

/**
 * Joins the parts of each field.
 *
 * @param {Array<string>} parts - The parts of the event
 * @param {Array<number>} starts - The first part of each field
 * @param {number} count - How many fields the event has
 * @returns {Array<string>} The fields
 */
function joinFields(parts, starts, count) {
    return starts.slice(0, count).map((start, i) => parts.slice(start, starts[i + 1]).join(';'));
}

/**
 * Reads the fields of a log event from the parts it was split into, with the semicolons that are
 * part of a field back in place.
 *
 * An event has too many parts when a field holds semicolons. In Sense's own logs, a semicolon in a
 * text or a name is followed by a space, and no field starts with one. So a part that starts with a
 * space goes on with the field before it. That settles every field on its own.
 *
 * For semicolons without a space, the event is read in several ways: with none of them in a field,
 * as from a log appender file that was changed to send more fields, and with all of them in one of
 * the texts. The way in which the fields are closest to their usual form is used. If several are,
 * the first of them is, so an event that gives nothing to go by is read from the front.
 *
 * @param {Array<string>} parts - The parts of the event, starting with its source
 * @param {string} source - The source of the event, such as `qseow-engine`
 * @returns {Array<string>} The fields. An event without too many parts is returned as it is.
 */
export function readEventFields(parts, source) {
    const count = FIELDS_IN_EVENT[source];
    const extra = parts.length - count;
    if (extra <= 0) return parts;

    const { starts: joined, unspaced } = joinAtSpaces(parts, extra);
    // An engine performance event has no text, only a user ID that can have semicolons
    if (!Object.hasOwn(LAYOUTS, source)) return joinFields(parts, joined, count);

    const { texts, misfits } = LAYOUTS[source];
    const readings = [undefined, ...texts].map((text) => {
        const starts = text === undefined ? joined : joined.toSpliced(text + 1, unspaced);
        const fields = joinFields(parts, starts, count);
        const misfit = misfits(fields).reduce((sum, value) => sum + Number(value), 0);
        return { starts, fields, misfit };
    });
    const lowest = Math.min(...readings.map(({ misfit }) => misfit));
    const best = readings.find(({ misfit }) => misfit === lowest);
    if (source !== 'qseow-engine') return best.fields;

    const safeParts = hashOtherSessionIdParts(parts, extra, best, readings);
    return joinFields(safeParts, best.starts, count);
}

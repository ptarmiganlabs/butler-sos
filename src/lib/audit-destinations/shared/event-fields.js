/**
 * The audit-event fields that every destination reads by the same rules.
 *
 * Each destination stores them in its own form: InfluxDB as tags and fields, Parquet, QVD and JSON
 * as columns. What a value may be, which event types it is read from, and when a shortened name
 * gives way to the whole one is decided here, so that the destinations cannot differ.
 */

import { asObject, readString } from './helpers.js';

/**
 * The longest whole name that is stored, and the longest Sense version, image path and bookmark
 * action, which InfluxDB keeps as tags. In characters, counted as the payload schemas count them.
 *
 * Qlik Sense allows 255 characters in a title. InfluxDB 1 and 2 refuse a point whose measurement
 * name and tags take more than 65,535 bytes together, and 256 characters take at most 1,024.
 */
export const MAX_TEXT_LENGTH = 256;

/**
 * Convert unknown input into a non-empty string of at most MAX_TEXT_LENGTH characters.
 *
 * @param {unknown} value Input value.
 * @returns {string | undefined} The string, or undefined when it is empty, too long or no string.
 */
function readLimitedString(value) {
    const text = readString(value);
    // An emoji is one character, but counts as two in `length`.
    if (text === undefined || text.length > MAX_TEXT_LENGTH * 2) return undefined;
    return [...text].length <= MAX_TEXT_LENGTH ? text : undefined;
}

/**
 * Reads a name that Audit.qs may have shortened. It then sends the whole one beside it, in a field
 * with the same name and `Full` after it.
 *
 * @param {Record<string, unknown>} source The object that holds the name.
 * @param {string} name The name's field.
 * @returns {string | null} The whole name, or the one in the field itself when there is no whole
 *   one, or it is too long.
 */
function readName(source, name) {
    return readLimitedString(source[`${name}Full`]) ?? readString(source[name]) ?? null;
}

/**
 * Convert unknown input into whole milliseconds.
 *
 * @param {unknown} value Input value.
 * @returns {number | null} The number, or null when it is no number or too large to be exact.
 */
function readMilliseconds(value) {
    const rounded = typeof value === 'number' ? Math.round(value) : Number.NaN;
    return Number.isSafeInteger(rounded) ? rounded : null;
}

/**
 * Reads the fields that all audit destinations store in the same way.
 *
 * None of them is required. A value that is missing, empty or of the wrong type is null.
 *
 * @param {unknown} envelope Audit event envelope.
 * @returns {{
 *   appName: string | null,
 *   sheetName: string | null,
 *   senseVersion: string | null,
 *   printMs: number | null,
 *   imagePath: string | null,
 *   bookmarkAction: string | null,
 *   bookmarkId: string | null,
 *   bookmarkName: string | null,
 *   vizType: string | null,
 *   vizTitle: string | null,
 * }} The values, by the name they are stored under.
 */
export function readSharedEventFields(envelope) {
    const env = asObject(envelope) || {};
    const payload = asObject(env.payload) || {};
    const context = asObject(payload.context) || {};
    const event = asObject(payload.event) || {};

    // `action`, `id`, `name` and `title` are general names, that another event type can use for
    // something else.
    const bookmark = env.type === 'event.bookmark' ? event : {};
    const unsupported = env.type === 'event.unsupported.visualization' ? event : {};

    return {
        appName: readName(context, 'appName'),
        sheetName: readName(context, 'sheetName'),
        senseVersion: readLimitedString(context.senseVersion) ?? null,
        printMs: readMilliseconds(event.printMs),
        imagePath: readLimitedString(event.imagePath) ?? null,
        bookmarkAction: readLimitedString(bookmark.action) ?? null,
        bookmarkId: readString(bookmark.id) ?? null,
        bookmarkName: readString(bookmark.name) ?? null,
        vizType: readName(unsupported, 'vizType'),
        vizTitle: readName(unsupported, 'title'),
    };
}

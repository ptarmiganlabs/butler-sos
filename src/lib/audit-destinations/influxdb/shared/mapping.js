import { Point } from '@influxdata/influxdb-client';
import { Point as Point3 } from '@influxdata/influxdb3-client';

import globals from '../../../../globals.js';
import { parseQlikUserIdentity } from '../../../util/user-identity.js';
import { readSharedEventFields } from '../../shared/event-fields.js';

/**
 * Convert unknown input into a non-empty string.
 *
 * @param {unknown} value Input value.
 * @returns {string | undefined} Non-empty string value.
 */
function readString(value) {
    return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Convert unknown input into a finite number.
 *
 * @param {unknown} value Input value.
 * @returns {number | undefined} Finite number value.
 */
function readNumber(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * Convert unknown input into a boolean.
 *
 * @param {unknown} value Input value.
 * @returns {boolean | undefined} Boolean value.
 */
function readBoolean(value) {
    return typeof value === 'boolean' ? value : undefined;
}

/**
 * Convert unknown input into a plain object reference.
 *
 * @param {unknown} value Input value.
 * @returns {Record<string, unknown> | undefined} Object value.
 */
function asObject(value) {
    return value && typeof value === 'object' ? value : undefined;
}

/**
 * Builds a version-agnostic representation of the audit point.
 *
 * @param {unknown} envelope Audit event envelope
 * @param {object} extras Optional handler-produced metadata
 * @returns {{ measurementName: string, timestampMs?: number, tags: Record<string,string>, fields: Record<string, string|number|boolean> }} Point model.
 */
export function buildAuditInfluxPointModel(envelope, extras = {}) {
    const env = asObject(envelope) || {};
    const payload = asObject(env.payload) || {};
    const context = asObject(payload.context) || {};
    const event = asObject(payload.event) || {};
    const userIdentity = parseQlikUserIdentity(context.user);
    const shared = readSharedEventFields(envelope);

    const measurementName = globals.config.get(
        'Butler-SOS.auditEvents.destination.influxdb.metadata.measurementName'
    );

    const auditEventSchemaVersion = globals.config.get(
        'Butler-SOS.auditEvents.destination.influxdb.metadata.auditEventSchemaVersion'
    );

    /** @type {Record<string, string>} */
    const tags = {
        eventType: readString(env.type) || 'unknown',
        auditEventSchemaVersion: String(auditEventSchemaVersion ?? '1'),
    };

    const eventId = readString(env.eventId);
    if (eventId) tags.eventId = eventId;

    const correlationId = readString(env.correlationId);
    if (correlationId) tags.correlationId = correlationId;

    const selectionTxnId = readString(event.selectionTxnId);
    if (selectionTxnId) tags.selectionTxnId = selectionTxnId;

    if (userIdentity.user) tags.user = userIdentity.user;
    if (userIdentity.userDirectory) tags.userDirectory = userIdentity.userDirectory;
    if (userIdentity.userId) tags.userId = userIdentity.userId;

    const appId = readString(context.appId);
    if (appId) tags.appId = appId;

    if (shared.appName) tags.appName = shared.appName;
    if (shared.senseVersion) tags.senseVersion = shared.senseVersion;
    if (shared.imagePath) tags.imagePath = shared.imagePath;
    if (shared.bookmarkAction) tags.bookmarkAction = shared.bookmarkAction;
    if (shared.vizType) tags.vizType = shared.vizType;

    // Optional static tags from config
    if (
        globals.config.has('Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags') &&
        Array.isArray(
            globals.config.get('Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags')
        )
    ) {
        const staticTags = globals.config.get(
            'Butler-SOS.auditEvents.destination.influxdb.metadata.staticTags'
        );
        for (const item of staticTags) {
            if (item?.name && item?.value) {
                tags[String(item.name)] = String(item.value);
            }
        }
    }

    /** @type {Record<string, string|number|boolean>} */
    const fields = {};

    const sheetId = readString(context.sheetId);
    if (sheetId) fields.sheetId = sheetId;

    if (shared.sheetName) fields.sheetName = shared.sheetName;

    const objectId = readString(event.objectId);
    if (objectId) fields.objectId = objectId;

    // Visibility duration
    const duration = readNumber(event.duration);
    if (duration !== undefined) fields.durationMs = duration;

    const visible = readBoolean(event.visible);
    if (visible !== undefined) fields.visible = visible;

    // Object view duration (ISO timestamps + txn id snapshots)
    const enteredAt = readString(event.enteredAt);
    if (enteredAt) fields.enteredAt = enteredAt;

    const leftAt = readString(event.leftAt);
    if (leftAt) fields.leftAt = leftAt;

    const enterSelectionTxnId = readString(event.enterSelectionTxnId);
    if (enterSelectionTxnId) fields.enterSelectionTxnId = enterSelectionTxnId;

    const leaveSelectionTxnId = readString(event.leaveSelectionTxnId);
    if (leaveSelectionTxnId) fields.leaveSelectionTxnId = leaveSelectionTxnId;

    // Data state ID (high-cardinality timestamp-based ID)
    const dataStateId = readNumber(event.dataStateId) || readNumber(extras.dataStateId);
    if (dataStateId !== undefined) fields.dataStateId = dataStateId;

    // Selection details (JSON string)
    const selectionDetails = extras.selectionDetails;
    if (Array.isArray(selectionDetails) && selectionDetails.length > 0) {
        fields.selectionDetails = JSON.stringify(selectionDetails);
    }

    // Screenshot URL
    const screenshotUrl = readString(event.screenshotUrl);
    if (screenshotUrl) fields.screenshotUrl = screenshotUrl;

    // A static tag of the site can have one of these names. It then keeps its place, as InfluxDB 3
    // refuses a point that has a tag and a field with the same name.
    const { printMs, bookmarkId, bookmarkName, vizTitle } = shared;
    for (const [name, value] of Object.entries({ printMs, bookmarkId, bookmarkName, vizTitle })) {
        if (value !== null && !Object.hasOwn(tags, name)) fields[name] = value;
    }

    // Extras from handlers (e.g. screenshot saved paths)
    const savedPaths = extras?.screenshot?.savedPaths;
    if (Array.isArray(savedPaths) && savedPaths.length > 0) {
        fields.screenshotSavedPaths = JSON.stringify(savedPaths);
    }

    // Object data and object type (always included in metadata rows)
    const dimData = asObject(event.objectData);
    if (dimData) {
        const objectType = readString(dimData.objectType);
        if (objectType) tags.objectType = objectType;
        fields.objectData = JSON.stringify(dimData);
    }

    let timestampMs;
    const ts = readString(env.timestamp);
    if (ts) {
        const parsed = Date.parse(ts);
        if (!Number.isNaN(parsed)) timestampMs = parsed;
    }

    return {
        measurementName:
            typeof measurementName === 'string' && measurementName.length > 0
                ? measurementName
                : 'audit_event',
        timestampMs,
        tags,
        fields,
    };
}

/**
 * Replaces the line breaks in a value with spaces. The InfluxDB v1 client writes them as they are.
 * In a tag that ends the point halfway, as InfluxDB reads one point per line. In a field InfluxDB
 * accepts them, but the client refuses to write them from influx 5.13.1.
 *
 * @param {unknown} value Tag or field value.
 * @returns {unknown} The value on one line. Values other than strings are returned as they are.
 */
function onOneLine(value) {
    return typeof value === 'string' ? value.replace(/[\r\n]+/g, ' ') : value;
}

/**
 * Removes the backslashes that a tag value ends with. InfluxDB takes the last one for an escape of
 * the comma or space that ends the tag, so that the tag runs on into what comes after it: the
 * point is refused, or stored with the next tag inside this one.
 *
 * @param {string} value Tag value.
 * @returns {string} The value without backslashes at its end.
 */
function withoutTrailingBackslash(value) {
    let end = value.length;
    while (value[end - 1] === '\\') end--;
    return value.slice(0, end);
}

/**
 * Makes the tags of an audit point safe to write to InfluxDB. A tag with nothing left is left out,
 * as InfluxDB has no empty tags.
 *
 * @param {Record<string, unknown>} tags Tags.
 * @returns {Record<string, string>} Cleaned tags.
 */
function cleanTags(tags) {
    return Object.fromEntries(
        Object.entries(tags)
            .filter(([, v]) => v !== undefined && v !== null)
            .map(([k, v]) => [k, withoutTrailingBackslash(String(v))])
            .filter(([, v]) => v !== '')
    );
}

/**
 * Replaces the line breaks in all string values of an object with spaces.
 *
 * @param {Record<string, unknown>} values Tags or fields.
 * @returns {Record<string, unknown>} The same names, with each value on one line.
 */
function allOnOneLine(values) {
    return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, onOneLine(v)]));
}

/**
 * Build a version-specific point representation from a version-agnostic model.
 *
 * For v2/v3 points, null/undefined tags are skipped and only string/number/boolean fields are written.
 *
 * @param {{ measurementName: string, timestampMs?: number | null, tags: Record<string, unknown>, fields: Record<string, unknown> }} model Point model.
 * @param {number} version InfluxDB major version.
 * @returns {{ measurement: string, tags: Record<string, unknown>, fields: Record<string, unknown>, timestamp?: Date } | Point | Point3 | null} Version-specific point, or null if version is unsupported.
 */
export function buildAuditInfluxPoint(model, version) {
    const hasTimestamp = model.timestampMs !== undefined && model.timestampMs !== null;

    if (version === 1) {
        return {
            measurement: model.measurementName,
            tags: cleanTags(allOnOneLine(model.tags)),
            fields: allOnOneLine(model.fields),
            ...(hasTimestamp ? { timestamp: new Date(model.timestampMs) } : {}),
        };
    }

    if (version === 2) {
        const point = new Point(model.measurementName);

        for (const [k, v] of Object.entries(cleanTags(model.tags))) {
            point.tag(k, v);
        }

        for (const [k, v] of Object.entries(model.fields)) {
            if (typeof v === 'number') {
                point.floatField(k, v);
            } else if (typeof v === 'boolean') {
                point.booleanField(k, v);
            } else if (typeof v === 'string') {
                point.stringField(k, v);
            }
        }

        if (hasTimestamp) {
            point.timestamp(new Date(model.timestampMs));
        }

        return point;
    }

    if (version === 3) {
        const point = new Point3(model.measurementName);

        for (const [k, v] of Object.entries(cleanTags(model.tags))) {
            point.setTag(k, v);
        }

        for (const [k, v] of Object.entries(model.fields)) {
            if (typeof v === 'number') {
                point.setFloatField(k, v);
            } else if (typeof v === 'boolean') {
                point.setBooleanField(k, v);
            } else if (typeof v === 'string') {
                point.setStringField(k, v);
            }
        }

        if (hasTimestamp) {
            point.setTimestamp(new Date(model.timestampMs));
        }

        return point;
    }

    return null;
}

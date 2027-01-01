/**
 * @file The names of the fields that audit events have in InfluxDB, apart from the mapping that writes
 * them, so that they can be read without loading the InfluxDB clients. A test of the mapping checks
 * that the lists and the mapping agree.
 */

/**
 * The fields that `buildAuditInfluxPointModel` also writes when a static tag has the same name. The
 * point then has a tag and a field with one name.
 */
export const AUDIT_FIELDS_BESIDE_STATIC_TAG = Object.freeze([
    'sheetId',
    'sheetName',
    'objectId',
    'durationMs',
    'visible',
    'enteredAt',
    'leftAt',
    'enterSelectionTxnId',
    'leaveSelectionTxnId',
    'dataStateId',
    'selectionDetails',
    'screenshotUrl',
    'screenshotSavedPaths',
    'objectData',
]);

/**
 * The fields that `buildAuditInfluxPointModel` leaves out when a static tag has the same name.
 */
export const AUDIT_FIELDS_REPLACED_BY_STATIC_TAG = Object.freeze([
    'printMs',
    'bookmarkId',
    'bookmarkName',
    'vizTitle',
]);

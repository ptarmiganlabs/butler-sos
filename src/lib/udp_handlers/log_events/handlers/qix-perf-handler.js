/**
 * Handler for qseow-qix-perf log events
 */

import globals from '../../../../globals.js';
import { uuidRegex, formatUserFields } from '../utils/common-utils.js';
import { processAppSpecificFilters, processAllAppsFilters } from '../filters/qix-perf-filters.js';
import { sanitizeField } from '../../../udp-queue-manager.js';
import { hashSessionId } from '../../../session-id-hash.js';

/** The times in the event, in milliseconds, and the message part each one is in. */
const TIME_PARTS = {
    process_time: 16,
    work_time: 17,
    lock_time: 18,
    validate_time: 19,
    traverse_time: 20,
};

/**
 * Reads a time from a message part.
 *
 * @param {string} [part] - The message part
 * @returns {number | null} The time, or null when the part does not hold a finite number. It is null
 *     rather than NaN, which InfluxDB refuses and which turns every sum it is added to into NaN.
 */
function readTime(part) {
    const time = Number.parseFloat(part);
    return Number.isFinite(time) ? time : null;
}

/**
 * Reads an integer from a message part.
 *
 * @param {string} [part] - The message part
 * @param {object} options - Options
 * @param {number} options.fallback - What to use when the part does not hold a usable integer
 * @param {number} [options.min] - The lowest usable integer
 * @returns {number} The integer, or the fallback. An integer that is too large to be exact is not
 *     usable: InfluxDB refuses an event that holds one it cannot store.
 */
function readInteger(part, { fallback, min = Number.MIN_SAFE_INTEGER }) {
    const integer = Number.parseInt(part, 10);
    return Number.isSafeInteger(integer) && integer >= min ? integer : fallback;
}

/**
 * Process QIX performance log events
 *
 * Message parts for log messages with Qix performance information:
 * 0:  Message type. Always /qseow-qix-perf/
 * 1:  Row number. Ex: 14
 * 2:  ISO8601 formatted timestamp. Example: 20211109T193744.331+0100
 * 3:  Local timezone timestamp. Example: 2021-11-09 19:37:44,331
 * 4:  Log level. Possible values are: WARN, ERROR, FATAL
 * 5:  Hostname where the log event occured
 * 6:  QSEoW subsystem where log event occured. Example: System.Scheduler.Scheduler.Slave.Tasks.ReloadTask
 * 7:  Windows username running the originating QSEoW service. Ex: COMPANYNAME\qlikservice
 * 8:  Proxy session ID. Ex: 3b3b3b3b-3b3b-3b3b-3b3b-3b3b3b3b3b3b
 * 9:  User directory of the user associated with the event. Ex: LAB
 * 10: User ID of the user associated with the event. Ex: goran
 * 11: Engine timestamp. Example: 2021-11-09T19:37:44.331+01:00
 * 12: Session ID. Ex: 3b3b3b3b-3b3b-3b3b-3b3b-3b3b3b3b3b3b
 * 13: Document ID (=app ID). Ex: 3b3b3b3b-3b3b-3b3b-3b3b-3b3b3b3b3b3b
 * 14: Request ID. Ex: 3b3b3b3b-3b3b-3b3b-3b3b-3b3b3b3b3b3b
 * 15: Method. Ex: Global::OpenApp, Doc::GetAppLayout, GenericObject::GetLayout
 * 16: Process time in milliseconds. Ex: 123
 * 17: Work time in milliseconds. Ex: 123
 * 18: Lock time in milliseconds. Ex: 123
 * 19: Validate time in milliseconds. Ex: 123
 * 20: Traverse time in milliseconds. Ex: 123
 * 21: Handle. Ex: -1, 123
 * 22: Object ID. Ex: df68e14d-1ed0-47c9-bcb6-b37a900441d8, <Unknown>, rwPjBk
 * 23: Net RAM. Ex: 123456 bytes
 * 24: Peak RAM. Ex: 123456 byets
 * 25: Object type. Ex: <Unknown>, AppPropsList, SheetList, StoryList, VariableList, linechart, barchart, map, listbox, CurrentSelection
 *
 * The proxy session ID is replaced by its hash, as it works as the user's session cookie.
 *
 * @param {Array} msg - The message parts
 * @returns {Promise<object | null>} Processed message object or null if event should be skipped
 */
export async function processQixPerfEvent(msg) {
    globals.logger.verbose(
        `LOG EVENT: ${msg[0]}:${msg[5]}:${msg[4]}, ${msg[6]}, ${msg[9]}\\${msg[10]}, ${msg[13]}, ${msg[15]}, Object type: ${msg[25]}`
    );

    // Determine if the message should be handled, based on settings in the config file
    if (globals.config.get('Butler-SOS.logEvents.enginePerformanceMonitor.enable') === false) {
        globals.logger.debug(
            'LOG EVENT: Qix performance monitoring is disabled in the configuration. Skipping event.'
        );

        // Is logging of event counts enabled?
        if (globals.config.get('Butler-SOS.qlikSenseEvents.eventCount.enable') === true) {
            // Get source, host and subsystem if they exist, otherwise set to 'Unknown'
            let source = 'Unknown';
            let host = 'Unknown';
            let subsystem = 'Unknown';

            if (msg.length > 0) {
                source = msg[0].toLowerCase().replace('/', '').replace('/', '');
            }
            if (msg.length > 5) {
                host = msg[5];
            }
            if (msg.length > 6) {
                subsystem = msg[6];
            }

            // Increase counter for log events when detailed monitoring is disabled
            await globals.udpEvents.addLogEvent({
                source: source,
                host: host,
                subsystem: subsystem,
            });
        }

        return null;
    }

    // Get source of event activity.
    //
    // The source is either user activity of some kind (e.g. opening an app, making a selection), or
    // the result of some automated process (e.g. a scheduled app reload).
    //
    // The proxy session ID is used to determine the source of the event.
    // If the proxy session ID is '0', the event is considered to be non-user activity, for example a scheduled reload.
    // Otherwise, the event is considered to be the result of an action by a user, for example opening an app, making a selection, etc.
    let eventActivitySource;
    if (msg[8] === '0') {
        // Event is the result of an automated process
        globals.logger.debug('LOG EVENT: Qix performance event is non-user activity.');
        eventActivitySource = 'non-user';
    } else {
        // Event is user activity
        globals.logger.debug('LOG EVENT: Qix performance event is user activity.');
        eventActivitySource = 'user';
    }

    // Extract fields needed for filtering
    const eventAppId = msg[13];
    let eventAppName = '';
    const eventObjectId = msg[22];
    const eventObjectType = msg[25];
    const eventMethod = msg[15];

    // Should we get app name from the app ID?
    if (
        globals.config.get('Butler-SOS.logEvents.enginePerformanceMonitor.appNameLookup.enable') ===
        true
    ) {
        // Get app name from app ID
        const eventApp = globals.appNames.find((app) => app.id === eventAppId);

        if (eventApp?.name) {
            eventAppName = eventApp.name;
        } else {
            eventAppName = '';
        }
    }

    // Get the app performance monitor filter configuration from the config file
    const monitorFilterConfig = globals.config.get(
        'Butler-SOS.logEvents.enginePerformanceMonitor.monitorFilter'
    );

    // Prepare event data for filtering
    const eventData = {
        eventAppId,
        eventAppName,
        eventObjectId,
        eventObjectType,
        eventMethod,
    };

    // Apply app-specific filters
    const acceptEventAppSpecific = processAppSpecificFilters(
        eventData,
        monitorFilterConfig.appSpecific
    );

    // Apply all-apps filters (only if app-specific filters didn't match)
    const acceptEventAllApps = acceptEventAppSpecific
        ? false
        : processAllAppsFilters(eventData, monitorFilterConfig.allApps);

    // Was event accepted?
    if (acceptEventAppSpecific === false && acceptEventAllApps === false) {
        globals.logger.debug(
            'LOG EVENT: Qix performance event does not match filters in the configuration. Skipping event.'
        );

        // Is logging of rejected performance log events enabled?
        if (
            globals.config.get('Butler-SOS.logEvents.enginePerformanceMonitor.enable') === true &&
            globals.config.get(
                'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable'
            ) === true
        ) {
            // Increase counter for rejected performance log events
            (async () => {
                await globals.rejectedEvents.addRejectedLogEvent({
                    source: 'qseow-qix-perf',
                    appId: eventAppId,
                    appName: eventAppName,
                    method: eventMethod,
                    objectType: eventObjectType,
                    processTime: readTime(msg[TIME_PARTS.process_time]),
                });
            })();
        }

        return null;
    }

    // Event matches filters in the configuration. Continue.
    const times = Object.fromEntries(
        Object.entries(TIME_PARTS).map(([name, part]) => [name, readTime(msg[part])])
    );
    const badTimes = Object.keys(times).filter((name) => times[name] === null);
    if (badTimes.length > 0) {
        globals.logger.debug(
            `LOG EVENT: Qix performance event has no valid number for ${badTimes.join(', ')}. Leaving that out.`
        );
    }

    // Build the event object
    const msgObj = {
        source: sanitizeField(msg[0], 100),
        log_row: Number.isInteger(parseInt(msg[1], 10)) ? parseInt(msg[1], 10) : -1,
        ts_iso: sanitizeField(msg[2], 50),
        ts_local: sanitizeField(msg[3], 50),
        level: sanitizeField(msg[4], 20),
        host: sanitizeField(msg[5], 100),
        subsystem: sanitizeField(msg[6], 200),
        windows_user: sanitizeField(msg[7], 100),
        proxy_session_id: uuidRegex.test(msg[8]) ? hashSessionId(msg[8]) : '',
        user_directory: sanitizeField(msg[9], 100),
        user_id: sanitizeField(msg[10], 100),
        engine_ts: sanitizeField(msg[11], 50),
        session_id: uuidRegex.test(msg[12]) ? msg[12] : '',
        app_id: uuidRegex.test(msg[13]) ? msg[13] : '',
        app_name: sanitizeField(eventAppName, 200),
        request_id:
            Number.isInteger(parseInt(msg[14], 10)) && parseInt(msg[14], 10) >= 0
                ? parseInt(msg[14], 10)
                : -99, // Request ID is an integer >= 0, set to -99 otherwise
        method: sanitizeField(msg[15], 100),
        // The times, in float milliseconds. Null if not a number
        ...times,
        // Handle is either -1 or a number. Set to -99 if not a number
        handle: readInteger(msg[21], { fallback: -99 }),
        object_id: sanitizeField(msg[22], 100),
        // Positive integer, set to -1 if not am integer >= 0
        net_ram: readInteger(msg[23], { fallback: -1, min: 0 }),
        peak_ram: readInteger(msg[24], { fallback: -1, min: 0 }),
        object_type: sanitizeField(msg[25], 100),
        event_activity_source: sanitizeField(eventActivitySource, 50),
    };

    formatUserFields(msgObj);

    return msgObj;
}

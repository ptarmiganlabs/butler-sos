import globals from '../../../globals.js';
import { storeCounts } from '../shared/keep-until-stored.js';

/**
 * The InfluxDB v1 point for one count of log events or user events.
 *
 * @param {object} event - The counted events, as kept by UdpEvents
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags from the config file
 * @returns {{measurement: string, tags: object, fields: object}} The point
 */
function eventCountPoint(event, measurementName, staticTags) {
    const tags = {
        event_type: event.eventType,
        source: event.source,
        host: event.host,
        subsystem: event.subsystem,
    };
    for (const { name, value } of staticTags) tags[name] = value;

    return { measurement: measurementName, tags, fields: { counter: event.counter } };
}

/**
 * Store event count in InfluxDB v1
 *
 * @description
 * This function takes the counts of log and user events from the `udpEvents` object,
 * and stores them in InfluxDB v1. The data is written to a measurement named after
 * the `Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName` config setting.
 *
 * Counts that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeEventCountV1() {
    const { udpEvents } = globals;

    await storeCounts(udpEvents, () => udpEvents.takeEventCounts(), {
        logPrefix: 'EVENT COUNT V1',
        version: 'v1',
        context: 'Event counts',
        module: 'EVENT_COUNTS',
        measurementSetting: 'Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName',
        tagsSetting: 'Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags',
        makePoint: eventCountPoint,
    });
}

/**
 * The InfluxDB v1 point for one count of rejected events.
 *
 * Counter and process_time are fields. For performance events there is one point for each unique
 * combination of source, appId, appName, method and objectType.
 *
 * @param {object} event - The counted events, as kept by UdpEvents
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags for performance events, from the
 *     config file
 * @returns {{measurement: string, tags: object, fields: object}} The point
 */
function rejectedEventCountPoint(event, measurementName, staticTags) {
    const tags = { source: event.source };
    const fields = { counter: event.counter };

    if (event.source === 'qseow-qix-perf') {
        // Tags that are empty, or missing, in some cases. InfluxDB refuses a point with an empty tag, so
        // only add them if they have a value.
        if (event.appId) tags.app_id = event.appId;
        if (event.method) tags.method = event.method;
        if (event.objectType) tags.object_type = event.objectType;

        if (event?.appName?.length > 0) {
            tags.app_name = event.appName;
            tags.app_name_set = 'true';
        } else {
            tags.app_name_set = 'false';
        }

        for (const { name, value } of staticTags) tags[name] = value;

        // Left out when no event had a valid process time. InfluxDB refuses the point otherwise.
        if (Number.isFinite(event.processTime)) {
            fields.process_time = event.processTime;
        }
    }

    return { measurement: measurementName, tags, fields };
}

/**
 * Store rejected event counts to InfluxDB v1
 *
 * @description
 * Tracks events that were rejected due to validation failures, rate limiting,
 * or filtering rules. Particularly important for QIX performance monitoring.
 *
 * Counts that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeRejectedEventCountV1() {
    const { rejectedEvents } = globals;

    await storeCounts(rejectedEvents, () => rejectedEvents.takeRejectedEventCounts(), {
        logPrefix: 'REJECTED EVENT COUNT V1',
        version: 'v1',
        context: 'Rejected event counts',
        module: 'REJECTED_EVENT_COUNTS',
        measurementSetting:
            'Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName',
        tagsSetting: 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags',
        makePoint: rejectedEventCountPoint,
    });
}

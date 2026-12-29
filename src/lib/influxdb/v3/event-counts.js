import { Point as Point3 } from '@influxdata/influxdb3-client';
import globals from '../../../globals.js';
import { storeCounts } from '../shared/keep-until-stored.js';

/**
 * A tag's value without backslashes. InfluxDB 3 refuses the whole request when a tag in it has a backslash
 * right before a space or a comma, and with it all the other counts.
 *
 * Other characters stay. Dashboards leave out the object type "<Unknown>" by that name.
 *
 * @param {string} [value] - The value
 * @returns {string|undefined} The value without backslashes. Anything but a text is returned as it is.
 */
function withoutBackslashes(value) {
    return typeof value === 'string' ? value.replaceAll('\\', '') : value;
}

/**
 * Sets tags on a point, without backslashes in their values.
 *
 * @param {Point3} point - The point
 * @param {Array<{name: string, value: string}>} tags - The tags
 * @returns {Point3} The point
 */
function setTags(point, tags) {
    for (const { name, value } of tags) point.setTag(name, withoutBackslashes(value));
    return point;
}

/**
 * The InfluxDB v3 point for one count of log events or user events.
 *
 * @param {object} event - The counted events, as kept by UdpEvents
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags from the config file
 * @returns {Point3} The point
 */
function eventCountPoint(event, measurementName, staticTags) {
    const point = new Point3(measurementName).setIntegerField('counter', event.counter);
    return setTags(point, [
        { name: 'butler_sos_instance', value: globals.options.instanceTag },
        { name: 'event_type', value: event.eventType },
        { name: 'source', value: event.source },
        { name: 'host', value: event.host },
        { name: 'subsystem', value: event.subsystem },
        ...staticTags,
    ]);
}

/**
 * Store event count in InfluxDB v3
 *
 * @description
 * This function takes the counts of log and user events from the `udpEvents` object,
 * and stores them in InfluxDB v3. The data is written to a measurement named after
 * the `Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName` config setting.
 *
 * Counts that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeEventCountInfluxDBV3() {
    const { udpEvents } = globals;

    await storeCounts(udpEvents, () => udpEvents.takeEventCounts(), {
        logPrefix: 'EVENT COUNT INFLUXDB V3',
        version: 'v3',
        context: 'Event counts',
        module: 'EVENT_COUNTS',
        measurementSetting: 'Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName',
        tagsSetting: 'Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags',
        makePoint: eventCountPoint,
    });
}

/**
 * The InfluxDB v3 point for one count of rejected events. Those for performance events have the app and
 * performance metrics too.
 *
 * @param {object} event - The counted events, as kept by UdpEvents
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags for performance events, from the
 *     config file
 * @returns {Point3} The point
 */
function rejectedEventCountPoint(event, measurementName, staticTags) {
    const point = new Point3(measurementName)
        .setTag('source', event.source)
        .setIntegerField('counter', event.counter);
    if (event.source !== 'qseow-qix-perf') return point;

    // Left out when no event had a valid process time. The InfluxDB client throws otherwise.
    if (Number.isFinite(event.processTime)) {
        point.setFloatField('process_time', event.processTime);
    }

    const tags = [
        { name: 'object_type', value: event.objectType },
        { name: 'method', value: event.method },
    ];
    // Add app_id and app_name if available
    if (event.appId) tags.push({ name: 'app_id', value: event.appId });
    if (event?.appName?.length > 0) {
        tags.push(
            { name: 'app_name', value: event.appName },
            { name: 'app_name_set', value: 'true' }
        );
    } else {
        tags.push({ name: 'app_name_set', value: 'false' });
    }
    return setTags(point, [...tags, ...staticTags]);
}

/**
 * Store rejected event count in InfluxDB v3
 *
 * @description
 * This function takes the counts of rejected log events from the `rejectedEvents` object,
 * and stores them in InfluxDB v3. The data is written to a measurement named after
 * the `Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName` config setting.
 *
 * Counts that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeRejectedEventCountInfluxDBV3() {
    const { rejectedEvents } = globals;

    await storeCounts(rejectedEvents, () => rejectedEvents.takeRejectedEventCounts(), {
        logPrefix: 'REJECTED EVENT COUNT INFLUXDB V3',
        version: 'v3',
        context: 'Rejected event counts',
        module: 'REJECTED_EVENT_COUNTS',
        measurementSetting:
            'Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName',
        tagsSetting: 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags',
        makePoint: rejectedEventCountPoint,
    });
}

import { Point } from '@influxdata/influxdb-client';
import globals from '../../../globals.js';
import { storeCounts } from '../shared/keep-until-stored.js';
import { applyInfluxTags } from './utils.js';

/**
 * The InfluxDB v2 point for one count of log events or user events.
 *
 * @param {object} event - The counted events, as kept by UdpEvents
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} [staticTags] - Tags from the config file
 * @returns {Point} The point
 */
function eventCountPoint(event, measurementName, staticTags) {
    const point = new Point(measurementName)
        .tag('event_type', event.eventType)
        .tag('source', event.source)
        .tag('host', event.host)
        .tag('subsystem', event.subsystem)
        .intField('counter', event.counter);

    return applyInfluxTags(point, staticTags);
}

/**
 * Posts event counts to InfluxDB v2.
 *
 * @description
 * This function takes the counts of log and user events from the `udpEvents` object,
 * and stores them in InfluxDB v2. The data is written to a measurement named after
 * the `Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName` config setting.
 *
 * Counts that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeEventCountV2() {
    const { udpEvents } = globals;

    await storeCounts(udpEvents, () => udpEvents.takeEventCounts(), {
        logPrefix: 'EVENT COUNT V2',
        version: 'v2',
        context: 'Event count metrics',
        module: 'EVENT_COUNTS',
        measurementSetting: 'Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName',
        tagsSetting: 'Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags',
        makePoint: eventCountPoint,
    });
}

/**
 * The InfluxDB v2 point for one count of rejected events. Those for performance events have the app and
 * performance metrics too.
 *
 * @param {object} event - The counted events, as kept by UdpEvents
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} [staticTags] - Tags for performance events, from the
 *     config file
 * @returns {Point} The point
 */
function rejectedEventCountPoint(event, measurementName, staticTags) {
    const point = new Point(measurementName)
        .tag('source', event.source)
        .intField('counter', event.counter);
    if (event.source !== 'qseow-qix-perf') return point;

    point
        .tag('app_id', event.appId)
        .tag('method', event.method)
        .tag('object_type', event.objectType);

    // Left out when no event had a valid process time. The InfluxDB client throws otherwise.
    if (Number.isFinite(event.processTime)) {
        point.floatField('process_time', event.processTime);
    }

    if (event?.appName?.length > 0) {
        point.tag('app_name', event.appName).tag('app_name_set', 'true');
    } else {
        point.tag('app_name_set', 'false');
    }

    return applyInfluxTags(point, staticTags);
}

/**
 * Posts rejected event counts to InfluxDB v2.
 *
 * @description
 * Tracks events that were rejected by Butler SOS due to validation failures,
 * rate limiting, or filtering rules. Helps monitor data quality and filtering effectiveness.
 *
 * Counts that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeRejectedEventCountV2() {
    const { rejectedEvents } = globals;

    await storeCounts(rejectedEvents, () => rejectedEvents.takeRejectedEventCounts(), {
        logPrefix: 'REJECTED EVENT COUNT V2',
        version: 'v2',
        context: 'Rejected event count metrics',
        module: 'REJECTED_EVENT_COUNTS',
        measurementSetting:
            'Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName',
        tagsSetting: 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags',
        makePoint: rejectedEventCountPoint,
    });
}

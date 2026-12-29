import { Point as Point3 } from '@influxdata/influxdb3-client';
import globals from '../../../globals.js';
import { isInfluxDbEnabled, writeBatchToInfluxV3 } from '../shared/utils.js';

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
 * Store event count in InfluxDB v3
 *
 * @description
 * This function reads arrays of log and user events from the `udpEvents` object,
 * and stores the data in InfluxDB v3. The data is written to a measurement named after
 * the `Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName` config setting.
 *
 * @returns {Promise<void>} Promise that resolves when data has been posted to InfluxDB
 * @throws {Error} Error if unable to write data to InfluxDB
 */
export async function storeEventCountInfluxDBV3() {
    // Get array of log events
    const logEvents = await globals.udpEvents.getLogEvents();
    const userEvents = await globals.udpEvents.getUserEvents();

    // Debug
    globals.logger.debug(
        `EVENT COUNT INFLUXDB V3: Log events: ${JSON.stringify(logEvents, null, 2)}`
    );
    globals.logger.debug(
        `EVENT COUNT INFLUXDB V3: User events: ${JSON.stringify(userEvents, null, 2)}`
    );

    // Are there any events to store?
    if (logEvents.length === 0 && userEvents.length === 0) {
        globals.logger.verbose('EVENT COUNT INFLUXDB V3: No events to store in InfluxDB');
        return;
    }

    // Only write to InfluxDB if the global influx object has been initialized
    if (!isInfluxDbEnabled()) {
        return;
    }

    const database = globals.config.get('Butler-SOS.influxdbConfig.v3Config.database');

    try {
        const points = [];

        // Store data for each log event
        for (const logEvent of logEvents) {
            const tags = {
                butler_sos_instance: globals.options.instanceTag,
                event_type: 'log',
                source: logEvent.source,
                host: logEvent.host,
                subsystem: logEvent.subsystem,
            };

            // Add static tags defined in config file, if any
            if (
                globals.config.has('Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags') &&
                Array.isArray(
                    globals.config.get('Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags')
                )
            ) {
                const configTags = globals.config.get(
                    'Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags'
                );

                configTags.forEach((tag) => {
                    tags[tag.name] = tag.value;
                });
            }

            const point = new Point3(
                globals.config.get('Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName')
            )
                .setTag('event_type', 'log')
                .setTag('source', logEvent.source)
                .setTag('host', logEvent.host)
                .setTag('subsystem', logEvent.subsystem)
                .setIntegerField('counter', logEvent.counter);

            // Add additional tags to point
            Object.keys(tags).forEach((key) => {
                point.setTag(key, withoutBackslashes(tags[key]));
            });

            points.push(point);
        }

        // Loop through data in user events and create datapoints
        for (const event of userEvents) {
            const tags = {
                butler_sos_instance: globals.options.instanceTag,
                event_type: 'user',
                source: event.source,
                host: event.host,
                subsystem: event.subsystem,
            };

            // Add static tags defined in config file, if any
            if (
                globals.config.has('Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags') &&
                Array.isArray(
                    globals.config.get('Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags')
                )
            ) {
                const configTags = globals.config.get(
                    'Butler-SOS.qlikSenseEvents.eventCount.influxdb.tags'
                );

                configTags.forEach((tag) => {
                    tags[tag.name] = tag.value;
                });
            }

            const point = new Point3(
                globals.config.get('Butler-SOS.qlikSenseEvents.eventCount.influxdb.measurementName')
            )
                .setTag('event_type', 'user')
                .setTag('source', event.source)
                .setTag('host', event.host)
                .setTag('subsystem', event.subsystem)
                .setIntegerField('counter', event.counter);

            // Add additional tags to point
            Object.keys(tags).forEach((key) => {
                point.setTag(key, withoutBackslashes(tags[key]));
            });

            points.push(point);
        }

        await writeBatchToInfluxV3(
            points,
            database,
            'Event counts',
            'event-counts',
            globals.config.get('Butler-SOS.influxdbConfig.maxBatchSize')
        );

        globals.logger.debug(`EVENT COUNT INFLUXDB V3: Wrote event data to InfluxDB v3`);

        globals.logger.verbose(
            'EVENT COUNT INFLUXDB V3: Sent Butler SOS event count data to InfluxDB'
        );
    } catch (err) {
        await globals.errorTracker.incrementError(
            'INFLUXDB_V3_WRITE',
            '',
            { module: 'EVENT_COUNTS' },
            err
        );
        globals.logger.error(
            `EVENT COUNT INFLUXDB V3: Error writing data to InfluxDB: ${globals.getErrorMessage(err)}`
        );
    }
}

/**
 * Store rejected event count in InfluxDB v3
 *
 * @description
 * This function reads an array of rejected log events from the `rejectedEvents` object,
 * and stores the data in InfluxDB v3. The data is written to a measurement named after
 * the `Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName` config setting.
 *
 * @returns {Promise<void>} Promise that resolves when data has been posted to InfluxDB
 * @throws {Error} Error if unable to write data to InfluxDB
 */
export async function storeRejectedEventCountInfluxDBV3() {
    // Get array of rejected log events
    const rejectedLogEvents = await globals.rejectedEvents.getRejectedLogEvents();

    // Debug
    globals.logger.debug(
        `REJECTED EVENT COUNT INFLUXDB V3: Rejected log events: ${JSON.stringify(
            rejectedLogEvents,
            null,
            2
        )}`
    );

    // Are there any events to store?
    if (rejectedLogEvents.length === 0) {
        globals.logger.verbose('REJECTED EVENT COUNT INFLUXDB V3: No events to store in InfluxDB');
        return;
    }

    // Only write to InfluxDB if the global influx object has been initialized
    if (!isInfluxDbEnabled()) {
        return;
    }

    const database = globals.config.get('Butler-SOS.influxdbConfig.v3Config.database');

    try {
        const points = [];
        const measurementName = globals.config.get(
            'Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName'
        );

        rejectedLogEvents.forEach((event) => {
            globals.logger.debug(`REJECTED LOG EVENT INFLUXDB V3: ${JSON.stringify(event)}`);

            if (event.source === 'qseow-qix-perf') {
                let point = new Point3(measurementName)
                    .setTag('source', event.source)
                    .setTag('object_type', withoutBackslashes(event.objectType))
                    .setTag('method', withoutBackslashes(event.method))
                    .setIntegerField('counter', event.counter);

                // Left out when no event had a valid process time. The InfluxDB client throws
                // otherwise, which loses the counts of every rejected event.
                if (Number.isFinite(event.processTime)) {
                    point.setFloatField('process_time', event.processTime);
                }

                // Add app_id and app_name if available
                if (event?.appId) {
                    point.setTag('app_id', withoutBackslashes(event.appId));
                }
                if (event?.appName?.length > 0) {
                    point.setTag('app_name', withoutBackslashes(event.appName));
                    point.setTag('app_name_set', 'true');
                } else {
                    point.setTag('app_name_set', 'false');
                }

                // Add static tags defined in config file, if any
                if (
                    globals.config.has(
                        'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags'
                    ) &&
                    Array.isArray(
                        globals.config.get(
                            'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags'
                        )
                    )
                ) {
                    const configTags = globals.config.get(
                        'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags'
                    );
                    for (const item of configTags) {
                        point.setTag(item.name, withoutBackslashes(item.value));
                    }
                }

                points.push(point);
            } else {
                let point = new Point3(measurementName)
                    .setTag('source', event.source)
                    .setIntegerField('counter', event.counter);

                points.push(point);
            }
        });

        // Write to InfluxDB
        await writeBatchToInfluxV3(
            points,
            database,
            'Rejected event counts',
            'rejected-event-counts',
            globals.config.get('Butler-SOS.influxdbConfig.maxBatchSize')
        );
        globals.logger.debug(`REJECT LOG EVENT INFLUXDB V3: Wrote data to InfluxDB v3`);

        globals.logger.verbose(
            'REJECT LOG EVENT INFLUXDB V3: Sent Butler SOS rejected event count data to InfluxDB'
        );
    } catch (err) {
        await globals.errorTracker.incrementError(
            'INFLUXDB_V3_WRITE',
            '',
            { module: 'REJECTED_EVENT_COUNTS' },
            err
        );
        globals.logger.error(
            `REJECTED LOG EVENT INFLUXDB V3: Error writing data to InfluxDB: ${globals.getErrorMessage(err)}`
        );
    }
}

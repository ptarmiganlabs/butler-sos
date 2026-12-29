import { Point as Point3 } from '@influxdata/influxdb3-client';
import globals from '../../../globals.js';
import { getConfigArray } from '../../util/config-utils.js';
import { cleanTagTextV3 } from '../shared/event-tags.js';
import {
    isInfluxDbEnabled,
    sanitizeInfluxTagValue,
    writeBatchToInfluxV3,
} from '../shared/utils.js';

/**
 * Post log event to InfluxDB v3
 *
 * @description
 * Handles log events from 5 different Qlik Sense sources:
 * - qseow-engine: Engine log events
 * - qseow-proxy: Proxy log events
 * - qseow-scheduler: Scheduler log events
 * - qseow-repository: Repository log events
 * - qseow-qix-perf: QIX performance metrics
 *
 * Each source has specific fields and tags that are written to InfluxDB.
 *
 * @param {object} msg - The log event message
 *
 * @returns {Promise<void>} Promise that resolves when data has been posted to InfluxDB
 *
 * @throws {Error} Error if unable to write data to InfluxDB
 */
export async function postLogEventToInfluxdbV3(msg) {
    globals.logger.debug(`LOG EVENT INFLUXDB V3: ${msg})`);

    try {
        // Only write to InfluxDB if the global influx object has been initialized
        if (!isInfluxDbEnabled()) {
            return;
        }

        // Verify the message source is valid
        if (
            msg.source !== 'qseow-engine' &&
            msg.source !== 'qseow-proxy' &&
            msg.source !== 'qseow-scheduler' &&
            msg.source !== 'qseow-repository' &&
            msg.source !== 'qseow-qix-perf'
        ) {
            globals.logger.warn(
                `LOG EVENT INFLUXDB V3: Unknown log event source: ${msg.source}. Skipping.`
            );
            return;
        }

        const database = globals.config.get('Butler-SOS.influxdbConfig.v3Config.database');
        let point;

        // Handle each message type with its specific fields
        if (msg.source === 'qseow-engine') {
            // Engine fields: message, exception_message, command, result_code_field, origin, context, session_id_field, raw_event
            // NOTE: result_code and session_id use _field suffix to avoid conflict with the result_code tag,
            // and with the session_id tag of performance events
            point = new Point3('log_event')
                .setTag('host', cleanTagTextV3(msg.host))
                .setTag('level', cleanTagTextV3(msg.level))
                .setTag('source', msg.source)
                .setTag('log_row', msg.log_row)
                .setTag('subsystem', cleanTagTextV3(msg.subsystem || 'n/a'))
                .setStringField('message', msg.message)
                .setStringField('exception_message', msg.exception_message || '')
                .setStringField('command', msg.command || '')
                .setStringField('result_code_field', msg.result_code || '')
                .setStringField('origin', msg.origin || '')
                .setStringField('context', msg.context || '')
                .setStringField('session_id_field', msg.session_id || '')
                .setStringField('raw_event', JSON.stringify(msg));

            // Conditional tags
            if (msg?.user_full?.length > 0)
                point.setTag('user_full', cleanTagTextV3(msg.user_full));
            if (msg?.user_directory?.length > 0)
                point.setTag('user_directory', sanitizeInfluxTagValue(msg.user_directory));
            if (msg?.user_id?.length > 0)
                point.setTag('user_id', sanitizeInfluxTagValue(msg.user_id));
            if (msg?.result_code?.length > 0)
                point.setTag('result_code', sanitizeInfluxTagValue(msg.result_code));
            if (msg?.windows_user?.length > 0)
                point.setTag('windows_user', sanitizeInfluxTagValue(msg.windows_user));
            if (msg?.task_id?.length > 0)
                point.setTag('task_id', sanitizeInfluxTagValue(msg.task_id));
            if (msg?.task_name?.length > 0)
                point.setTag('task_name', sanitizeInfluxTagValue(msg.task_name));
            if (msg?.app_id?.length > 0) point.setTag('app_id', sanitizeInfluxTagValue(msg.app_id));
            if (msg?.app_name?.length > 0)
                point.setTag('app_name', sanitizeInfluxTagValue(msg.app_name));
            if (msg?.engine_exe_version?.length > 0)
                point.setTag('engine_exe_version', sanitizeInfluxTagValue(msg.engine_exe_version));
        } else if (msg.source === 'qseow-proxy' || msg.source === 'qseow-repository') {
            // Proxy/Repository fields: message, exception_message, command, result_code_field, origin, context, raw_event
            // NOTE: result_code uses _field suffix to avoid conflict with result_code tag
            point = new Point3('log_event')
                .setTag('host', cleanTagTextV3(msg.host))
                .setTag('level', cleanTagTextV3(msg.level))
                .setTag('source', msg.source)
                .setTag('log_row', msg.log_row)
                .setTag('subsystem', cleanTagTextV3(msg.subsystem || 'n/a'))
                .setStringField('message', msg.message)
                .setStringField('exception_message', msg.exception_message || '')
                .setStringField('command', msg.command || '')
                .setStringField('result_code_field', msg.result_code || '')
                .setStringField('origin', msg.origin || '')
                .setStringField('context', msg.context || '')
                .setStringField('raw_event', JSON.stringify(msg));

            // Conditional tags
            if (msg?.user_full?.length > 0)
                point.setTag('user_full', cleanTagTextV3(msg.user_full));
            if (msg?.user_directory?.length > 0)
                point.setTag('user_directory', sanitizeInfluxTagValue(msg.user_directory));
            if (msg?.user_id?.length > 0)
                point.setTag('user_id', sanitizeInfluxTagValue(msg.user_id));
            if (msg?.result_code?.length > 0)
                point.setTag('result_code', sanitizeInfluxTagValue(msg.result_code));
        } else if (msg.source === 'qseow-scheduler') {
            // Scheduler fields: message, exception_message, app_name_field, app_id_field, execution_id, raw_event
            // NOTE: app_name and app_id use _field suffix to avoid conflict with conditional tags
            point = new Point3('log_event')
                .setTag('host', cleanTagTextV3(msg.host))
                .setTag('level', cleanTagTextV3(msg.level))
                .setTag('source', msg.source)
                .setTag('log_row', msg.log_row)
                .setTag('subsystem', cleanTagTextV3(msg.subsystem || 'n/a'))
                .setStringField('message', msg.message)
                .setStringField('exception_message', msg.exception_message || '')
                .setStringField('app_name_field', msg.app_name || '')
                .setStringField('app_id_field', msg.app_id || '')
                .setStringField('execution_id', msg.execution_id || '')
                .setStringField('raw_event', JSON.stringify(msg));

            // Conditional tags
            if (msg?.user_full?.length > 0)
                point.setTag('user_full', cleanTagTextV3(msg.user_full));
            if (msg?.user_directory?.length > 0)
                point.setTag('user_directory', sanitizeInfluxTagValue(msg.user_directory));
            if (msg?.user_id?.length > 0)
                point.setTag('user_id', sanitizeInfluxTagValue(msg.user_id));
            if (msg?.task_id?.length > 0)
                point.setTag('task_id', sanitizeInfluxTagValue(msg.task_id));
            if (msg?.task_name?.length > 0)
                point.setTag('task_name', sanitizeInfluxTagValue(msg.task_name));
        } else if (msg.source === 'qseow-qix-perf') {
            // QIX Performance fields: app_id, process_time, work_time, lock_time, validate_time, traverse_time, handle, net_ram, peak_ram, raw_event
            point = new Point3('log_event')
                .setTag('host', sanitizeInfluxTagValue(msg.host || 'Unknown'))
                .setTag('level', sanitizeInfluxTagValue(msg.level || 'Unknown'))
                .setTag('source', sanitizeInfluxTagValue(msg.source || 'Unknown'))
                .setTag('log_row', msg.log_row || '-1')
                .setTag('subsystem', sanitizeInfluxTagValue(msg.subsystem || 'Unknown'))
                .setTag('method', sanitizeInfluxTagValue(msg.method || 'Unknown'))
                .setTag('object_type', sanitizeInfluxTagValue(msg.object_type || 'Unknown'))
                .setTag('proxy_session_id', msg.proxy_session_id || '-1')
                .setTag('session_id', msg.session_id || '-1')
                .setTag(
                    'event_activity_source',
                    sanitizeInfluxTagValue(msg.event_activity_source || 'Unknown')
                )
                .setStringField('app_id_field', msg.app_id || '');

            // A number that is not finite, or an integer that is too large, is left out.
            // The InfluxDB client refuses the whole event otherwise.
            for (const name of [
                'process_time',
                'work_time',
                'lock_time',
                'validate_time',
                'traverse_time',
            ]) {
                const value = Number.parseFloat(msg[name]);
                if (Number.isFinite(value)) point.setFloatField(name, value);
            }
            for (const name of ['handle', 'net_ram', 'peak_ram']) {
                const value = Number.parseInt(msg[name], 10);
                if (Number.isSafeInteger(value)) point.setIntegerField(name, value);
            }

            // Remove newlines from raw event (not supported in line protocol field values)
            const cleanedRawEvent = JSON.stringify(msg).replace(/[\n\r]/g, '');
            point.setStringField('raw_event', cleanedRawEvent);

            // Conditional tags
            if (msg?.user_full?.length > 0)
                point.setTag('user_full', cleanTagTextV3(msg.user_full));
            if (msg?.user_directory?.length > 0)
                point.setTag('user_directory', sanitizeInfluxTagValue(msg.user_directory));
            if (msg?.user_id?.length > 0)
                point.setTag('user_id', sanitizeInfluxTagValue(msg.user_id));

            if (msg?.app_id?.length > 0) point.setTag('app_id', sanitizeInfluxTagValue(msg.app_id));
            if (msg?.app_name?.length > 0)
                point.setTag('app_name', sanitizeInfluxTagValue(msg.app_name));

            if (msg?.object_id?.length > 0)
                point.setTag('object_id', sanitizeInfluxTagValue(msg.object_id));
        }

        // Add log event categories to tags if available
        // The msg.category array contains objects with properties 'name' and 'value'
        if (msg?.category?.length > 0) {
            msg.category.forEach((category) => {
                const name = cleanTagTextV3(category.name);
                if (name) point.setTag(name, sanitizeInfluxTagValue(category.value));
            });
        }

        // Add custom tags from config file
        for (const item of getConfigArray(globals.config, 'Butler-SOS.logEvents.tags')) {
            const name = cleanTagTextV3(item.name);
            if (name) point.setTag(name, sanitizeInfluxTagValue(item.value));
        }

        await writeBatchToInfluxV3(
            [point],
            database,
            `Log event for ${msg.host}`,
            'log-events',
            globals.config.get('Butler-SOS.influxdbConfig.maxBatchSize')
        );

        globals.logger.debug(`LOG EVENT INFLUXDB V3: Wrote data to InfluxDB v3`);

        globals.logger.verbose('LOG EVENT INFLUXDB V3: Sent Butler SOS log event data to InfluxDB');
    } catch (err) {
        await globals.errorTracker.incrementError(
            'INFLUXDB_V3_WRITE',
            msg.host,
            { module: 'LOG_EVENTS' },
            err
        );
        globals.logger.error(
            `LOG EVENT INFLUXDB V3: Error saving log event to InfluxDB! ${globals.getErrorMessage(err)}`
        );
    }
}

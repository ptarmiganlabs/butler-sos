import { Point as Point3 } from '@influxdata/influxdb3-client';
import globals from '../../../globals.js';
import { storeCounts } from '../shared/keep-until-stored.js';
import { prepareQueueMetricData } from '../shared/queue-metrics-builder.js';

/**
 * Build an InfluxDB v3 Point from queue metrics.
 *
 * @param {object} values - The queue type, and the fields. See {@link prepareQueueMetricData}.
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags from the config file
 * @returns {object} A v3 `Point` populated with tags, integer fields, and float fields.
 */
function buildPointV3(values, measurementName, staticTags) {
    const { queueType, fields } = values;
    const point = new Point3(measurementName)
        .setTag('queue_type', queueType)
        .setTag('host', globals.hostInfo.hostname);

    for (const { name, type, value } of fields) {
        if (type === 'float') {
            point.setFloatField(name, value);
        } else {
            point.setIntegerField(name, value);
        }
    }

    for (const { name, value } of staticTags) point.setTag(name, value);

    return point;
}

/**
 * Shared implementation for posting queue metrics to InfluxDB v3.
 *
 * Metrics that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @param {string} queueType - Queue type key (see `QUEUE_TYPE_CONFIGS`).
 * @param {string} logPrefix - Log message prefix for this queue type.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended,
 *     also when it failed (or when the operation has been skipped).
 */
async function postQueueMetricsToInfluxdbV3(queueType, logPrefix) {
    const data = prepareQueueMetricData(queueType, logPrefix);
    if (!data) return;

    await storeCounts(data.queueManager, data.take, {
        ...data.kind,
        version: 'v3',
        makePoint: buildPointV3,
    });
}

/**
 * Store user event queue metrics to InfluxDB v3.
 *
 * @description
 * Retrieves metrics from the user event queue manager and stores them in
 * InfluxDB v3 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function postUserEventQueueMetricsToInfluxdbV3() {
    return postQueueMetricsToInfluxdbV3('user_events', 'USER EVENT QUEUE METRICS INFLUXDB V3');
}

/**
 * Store log event queue metrics to InfluxDB v3.
 *
 * @description
 * Retrieves metrics from the log event queue manager and stores them in
 * InfluxDB v3 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function postLogEventQueueMetricsToInfluxdbV3() {
    return postQueueMetricsToInfluxdbV3('log_events', 'LOG EVENT QUEUE METRICS INFLUXDB V3');
}

/**
 * Store audit event queue metrics to InfluxDB v3.
 *
 * @description
 * Retrieves metrics from the audit events queue manager and stores them in
 * InfluxDB v3 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function postAuditEventQueueMetricsToInfluxdbV3() {
    return postQueueMetricsToInfluxdbV3('audit_events', 'AUDIT EVENT QUEUE METRICS INFLUXDB V3');
}

import { Point } from '@influxdata/influxdb-client';
import globals from '../../../globals.js';
import { storeCounts } from '../shared/keep-until-stored.js';
import { prepareQueueMetricData } from '../shared/queue-metrics-builder.js';
import { applyInfluxTags } from './utils.js';

/**
 * Build an InfluxDB v2 Point from queue metrics.
 *
 * @param {object} values - The queue type, and the fields. See {@link prepareQueueMetricData}.
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags from the config file
 * @returns {object} A v2 `Point` populated with tags, integer fields, and float fields.
 */
function buildPointV2(values, measurementName, staticTags) {
    const { queueType, fields } = values;
    const point = new Point(measurementName)
        .tag('queue_type', queueType)
        .tag('host', globals.hostInfo.hostname);

    for (const { name, type, value } of fields) {
        if (type === 'float') {
            point.floatField(name, value);
        } else {
            point.intField(name, value);
        }
    }

    return applyInfluxTags(point, staticTags);
}

/**
 * Shared implementation for storing queue metrics to InfluxDB v2.
 *
 * Metrics that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @param {string} queueType - Queue type key (see `QUEUE_TYPE_CONFIGS`).
 * @param {string} logPrefix - Log message prefix for this queue type.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended,
 *     also when it failed (or when the operation has been skipped).
 */
async function storeQueueMetricsV2(queueType, logPrefix) {
    const data = prepareQueueMetricData(queueType, logPrefix);
    if (!data) return;

    await storeCounts(data.queueManager, data.take, {
        ...data.kind,
        version: 'v2',
        errorCategory: globals.hostInfo.hostname,
        makePoint: buildPointV2,
    });
}

/**
 * Store user event queue metrics to InfluxDB v2.
 *
 * @description
 * Retrieves metrics from the user event queue manager and stores them in
 * InfluxDB v2 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeUserEventQueueMetricsV2() {
    return storeQueueMetricsV2('user_events', 'USER EVENT QUEUE METRICS V2');
}

/**
 * Store log event queue metrics to InfluxDB v2.
 *
 * @description
 * Retrieves metrics from the log event queue manager and stores them in
 * InfluxDB v2 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeLogEventQueueMetricsV2() {
    return storeQueueMetricsV2('log_events', 'LOG EVENT QUEUE METRICS V2');
}

/**
 * Store audit event queue metrics to InfluxDB v2.
 *
 * @description
 * Retrieves metrics from the audit events queue manager and stores them in
 * InfluxDB v2 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeAuditEventQueueMetricsV2() {
    return storeQueueMetricsV2('audit_events', 'AUDIT EVENT QUEUE METRICS V2');
}

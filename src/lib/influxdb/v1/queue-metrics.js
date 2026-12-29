import globals from '../../../globals.js';
import { storeCounts } from '../shared/keep-until-stored.js';
import { prepareQueueMetricData } from '../shared/queue-metrics-builder.js';

/**
 * Build an InfluxDB v1 point object from queue metrics.
 *
 * @param {object} values - The queue type, and the fields. See {@link prepareQueueMetricData}.
 * @param {string} measurementName - The measurement to write to
 * @param {Array<{name: string, value: string}>} staticTags - Tags from the config file
 * @returns {object} Point shaped for the InfluxDB v1 client.
 */
function buildPointV1(values, measurementName, staticTags) {
    const { queueType, fields } = values;
    const tags = { queue_type: queueType, host: globals.hostInfo.hostname };
    for (const { name, value } of staticTags) tags[name] = value;

    return {
        measurement: measurementName,
        tags,
        fields: Object.fromEntries(fields.map(({ name, value }) => [name, value])),
    };
}

/**
 * Shared implementation for storing queue metrics to InfluxDB v1.
 *
 * Metrics that cannot be stored are kept, and stored by a later call. See keep-until-stored.js.
 *
 * @param {string} queueType - Queue type key (see `QUEUE_TYPE_CONFIGS`).
 * @param {string} logPrefix - Log message prefix for this queue type.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended,
 *     also when it failed (or when the operation has been skipped).
 */
async function storeQueueMetricsV1(queueType, logPrefix) {
    const data = prepareQueueMetricData(queueType, logPrefix);
    if (!data) return;

    await storeCounts(data.queueManager, data.take, {
        ...data.kind,
        version: 'v1',
        makePoint: buildPointV1,
    });
}

/**
 * Store user event queue metrics to InfluxDB v1.
 *
 * @description
 * Retrieves metrics from the user event queue manager and stores them in
 * InfluxDB v1 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeUserEventQueueMetricsV1() {
    return storeQueueMetricsV1('user_events', 'USER EVENT QUEUE METRICS V1');
}

/**
 * Store log event queue metrics to InfluxDB v1.
 *
 * @description
 * Retrieves metrics from the log event queue manager and stores them in
 * InfluxDB v1 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeLogEventQueueMetricsV1() {
    return storeQueueMetricsV1('log_events', 'LOG EVENT QUEUE METRICS V1');
}

/**
 * Store audit event queue metrics to InfluxDB v1.
 *
 * @description
 * Retrieves metrics from the audit events queue manager and stores them in
 * InfluxDB v1 for monitoring queue health, backpressure, dropped messages,
 * and processing performance.
 *
 * @returns {Promise<void>} Promise that resolves when the write has ended, also when it failed
 */
export async function storeAuditEventQueueMetricsV1() {
    return storeQueueMetricsV1('audit_events', 'AUDIT EVENT QUEUE METRICS V1');
}

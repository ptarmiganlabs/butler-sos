/**
 * Counts the audit events that were lost because a destination could not store them, for the audit
 * queue metrics that Butler SOS writes to InfluxDB.
 *
 * There is a count for each destination and reason. An event that one destination drops may be
 * stored by another, and an InfluxDB that is down calls for something else than one event with the
 * wrong date.
 *
 * Events that are lost because Butler SOS stops are not counted, as the metrics stop with it. They
 * are in the log.
 */

/**
 * The counts, as fields of a queue metrics point. `source` is the name to count under. See
 * `QUEUE_METRIC_FIELDS` for the format.
 */
export const DROPPED_EVENT_FIELDS = [
    { name: 'events_dropped_influxdb_buffer_full', source: 'influxdbBufferFull', type: 'int' },
    { name: 'events_dropped_influxdb_refused', source: 'influxdbRefused', type: 'int' },
    {
        name: 'events_dropped_influxdb_config_changed',
        source: 'influxdbConfigChanged',
        type: 'int',
    },
    { name: 'events_dropped_parquet_buffer_full', source: 'parquetBufferFull', type: 'int' },
    { name: 'events_dropped_qvd_buffer_full', source: 'qvdBufferFull', type: 'int' },
    { name: 'events_dropped_json_write_failed', source: 'jsonWriteFailed', type: 'int' },
];

/** @type {Map<string, number>} The events dropped and not yet taken for a metrics point. */
const counts = new Map();

/**
 * Counts events that a destination has dropped.
 *
 * @param {string} source What to count them under: a `source` in DROPPED_EVENT_FIELDS.
 * @param {number} count How many events.
 * @returns {void}
 */
export function countDroppedEvents(source, count) {
    counts.set(source, (counts.get(source) ?? 0) + count);
}

/**
 * Takes out the counts, to write them. They start again from zero, so that events dropped while
 * the write is under way are in the next one.
 *
 * @returns {Record<string, number>} The count for each `source` in DROPPED_EVENT_FIELDS.
 */
export function takeDroppedEvents() {
    const taken = Object.fromEntries(
        DROPPED_EVENT_FIELDS.map(({ source }) => [source, counts.get(source) ?? 0])
    );
    counts.clear();
    return taken;
}

/**
 * Puts back counts that takeDroppedEvents() gave but that were not written.
 *
 * @param {Record<string, number>} taken The counts.
 * @returns {void}
 */
export function putBackDroppedEvents(taken) {
    for (const [source, count] of Object.entries(taken)) countDroppedEvents(source, count);
}

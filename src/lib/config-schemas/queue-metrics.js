import { intervalSetting } from './timer-settings.js';

/**
 * The schema for the `queueMetrics` section of a message queue: whether, how often and under
 * which measurement name the queue's metrics are written to InfluxDB, and the tags they get.
 *
 * User events, log events and audit events each have such a queue, with the same settings.
 *
 * @param {string} defaultMeasurementName - The measurement name when the config gives none
 *
 * @returns {object} The schema
 */
export function queueMetricsSetting(defaultMeasurementName) {
    return {
        type: 'object',
        properties: {
            influxdb: {
                type: 'object',
                properties: {
                    enable: { type: 'boolean', default: false },
                    writeFrequency: intervalSetting({ default: 20000 }),
                    measurementName: { type: 'string', default: defaultMeasurementName },
                    tags: {
                        type: ['array', 'null'],
                        items: {
                            type: 'object',
                            properties: {
                                name: { type: 'string' },
                                value: { type: 'string' },
                            },
                            required: ['name', 'value'],
                            additionalProperties: false,
                        },
                    },
                },
                required: ['enable', 'writeFrequency', 'measurementName', 'tags'],
                additionalProperties: false,
            },
        },
        required: ['influxdb'],
        additionalProperties: false,
    };
}

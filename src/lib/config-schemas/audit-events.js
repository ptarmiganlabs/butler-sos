import { MAX_TIMER_DELAY_MS } from './timer-settings.js';
import { queueMetricsSetting } from './queue-metrics.js';
/**
 * Schema definition for Butler SOS audit events API.
 *
 * This schema defines configuration for the HTTP endpoint that receives audit events
 * from the Qlik Sense audit extension.
 *
 * Each destination (influxdb, parquet, qvd, json) has two sub-sections:
 *   metadata   – audit event metadata (row-per-event).
 *   objectdata – (optional) dedicated storage for objectData payloads.
 *
 * The objectdata sub-sections are optional; if absent, no objectdata-specific
 * storage is performed. objectData is always included in the metadata rows.
 */

/**
 * Reusable schema fragment for an objectdata sub-section.
 *
 * @param {object} [overrides] Additional properties merged into the schema.
 * @param {{ includeBuffering?: boolean }} [options] Schema options.
 * @returns {object} JSON Schema object.
 */
function objectdataSubSchema(overrides = {}, options = {}) {
    const { includeBuffering = true } = options;

    return {
        type: 'object',
        properties: {
            enable: { type: 'boolean', default: false },
            exportDirectory: { type: 'string' },
            ...(includeBuffering
                ? {
                      maxBatchSize: {
                          type: 'integer',
                          default: 1000,
                          minimum: 1,
                          maximum: 10000,
                      },
                      writeFrequency: {
                          type: 'number',
                          default: 20000,
                          minimum: 0,
                          maximum: MAX_TIMER_DELAY_MS,
                      },
                  }
                : {}),
            staticTags: {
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
                default: null,
            },
            ...overrides,
        },
        required: ['enable'],
        additionalProperties: false,
    };
}

/**
 * How much memory the events that wait to be written to a destination may take, in MB. The minimum
 * has room for the largest event: one request to the audit API is at most 1 MB, which can take
 * almost 9 MB in the form a destination writes. The maximum leaves room for the events that are
 * being written and for the writing itself, as Node.js gives Butler SOS about 4 GB at most.
 */
const maxBufferSizeMB = {
    type: 'integer',
    default: 100,
    minimum: 10,
    maximum: 1000,
};

/**
 * The QVD library fails when it is given more than about 125,000 rows at once. An event counts for
 * at least 1 KB, so 100 MB never holds that many. With more, a long time without writes could fill
 * the buffer with more events than can ever be written.
 */
const maxBufferSizeMBQvd = { ...maxBufferSizeMB, maximum: 100 };

export const auditEventsSchema = {
    auditEvents: {
        type: 'object',
        properties: {
            enable: { type: 'boolean' },
            host: { type: 'string' },
            port: { type: 'number' },
            apiToken: { type: 'string' },
            destination: {
                type: 'object',
                properties: {
                    enable: { type: 'boolean', default: false },
                    type: {
                        type: 'string',
                        default: 'influxdb',
                    },

                    // --- InfluxDB destination ---
                    influxdb: {
                        type: 'object',
                        properties: {
                            metadata: {
                                type: 'object',
                                properties: {
                                    host: {
                                        type: 'string',
                                        format: 'hostname',
                                    },
                                    port: { type: 'number' },
                                    version: {
                                        type: 'number',
                                        enum: [1, 2, 3],
                                    },
                                    maxBatchSize: {
                                        type: 'integer',
                                        default: 1000,
                                        minimum: 1,
                                        maximum: 10000,
                                    },
                                    writeFrequency: {
                                        type: 'number',
                                        default: 20000,
                                        minimum: 0,
                                        maximum: MAX_TIMER_DELAY_MS,
                                    },
                                    maxBufferSizeMB,
                                    measurementName: {
                                        type: 'string',
                                        default: 'audit_event',
                                    },
                                    auditEventSchemaVersion: {
                                        type: 'string',
                                        default: '1',
                                    },
                                    staticTags: {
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
                                        default: null,
                                    },
                                    v3Config: {
                                        type: 'object',
                                        properties: {
                                            database: { type: 'string' },
                                            description: { type: 'string' },
                                            token: { type: 'string' },
                                            retentionDuration: { type: 'string' },
                                            writeTimeout: {
                                                type: 'number',
                                                default: 10000,
                                                minimum: 1000,
                                            },
                                        },
                                        required: ['database', 'token', 'retentionDuration'],
                                        additionalProperties: false,
                                    },
                                    v2Config: {
                                        type: 'object',
                                        properties: {
                                            org: { type: 'string' },
                                            bucket: { type: 'string' },
                                            description: { type: 'string' },
                                            token: { type: 'string' },
                                            retentionDuration: { type: 'string' },
                                        },
                                        required: ['org', 'bucket', 'token', 'retentionDuration'],
                                        additionalProperties: false,
                                    },
                                    v1Config: {
                                        type: 'object',
                                        properties: {
                                            auth: {
                                                type: 'object',
                                                properties: {
                                                    enable: { type: 'boolean' },
                                                    username: { type: 'string' },
                                                    password: {
                                                        type: 'string',
                                                        format: 'password',
                                                    },
                                                },
                                                required: ['enable', 'username', 'password'],
                                                additionalProperties: false,
                                            },
                                            dbName: { type: 'string' },
                                            retentionPolicy: {
                                                type: 'object',
                                                properties: {
                                                    name: { type: 'string' },
                                                    duration: { type: 'string' },
                                                },
                                                required: ['name', 'duration'],
                                                additionalProperties: false,
                                            },
                                        },
                                        required: ['auth', 'dbName', 'retentionPolicy'],
                                        additionalProperties: false,
                                    },
                                },
                                required: [
                                    'host',
                                    'port',
                                    'version',
                                    'maxBatchSize',
                                    'writeFrequency',
                                    'measurementName',
                                    'auditEventSchemaVersion',
                                    'staticTags',
                                ],
                                additionalProperties: false,
                                allOf: [
                                    {
                                        if: {
                                            properties: { version: { const: 1 } },
                                        },
                                        then: {
                                            properties: { v1Config: { type: 'object' } },
                                            required: ['v1Config'],
                                        },
                                    },
                                    {
                                        if: {
                                            properties: { version: { const: 2 } },
                                        },
                                        then: {
                                            properties: { v2Config: { type: 'object' } },
                                            required: ['v2Config'],
                                        },
                                    },
                                    {
                                        if: {
                                            properties: { version: { const: 3 } },
                                        },
                                        then: {
                                            properties: { v3Config: { type: 'object' } },
                                            required: ['v3Config'],
                                        },
                                    },
                                ],
                            },
                            objectdata: objectdataSubSchema(),
                        },
                        required: ['metadata'],
                        additionalProperties: false,
                    },

                    // --- Parquet destination ---
                    parquet: {
                        type: 'object',
                        properties: {
                            metadata: {
                                type: 'object',
                                properties: {
                                    exportDirectory: { type: 'string' },
                                    maxBatchSize: {
                                        type: 'integer',
                                        default: 1000,
                                        minimum: 1,
                                        maximum: 10000,
                                    },
                                    writeFrequency: {
                                        type: 'number',
                                        default: 20000,
                                        minimum: 0,
                                        maximum: MAX_TIMER_DELAY_MS,
                                    },
                                    maxBufferSizeMB,
                                    staticTags: {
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
                                        default: null,
                                    },
                                },
                                required: ['exportDirectory', 'maxBatchSize', 'writeFrequency'],
                                additionalProperties: false,
                            },
                            objectdata: objectdataSubSchema(),
                        },
                        required: ['metadata'],
                        additionalProperties: false,
                    },

                    // --- QVD destination ---
                    qvd: {
                        type: 'object',
                        properties: {
                            metadata: {
                                type: 'object',
                                properties: {
                                    exportDirectory: { type: 'string' },
                                    maxBatchSize: {
                                        type: 'integer',
                                        default: 1000,
                                        minimum: 1,
                                        maximum: 10000,
                                    },
                                    writeFrequency: {
                                        type: 'number',
                                        default: 20000,
                                        minimum: 0,
                                        maximum: MAX_TIMER_DELAY_MS,
                                    },
                                    maxBufferSizeMB: maxBufferSizeMBQvd,
                                    staticTags: {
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
                                        default: null,
                                    },
                                },
                                required: ['exportDirectory', 'maxBatchSize', 'writeFrequency'],
                                additionalProperties: false,
                            },
                            objectdata: objectdataSubSchema(),
                        },
                        required: ['metadata'],
                        additionalProperties: false,
                    },

                    // --- JSON destination (objectdata only) ---
                    json: {
                        type: 'object',
                        properties: {
                            objectdata: objectdataSubSchema({}, { includeBuffering: false }),
                        },
                        required: ['objectdata'],
                        additionalProperties: false,
                    },

                    // --- Screenshots destination ---
                    screenshots: {
                        type: 'object',
                        properties: {
                            enable: { type: 'boolean', default: false },
                            downloadTimeoutMs: { type: 'number', default: 15000 },
                            addInImageMetadata: {
                                type: 'object',
                                properties: {
                                    enable: { type: 'boolean', default: false },
                                    fields: {
                                        type: 'object',
                                        properties: {
                                            date: { type: 'boolean', default: false },
                                            eventId: { type: 'boolean', default: false },
                                            correlationId: { type: 'boolean', default: false },
                                            selectionTxnId: { type: 'boolean', default: false },
                                            user: { type: 'boolean', default: false },
                                            appId: { type: 'boolean', default: false },
                                            appName: { type: 'boolean', default: false },
                                            sheetName: { type: 'boolean', default: false },
                                            viewingDuration: { type: 'boolean', default: false },
                                        },
                                        additionalProperties: false,
                                    },
                                },
                                additionalProperties: false,
                            },
                            auth: {
                                type: 'object',
                                properties: {
                                    mode: {
                                        type: 'string',
                                        enum: ['none', 'qpsTicket', 'userTicket'],
                                        default: 'none',
                                    },
                                    qps: {
                                        type: 'object',
                                        properties: {
                                            host: { type: 'string', minLength: 1 },
                                            port: { type: 'number', default: 4243 },
                                            userDirectory: { type: 'string', minLength: 1 },
                                            userId: { type: 'string', minLength: 1 },
                                            virtualProxy: { type: 'string' },
                                            ticketTimeoutMs: { type: 'number', default: 5000 },
                                        },
                                        required: ['host', 'port', 'ticketTimeoutMs'],
                                        additionalProperties: false,
                                    },
                                    // Optional limits for mode `userTicket`. An empty list is
                                    // an error, as it could mean "nobody" or "no limit".
                                    userTicket: {
                                        type: 'object',
                                        properties: {
                                            allowedUserDirectories: {
                                                type: 'array',
                                                items: { type: 'string', pattern: String.raw`\S` },
                                                minItems: 1,
                                            },
                                        },
                                        required: ['allowedUserDirectories'],
                                        additionalProperties: false,
                                    },
                                    sessionCache: {
                                        type: 'object',
                                        properties: {
                                            enable: { type: 'boolean', default: false },
                                            ttlSeconds: {
                                                type: 'number',
                                                default: 120,
                                                minimum: 1,
                                                // Above this the expiry timer cannot be
                                                // scheduled and sessions never expire.
                                                maximum: 2147483,
                                            },
                                            maxEntries: {
                                                type: 'integer',
                                                default: 100,
                                                minimum: 1,
                                            },
                                        },
                                        required: ['enable', 'ttlSeconds', 'maxEntries'],
                                        additionalProperties: false,
                                    },
                                },
                                required: ['mode'],
                                additionalProperties: false,
                                allOf: [
                                    {
                                        if: {
                                            type: 'object',
                                            properties: {
                                                mode: { const: 'qpsTicket' },
                                            },
                                            required: ['mode'],
                                        },
                                        then: {
                                            type: 'object',
                                            properties: {
                                                qps: {
                                                    type: 'object',
                                                    properties: {
                                                        userDirectory: {
                                                            type: 'string',
                                                            minLength: 1,
                                                        },
                                                        userId: { type: 'string', minLength: 1 },
                                                    },
                                                    required: ['userDirectory', 'userId'],
                                                },
                                            },
                                            required: ['qps'],
                                        },
                                    },
                                    {
                                        if: {
                                            type: 'object',
                                            properties: {
                                                mode: { const: 'userTicket' },
                                            },
                                            required: ['mode'],
                                        },
                                        then: {
                                            type: 'object',
                                            properties: {
                                                qps: { type: 'object' },
                                            },
                                            required: ['qps'],
                                        },
                                    },
                                ],
                            },
                            storageTargets: {
                                type: ['array', 'null'],
                                items: {
                                    type: 'object',
                                    properties: {
                                        enable: { type: 'boolean', default: false },
                                        type: {
                                            type: 'string',
                                            enum: ['flat'],
                                            default: 'flat',
                                        },
                                        directory: { type: 'string' },
                                    },
                                    required: ['enable', 'type', 'directory'],
                                    additionalProperties: false,
                                },
                            },
                            allowedImageDownloadHosts: {
                                type: ['array', 'null'],
                                items: { type: 'string', minLength: 1 },
                                default: null,
                            },
                        },
                        required: ['enable', 'downloadTimeoutMs', 'storageTargets'],
                        additionalProperties: false,
                    },
                },
                required: ['enable', 'type'],
                additionalProperties: false,
                allOf: [
                    {
                        if: {
                            type: 'object',
                            properties: {
                                enable: { const: true },
                                influxdb: {
                                    type: 'object',
                                    properties: {
                                        metadata: {
                                            type: 'object',
                                            properties: {
                                                version: { const: 2 },
                                            },
                                            required: ['version'],
                                        },
                                    },
                                    required: ['metadata'],
                                },
                            },
                            required: ['enable', 'influxdb'],
                        },
                        then: {
                            type: 'object',
                            properties: {
                                influxdb: {
                                    type: 'object',
                                    properties: {
                                        metadata: {
                                            type: 'object',
                                            properties: {
                                                v2Config: {
                                                    type: 'object',
                                                    properties: {
                                                        description: {
                                                            type: 'string',
                                                            minLength: 1,
                                                        },
                                                    },
                                                    required: ['description'],
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    {
                        if: {
                            type: 'object',
                            properties: {
                                enable: { const: true },
                                influxdb: {
                                    type: 'object',
                                    properties: {
                                        metadata: {
                                            type: 'object',
                                            properties: {
                                                version: { const: 3 },
                                            },
                                            required: ['version'],
                                        },
                                    },
                                    required: ['metadata'],
                                },
                            },
                            required: ['enable', 'influxdb'],
                        },
                        then: {
                            type: 'object',
                            properties: {
                                influxdb: {
                                    type: 'object',
                                    properties: {
                                        metadata: {
                                            type: 'object',
                                            properties: {
                                                v3Config: {
                                                    type: 'object',
                                                    properties: {
                                                        description: {
                                                            type: 'string',
                                                            minLength: 1,
                                                        },
                                                    },
                                                    required: ['description'],
                                                },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                ],
            },
            tls: {
                type: 'object',
                properties: {
                    enable: { type: 'boolean', default: false },
                    cert: { type: 'string', minLength: 1 },
                    key: { type: 'string', minLength: 1 },
                    ca: { type: 'string' },
                    passphrase: { type: 'string' },
                },
                required: ['enable'],
                additionalProperties: false,
                allOf: [
                    {
                        if: {
                            type: 'object',
                            properties: {
                                enable: { const: true },
                            },
                            required: ['enable'],
                        },
                        then: {
                            type: 'object',
                            properties: {
                                cert: { type: 'string', minLength: 1 },
                                key: { type: 'string', minLength: 1 },
                            },
                            required: ['cert', 'key'],
                        },
                    },
                ],
            },
            queue: {
                type: 'object',
                properties: {
                    messageQueue: {
                        type: 'object',
                        properties: {
                            maxConcurrent: { type: 'number', default: 10 },
                            maxSize: { type: 'number', default: 200 },
                            backpressureThreshold: { type: 'number', default: 80 },
                        },
                        required: ['maxConcurrent', 'maxSize', 'backpressureThreshold'],
                        additionalProperties: false,
                    },
                    rateLimit: {
                        type: 'object',
                        properties: {
                            enable: { type: 'boolean', default: false },
                            maxMessagesPerMinute: { type: 'number', default: 600 },
                        },
                        required: ['enable', 'maxMessagesPerMinute'],
                        additionalProperties: false,
                    },
                    queueMetrics: queueMetricsSetting('audit_events_queue'),
                },
                required: ['messageQueue', 'rateLimit', 'queueMetrics'],
                additionalProperties: false,
            },
            cors: {
                type: 'object',
                properties: {
                    allowedOrigins: {
                        type: 'array',
                        items: { type: 'string' },
                    },
                },
                required: ['allowedOrigins'],
                additionalProperties: false,
            },
            rateLimit: {
                type: 'object',
                properties: {
                    enable: { type: 'boolean', default: true },
                    maxPerMinute: {
                        type: 'integer',
                        default: 300,
                        minimum: 1,
                    },
                },
                required: ['enable', 'maxPerMinute'],
                additionalProperties: false,
            },
        },
        required: [
            'enable',
            'host',
            'port',
            'apiToken',
            'destination',
            'tls',
            'queue',
            'cors',
            'rateLimit',
        ],
        additionalProperties: false,
    },
};

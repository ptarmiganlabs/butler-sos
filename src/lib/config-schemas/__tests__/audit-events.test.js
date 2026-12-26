import { jest, describe, test, expect } from '@jest/globals';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import addKeywords from 'ajv-keywords';

import { auditEventsSchema } from '../audit-events.js';

/**
 * Create an Ajv validator for the auditEvents root config section.
 *
 * @returns {(data: unknown) => boolean} Compiled validator function.
 */
function createAuditEventsValidator() {
    const ajv = new Ajv({ allErrors: true });
    addFormats(ajv);
    addKeywords(ajv);

    return ajv.compile({
        type: 'object',
        properties: { auditEvents: auditEventsSchema.auditEvents },
        required: ['auditEvents'],
        additionalProperties: false,
    });
}

/**
 * Create a minimal valid config object with a specific screenshots auth mode.
 *
 * @param {Record<string, unknown>} auth - Screenshot auth config object.
 *
 * @returns {{auditEvents: Record<string, unknown>}} Config object for schema validation tests.
 */
function createConfigWithScreenshotAuth(auth) {
    return {
        auditEvents: {
            enable: true,
            host: '0.0.0.0',
            port: 8181,
            apiToken: 'test-token',
            destination: {
                enable: false,
                type: 'influxdb',
                screenshots: {
                    enable: true,
                    downloadTimeoutMs: 15000,
                    auth,
                    storageTargets: null,
                },
            },
            tls: { enable: false },
            queue: {
                messageQueue: {
                    maxConcurrent: 10,
                    maxSize: 200,
                    backpressureThreshold: 80,
                },
                rateLimit: {
                    enable: false,
                    maxMessagesPerMinute: 600,
                },
                queueMetrics: {
                    influxdb: {
                        enable: false,
                        writeFrequency: 20000,
                        measurementName: 'audit_events_queue',
                        tags: [],
                    },
                },
            },
            cors: { allowedOrigins: ['https://qliksense.company.com'] },
            rateLimit: { enable: true, maxPerMinute: 300 },
        },
    };
}

describe('auditEvents schema', () => {
    describe.each(['influxdb', 'parquet', 'qvd'])('maxBufferSizeMB of %s', (type) => {
        const required = { maxBatchSize: 1000, writeFrequency: 20000 };
        const metadata = {
            influxdb: {
                ...required,
                host: 'localhost',
                port: 8086,
                version: 3,
                measurementName: 'audit_event',
                auditEventSchemaVersion: '1',
                staticTags: null,
                v3Config: { database: 'audit', token: 'test', retentionDuration: '0s' },
            },
            parquet: { ...required, exportDirectory: 'audit-events/parquet' },
            qvd: { ...required, exportDirectory: 'audit-events/qvd' },
        }[type];

        const validates = (settings) => {
            const config = createConfigWithScreenshotAuth({ mode: 'none' });
            config.auditEvents.destination.type = type;
            config.auditEvents.destination[type] = { metadata: { ...metadata, ...settings } };
            return createAuditEventsValidator()(config);
        };

        test('can be left out, as in config files from before it existed', () => {
            expect(validates({})).toBe(true);
        });

        test.each([10, 50, 100])('can be %p', (maxBufferSizeMB) => {
            expect(validates({ maxBufferSizeMB })).toBe(true);
        });

        test.each([0, 9, 1001, 50.5, '100', null])('cannot be %p', (maxBufferSizeMB) => {
            expect(validates({ maxBufferSizeMB })).toBe(false);
        });

        // More would let more events wait than a QVD file can hold
        test(`${type === 'qvd' ? 'cannot' : 'can'} be more than 100`, () => {
            expect(validates({ maxBufferSizeMB: 101 })).toBe(type !== 'qvd');
            expect(validates({ maxBufferSizeMB: 1000 })).toBe(type !== 'qvd');
        });
    });

    test('should accept valid auditEvents configuration', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const validConfig = {
            auditEvents: {
                enable: false,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: false,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 2,
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v3Config: {
                                database: 'butler_audit',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                description: 'Audit events bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v1Config: {
                                auth: {
                                    enable: false,
                                    username: '',
                                    password: '',
                                },
                                dbName: 'butler_audit',
                                retentionPolicy: {
                                    name: 'autogen',
                                    duration: '0s',
                                },
                            },
                        },
                    },
                    screenshots: {
                        enable: false,
                        downloadTimeoutMs: 15000,
                        auth: {
                            mode: 'none',
                        },
                        storageTargets: null,
                    },
                },
                tls: {
                    enable: false,
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
                rateLimit: {
                    enable: true,
                    maxPerMinute: 300,
                },
            },
        };

        const ok = validate(validConfig);
        if (!ok) {
            // Helpful during failures

            console.error(validate.errors);
        }
        expect(ok).toBe(true);
    });

    test('should accept qpsTicket screenshot auth configuration', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const validConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 2,
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v3Config: {
                                database: 'butler_audit',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                description: 'Audit events bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v1Config: {
                                auth: {
                                    enable: false,
                                    username: '',
                                    password: '',
                                },
                                dbName: 'butler_audit',
                                retentionPolicy: {
                                    name: 'autogen',
                                    duration: '0s',
                                },
                            },
                        },
                    },
                    screenshots: {
                        enable: true,
                        downloadTimeoutMs: 15000,
                        auth: {
                            mode: 'qpsTicket',
                            qps: {
                                host: 'qlik.example.com',
                                port: 4243,
                                userDirectory: 'LAB',
                                userId: 'butler-sos',
                                ticketTimeoutMs: 5000,
                            },
                        },
                        storageTargets: null,
                    },
                },
                tls: {
                    enable: false,
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
                rateLimit: {
                    enable: true,
                    maxPerMinute: 300,
                },
            },
        };

        const ok = validate(validConfig);
        if (!ok) {
            console.error(validate.errors);
        }
        expect(ok).toBe(true);
    });

    test('should accept userTicket screenshot auth configuration', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const validConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 2,
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                description: 'Audit events bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                        },
                    },
                    screenshots: {
                        enable: true,
                        downloadTimeoutMs: 15000,
                        auth: {
                            mode: 'userTicket',
                            qps: {
                                host: 'qlik.example.com',
                                port: 4243,
                                ticketTimeoutMs: 5000,
                            },
                        },
                        storageTargets: null,
                    },
                },
                tls: { enable: false },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                cors: { allowedOrigins: ['https://qliksense.company.com'] },
                rateLimit: { enable: true, maxPerMinute: 300 },
            },
        };

        const ok = validate(validConfig);
        if (!ok) {
            console.error(validate.errors);
        }
        expect(ok).toBe(true);
    });

    test.each([
        ['defaultVirtualProxy', { defaultVirtualProxy: 'analytics' }],
        [
            'userDirectoryMappings',
            {
                userDirectoryMappings: [
                    {
                        userDirectory: 'LAB',
                        virtualProxy: 'analytics',
                    },
                ],
            },
        ],
    ])('should reject obsolete userTicket QPS virtual proxy fallback: %s', (_name, qpsFallback) => {
        const validate = createAuditEventsValidator();

        const invalidConfig = createConfigWithScreenshotAuth({
            mode: 'userTicket',
            qps: {
                host: 'qlik.example.com',
                port: 4243,
                ticketTimeoutMs: 5000,
                ...qpsFallback,
            },
        });

        expect(validate(invalidConfig)).toBe(false);
    });

    /**
     * Create a config object whose screenshots use `userTicket` with the given settings.
     *
     * @param {unknown} userTicket - Value of the `auth.userTicket` section.
     *
     * @returns {{auditEvents: Record<string, unknown>}} Config object for schema validation tests.
     */
    function createConfigWithUserTicketSettings(userTicket) {
        return createConfigWithScreenshotAuth({
            mode: 'userTicket',
            qps: { host: 'qlik.example.com', port: 4243, ticketTimeoutMs: 5000 },
            userTicket,
        });
    }

    test('should accept a list of allowed user directories for userTicket', () => {
        const validate = createAuditEventsValidator();

        const ok = validate(
            createConfigWithUserTicketSettings({ allowedUserDirectories: ['LAB', 'PARTNERS'] })
        );

        expect(validate.errors).toBeNull();
        expect(ok).toBe(true);
    });

    // An empty list could be read as "nobody" or as "no limit", so it has to be a config error.
    test.each([
        ['no value', { allowedUserDirectories: null }],
        ['an empty list', { allowedUserDirectories: [] }],
        ['an empty name', { allowedUserDirectories: [''] }],
        ['a name of only spaces', { allowedUserDirectories: ['  '] }],
        ['a text instead of a list', { allowedUserDirectories: 'LAB' }],
        ['an unknown setting', { allowedUserDirectories: ['LAB'], allowedUsers: ['goran'] }],
        ['an empty section', {}],
    ])('should reject userTicket settings with %s', (_name, userTicket) => {
        const validate = createAuditEventsValidator();

        expect(validate(createConfigWithUserTicketSettings(userTicket))).toBe(false);
    });

    test('should accept screenshot auth session cache configuration', () => {
        const validate = createAuditEventsValidator();

        const validConfig = createConfigWithScreenshotAuth({
            mode: 'qpsTicket',
            qps: {
                host: 'qlik.example.com',
                port: 4243,
                userDirectory: 'LAB',
                userId: 'butler-sos',
                ticketTimeoutMs: 5000,
            },
            sessionCache: {
                enable: true,
                ttlSeconds: 120,
                maxEntries: 100,
            },
        });

        const ok = validate(validConfig);
        if (!ok) {
            console.error(validate.errors);
        }
        expect(ok).toBe(true);
    });

    test.each([
        ['ttlSeconds below one', { enable: true, ttlSeconds: 0, maxEntries: 100 }],
        [
            'ttlSeconds above the largest schedulable timer delay',
            { enable: true, ttlSeconds: 2147484, maxEntries: 100 },
        ],
        ['maxEntries below one', { enable: true, ttlSeconds: 120, maxEntries: 0 }],
        ['maxEntries not integer', { enable: true, ttlSeconds: 120, maxEntries: 1.5 }],
        [
            'unknown setting',
            { enable: true, ttlSeconds: 120, maxEntries: 100, staleSessions: true },
        ],
    ])('should reject invalid session cache configuration: %s', (_name, sessionCache) => {
        const validate = createAuditEventsValidator();

        const invalidConfig = createConfigWithScreenshotAuth({
            mode: 'userTicket',
            qps: {
                host: 'qlik.example.com',
                port: 4243,
                ticketTimeoutMs: 5000,
            },
            sessionCache,
        });

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should reject audit v3 queryTimeout (not supported)', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 3,
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v3Config: {
                                database: 'butler_audit',
                                description: 'Audit events database',
                                token: 'test-token',
                                retentionDuration: '0s',
                                queryTimeout: 60000,
                            },
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                description: 'Audit events bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v1Config: {
                                auth: {
                                    enable: false,
                                    username: '',
                                    password: '',
                                },
                                dbName: 'butler_audit',
                                retentionPolicy: {
                                    name: 'autogen',
                                    duration: '0s',
                                },
                            },
                        },
                    },
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                screenshots: {
                    enable: false,
                    downloadTimeoutMs: 15000,
                    auth: {
                        mode: 'none',
                    },
                    storageTargets: null,
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
            },
        };

        const ok = validate(invalidConfig);
        expect(ok).toBe(false);
    });

    test('should reject qpsTicket auth when qps block is missing', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                screenshots: {
                    enable: true,
                    downloadTimeoutMs: 15000,
                    auth: {
                        mode: 'qpsTicket',
                    },
                    storageTargets: null,
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
            },
        };

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should require v3Config when destination influxdb version=3', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 3,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v1Config: {
                                auth: {
                                    enable: false,
                                    username: '',
                                    password: '',
                                },
                                dbName: 'butler_audit',
                                retentionPolicy: {
                                    name: 'autogen',
                                    duration: '0s',
                                },
                            },
                        },
                    },
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                screenshots: {
                    enable: false,
                    downloadTimeoutMs: 15000,
                    auth: {
                        mode: 'none',
                    },
                    storageTargets: null,
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
            },
        };

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should reject missing required properties', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
            },
        };

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should require audit v3Config.description when destination enabled and version=3', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 3,
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v3Config: {
                                database: 'butler_audit',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                description: 'Audit events bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v1Config: {
                                auth: {
                                    enable: false,
                                    username: '',
                                    password: '',
                                },
                                dbName: 'butler_audit',
                                retentionPolicy: {
                                    name: 'autogen',
                                    duration: '0s',
                                },
                            },
                        },
                    },
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                screenshots: {
                    enable: false,
                    downloadTimeoutMs: 15000,
                    auth: {
                        mode: 'none',
                    },
                    storageTargets: null,
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
            },
        };

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should require audit v2Config.description when destination enabled and version=2', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'influxdb',
                    influxdb: {
                        metadata: {
                            host: 'localhost',
                            port: 8086,
                            version: 2,
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            measurementName: 'audit_event',
                            auditEventSchemaVersion: '1',
                            staticTags: [],
                            v3Config: {
                                database: 'butler_audit',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v2Config: {
                                org: 'test-org',
                                bucket: 'test-bucket',
                                token: 'test-token',
                                retentionDuration: '0s',
                            },
                            v1Config: {
                                auth: {
                                    enable: false,
                                    username: '',
                                    password: '',
                                },
                                dbName: 'butler_audit',
                                retentionPolicy: {
                                    name: 'autogen',
                                    duration: '0s',
                                },
                            },
                        },
                    },
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                screenshots: {
                    enable: false,
                    downloadTimeoutMs: 15000,
                    auth: {
                        mode: 'none',
                    },
                    storageTargets: null,
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
            },
        };

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should accept json objectdata destination config', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const validConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'json',
                    json: {
                        objectdata: {
                            enable: true,
                            exportDirectory: './audit-events/json',
                            staticTags: [],
                        },
                    },
                    screenshots: {
                        enable: false,
                        downloadTimeoutMs: 15000,
                        auth: {
                            mode: 'none',
                        },
                        storageTargets: null,
                    },
                },
                tls: {
                    enable: false,
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
                rateLimit: {
                    enable: true,
                    maxPerMinute: 300,
                },
            },
        };

        const ok = validate(validConfig);
        if (!ok) {
            console.error(validate.errors);
        }
        expect(ok).toBe(true);
    });

    test('should reject json objectdata with missing enable', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'json',
                    json: {
                        objectdata: {
                            exportDirectory: './audit-events/json',
                            staticTags: [],
                        },
                    },
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                screenshots: {
                    enable: false,
                    downloadTimeoutMs: 15000,
                    auth: {
                        mode: 'none',
                    },
                    storageTargets: null,
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
            },
        };

        expect(validate(invalidConfig)).toBe(false);
    });

    test('should reject json objectdata buffering settings', () => {
        const ajv = new Ajv({ allErrors: true });
        addFormats(ajv);
        addKeywords(ajv);

        const schema = {
            type: 'object',
            properties: { auditEvents: auditEventsSchema.auditEvents },
            required: ['auditEvents'],
            additionalProperties: false,
        };

        const validate = ajv.compile(schema);

        const invalidConfig = {
            auditEvents: {
                enable: true,
                host: '0.0.0.0',
                port: 8181,
                apiToken: 'test-token',
                destination: {
                    enable: true,
                    type: 'json',
                    json: {
                        objectdata: {
                            enable: true,
                            exportDirectory: './audit-events/json',
                            maxBatchSize: 1000,
                            writeFrequency: 20000,
                            staticTags: [],
                        },
                    },
                    screenshots: {
                        enable: false,
                        downloadTimeoutMs: 15000,
                        auth: {
                            mode: 'none',
                        },
                        storageTargets: null,
                    },
                },
                tls: {
                    enable: false,
                },
                queue: {
                    messageQueue: {
                        maxConcurrent: 10,
                        maxSize: 200,
                        backpressureThreshold: 80,
                    },
                    rateLimit: {
                        enable: false,
                        maxMessagesPerMinute: 600,
                    },
                    queueMetrics: {
                        influxdb: {
                            enable: false,
                            writeFrequency: 20000,
                            measurementName: 'audit_events_queue',
                            tags: [],
                        },
                    },
                },
                cors: {
                    allowedOrigins: ['https://qliksense.company.com'],
                },
                rateLimit: {
                    enable: true,
                    maxPerMinute: 300,
                },
            },
        };

        const ok = validate(invalidConfig);

        expect(ok).toBe(false);
        expect(validate.errors).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    keyword: 'additionalProperties',
                    params: expect.objectContaining({ additionalProperty: 'maxBatchSize' }),
                }),
                expect.objectContaining({
                    keyword: 'additionalProperties',
                    params: expect.objectContaining({ additionalProperty: 'writeFrequency' }),
                }),
            ])
        );
    });
});

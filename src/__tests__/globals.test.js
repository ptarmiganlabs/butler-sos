import { jest, describe, test, expect, beforeEach } from '@jest/globals';

// Create stable mock function references outside the factory so that all
// imports of 'fs-extra' (including inside utils.js) share the same jest.fn()
// instances. If these were defined inside the factory, Jest's unstable ESM
// mock system can call the factory more than once (one per import site),
// producing different jest.fn() objects for the test vs the implementation.
const mockFsAccessSync = jest.fn();
const mockFsReadFileSync = jest.fn();
const mockFsPathExistsSync = jest.fn();

// Mock dependencies
jest.unstable_mockModule('fs', () => ({
    readFileSync: jest.fn(),
}));

jest.unstable_mockModule('fs-extra', () => ({
    default: {
        pathExistsSync: mockFsPathExistsSync,
        readFileSync: mockFsReadFileSync,
        accessSync: mockFsAccessSync,
        constants: {
            F_OK: 0,
        },
    },
}));

jest.unstable_mockModule('mqtt', () => ({
    default: {
        connect: jest.fn().mockReturnValue({
            on: jest.fn(),
            publish: jest.fn(),
        }),
    },
}));

jest.unstable_mockModule('influx', () => {
    const FieldType = {
        STRING: 'string',
        INTEGER: 'integer',
        FLOAT: 'float',
    };
    const InfluxDB = jest.fn().mockImplementation(() => ({
        getDatabaseNames: jest.fn().mockResolvedValue(['db1']),
        createDatabase: jest.fn().mockResolvedValue({}),
        createRetentionPolicy: jest.fn().mockResolvedValue({}),
    }));
    return {
        default: {
            InfluxDB,
            FieldType,
        },
        FieldType,
    };
});

jest.unstable_mockModule('@influxdata/influxdb-client', () => ({
    InfluxDB: jest.fn().mockImplementation(() => ({
        getWriteApi: jest.fn().mockReturnValue({
            useDefaultTags: jest.fn(),
        }),
    })),
    Point: jest.fn().mockImplementation(() => ({
        tag: jest.fn().mockReturnThis(),
        floatField: jest.fn().mockReturnThis(),
        intField: jest.fn().mockReturnThis(),
        stringField: jest.fn().mockReturnThis(),
        booleanField: jest.fn().mockReturnThis(),
        timestamp: jest.fn().mockReturnThis(),
    })),
    HttpError: class extends Error {},
    DEFAULT_WriteOptions: {},
}));

jest.unstable_mockModule('@influxdata/influxdb-client-apis', () => ({
    OrgsAPI: jest.fn().mockImplementation(() => ({
        getOrgs: jest.fn().mockResolvedValue({ orgs: [{ id: 'org1', name: 'org1' }] }),
    })),
    BucketsAPI: jest.fn().mockImplementation(() => ({
        getBuckets: jest.fn().mockResolvedValue({ buckets: [{ name: 'bucket1' }] }),
    })),
}));

jest.unstable_mockModule('@influxdata/influxdb3-client', () => ({
    InfluxDBClient: jest.fn(),
    Point: jest.fn(),
    setLogger: jest.fn(),
}));

jest.unstable_mockModule('winston', () => ({
    default: {
        createLogger: jest.fn().mockReturnValue({
            info: jest.fn(),
            error: jest.fn(),
            warn: jest.fn(),
            debug: jest.fn(),
            verbose: jest.fn(),
            add: jest.fn(),
            clear: jest.fn(),
        }),
        format: {
            combine: jest.fn(),
            timestamp: jest.fn(),
            printf: jest.fn(),
            colorize: jest.fn(),
            uncolorize: jest.fn(),
            ms: jest.fn(),
            errors: jest.fn(),
            simple: jest.fn(),
            json: jest.fn(),
        },
        transports: {
            Console: jest.fn(),
            File: jest.fn(),
            DailyRotateFile: jest.fn(),
        },
    },
}));

jest.unstable_mockModule('crypto', () => ({
    default: {
        createHmac: jest.fn().mockReturnValue({
            update: jest.fn().mockReturnThis(),
            digest: jest.fn().mockReturnValue('mock-hash'),
        }),
    },
}));

jest.unstable_mockModule('systeminformation', () => ({
    default: {
        osInfo: jest.fn().mockResolvedValue({}),
        uuid: jest.fn().mockResolvedValue({}),
        cpu: jest.fn().mockResolvedValue({}),
        system: jest.fn().mockResolvedValue({ uuid: 'test-uuid' }),
        mem: jest.fn().mockResolvedValue({ total: 1024 }),
        dockerInfo: jest.fn().mockResolvedValue({}),
        networkInterfaces: jest
            .fn()
            .mockResolvedValue([{ iface: 'eth0', mac: '00:00:00:00:00:00', ip4: '127.0.0.1' }]),
        networkInterfaceDefault: jest.fn().mockResolvedValue('eth0'),
    },
}));

jest.unstable_mockModule('commander', () => ({
    Command: jest.fn().mockImplementation(() => ({
        version: jest.fn().mockReturnThis(),
        name: jest.fn().mockReturnThis(),
        description: jest.fn().mockReturnThis(),
        addHelpText: jest.fn().mockReturnThis(),
        addOption: jest.fn().mockReturnThis(),
        option: jest.fn().mockReturnThis(),
        parse: jest.fn().mockReturnThis(),
        help: jest.fn().mockReturnThis(),
        opts: jest.fn().mockReturnValue({ configfile: 'test.yaml' }),
    })),
    Option: jest.fn().mockImplementation(() => ({
        choices: jest.fn().mockReturnThis(),
        default: jest.fn().mockReturnThis(),
        conflicts: jest.fn().mockReturnThis(),
    })),
}));

jest.unstable_mockModule('../lib/sea-wrapper.js', () => ({
    default: {
        isSea: jest.fn().mockReturnValue(false),
        getAsset: jest.fn(),
        initialize: jest.fn().mockResolvedValue({}),
    },
}));

const mockCheckConfigText = jest.fn().mockResolvedValue({ valid: true, errors: [], warnings: [] });
jest.unstable_mockModule('../lib/config-file-verify.js', () => ({
    verifyConfigFileSchema: jest.fn().mockResolvedValue({ valid: true, errors: [] }),
    verifyAppConfig: jest.fn().mockResolvedValue({ valid: true, errors: [] }),
    checkConfigText: mockCheckConfigText,
}));

// A build with a startup step that does nothing, so that what core hands it can be checked.
const mockBeforeStart = jest.fn();
jest.unstable_mockModule('#extensions', () => ({
    extensions: {
        seamVersion: 3,
        options: [],
        configSchema: {},
        hooks: { beforeStart: mockBeforeStart },
    },
}));

jest.unstable_mockModule('../lib/error-tracker.js', () => ({
    ErrorTracker: jest.fn().mockImplementation(() => ({
        incrementError: jest.fn(),
    })),
    setupErrorCounterReset: jest.fn(),
}));

jest.unstable_mockModule('../lib/udp-event.js', () => ({
    UdpEvents: jest.fn().mockImplementation(() => ({
        logEvents: [],
        userEvents: [],
        rejectedLogEvents: [],
    })),
}));

jest.unstable_mockModule('../lib/udp-queue-manager.js', () => ({
    UdpQueueManager: jest.fn().mockImplementation(() => ({
        queue: {
            on: jest.fn(),
        },
    })),
}));

jest.unstable_mockModule('winston-daily-rotate-file', () => ({
    default: jest.fn(),
}));

jest.unstable_mockModule('config', () => ({
    default: {
        get: jest.fn().mockImplementation((path) => {
            if (path === 'Butler-SOS.logLevel') return 'info';
            if (path === 'Butler-SOS.logDirectory') return 'log';
            if (path === 'Butler-SOS.fileLogging') return false;
            if (path === 'Butler-SOS.influxdbConfig.enable') return false;
            if (path === 'Butler-SOS.mqttConfig.enable') return false;
            if (path === 'Butler-SOS.anonTelemetry') return false;
            if (path === 'Butler-SOS.cert.clientCert') return 'cert.pem';
            if (path === 'Butler-SOS.cert.clientCertKey') return 'key.pem';
            if (path === 'Butler-SOS.cert.clientCertCA') return 'ca.pem';
            return null;
        }),
        has: jest.fn().mockReturnValue(true),
        'Butler-SOS': {
            logLevel: 'info',
            logDirectory: 'log',
            fileLogging: false,
            thirdPartyToolsCredentials: {
                newRelic: [],
            },
            influxdbConfig: {
                enable: false,
            },
            mqttConfig: {
                enable: false,
            },
            anonTelemetry: false,
        },
    },
}));

jest.unstable_mockModule('js-yaml', () => ({
    load: jest.fn().mockReturnValue({
        'Butler-SOS': {
            influxdbConfig: { enable: false },
            mqttConfig: { enable: false },
            anonTelemetry: false,
            logLevel: 'info',
        },
    }),
}));

jest.unstable_mockModule('node:url', () => ({
    fileURLToPath: jest.fn().mockReturnValue('/path/to/globals.js'),
}));

// Import globals
const { Settings } = await import('../globals.js');
const globals = (await import('../globals.js')).default;
const sea = (await import('../lib/sea-wrapper.js')).default;
const config = (await import('config')).default;

describe('globals', () => {
    beforeEach(async () => {
        jest.clearAllMocks();
        // Fully reset the accessSync mock (implementation + call history) so
        // that each test starts from a known state and the previous test's
        // mockReturnValue / mockImplementation cannot bleed through.
        mockFsAccessSync.mockReset();
        // Reset globals state if possible, but it's a singleton
        globals.initialised = false;

        const fs = await import('fs');
        fs.readFileSync.mockReturnValue(JSON.stringify({ version: '1.0.0' }));
    });

    test('getErrorMessage should format error correctly', () => {
        // Running from source: isSea is false in our mock, and there is no /.dockerenv
        mockFsAccessSync.mockImplementation(() => {
            throw new Error('ENOENT');
        });

        const err = new Error('Test error');
        // Running from source outside a container, it should return the stack trace
        expect(globals.getErrorMessage(err)).toContain('Test error');
        expect(globals.getErrorMessage(err)).toContain('Error: Test error');

        const stringErr = 'String error';
        expect(globals.getErrorMessage(stringErr)).toBe('String error');
    });

    test('getErrorMessage should leave out the stack trace in Docker', () => {
        // /.dockerenv exists
        mockFsAccessSync.mockReturnValue(undefined);

        expect(globals.getErrorMessage(new Error('Test error'))).toBe('Test error');
    });

    test('sleep should resolve after timeout', async () => {
        const start = Date.now();
        // Sleep for 50 ms. We allow a 5 ms tolerance below the requested
        // duration (i.e. assert >= 45 ms) because Node.js timer resolution
        // can cause setTimeout to fire up to ~1–2 ms early on a loaded host.
        await Settings.sleep(50);
        const end = Date.now();
        expect(end - start).toBeGreaterThanOrEqual(45);
    });

    test('checkFileExistsSync should return true if file exists', () => {
        mockFsAccessSync.mockReturnValue(undefined); // success – no exception thrown
        expect(Settings.checkFileExistsSync('test.txt')).toBe(true);
    });

    test('checkFileExistsSync should return false if file does not exist', () => {
        mockFsAccessSync.mockImplementation(() => {
            throw new Error('File not found');
        });
        expect(Settings.checkFileExistsSync('nonexistent.txt')).toBe(false);
    });

    test('init should initialize the application', async () => {
        mockFsAccessSync.mockReturnValue(undefined);

        const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});

        try {
            const settings = new Settings();
            settings.config = config;

            await settings.init();

            expect(settings.initialised).toBe(true);
            expect(settings.logger).toBeDefined();
        } finally {
            exitSpy.mockRestore();
        }
    });

    test("init gives the build's startup step core's config check", async () => {
        mockFsAccessSync.mockReturnValue(undefined);

        const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});

        try {
            const settings = new Settings();
            settings.config = config;

            await settings.init();

            expect(mockBeforeStart).toHaveBeenCalledTimes(1);
            const [context] = mockBeforeStart.mock.calls[0];
            expect(context.checkConfig).toBe(mockCheckConfigText);
        } finally {
            exitSpy.mockRestore();
        }
    });

    test("on a config that is not valid, the startup step still gets core's config check", async () => {
        // Under --on-invalid-config wait, a setup page needs the check most: the saved config
        // is the one that is not valid.
        mockFsAccessSync.mockReturnValue(undefined);
        mockBeforeStart.mockClear();
        const { verifyConfigFileSchema } = await import('../lib/config-file-verify.js');
        verifyConfigFileSchema.mockResolvedValueOnce({
            valid: false,
            errors: [
                { path: 'Butler-SOS.logLevel', line: 2, column: 13, message: 'is not valid.' },
            ],
        });

        // Started with --on-invalid-config wait.
        const { Command } = await import('commander');
        const command = Command.getMockImplementation();
        Command.mockImplementationOnce(() => ({
            ...command(),
            opts: jest.fn().mockReturnValue({ configfile: 'test.yaml', onInvalidConfig: 'wait' }),
        }));

        const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
        const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

        try {
            const settings = new Settings();
            settings.config = config;

            await settings.init();

            expect(exitSpy).not.toHaveBeenCalled();
            expect(settings.configValid).toBe(false);
            expect(mockBeforeStart).toHaveBeenCalledTimes(1);
            const [context] = mockBeforeStart.mock.calls[0];
            expect(context.configValid).toBe(false);
            expect(context.checkConfig).toBe(mockCheckConfigText);
        } finally {
            exitSpy.mockRestore();
            errorSpy.mockRestore();
        }
    });

    test('init should log New Relic accounts without their insert API keys (#1697)', async () => {
        mockFsAccessSync.mockReturnValue(undefined);
        const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});

        // The config mock is shared by every test in this file: put the original list back.
        const credentials = config['Butler-SOS'].thirdPartyToolsCredentials;
        const originalAccounts = credentials.newRelic;
        credentials.newRelic = [
            { accountName: 'nr-account', accountId: '4242', insertApiKey: 'NRAK-SENTINEL-1697' },
        ];

        try {
            const settings = new Settings();
            settings.config = config;

            await settings.init();

            const verboseText = settings.logger.verbose.mock.calls
                .map(([msg]) => String(msg))
                .join('\n');
            expect(verboseText).not.toContain('NRAK-SENTINEL-1697');
            // The line is still written, and still says which account is configured.
            expect(verboseText).toContain('"accountName": "nr-account"');
            expect(verboseText).toContain('"accountId": "4242"');
            // The key is set, and the line says so without showing it.
            expect(verboseText).toContain('"hasInsertKey": true');
        } finally {
            credentials.newRelic = originalAccounts;
            exitSpy.mockRestore();
        }
    });

    test('init should initialize InfluxDB v1', async () => {
        const settings = new Settings();
        settings.config = config;

        jest.mocked(config.get).mockImplementation((path) => {
            if (path === 'Butler-SOS.influxdbConfig.enable') return true;
            if (path === 'Butler-SOS.influxdbConfig.version') return 1;
            if (path === 'Butler-SOS.influxdbConfig.v1Config.dbName') return 'testdb';
            if (path === 'Butler-SOS.influxdbConfig.v1Config.auth.enable') return false;
            if (path === 'Butler-SOS.logLevel') return 'info';
            if (path === 'Butler-SOS.logDirectory') return 'log';
            if (path === 'Butler-SOS.fileLogging') return false;
            if (path === 'Butler-SOS.mqttConfig.enable') return false;
            if (path === 'Butler-SOS.anonTelemetry') return false;
            if (path === 'Butler-SOS.cert.clientCert') return 'cert.pem';
            if (path === 'Butler-SOS.cert.clientCertKey') return 'key.pem';
            if (path === 'Butler-SOS.cert.clientCertCA') return 'ca.pem';
            return null;
        });

        await settings.init();
        expect(settings.influx).toBeDefined();
    });

    test('init should initialize InfluxDB v2', async () => {
        const settings = new Settings();
        settings.config = config;

        jest.mocked(config.get).mockImplementation((path) => {
            if (path === 'Butler-SOS.influxdbConfig.enable') return true;
            if (path === 'Butler-SOS.influxdbConfig.version') return 2;
            if (path === 'Butler-SOS.influxdbConfig.host') return 'localhost';
            if (path === 'Butler-SOS.influxdbConfig.port') return 8086;
            if (path === 'Butler-SOS.influxdbConfig.v2Config.token') return 'test-token';
            if (path === 'Butler-SOS.logLevel') return 'info';
            if (path === 'Butler-SOS.logDirectory') return 'log';
            if (path === 'Butler-SOS.fileLogging') return false;
            if (path === 'Butler-SOS.mqttConfig.enable') return false;
            if (path === 'Butler-SOS.anonTelemetry') return false;
            if (path === 'Butler-SOS.cert.clientCert') return 'cert.pem';
            if (path === 'Butler-SOS.cert.clientCertKey') return 'key.pem';
            if (path === 'Butler-SOS.cert.clientCertCA') return 'ca.pem';
            return null;
        });

        await settings.init();
        expect(settings.influx).toBeDefined();
    });

    test('init should initialize MQTT', async () => {
        const settings = new Settings();
        settings.config = config;

        jest.mocked(config.get).mockImplementation((path) => {
            if (path === 'Butler-SOS.mqttConfig.enable') return true;
            if (path === 'Butler-SOS.mqttConfig.brokerHost') return 'localhost';
            if (path === 'Butler-SOS.mqttConfig.brokerPort') return 1883;
            if (path === 'Butler-SOS.mqttConfig.azureEventGrid.enable') return false;
            if (path === 'Butler-SOS.logLevel') return 'info';
            if (path === 'Butler-SOS.logDirectory') return 'log';
            if (path === 'Butler-SOS.fileLogging') return false;
            if (path === 'Butler-SOS.influxdbConfig.enable') return false;
            if (path === 'Butler-SOS.anonTelemetry') return false;
            if (path === 'Butler-SOS.cert.clientCert') return 'cert.pem';
            if (path === 'Butler-SOS.cert.clientCertKey') return 'key.pem';
            if (path === 'Butler-SOS.cert.clientCertCA') return 'ca.pem';
            return null;
        });

        await settings.init();
        expect(settings.mqttClient).toBeDefined();
    });

    test('initHostInfo should return host information', async () => {
        const settings = new Settings();
        settings.config = config;
        settings.logger = {
            info: jest.fn(),
            error: jest.fn(),
            debug: jest.fn(),
        };

        jest.mocked(config.get).mockImplementation((path) => {
            if (path === 'Butler-SOS.systemInfo.enable') return true;
            return null;
        });

        const hostInfo = await settings.initHostInfo();
        expect(hostInfo).toBeDefined();
        expect(hostInfo.id).toBe('mock-hash');
    });

    test('initHostInfo should handle errors', async () => {
        const settings = new Settings();
        settings.config = config;
        settings.logger = {
            error: jest.fn(),
        };

        jest.mocked(config.get).mockImplementation(() => {
            throw new Error('Config error');
        });

        const hostInfo = await settings.initHostInfo();
        expect(hostInfo).toBeNull();
        expect(settings.logger.error).toHaveBeenCalled();
    });

    test('isRunningInDocker should return true if .dockerenv exists', () => {
        mockFsAccessSync.mockReturnValue(undefined);

        expect(Settings.isRunningInDocker()).toBe(true);
    });

    test('isRunningInDocker should return false if .dockerenv does not exist', () => {
        mockFsAccessSync.mockImplementation(() => {
            throw new Error('Not in docker');
        });

        expect(Settings.isRunningInDocker()).toBe(false);
    });

    test('init should initialize InfluxDB v3', async () => {
        const settings = new Settings();
        settings.config = config;

        jest.mocked(config.get).mockImplementation((path) => {
            if (path === 'Butler-SOS.influxdbConfig.enable') return true;
            if (path === 'Butler-SOS.influxdbConfig.version') return 3;
            if (path === 'Butler-SOS.influxdbConfig.host') return 'localhost';
            if (path === 'Butler-SOS.influxdbConfig.port') return 8086;
            if (path === 'Butler-SOS.influxdbConfig.v3Config.token') return 'test-token';
            if (path === 'Butler-SOS.influxdbConfig.v3Config.database') return 'testdb';
            if (path === 'Butler-SOS.logLevel') return 'info';
            if (path === 'Butler-SOS.logDirectory') return 'log';
            if (path === 'Butler-SOS.fileLogging') return false;
            if (path === 'Butler-SOS.mqttConfig.enable') return false;
            if (path === 'Butler-SOS.anonTelemetry') return false;
            if (path === 'Butler-SOS.cert.clientCert') return 'cert.pem';
            if (path === 'Butler-SOS.cert.clientCertKey') return 'key.pem';
            if (path === 'Butler-SOS.cert.clientCertCA') return 'ca.pem';
            return null;
        });

        // Mock InfluxDB v3 query iterator
        const mockInflux3 = {
            query: jest.fn().mockReturnValue({
                [Symbol.asyncIterator]: jest.fn().mockReturnValue({
                    next: jest.fn().mockResolvedValue({ done: true }),
                }),
            }),
        };
        const { InfluxDBClient } = await import('@influxdata/influxdb3-client');
        jest.mocked(InfluxDBClient).mockReturnValue(mockInflux3);

        await settings.init();
        expect(settings.influx).toBeDefined();
    });

    // #1546: the InfluxDB v3 setup lines used to show the token's first four characters at info
    // level. They now say only how long the token is, whether the test query works or not.
    test.each([
        ['succeeds', { done: true }],
        ['fails', new Error('connection refused')],
    ])(
        'init logs no part of the InfluxDB v3 token when the test query %s (#1546)',
        async (_outcome, nextResult) => {
            const token = 'Q1546-SECRET-TOKEN';
            const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});

            try {
                const settings = new Settings();
                settings.config = config;

                jest.mocked(config.get).mockImplementation((path) => {
                    if (path === 'Butler-SOS.influxdbConfig.enable') return true;
                    if (path === 'Butler-SOS.influxdbConfig.version') return 3;
                    if (path === 'Butler-SOS.influxdbConfig.host') return 'localhost';
                    if (path === 'Butler-SOS.influxdbConfig.port') return 8181;
                    if (path === 'Butler-SOS.influxdbConfig.v3Config.token') return token;
                    if (path === 'Butler-SOS.influxdbConfig.v3Config.database') return 'testdb';
                    if (path === 'Butler-SOS.logLevel') return 'info';
                    if (path === 'Butler-SOS.logDirectory') return 'log';
                    if (path === 'Butler-SOS.fileLogging') return false;
                    if (path === 'Butler-SOS.mqttConfig.enable') return false;
                    if (path === 'Butler-SOS.anonTelemetry') return false;
                    if (path === 'Butler-SOS.cert.clientCert') return 'cert.pem';
                    if (path === 'Butler-SOS.cert.clientCertKey') return 'key.pem';
                    if (path === 'Butler-SOS.cert.clientCertCA') return 'ca.pem';
                    return null;
                });

                const next =
                    nextResult instanceof Error
                        ? jest.fn().mockRejectedValue(nextResult)
                        : jest.fn().mockResolvedValue(nextResult);
                const { InfluxDBClient } = await import('@influxdata/influxdb3-client');
                jest.mocked(InfluxDBClient).mockReturnValue({
                    query: jest.fn().mockReturnValue({
                        [Symbol.asyncIterator]: jest.fn().mockReturnValue({ next }),
                    }),
                });

                await settings.init();

                // The token is still given to the client.
                expect(InfluxDBClient).toHaveBeenCalledWith(expect.objectContaining({ token }));
                // The query ran, so the token lines were reached.
                expect(next).toHaveBeenCalled();

                const logged = JSON.stringify(
                    Object.values(settings.logger)
                        .filter((method) => jest.isMockFunction(method))
                        .flatMap((method) => method.mock.calls)
                );
                // The old lines showed "Q154***".
                expect(logged).not.toContain('Q154');
                expect(settings.logger.info).toHaveBeenCalledWith(
                    `INFLUXDB3 METRICS INIT:   The token is set, ${token.length} characters`
                );
            } finally {
                exitSpy.mockRestore();
            }
        }
    );
});

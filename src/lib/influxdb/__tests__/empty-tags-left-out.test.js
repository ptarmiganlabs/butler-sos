import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * Whole points for log events and rejected performance events, also when a field is empty or missing.
 *
 * InfluxDB 1 refuses a point with an empty tag. Its client writes every tag it is given, so the
 * writer has to leave such a tag out. The v2 and v3 points are made by the real clients.
 */

const MEASUREMENT = 'Butler-SOS.qlikSenseEvents.rejectedEventCount.influxdb.measurementName';
const settings = {
    [MEASUREMENT]: 'rejected_events',
    'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.tags': [
        { name: 'env', value: 'test' },
    ],
    'Butler-SOS.logEvents.tags': [{ name: 'env', value: 'test' }],
};

const mockGlobals = {
    logger: {
        verbose: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        silly: jest.fn(),
    },
    config: {
        get: jest.fn((path) => settings[path]),
        has: jest.fn((path) => settings[path] !== undefined),
    },
    errorTracker: { incrementError: jest.fn() },
    rejectedEvents: { takeRejectedEventCounts: jest.fn() },
    getErrorMessage: jest.fn((err) => err.message),
};

jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

let written = [];
const keepPoints = jest.fn(async (points) => {
    written.push(...points);
});

jest.unstable_mockModule('../shared/utils.js', () => ({
    isInfluxDbEnabled: () => true,
    sanitizeInfluxTagValue: (value) => value,
    writeBatchToInfluxV1: keepPoints,
    writeBatchToInfluxV2: keepPoints,
    writeBatchToInfluxV3: keepPoints,
}));

// Only the points are looked at here
jest.unstable_mockModule('../shared/keep-until-stored.js', () => ({
    storeCounts: async (_owner, take, { makePoint, measurementSetting, tagsSetting }) => {
        const { get } = mockGlobals.config;
        for (const values of await take()) {
            written.push(makePoint(values, get(measurementSetting), get(tagsSetting) ?? []));
        }
    },
}));

const { storeLogEventV1 } = await import('../v1/log-events.js');
const { storeLogEventV2 } = await import('../v2/log-events.js');
const { postLogEventToInfluxdbV3 } = await import('../v3/log-events.js');
const { storeRejectedEventCountV1 } = await import('../v1/event-counts.js');
const { storeRejectedEventCountV2 } = await import('../v2/event-counts.js');
const { storeRejectedEventCountInfluxDBV3 } = await import('../v3/event-counts.js');

/**
 * What a point sends to InfluxDB.
 *
 * @param {object} point - A point of the v1, v2 or v3 writer
 * @returns {{measurement: string, tags: object, fields: string}} The measurement, the tags by name,
 *     and the fields as line protocol
 */
function sentBy(point) {
    // A v1 point is a plain object. Its client sends every tag in it, whatever the value.
    if (typeof point.toLineProtocol !== 'function') {
        const fields = Object.entries(point.fields).map(([name, value]) => `${name}=${value}`);
        return { measurement: point.measurement, tags: point.tags, fields: fields.join(',') };
    }
    const [series, fields] = point.toLineProtocol().split(/(?<!\\) /);
    const [measurement, ...tags] = series.split(/(?<!\\),/);
    return {
        measurement,
        tags: Object.fromEntries(
            tags.map((tag) => tag.split(/(?<!\\)=/).map((text) => text.replaceAll('\\', '')))
        ),
        // Integers end with an i in line protocol
        fields: fields.replaceAll(/(?<==\d+)i/g, ''),
    };
}

describe.each([
    ['v1', storeLogEventV1, storeRejectedEventCountV1],
    ['v2', storeLogEventV2, storeRejectedEventCountV2],
    ['v3', postLogEventToInfluxdbV3, storeRejectedEventCountInfluxDBV3],
])('InfluxDB %s', (version, storeLogEvent, storeRejectedEventCount) => {
    beforeEach(() => {
        jest.clearAllMocks();
        written = [];
    });

    describe('rejected performance events', () => {
        const rejected = {
            source: 'qseow-qix-perf',
            appId: 'app-1',
            appName: 'Sales',
            method: 'Doc::GetAppLayout',
            objectType: 'barchart',
            counter: 3,
            processTime: 12.5,
        };
        const tags = {
            source: 'qseow-qix-perf',
            app_id: 'app-1',
            app_name: 'Sales',
            app_name_set: 'true',
            method: 'Doc::GetAppLayout',
            object_type: 'barchart',
            env: 'test',
        };

        test('are stored with every tag', async () => {
            mockGlobals.rejectedEvents.takeRejectedEventCounts.mockResolvedValue([rejected]);

            await storeRejectedEventCount();

            expect(written.map(sentBy)).toStrictEqual([
                { measurement: 'rejected_events', tags, fields: 'counter=3,process_time=12.5' },
            ]);
        });

        test.each([
            ['appId', 'app_id'],
            ['method', 'method'],
            ['objectType', 'object_type'],
        ])('are stored without the tag for an empty or missing %s', async (name, tag) => {
            mockGlobals.rejectedEvents.takeRejectedEventCounts.mockResolvedValue([
                { ...rejected, [name]: '' },
                { ...rejected, [name]: undefined },
            ]);

            await storeRejectedEventCount();

            const { [tag]: _, ...rest } = tags;
            const point = {
                measurement: 'rejected_events',
                tags: rest,
                fields: 'counter=3,process_time=12.5',
            };
            expect(written.map(sentBy)).toStrictEqual([point, point]);
        });

        test('are stored when there is no app ID, app name, method or object type', async () => {
            mockGlobals.rejectedEvents.takeRejectedEventCounts.mockResolvedValue([
                { source: 'qseow-qix-perf', appName: '', counter: 2, processTime: null },
            ]);

            await storeRejectedEventCount();

            expect(written.map(sentBy)).toStrictEqual([
                {
                    measurement: 'rejected_events',
                    tags: { source: 'qseow-qix-perf', app_name_set: 'false', env: 'test' },
                    fields: 'counter=2',
                },
            ]);
        });
    });

    describe.each(['qseow-engine', 'qseow-proxy', 'qseow-repository', 'qseow-scheduler'])(
        '%s events',
        (source) => {
            const event = {
                source,
                host: 'sense1',
                level: 'WARN',
                log_row: 14,
                subsystem: 'Some.Subsystem',
                message: 'Text',
                user_directory: '',
                user_id: '',
                user_full: '',
            };
            const tags = {
                source,
                host: 'sense1',
                level: 'WARN',
                log_row: '14',
                subsystem: 'Some.Subsystem',
                env: 'test',
            };
            const tagsSent = () => {
                expect(written).toHaveLength(1);
                const sent = sentBy(written[0]);
                expect(sent.measurement).toBe('log_event');
                return { ...sent.tags, log_row: String(sent.tags.log_row) };
            };

            test('are stored with every tag that has a value', async () => {
                await storeLogEvent({ ...event });

                expect(tagsSent()).toStrictEqual(tags);
            });

            test.each([
                ['empty', 'host', ''],
                ['empty', 'level', ''],
                ['empty', 'subsystem', ''],
                ['missing', 'host', undefined],
                ['missing', 'level', undefined],
                ['missing', 'subsystem', undefined],
            ])('are stored without the tag, %s %s', async (_, name, value) => {
                await storeLogEvent({ ...event, [name]: value });

                const { [name]: _left, ...rest } = tags;
                // Version 3 has a text of its own for a missing subsystem
                if (version === 'v3' && name === 'subsystem') rest.subsystem = 'n/a';
                expect(tagsSent()).toStrictEqual(rest);
                expect(mockGlobals.logger.error).not.toHaveBeenCalled();
            });
        }
    );
});

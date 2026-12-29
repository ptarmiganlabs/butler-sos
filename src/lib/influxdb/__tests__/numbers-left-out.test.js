import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * Numbers that are no numbers, written by the InfluxDB v1, v2 and v3 writers.
 *
 * The v2 and v3 points are made by the real clients. Both throw on a number they can't write, which
 * loses the whole event, or every point of the write. A mocked client can't show that.
 */

const mockGlobals = {
    logger: {
        verbose: jest.fn(),
        debug: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        silly: jest.fn(),
    },
    config: {
        get: jest.fn((path) => (path.endsWith('measurementName') ? 'rejected' : undefined)),
        has: jest.fn(() => false),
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
 * The numbers in a point, read from what is sent to InfluxDB.
 *
 * @param {object} point - A point of the v1, v2 or v3 writer
 * @returns {object} The numbers, by field name
 */
function numbersIn(point) {
    // A v1 point is a plain object. Any key in it is sent, whatever its value.
    if (typeof point.toLineProtocol !== 'function') {
        return Object.fromEntries(
            Object.entries(point.fields).filter(([, value]) => typeof value !== 'string')
        );
    }
    // The tags come first, up to the first space that is not escaped
    const line = point.toLineProtocol();
    const fields = line.slice(line.search(/(?<!\\) /));
    return Object.fromEntries(
        [...fields.matchAll(/[ ,]([a-z_]+)=(-?[\d.]+)i?(?=[, ]|$)/g)].map(([, name, value]) => [
            name,
            Number(value),
        ])
    );
}

const perfEvent = {
    source: 'qseow-qix-perf',
    host: 'sense1',
    level: 'INFO',
    log_row: 14,
    subsystem: 'QixPerformance.Engine.Engine',
    method: 'Doc::GetAppLayout',
    object_type: 'barchart',
    app_id: 'app-1',
    process_time: 120.5,
    work_time: 110.25,
    lock_time: 1.5,
    validate_time: 0,
    traverse_time: 3.5,
    handle: 7,
    net_ram: 123456,
    peak_ram: 234567,
};

const TIMES = ['process_time', 'work_time', 'lock_time', 'validate_time', 'traverse_time'];

/** What none of the three versions can store. */
const BAD = [null, undefined, NaN, Infinity, -Infinity];

describe.each([
    ['v1', storeLogEventV1, storeRejectedEventCountV1],
    ['v2', storeLogEventV2, storeRejectedEventCountV2],
    ['v3', postLogEventToInfluxdbV3, storeRejectedEventCountInfluxDBV3],
])('InfluxDB %s', (version, storeLogEvent, storeRejectedEventCount) => {
    // Version 2 stores the handle as text
    const integers = version === 'v2' ? ['net_ram', 'peak_ram'] : ['handle', 'net_ram', 'peak_ram'];
    const good = Object.fromEntries([...TIMES, ...integers].map((name) => [name, perfEvent[name]]));

    beforeEach(() => {
        jest.clearAllMocks();
        written = [];
    });

    test('stores every number of a good performance event, 0 included', async () => {
        await storeLogEvent({ ...perfEvent });

        expect(written).toHaveLength(1);
        expect(numbersIn(written[0])).toEqual(good);
    });

    describe.each([...TIMES, ...integers])('%s', (name) => {
        test.each(BAD)('is left out when it is %p, and the rest is stored', async (value) => {
            await storeLogEvent({ ...perfEvent, [name]: value });

            const { [name]: _, ...rest } = good;
            expect(written).toHaveLength(1);
            expect(numbersIn(written[0])).toEqual(rest);
            expect(numbersIn(written[0])).not.toHaveProperty(name);
            expect(mockGlobals.logger.error).not.toHaveBeenCalled();
        });
    });

    test.each(integers)('%s is left out when it is too large to be stored', async (name) => {
        await storeLogEvent({ ...perfEvent, [name]: 1e20 });

        expect(written).toHaveLength(1);
        expect(numbersIn(written[0])).not.toHaveProperty(name);
    });

    test('stores a performance event without any good number', async () => {
        const bad = Object.fromEntries([...TIMES, ...integers].map((name) => [name, NaN]));
        await storeLogEvent({ ...perfEvent, ...bad });

        expect(written).toHaveLength(1);
        expect(numbersIn(written[0])).toEqual({});
    });

    test('stores the count of rejected events whose process time is unknown, without a time', async () => {
        const rejected = {
            source: 'qseow-qix-perf',
            appId: 'app-1',
            appName: '',
            method: 'Doc::GetAppLayout',
            objectType: 'barchart',
        };
        mockGlobals.rejectedEvents.takeRejectedEventCounts.mockResolvedValue([
            { ...rejected, counter: 1, processTime: 12.5 },
            ...BAD.map((processTime, i) => ({ ...rejected, counter: i + 2, processTime })),
            { ...rejected, counter: 7, processTime: 0 },
        ]);

        await storeRejectedEventCount();

        expect(written.map(numbersIn)).toStrictEqual([
            { counter: 1, process_time: 12.5 },
            { counter: 2 },
            { counter: 3 },
            { counter: 4 },
            { counter: 5 },
            { counter: 6 },
            { counter: 7, process_time: 0 },
        ]);
        expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    });
});

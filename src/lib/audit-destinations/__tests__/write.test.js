import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import path from 'path';

const DESTINATION = 'Butler-SOS.auditEvents.destination';
const config = new Map();
const logger = { warn: jest.fn(), error: jest.fn() };

const writers = { influxdb: jest.fn(), json: jest.fn(), parquet: jest.fn(), qvd: jest.fn() };

jest.unstable_mockModule(path.resolve('src/globals.js'), () => ({
    default: {
        config: { has: (key) => config.has(key), get: (key) => config.get(key) },
        logger,
        getErrorMessage: (err) => err.message,
    },
}));
jest.unstable_mockModule('../influxdb/index.js', () => ({
    writeAuditEventToInfluxdb: writers.influxdb,
}));
jest.unstable_mockModule('../influxdb/buffer.js', () => ({ stopAuditInfluxBuffer: jest.fn() }));
jest.unstable_mockModule('../influxdb/shared/client.js', () => ({
    closeAuditInfluxClient: jest.fn(),
}));
jest.unstable_mockModule('../json/index.js', () => ({ writeAuditEventToJson: writers.json }));
jest.unstable_mockModule('../parquet/index.js', () => ({
    resumeAuditParquetDestination: jest.fn(),
    stopAuditParquetDestination: jest.fn(),
    writeAuditEventToParquet: writers.parquet,
}));
jest.unstable_mockModule('../qvd/index.js', () => ({
    resumeAuditQvdDestination: jest.fn(),
    stopAuditQvdDestination: jest.fn(),
    writeAuditEventToQvd: writers.qvd,
}));

const { writeAuditEventToDestinations } = await import('../index.js');

/**
 * Writes one event with a value of the `type` setting.
 *
 * @param {unknown} type - The setting
 *
 * @returns {Promise<string[]>} The destinations that were given the event
 */
async function destinationsFor(type) {
    config.set(`${DESTINATION}.type`, type);
    const event = { eventId: 'e-1' };
    await writeAuditEventToDestinations(event, { extra: 1 });

    const given = Object.keys(writers).filter((name) => writers[name].mock.calls.length > 0);
    for (const name of given) {
        expect(writers[name].mock.calls).toEqual([[event, { extra: 1 }]]);
    }
    return given;
}

describe('writeAuditEventToDestinations', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        config.clear();
        config.set(`${DESTINATION}.enable`, true);
    });

    test.each([
        ['influxdb', ['influxdb']],
        ['influxdb, parquet', ['influxdb', 'parquet']],
        [' JSON,Qvd ', ['json', 'qvd']],
    ])('gives the event to each destination in "%s"', async (type, expected) => {
        expect(await destinationsFor(type)).toEqual(expected);
        expect(logger.warn).not.toHaveBeenCalled();
    });

    test('warns about a name it does not know, and writes to the others', async () => {
        expect(await destinationsFor('mqtt, json')).toEqual(['json']);
        expect(logger.warn.mock.calls).toEqual([
            ["AUDIT DESTINATION: Unknown destination type='mqtt'. Event not stored."],
        ]);
    });

    test.each(['', '  ', null])('warns when no destination is set: %j', async (type) => {
        expect(await destinationsFor(type)).toEqual([]);
        expect(logger.warn.mock.calls).toEqual([
            [
                "AUDIT DESTINATION: No valid 'Butler-SOS.auditEvents.destination.type' configured; no audit events will be stored.",
            ],
        ]);
    });

    test('does nothing when the destinations are turned off', async () => {
        config.set(`${DESTINATION}.enable`, false);
        expect(await destinationsFor('influxdb')).toEqual([]);
        expect(logger.warn).not.toHaveBeenCalled();
    });
});

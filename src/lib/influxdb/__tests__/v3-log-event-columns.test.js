import { jest, describe, test, expect, beforeEach } from '@jest/globals';

/**
 * The columns of the log_event table in InfluxDB 3.
 *
 * All sources of log events share that table. InfluxDB 3 gives a column its type the first time the
 * name is written, and refuses every event that uses the name in another way after that. So a name
 * must be the same thing for all sources: a tag, or a field of one type.
 *
 * The points are made by the real client.
 */

const mockGlobals = {
    logger: { verbose: jest.fn(), debug: jest.fn(), error: jest.fn(), warn: jest.fn() },
    config: { get: jest.fn(), has: jest.fn(() => false) },
    errorTracker: { incrementError: jest.fn() },
    getErrorMessage: jest.fn((err) => err.message),
};
jest.unstable_mockModule('../../../globals.js', () => ({ default: mockGlobals }));

const writeBatchToInfluxV3 = jest.fn();
jest.unstable_mockModule('../shared/utils.js', () => ({
    isInfluxDbEnabled: () => true,
    sanitizeInfluxTagValue: (value) => value,
    writeBatchToInfluxV3,
}));

const { postLogEventToInfluxdbV3 } = await import('../v3/log-events.js');

const SOURCES = [
    'qseow-engine',
    'qseow-proxy',
    'qseow-repository',
    'qseow-scheduler',
    'qseow-qix-perf',
];

/**
 * The columns that an event is stored in, when every value that the writer asks for is there.
 *
 * @param {string} source - The source of the event
 * @returns {Promise<Array<[string, string]>>} The name and type of each column. The type is "tag",
 *     or the type of the field.
 */
async function columnsOf(source) {
    // Has a value for every name, so that a value that is added to the writer later is covered too
    const event = new Proxy(
        { source, category: [] },
        { get: (values, name) => values[name] ?? (typeof name === 'string' ? '1' : undefined) }
    );

    await postLogEventToInfluxdbV3(event);

    expect(mockGlobals.logger.error).not.toHaveBeenCalled();
    expect(writeBatchToInfluxV3).toHaveBeenCalledTimes(1);
    const [[point]] = writeBatchToInfluxV3.mock.lastCall;
    writeBatchToInfluxV3.mockClear();
    expect(point.getMeasurement()).toBe('log_event');

    return [
        ...point.getTagNames().map((name) => [name, 'tag']),
        ...point.getFieldNames().map((name) => [name, point.getFieldType(name)]),
    ];
}

describe('columns of the log_event table in InfluxDB 3', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('have the same type for all sources of log events', async () => {
        const types = {};
        for (const source of SOURCES) {
            for (const [name, type] of await columnsOf(source)) {
                types[name] ??= {};
                types[name][type] = [...(types[name][type] ?? []), source];
            }
        }

        const clashes = Object.entries(types).filter(
            ([, byType]) => Object.keys(byType).length > 1
        );
        expect(Object.fromEntries(clashes)).toEqual({});
    });

    test('hold the engine session ID in a field for engine events, and in a tag for performance events', async () => {
        const sessionId = ([name]) => name.startsWith('session_id');

        expect((await columnsOf('qseow-engine')).filter(sessionId)).toEqual([
            ['session_id_field', 'string'],
        ]);
        expect((await columnsOf('qseow-qix-perf')).filter(sessionId)).toEqual([
            ['session_id', 'tag'],
        ]);
    });
});

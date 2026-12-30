import { jest, describe, test, expect, beforeEach, afterEach } from '@jest/globals';

const settings = {
    'Butler-SOS.logEvents.enginePerformanceMonitor.enable': true,
    'Butler-SOS.logEvents.enginePerformanceMonitor.appNameLookup.enable': false,
    'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable': true,
    'Butler-SOS.logEvents.enginePerformanceMonitor.monitorFilter': {
        appSpecific: { enable: false },
        allApps: { enable: true },
    },
};

const mockGlobals = {
    logger: {
        verbose: jest.fn(),
        debug: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
    },
    config: { get: jest.fn((path) => settings[path]) },
    rejectedEvents: { addRejectedLogEvent: jest.fn() },
    appNames: [],
};

jest.unstable_mockModule('../../../../../globals.js', () => ({ default: mockGlobals }));

const processAllAppsFilters = jest.fn();
jest.unstable_mockModule('../../filters/qix-perf-filters.js', () => ({
    processAppSpecificFilters: jest.fn(() => false),
    processAllAppsFilters,
}));

const { processQixPerfEvent } = await import('../qix-perf-handler.js');

const APP_ID = '11111111-1111-4111-8111-111111111111';

/** Where each number is in the event. */
const PARTS = {
    process_time: 16,
    work_time: 17,
    lock_time: 18,
    validate_time: 19,
    traverse_time: 20,
    handle: 21,
    net_ram: 23,
    peak_ram: 24,
};

/** What the event below holds when nothing is wrong with it. */
const GOOD = {
    process_time: 120.5,
    work_time: 110.25,
    lock_time: 1.5,
    validate_time: 0,
    traverse_time: 3.5,
    handle: -1,
    net_ram: 123456,
    peak_ram: 234567,
};

const TIMES = ['process_time', 'work_time', 'lock_time', 'validate_time', 'traverse_time'];

/**
 * Builds the parts of a performance event, as the shipped log appender sends them.
 *
 * @param {object} [texts] - Texts to use instead of the good numbers, by field name
 * @returns {string[]} The parts
 */
function perfEvent(texts = {}) {
    const parts =
        `qseow-qix-perf;14;20261228T120000.123+0100;2026-12-28 12:00:00,123;INFO;sense1;QixPerformance.Engine.Engine;LAB\\service;0;LAB;goran;2026-12-28T12:00:00.123+0100;22222222-2222-4222-8222-222222222222;${APP_ID};42;Doc::GetAppLayout;120.5;110.25;1.5;0;3.5;-1;objAbc;123456;234567;barchart`.split(
            ';'
        );
    for (const [field, text] of Object.entries(texts)) {
        parts[PARTS[field]] = text;
    }
    return parts;
}

/**
 * The numbers of a processed event.
 *
 * @param {object} event - The processed event
 * @returns {object} The numbers, by field name
 */
function numbersOf(event) {
    return Object.fromEntries(Object.keys(PARTS).map((field) => [field, event[field]]));
}

describe('processQixPerfEvent: numbers that are not numbers', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        processAllAppsFilters.mockReturnValue(true);
    });

    test('keeps good numbers as they are, 0 included', async () => {
        const event = await processQixPerfEvent(perfEvent());

        expect(numbersOf(event)).toEqual(GOOD);
        expect(mockGlobals.logger.debug).not.toHaveBeenCalledWith(
            expect.stringContaining('no valid number')
        );
    });

    describe.each(TIMES)('%s', (field) => {
        test.each([
            ['empty', ''],
            ['only a space', ' '],
            ['text', 'n/a'],
            ['NaN', 'NaN'],
            ['infinite', 'Infinity'],
            ['too large to be a number', '1e999'],
            ['missing', undefined],
        ])('is null, and every other number is kept, when it is %s', async (_, text) => {
            const event = await processQixPerfEvent(perfEvent({ [field]: text }));

            expect(numbersOf(event)).toStrictEqual({ ...GOOD, [field]: null });
            expect(event.user_full).toBe('LAB\\goran');
            expect(event.app_id).toBe(APP_ID);
        });
    });

    test('is sent as null in JSON, as before', async () => {
        const event = await processQixPerfEvent(perfEvent({ process_time: '' }));

        expect(JSON.parse(JSON.stringify(event))).toMatchObject({
            process_time: null,
            work_time: 110.25,
        });
    });

    test.each([
        ['handle', '', -99],
        ['handle', 'x', -99],
        ['handle', '99999999999999999999', -99],
        ['net_ram', '', -1],
        ['net_ram', '-5', -1],
        ['net_ram', '99999999999999999999', -1],
        ['peak_ram', '', -1],
        ['peak_ram', '99999999999999999999', -1],
    ])('%s "%s" becomes %i, a number that InfluxDB can store', async (field, text, expected) => {
        const event = await processQixPerfEvent(perfEvent({ [field]: text }));

        expect(numbersOf(event)).toStrictEqual({ ...GOOD, [field]: expected });
    });

    test('names the times that were left out in one debug line', async () => {
        await processQixPerfEvent(perfEvent({ process_time: '', lock_time: 'x' }));

        expect(mockGlobals.logger.debug).toHaveBeenCalledWith(
            'LOG EVENT: Qix performance event has no valid number for process_time, lock_time. Leaving that out.'
        );
    });

    test.each([
        ['12.5', 12.5],
        ['0', 0],
        ['', null],
        ['x', null],
        ['Infinity', null],
    ])('counts a rejected event with process time "%s" as %p', async (text, processTime) => {
        processAllAppsFilters.mockReturnValue(false);

        expect(await processQixPerfEvent(perfEvent({ process_time: text }))).toBeNull();

        expect(mockGlobals.rejectedEvents.addRejectedLogEvent).toHaveBeenCalledTimes(1);
        expect(mockGlobals.rejectedEvents.addRejectedLogEvent).toHaveBeenCalledWith({
            source: 'qseow-qix-perf',
            appId: APP_ID,
            appName: '',
            method: 'Doc::GetAppLayout',
            objectType: 'barchart',
            processTime,
        });
    });
});

describe('processQixPerfEvent: a user ID with semicolons', () => {
    const USER = 'userdirectory=LAB; userid=goran';
    const parts = perfEvent().join(';').replace(';goran;', `;${USER};`).split(';');

    beforeEach(() => jest.clearAllMocks());

    test('leaves every other field as it is', async () => {
        processAllAppsFilters.mockReturnValue(true);

        const usual = await processQixPerfEvent(perfEvent());

        await expect(processQixPerfEvent(parts)).resolves.toEqual({
            ...usual,
            user_id: USER,
            user_full: `LAB\\${USER}`,
        });
    });

    test('gives the filters and the counter of rejected events the right values', async () => {
        processAllAppsFilters.mockReturnValue(false);

        await expect(processQixPerfEvent(parts)).resolves.toBeNull();

        expect(processAllAppsFilters).toHaveBeenCalledWith(
            expect.objectContaining({
                eventAppId: APP_ID,
                eventObjectId: 'objAbc',
                eventObjectType: 'barchart',
                eventMethod: 'Doc::GetAppLayout',
            }),
            expect.anything()
        );
        expect(mockGlobals.rejectedEvents.addRejectedLogEvent).toHaveBeenCalledWith(
            expect.objectContaining({ appId: APP_ID, processTime: GOOD.process_time })
        );
    });
});

describe('processQixPerfEvent: counting events that are not kept', () => {
    const TRACKING = 'Butler-SOS.logEvents.enginePerformanceMonitor.trackRejectedEvents.enable';
    const MONITOR = 'Butler-SOS.logEvents.enginePerformanceMonitor.enable';
    const { rejectedEvents } = mockGlobals;

    beforeEach(() => {
        jest.clearAllMocks();
        processAllAppsFilters.mockReturnValue(false);
        mockGlobals.udpEvents = { addLogEvent: jest.fn() };
    });

    afterEach(() => {
        mockGlobals.rejectedEvents = rejectedEvents;
        settings[TRACKING] = true;
        settings[MONITOR] = true;
    });

    test('does nothing with a rejected event when there is no counter for it', async () => {
        mockGlobals.rejectedEvents = null;

        await expect(processQixPerfEvent(perfEvent())).resolves.toBeNull();
    });

    test('does not count a rejected event when tracking is off', async () => {
        settings[TRACKING] = false;

        await processQixPerfEvent(perfEvent());

        expect(rejectedEvents.addRejectedLogEvent).not.toHaveBeenCalled();
    });

    test('is done only once the rejected event has been counted, and passes on a failure', async () => {
        rejectedEvents.addRejectedLogEvent.mockRejectedValueOnce(new Error('could not count'));

        await expect(processQixPerfEvent(perfEvent())).rejects.toThrow('could not count');
    });

    test('with performance monitoring off, counts an event by its host and subsystem', async () => {
        settings[MONITOR] = false;

        await expect(processQixPerfEvent(perfEvent())).resolves.toBeNull();

        expect(mockGlobals.udpEvents.addLogEvent.mock.calls).toEqual([
            [
                {
                    source: 'qseow-qix-perf',
                    host: 'sense1',
                    subsystem: 'QixPerformance.Engine.Engine',
                },
            ],
        ]);
    });

    test('with performance monitoring off, does nothing when events are not counted', async () => {
        settings[MONITOR] = false;
        mockGlobals.udpEvents = null;

        await expect(processQixPerfEvent(perfEvent())).resolves.toBeNull();
    });
});

describe('processQixPerfEvent: looking up the app name', () => {
    const LOOKUP = 'Butler-SOS.logEvents.enginePerformanceMonitor.appNameLookup.enable';

    beforeEach(() => {
        processAllAppsFilters.mockReturnValue(true);
        settings[LOOKUP] = true;
    });

    afterEach(() => {
        settings[LOOKUP] = false;
        mockGlobals.appNames = [];
    });

    test.each([
        ['the name of a known app', [{ id: APP_ID, name: 'Sales' }], 'Sales'],
        ['no name for an app that is not known', [{ id: 'another app', name: 'Sales' }], ''],
        ['no name for an app that has none', [{ id: APP_ID }], ''],
    ])('gives %s', async (_, appNames, expected) => {
        mockGlobals.appNames = appNames;

        const event = await processQixPerfEvent(perfEvent());

        expect(event.app_name).toBe(expected);
    });
});

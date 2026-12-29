import { beforeEach, describe, expect, jest, test } from '@jest/globals';

const createSocket = jest.fn(() => ({}));
jest.unstable_mockModule('dgram', () => ({ default: { createSocket } }));
jest.unstable_mockModule('../../udp-queue-manager.js', () => ({
    UdpQueueManager: jest.fn(),
}));
jest.unstable_mockModule('../../udp-event.js', () => ({ UdpEvents: jest.fn() }));
const setupErrorCounterReset = jest.fn();
jest.unstable_mockModule('../../error-tracker.js', () => ({
    ErrorTracker: jest.fn(),
    setupErrorCounterReset,
}));

const { initUdp } = await import('../udp-servers.js');
const { ErrorTracker } = await import('../../error-tracker.js');
const { UdpEvents } = await import('../../udp-event.js');

/**
 * Settings initUdp reads: every setting it asks for has a value, and event counting is off.
 *
 * @returns {object} Settings stand-in.
 */
function makeSettings() {
    return {
        config: {
            get: jest.fn(() => undefined),
            has: jest.fn(() => false),
        },
        logger: { info: jest.fn(), error: jest.fn() },
        getErrorMessage: (err) => err.message,
    };
}

describe('initUdp error tracker', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('sets up a new error tracker, and its daily reset', () => {
        const settings = makeSettings();

        initUdp(settings);

        expect(settings.errorTracker).toBeInstanceOf(ErrorTracker);
        expect(setupErrorCounterReset).toHaveBeenCalledTimes(1);
    });

    test('replaces an error tracker there is, unless told to keep it', () => {
        const settings = makeSettings();
        const earlier = { counts: 'of the day' };
        settings.errorTracker = earlier;

        initUdp(settings);

        expect(settings.errorTracker).not.toBe(earlier);
    });

    test("keeps the error tracker there is, with the day's counts, when told to", () => {
        const settings = makeSettings();
        const earlier = { counts: 'of the day' };
        settings.errorTracker = earlier;

        initUdp(settings, { keepErrorTracker: true });

        expect(settings.errorTracker).toBe(earlier);
        expect(ErrorTracker).not.toHaveBeenCalled();
        expect(setupErrorCounterReset).toHaveBeenCalledTimes(1);
    });

    test('sets up an error tracker when told to keep one but there is none', () => {
        const settings = makeSettings();

        initUdp(settings, { keepErrorTracker: true });

        expect(settings.errorTracker).toBeInstanceOf(ErrorTracker);
    });
});

describe('initUdp event counters', () => {
    const PERF_MONITOR = 'Butler-SOS.logEvents.enginePerformanceMonitor';
    const EVENTS = 'Butler-SOS.qlikSenseEvents';

    /**
     * Sets up the counters with these settings.
     *
     * @param {object} values - The settings, by path
     * @returns {object} The settings stand-in, with the counters on it
     */
    function initWith(values) {
        const settings = makeSettings();
        settings.config.get.mockImplementation((path) => values[path]);
        settings.logger.warn = jest.fn();
        initUdp(settings);
        return settings;
    }

    const rejectedWarnings = (settings) =>
        settings.logger.warn.mock.calls.filter(([line]) =>
            line.includes('Rejected performance events are not counted')
        );

    /** What has to be on for each kind of counters. */
    const STORE = ['Butler-SOS.influxdbConfig.enable', `${EVENTS}.influxdb.enable`];
    const ALL_ON = Object.fromEntries(
        [
            ...STORE,
            `${EVENTS}.eventCount.enable`,
            `${EVENTS}.rejectedEventCount.enable`,
            `${PERF_MONITOR}.enable`,
            `${PERF_MONITOR}.trackRejectedEvents.enable`,
        ].map((setting) => [setting, true])
    );

    test('makes counters for each kind of event that is counted and can be stored', () => {
        const settings = initWith(ALL_ON);

        expect(settings.udpEvents).toBeInstanceOf(UdpEvents);
        expect(settings.rejectedEvents).toBeInstanceOf(UdpEvents);
        expect(rejectedWarnings(settings)).toEqual([]);
    });

    test.each(STORE)('makes no counters when %s is off, as nothing would store them', (setting) => {
        const settings = initWith({ ...ALL_ON, [setting]: false });

        expect(settings.udpEvents).toBeNull();
        expect(settings.rejectedEvents).toBeNull();
    });

    test('makes the counters for each kind on their own', () => {
        const onlyRejected = initWith({ ...ALL_ON, [`${EVENTS}.eventCount.enable`]: false });
        const onlyEvents = initWith({ ...ALL_ON, [`${EVENTS}.rejectedEventCount.enable`]: false });

        expect(onlyRejected.udpEvents).toBeNull();
        expect(onlyRejected.rejectedEvents).toBeInstanceOf(UdpEvents);
        expect(onlyEvents.udpEvents).toBeInstanceOf(UdpEvents);
        expect(onlyEvents.rejectedEvents).toBeNull();
    });

    test.each([`${EVENTS}.rejectedEventCount.enable`, ...STORE])(
        'says once that rejected performance events are not counted while %s is off',
        (setting) => {
            const settings = initWith({ ...ALL_ON, [setting]: false });

            expect(rejectedWarnings(settings)).toEqual([
                [
                    `CONFIG: Rejected performance events are not counted. ${PERF_MONITOR}.trackRejectedEvents.enable is on, but also needs ${setting} to be on.`,
                ],
            ]);
        }
    );

    test.each([`${PERF_MONITOR}.trackRejectedEvents.enable`, `${PERF_MONITOR}.enable`])(
        'says nothing about it when %s is off too',
        (setting) => {
            const settings = initWith({
                ...ALL_ON,
                [`${EVENTS}.rejectedEventCount.enable`]: false,
                [setting]: false,
            });

            expect(rejectedWarnings(settings)).toEqual([]);
        }
    );
});

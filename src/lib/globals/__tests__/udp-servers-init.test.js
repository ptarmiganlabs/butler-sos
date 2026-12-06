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

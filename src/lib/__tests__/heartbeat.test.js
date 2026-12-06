import { jest, describe, test, afterEach, beforeEach } from '@jest/globals';

// Mock dependencies
jest.unstable_mockModule('@breejs/later', () => ({
    default: {
        parse: {
            text: jest.fn().mockReturnValue({}),
        },
        setInterval: jest.fn((callback) => {
            // Don't immediately invoke callback to avoid the error
            // Just return the timer object
            return { clear: jest.fn() };
        }),
    },
}));

jest.unstable_mockModule('axios', () => ({
    default: {
        get: jest.fn(),
    },
}));

// Import mocked modules
const later = (await import('@breejs/later')).default;
const axios = (await import('axios')).default;

// Import the module to test
const { setupHeartbeatTimer } = await import('../heartbeat.js');

describe('heartbeat', () => {
    // Create mock config and logger
    const mockConfig = {
        get: jest.fn(),
    };

    const mockLogger = {
        debug: jest.fn(),
        error: jest.fn(),
    };

    beforeEach(() => {
        // Setup mock config values
        mockConfig.get.mockImplementation((path) => {
            if (path === 'Butler-SOS.heartbeat.remoteURL') {
                return 'https://example.com/heartbeat';
            } else if (path === 'Butler-SOS.heartbeat.frequency') {
                return 'every 5 minutes';
            }
            return undefined;
        });

        // Setup axios mock response
        axios.get.mockResolvedValue({ status: 200 });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('should setup heartbeat timer and make initial call', async () => {
        // Call the function under test
        setupHeartbeatTimer(mockConfig, mockLogger);

        // Wait for promises to resolve
        await new Promise(process.nextTick);

        // Verify later.parse.text was called with the correct frequency
        expect(later.parse.text).toHaveBeenCalledWith('every 5 minutes');

        // Verify later.setInterval was called
        expect(later.setInterval).toHaveBeenCalled();

        // Verify the initial ping was made
        expect(axios.get).toHaveBeenCalledWith('https://example.com/heartbeat');

        // Verify debug logs were made
        expect(mockLogger.debug).toHaveBeenCalledWith(
            expect.stringContaining('HEARTBEAT: Setting up heartbeat to remote')
        );
        expect(mockLogger.debug).toHaveBeenCalledWith(
            expect.stringContaining('HEARTBEAT: Sent heartbeat to')
        );
    });

    test('should log error when axios request fails', async () => {
        // Setup axios to reject
        const error = new Error('Network error');
        axios.get.mockRejectedValueOnce(error);

        // Call the function under test
        setupHeartbeatTimer(mockConfig, mockLogger);

        // Wait for promises to resolve
        await new Promise(process.nextTick);

        // Verify error was logged
        expect(mockLogger.error).toHaveBeenCalledWith(
            expect.stringContaining('HEARTBEAT: Error sending heartbeat')
        );
    });

    // #1546: heartbeat services put the check's secret in the URL: in the path (a healthchecks.io
    // ping id, an Uptime Kuma push token), in the query string, or as a user name and password.
    // The log shows only the scheme, host and port.
    describe('never logs the secret parts of the heartbeat URL (#1546)', () => {
        const useRemoteURL = (url) => {
            mockConfig.get.mockImplementation((path) => {
                if (path === 'Butler-SOS.heartbeat.remoteURL') return url;
                if (path === 'Butler-SOS.heartbeat.frequency') return 'every 5 minutes';
                return undefined;
            });
        };
        const loggedText = () =>
            JSON.stringify([...mockLogger.debug.mock.calls, ...mockLogger.error.mock.calls]);

        test.each([
            ['a secret in the path', 'https://hc-ping.example/SECRET-1546-PATH'],
            ['a secret in the query string', 'https://hc-ping.example/ping?key=SECRET-1546-QUERY'],
            ['a user name and password', 'https://user:SECRET-1546-PASS@hc-ping.example/'],
        ])('a URL with %s is logged as its host only', async (_name, url) => {
            useRemoteURL(url);

            setupHeartbeatTimer(mockConfig, mockLogger);
            await new Promise(process.nextTick);

            // The heartbeat still goes to the whole URL.
            expect(axios.get).toHaveBeenCalledWith(url);

            expect(loggedText()).not.toContain('SECRET-1546');
            expect(mockLogger.debug).toHaveBeenCalledWith(
                expect.stringContaining(
                    'HEARTBEAT: Setting up heartbeat to remote: https://hc-ping.example'
                )
            );
            expect(mockLogger.debug).toHaveBeenCalledWith(
                expect.stringContaining('HEARTBEAT: Sent heartbeat to https://hc-ping.example')
            );
        });

        test('a URL with only a host is logged in full', async () => {
            useRemoteURL('https://hc-ping.example:8443');

            setupHeartbeatTimer(mockConfig, mockLogger);
            await new Promise(process.nextTick);

            expect(mockLogger.debug).toHaveBeenCalledWith(
                'HEARTBEAT: Sent heartbeat to https://hc-ping.example:8443'
            );
        });

        test('a URL whose scheme has no origin is logged by its scheme and host', async () => {
            useRemoteURL('foo://hc-ping.example:99/SECRET-1546-PATH');

            setupHeartbeatTimer(mockConfig, mockLogger);
            await new Promise(process.nextTick);

            expect(loggedText()).not.toContain('SECRET-1546');
            expect(mockLogger.debug).toHaveBeenCalledWith(
                'HEARTBEAT: Setting up heartbeat to remote: foo://hc-ping.example:99 (rest of the URL is not logged)'
            );
        });

        test('a URL that cannot be parsed is not logged at all', async () => {
            useRemoteURL('SECRET-1546-not-a-url');
            axios.get.mockRejectedValueOnce(new Error('Invalid URL'));

            setupHeartbeatTimer(mockConfig, mockLogger);
            await new Promise(process.nextTick);

            expect(loggedText()).not.toContain('SECRET-1546');
            expect(mockLogger.debug).toHaveBeenCalledWith(
                expect.stringContaining('HEARTBEAT: Setting up heartbeat to remote: ')
            );
        });
    });

    test('should log error when setup fails', () => {
        // Force a setup error
        const mockError = new Error('Configuration error');
        mockConfig.get.mockImplementation(() => {
            throw mockError;
        });

        // Call the function under test
        setupHeartbeatTimer(mockConfig, mockLogger);

        // Verify error was logged
        expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining('HEARTBEAT: Error'));
    });
});

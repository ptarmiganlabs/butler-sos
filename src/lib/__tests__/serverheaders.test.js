import { jest, describe, test, beforeEach, afterEach } from '@jest/globals';

jest.unstable_mockModule('../../globals.js', () => ({
    default: {
        logger: {
            debug: jest.fn(),
            error: jest.fn(),
        },
    },
}));
const globals = (await import('../../globals.js')).default;

// Import the module under test
const { getServerHeaders, serverForLog } = await import('../serverheaders.js');

describe('serverheaders', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('should return empty object when server has no headers', () => {
        // Setup test data
        const server = {
            serverName: 'Test Server',
        };

        // Call the function being tested
        const result = getServerHeaders(server);

        // Expectations
        expect(result).toEqual({});
        expect(globals.logger.debug).toHaveBeenCalledWith(
            expect.stringContaining('Additional headers for server Test Server')
        );
    });

    test('should return correct headers for server with custom headers', () => {
        // Setup test data
        const server = {
            serverName: 'Test Server 2',
            headers: {
                'X-API-Key': 'test-api-key',
                'Content-Type': 'application/json',
                Authorization: 'Bearer token123',
            },
        };

        // Call the function being tested
        const result = getServerHeaders(server);

        // Expectations
        expect(result).toEqual({
            'X-API-Key': 'test-api-key',
            'Content-Type': 'application/json',
            Authorization: 'Bearer token123',
        });

        // Verify debug logs
        expect(globals.logger.debug).toHaveBeenCalledWith(
            expect.stringContaining('Additional headers for server Test Server 2')
        );
    });

    test('should handle null headers properly', () => {
        // Setup test data
        const server = {
            serverName: 'Test Server 3',
            headers: null,
        };

        // Call the function being tested
        const result = getServerHeaders(server);

        // Expectations
        expect(result).toEqual({});
    });

    // #1546: these headers usually authenticate to Qlik Sense, so their values must never reach
    // the log. Their names may, so the log still says which headers are sent.
    test('logs header names, never header values (#1546)', () => {
        const server = {
            serverName: 'Test Server 4',
            headers: {
                Authorization: 'Bearer SECRET-1546-AUTH',
                'X-Qlik-User': 'UserDirectory=CORP; UserId=SECRET-1546-USER',
            },
        };

        const result = getServerHeaders(server);

        // The values are still returned, to be sent with the requests.
        expect(result).toEqual(server.headers);

        const logged = JSON.stringify(globals.logger.debug.mock.calls);
        expect(logged).not.toContain('SECRET-1546');
        expect(logged).toContain('Authorization');
        expect(logged).toContain('X-Qlik-User');
        expect(globals.logger.debug).toHaveBeenCalledWith(
            expect.stringContaining('Additional headers for server Test Server 4')
        );
    });

    test('should return empty array and log error when exception occurs', () => {
        // Setup test data to cause an error
        const server = undefined;

        // Call the function being tested
        const result = getServerHeaders(server);

        // Expectations
        expect(result).toEqual([]);
        expect(globals.logger.error).toHaveBeenCalledWith(expect.stringContaining('SERVERTAGS:'));
    });
});

// #1546: the health check and the Prometheus setup log each server's config entry. Its header
// values usually authenticate to Qlik Sense, so the logged copy keeps only the header names.
describe('serverForLog', () => {
    test('replaces the header values with the header names', () => {
        const server = {
            serverName: 'sense1',
            host: 'sense1.example.com:4747',
            serverTags: { env: 'prod' },
            headers: { Authorization: 'Bearer SECRET-1546', 'X-Qlik-User': 'SECRET-1546-USER' },
        };

        expect(serverForLog(server)).toEqual({
            serverName: 'sense1',
            host: 'sense1.example.com:4747',
            serverTags: { env: 'prod' },
            headers: ['Authorization', 'X-Qlik-User'],
        });
        expect(JSON.stringify(serverForLog(server))).not.toContain('SECRET-1546');
    });

    test('leaves the server entry it was given unchanged', () => {
        const server = { serverName: 'sense1', headers: { Authorization: 'Bearer SECRET-1546' } };

        serverForLog(server);

        expect(server.headers).toEqual({ Authorization: 'Bearer SECRET-1546' });
    });

    test.each([
        ['no headers', { serverName: 'sense1' }],
        ['null headers', { serverName: 'sense1', headers: null }],
    ])('returns a server entry with %s as it is', (_name, server) => {
        expect(serverForLog(server)).toEqual(server);
    });

    test.each([null, undefined, 'sense1', 42])('never throws, even for %p', (server) => {
        expect(() => serverForLog(server)).not.toThrow();
        expect(serverForLog(server)).toBe(server);
    });
});

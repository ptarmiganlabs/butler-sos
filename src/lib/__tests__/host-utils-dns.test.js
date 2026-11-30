import { jest, describe, test, expect, beforeEach } from '@jest/globals';

// Create the mock function OUTSIDE the factory so every import site shares the same reference.
const mockLookup = jest.fn();

jest.unstable_mockModule('node:dns/promises', () => ({
    default: { lookup: mockLookup },
    lookup: mockLookup,
}));

// Mutable, so a test can take the logger away, as it is while the config is checked.
const mockGlobals = { logger: { warn: jest.fn() } };

jest.unstable_mockModule('../../globals.js', () => ({
    default: mockGlobals,
}));

const { resolvesToIpAddress, verifyHost } = await import('../host-utils.js');

describe('host-utils – hostname DNS resolution', () => {
    beforeEach(() => {
        mockLookup.mockReset();
    });

    test('returns true when a hostname resolves to an IPv4 address', async () => {
        mockLookup.mockResolvedValue({ address: '93.184.216.34', family: 4 });

        await expect(resolvesToIpAddress('example.com')).resolves.toBe(true);
        expect(mockLookup).toHaveBeenCalledWith('example.com', { family: 4 });
    });

    test('returns false when dns.lookup rejects', async () => {
        mockLookup.mockRejectedValue(new Error('ENOTFOUND'));

        await expect(resolvesToIpAddress('nonexistent.invalid')).resolves.toBe(false);
    });

    test('reports a failed lookup before logging is set up, instead of throwing', async () => {
        // The config checks run before the logger exists. A host that did not resolve used to
        // end Butler SOS with "Cannot read properties of undefined (reading 'warn')" and a crash
        // dump, instead of the report saying the host does not resolve.
        const { logger } = mockGlobals;
        mockGlobals.logger = undefined;
        mockLookup.mockRejectedValue(new Error('ENOTFOUND'));

        try {
            await expect(verifyHost('qlik.corp.invalid', 4242)).resolves.toEqual({
                resolvesToIp: false,
                tcpReachable: null,
            });
        } finally {
            mockGlobals.logger = logger;
        }
    });
});

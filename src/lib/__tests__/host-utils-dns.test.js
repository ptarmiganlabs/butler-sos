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

    describe('for a caller that must print nothing and not wait long', () => {
        test('logs nothing about a failed lookup when told to be quiet', async () => {
            mockGlobals.logger.warn.mockClear();
            mockLookup.mockRejectedValue(new Error('ENOTFOUND'));

            await expect(
                verifyHost('qlik.corp.invalid', 4242, undefined, { quiet: true })
            ).resolves.toEqual({ resolvesToIp: false, tcpReachable: null });
            expect(mockGlobals.logger.warn).not.toHaveBeenCalled();
        });

        test('still logs a failed lookup otherwise', async () => {
            mockGlobals.logger.warn.mockClear();
            mockLookup.mockRejectedValue(new Error('ENOTFOUND'));

            await verifyHost('qlik.corp.invalid', 4242);
            expect(mockGlobals.logger.warn).toHaveBeenCalledTimes(1);
        });

        test('gives up on a lookup that takes longer than it may', async () => {
            jest.useFakeTimers();
            try {
                mockLookup.mockReturnValue(new Promise(() => {}));
                const pending = verifyHost('hung.example.com', 4242, undefined, {
                    lookupTimeoutMs: 2000,
                });

                await jest.advanceTimersByTimeAsync(2000);

                await expect(pending).resolves.toEqual({
                    resolvesToIp: false,
                    tcpReachable: null,
                    lookupTimedOut: true,
                });
            } finally {
                jest.useRealTimers();
            }
        });

        test('uses an answer that comes within the time, and leaves no timer behind', async () => {
            jest.useFakeTimers();
            try {
                mockLookup.mockResolvedValue({ address: '93.184.216.34', family: 4 });

                await expect(
                    verifyHost('example.com', null, undefined, { lookupTimeoutMs: 2000 })
                ).resolves.toEqual({ resolvesToIp: true, tcpReachable: null });
                expect(jest.getTimerCount()).toBe(0);
            } finally {
                jest.useRealTimers();
            }
        });

        test('a failure after the time is up goes nowhere', async () => {
            jest.useFakeTimers();
            try {
                let fail;
                mockLookup.mockReturnValue(
                    new Promise((_resolve, reject) => {
                        fail = reject;
                    })
                );
                const pending = verifyHost('late-failure.example.com', null, undefined, {
                    lookupTimeoutMs: 1000,
                });
                await jest.advanceTimersByTimeAsync(1000);
                await expect(pending).resolves.toEqual(
                    expect.objectContaining({ lookupTimedOut: true })
                );

                // Would be an unhandled rejection, which fails the run, if nothing caught it.
                fail(new Error('ENOTFOUND'));
                await Promise.resolve();
            } finally {
                jest.useRealTimers();
            }
        });

        test('a host has one lookup at a time, which later callers wait on', async () => {
            // A lookup holds a threadpool thread until the resolver gives up. Checking a host
            // again while its lookup hangs must not start another.
            jest.useFakeTimers();
            try {
                let answer;
                mockLookup.mockReturnValue(
                    new Promise((resolve) => {
                        answer = resolve;
                    })
                );
                const options = { lookupTimeoutMs: 1000 };

                const first = verifyHost('stuck.example.com', null, undefined, options);
                await jest.advanceTimersByTimeAsync(1000);
                await expect(first).resolves.toEqual(
                    expect.objectContaining({ lookupTimedOut: true })
                );

                // Still running: the next caller waits on it, and gives up the same way.
                const second = verifyHost('stuck.example.com', null, undefined, options);
                const third = verifyHost('stuck.example.com', null, undefined, options);
                await jest.advanceTimersByTimeAsync(1000);
                await expect(second).resolves.toEqual(
                    expect.objectContaining({ lookupTimedOut: true })
                );
                await expect(third).resolves.toEqual(
                    expect.objectContaining({ lookupTimedOut: true })
                );
                expect(mockLookup).toHaveBeenCalledTimes(1);

                // Once it has answered, a later caller looks up afresh.
                answer({ address: '93.184.216.34', family: 4 });
                await jest.advanceTimersByTimeAsync(0);
                mockLookup.mockResolvedValue({ address: '93.184.216.35', family: 4 });
                await expect(
                    verifyHost('stuck.example.com', null, undefined, options)
                ).resolves.toEqual({ resolvesToIp: true, tcpReachable: null });
                expect(mockLookup).toHaveBeenCalledTimes(2);
            } finally {
                jest.useRealTimers();
            }
        });

        test('a lookup stuck far past the time limit is replaced by a fresh one', async () => {
            // The resolver may have recovered while the first lookup still hangs.
            jest.useFakeTimers();
            try {
                mockLookup.mockReturnValueOnce(new Promise(() => {}));
                const options = { lookupTimeoutMs: 1000 };

                const first = verifyHost('stale.example.com', null, undefined, options);
                await jest.advanceTimersByTimeAsync(1000);
                await expect(first).resolves.toEqual(
                    expect.objectContaining({ lookupTimedOut: true })
                );

                // Within six time limits, a later caller still waits on the stuck lookup.
                const waiting = verifyHost('stale.example.com', null, undefined, options);
                await jest.advanceTimersByTimeAsync(1000);
                await expect(waiting).resolves.toEqual(
                    expect.objectContaining({ lookupTimedOut: true })
                );
                expect(mockLookup).toHaveBeenCalledTimes(1);

                // After that, it is taken to be stuck and a fresh lookup is started.
                await jest.advanceTimersByTimeAsync(4000);
                mockLookup.mockResolvedValueOnce({ address: '93.184.216.34', family: 4 });
                await expect(
                    verifyHost('stale.example.com', null, undefined, options)
                ).resolves.toEqual({ resolvesToIp: true, tcpReachable: null });
                expect(mockLookup).toHaveBeenCalledTimes(2);
            } finally {
                jest.useRealTimers();
            }
        });

        test('a caller that joins a running lookup gets its answer', async () => {
            let answer;
            mockLookup.mockReturnValue(
                new Promise((resolve) => {
                    answer = resolve;
                })
            );
            const options = { lookupTimeoutMs: 1000 };

            const first = verifyHost('shared.example.com', null, undefined, options);
            const second = verifyHost('shared.example.com', null, undefined, options);
            answer({ address: '93.184.216.34', family: 4 });

            await expect(first).resolves.toEqual({ resolvesToIp: true, tcpReachable: null });
            await expect(second).resolves.toEqual({ resolvesToIp: true, tcpReachable: null });
            expect(mockLookup).toHaveBeenCalledTimes(1);
        });

        test('a lookup that throws is a failed lookup, and the next one starts afresh', async () => {
            mockLookup.mockImplementationOnce(() => {
                throw new Error('resolver exploded');
            });
            const options = { lookupTimeoutMs: 1000, quiet: true };

            await expect(
                verifyHost('throws.example.com', null, undefined, options)
            ).resolves.toEqual({ resolvesToIp: false, tcpReachable: null });

            mockLookup.mockResolvedValueOnce({ address: '93.184.216.34', family: 4 });
            await expect(
                verifyHost('throws.example.com', null, undefined, options)
            ).resolves.toEqual({ resolvesToIp: true, tcpReachable: null });
        });

        test('lookups without a time limit are not shared', async () => {
            mockLookup.mockResolvedValue({ address: '93.184.216.34', family: 4 });

            await Promise.all([
                verifyHost('startup.example.com', null),
                verifyHost('startup.example.com', null),
            ]);
            expect(mockLookup).toHaveBeenCalledTimes(2);
        });
    });
});

import dns from 'node:dns/promises';
import net from 'node:net';

import globals from '../globals.js';

export const hostnamePattern =
    /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/u;

/**
 * Tests whether a value is a syntactically valid hostname.
 *
 * @param {string} value - Value to validate
 * @returns {boolean} True if the value is a valid hostname
 */
export function isValidHostname(value) {
    return typeof value === 'string' && hostnamePattern.test(value.trim());
}

/**
 * Tests whether a host string is an IPv4 literal or resolves to an IPv4 address.
 * Optionally verifies that a TCP port on the resolved IPv4 address is reachable.
 *
 * @param {string} host - IPv4 address or hostname to validate
 * @param {boolean} [verifyTcpReachability] - When true, verify the resolved IPv4/port using TCP
 * @param {number|null} [port] - TCP port to verify when verifyTcpReachability is true
 * @param {number} [timeoutMs] - Timeout used for TCP reachability checks
 * @returns {Promise<boolean>} True if the host resolves to an IPv4 address and optional TCP check succeeds
 */
export async function resolvesToIpAddress(
    host,
    verifyTcpReachability = false,
    port = null,
    timeoutMs = 5000
) {
    if (typeof host !== 'string') {
        return false;
    }

    const trimmedHost = host.trim();

    if (trimmedHost.length === 0) {
        return false;
    }

    let resolvedAddress = trimmedHost;
    const ipVersion = net.isIP(trimmedHost);

    if (ipVersion === 0) {
        if (!isValidHostname(trimmedHost)) {
            return false;
        }

        try {
            const lookupResult = await dns.lookup(trimmedHost, { family: 4 });
            resolvedAddress = lookupResult.address;
        } catch (err) {
            globals.logger?.warn(
                `HOST-UTIL: DNS lookup failed for "${trimmedHost}": ${err.message}`
            );
            return false;
        }
    } else if (ipVersion !== 4) {
        return false;
    }

    if (net.isIP(resolvedAddress) !== 4) {
        return false;
    }

    if (verifyTcpReachability === false) {
        return true;
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new TypeError(
            'A valid TCP port must be provided when verifyTcpReachability is enabled.'
        );
    }

    return new Promise((resolve) => {
        const socket = net.createConnection({
            host: resolvedAddress,
            port,
        });

        /**
         * Removes listeners and closes the TCP socket.
         *
         * @returns {void}
         */
        const cleanup = () => {
            socket.removeAllListeners();
            socket.destroy();
        };

        socket.setTimeout(timeoutMs);

        socket.once('connect', () => {
            cleanup();
            resolve(true);
        });

        socket.once('timeout', () => {
            cleanup();
            resolve(false);
        });

        socket.once('error', () => {
            cleanup();
            resolve(false);
        });
    });
}

/** What {@link lookupWithin} gives when the lookup takes longer than it may. */
const LOOKUP_TIMED_OUT = Symbol('lookup timed out');

/**
 * The lookups given a time limit that have not finished yet, by host name.
 *
 * A lookup runs on one of libuv's few threadpool threads (4 by default) until the operating
 * system's resolver answers or gives up, which can take far longer than the caller waits. A
 * caller that checks the same host again and again against a resolver that hangs would start a
 * lookup each time, and could hold every thread, stalling file and crypto work for the whole of
 * Butler SOS. So a host has at most one such lookup at a time, and a later caller waits on it.
 *
 * A lookup still running after {@link STALE_AFTER_TIMEOUTS} times the caller's time limit is
 * taken to be stuck, and the next caller starts a fresh one, so that a resolver that has
 * recovered is asked again. The stuck one keeps its thread until it returns, so a host that keeps
 * hanging holds at most one more thread for each such period.
 *
 * @type {Map<string, {startedAt: number, lookup: Promise<{address: string}>}>}
 */
const pendingLookups = new Map();

/** How many of the caller's time limits a shared lookup may run before a fresh one replaces it. */
const STALE_AFTER_TIMEOUTS = 6;

/**
 * Looks a host name up as IPv4, sharing a lookup still running for the same host.
 *
 * @param {string} host - The host name.
 * @param {number} timeoutMs - How long the caller waits, which decides when a running lookup is
 *     taken to be stuck.
 * @returns {Promise<{address: string}>} The address.
 * @throws {Error} When the lookup fails.
 */
function sharedLookup(host, timeoutMs) {
    const pending = pendingLookups.get(host);
    if (pending && Date.now() - pending.startedAt < timeoutMs * STALE_AFTER_TIMEOUTS) {
        return pending.lookup;
    }

    const entry = { startedAt: Date.now() };
    // A lookup that throws rather than rejects is a failed lookup too.
    entry.lookup = Promise.resolve()
        .then(() => dns.lookup(host, { family: 4 }))
        .finally(() => {
            // A stuck lookup that has been replaced leaves its replacement in place.
            if (pendingLookups.get(host) === entry) pendingLookups.delete(host);
        });
    // A failure that comes after every caller has stopped waiting has no one to go to.
    entry.lookup.catch(() => {});
    pendingLookups.set(host, entry);
    return entry.lookup;
}

/**
 * Looks a host name up as IPv4, giving up after a time when one is given.
 *
 * A lookup cannot be cancelled: one that is given up on finishes in the background, and its
 * result is dropped. A lookup with a time limit is shared with other callers looking up the same
 * host while it runs (see {@link pendingLookups}).
 *
 * @param {string} host - The host name.
 * @param {number} [timeoutMs] - How long to wait. Without it, as long as the lookup takes.
 * @returns {Promise<{address: string}|typeof LOOKUP_TIMED_OUT>} The address, or
 *     {@link LOOKUP_TIMED_OUT}.
 * @throws {Error} When the lookup fails within the time.
 */
async function lookupWithin(host, timeoutMs) {
    if (typeof timeoutMs !== 'number') return dns.lookup(host, { family: 4 });

    const lookup = sharedLookup(host, timeoutMs);

    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve(LOOKUP_TIMED_OUT), timeoutMs);
        // A slow lookup must not keep the process alive once nothing else does.
        timer.unref?.();
    });
    try {
        return await Promise.race([lookup, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Looks a host name up for {@link verifyHost}.
 *
 * @param {string} host - The host name, trimmed.
 * @param {number} [lookupTimeoutMs] - How long to wait, as in {@link verifyHost}.
 * @param {boolean} quiet - Log nothing about a failed lookup.
 * @returns {Promise<{address: string}|{failed: {resolvesToIp: false, tcpReachable: null, lookupTimedOut?: true}}>}
 *     The address, or what `verifyHost` returns when there is none.
 */
async function lookUpHost(host, lookupTimeoutMs, quiet) {
    try {
        const lookupResult = await lookupWithin(host, lookupTimeoutMs);
        if (lookupResult === LOOKUP_TIMED_OUT) {
            return { failed: { resolvesToIp: false, tcpReachable: null, lookupTimedOut: true } };
        }
        return { address: lookupResult.address };
    } catch (err) {
        // The config checks call this before logging is set up, and report the failed lookup
        // themselves.
        if (!quiet) {
            globals.logger?.warn(`HOST-UTIL: DNS lookup failed for "${host}": ${err.message}`);
        }
        return { failed: { resolvesToIp: false, tcpReachable: null } };
    }
}

/**
 * Verifies a host resolves to IPv4 and optionally checks TCP reachability in a single pass.
 * Performs DNS lookup once and reuses the resolved IP for TCP verification.
 *
 * @param {string} host - IPv4 address or hostname to validate
 * @param {number|null} [port] - TCP port to verify (null skips TCP check)
 * @param {number} [timeoutMs] - Timeout for TCP reachability check
 * @param {object} [options] - Options.
 * @param {boolean} [options.quiet] - Log nothing about a failed lookup, for a caller that reports
 *     it itself and must print nothing.
 * @param {number} [options.lookupTimeoutMs] - How long to wait for the host name lookup. Without
 *     it, the lookup takes as long as the operating system's resolver does. A lookup that takes
 *     longer is counted as not resolving, with `lookupTimedOut` true.
 * @returns {Promise<{resolvesToIp: boolean, tcpReachable: boolean | null, lookupTimedOut?: true}>}
 *     Object with DNS resolution and TCP reachability results
 */
export async function verifyHost(host, port = null, timeoutMs = 5000, options = {}) {
    const { quiet = false, lookupTimeoutMs } = options;
    if (typeof host !== 'string') {
        return { resolvesToIp: false, tcpReachable: null };
    }

    const trimmedHost = host.trim();

    if (trimmedHost.length === 0) {
        return { resolvesToIp: false, tcpReachable: null };
    }

    let resolvedAddress = trimmedHost;
    const ipVersion = net.isIP(trimmedHost);

    if (ipVersion === 0) {
        if (!isValidHostname(trimmedHost)) {
            return { resolvesToIp: false, tcpReachable: null };
        }

        const lookup = await lookUpHost(trimmedHost, lookupTimeoutMs, quiet);
        if (lookup.failed) return lookup.failed;
        resolvedAddress = lookup.address;
    } else if (ipVersion !== 4) {
        return { resolvesToIp: false, tcpReachable: null };
    }

    if (net.isIP(resolvedAddress) !== 4) {
        return { resolvesToIp: false, tcpReachable: null };
    }

    if (port === null) {
        return { resolvesToIp: true, tcpReachable: null };
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new TypeError(
            'A valid port must be provided when TCP reachability check is requested.'
        );
    }

    const tcpReachable = await new Promise((resolve) => {
        const socket = net.createConnection({
            host: resolvedAddress,
            port,
        });

        /**
         * Removes listeners and closes the TCP socket.
         *
         * @returns {void}
         */
        const cleanup = () => {
            socket.removeAllListeners();
            socket.destroy();
        };

        socket.setTimeout(timeoutMs);

        socket.once('connect', () => {
            cleanup();
            resolve(true);
        });

        socket.once('timeout', () => {
            cleanup();
            resolve(false);
        });

        socket.once('error', () => {
            cleanup();
            resolve(false);
        });
    });

    return { resolvesToIp: true, tcpReachable };
}

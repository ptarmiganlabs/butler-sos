/**
 * Gets the pinned WinSW release asset for a Windows build: downloaded from GitHub with retries,
 * or, when every download fails, from a copy kept on the build runner.
 *
 * Whatever the source, the file's SHA-256 must be the one pinned in
 * `src/lib/windows-service/winsw.js`. A download or a cached copy with any other digest is never
 * written to the build. `scripts/fetch-winsw.mjs` is the command that runs this.
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
    WINSW_SHA256,
    WINSW_URL,
    WINSW_VERSION,
    isPinnedWinsw,
    sha256Hex,
} from '../../src/lib/windows-service/winsw.js';

/**
 * The environment variable that names a folder on the build runner, outside the checkout, where a
 * copy of WinSW is kept for when GitHub's release download fails.
 */
export const WINSW_CACHE_DIR_VARIABLE = 'BUTLER_SOS_WINSW_CACHE_DIR';

/**
 * How long to wait before each retry, in milliseconds: four attempts in all, over about 17
 * seconds.
 */
export const RETRY_DELAYS_MS = [2000, 5000, 10000];

/**
 * How long one attempt may take, headers and body together, before it counts as a failed attempt
 * and is retried. The file is 0.6 MB, so a minute is ample, and a stalled connection does not hold
 * the build for Node's own five-minute timeouts four times over.
 */
export const ATTEMPT_TIMEOUT_MS = 60000;

/**
 * The name of the cached copy, keyed by the pinned digest, so that a copy of another WinSW release
 * in the same folder is never taken for this one.
 *
 * @param {string} cacheDir - The cache folder.
 * @returns {string} The cached copy's path.
 */
export function cachedWinswPath(cacheDir) {
    return join(cacheDir, `WinSW-${WINSW_VERSION}-${WINSW_SHA256}.exe`);
}

/**
 * Whether a failed download is worth trying again: the request did not complete, or GitHub
 * answered with a temporary error. GitHub's release download has answered with its own 6xx codes,
 * such as 618 "jwt:expired", which pass on a second try. A 403 is retried too: the download
 * redirects to a short-lived signed link, which answers 403 once it has expired.
 *
 * @param {number|undefined} status - The HTTP status, or undefined when no answer came.
 * @returns {boolean} True when a retry may succeed.
 */
export function isRetryableStatus(status) {
    if (status === undefined) return true;
    return status === 403 || status === 408 || status === 429 || status >= 500;
}

/**
 * Says why a request failed. Node's fetch puts the reason in the error's cause, and when a
 * connection fails on both IPv4 and IPv6, that cause can be an AggregateError with an empty
 * message but a code.
 *
 * @param {Error} err - The error.
 * @returns {string} The reason, never empty.
 */
export function describeFetchError(err) {
    return (
        err?.cause?.message ||
        err?.cause?.code ||
        err?.message ||
        err?.name ||
        'the request failed with no reason given'
    );
}

/**
 * Downloads WinSW once, giving up after a while.
 *
 * @param {typeof fetch} fetchImpl - The fetch function.
 * @param {number} timeoutMs - How long the attempt may take, body included.
 * @returns {Promise<{ bytes?: Buffer, status?: number, problem?: string }>} The bytes, or what
 *     went wrong, with the HTTP status when there was one.
 */
async function downloadOnce(fetchImpl, timeoutMs) {
    const signal = AbortSignal.timeout(timeoutMs);
    let response;
    try {
        response = await fetchImpl(WINSW_URL, { signal });
    } catch (err) {
        return {
            problem: signal.aborted
                ? `no answer within ${timeoutMs / 1000} s`
                : describeFetchError(err),
        };
    }
    if (!response.ok) {
        return {
            status: response.status,
            problem: `HTTP ${response.status} ${response.statusText}`.trim(),
        };
    }
    try {
        return { bytes: Buffer.from(await response.arrayBuffer()) };
    } catch (err) {
        // The connection broke, or the time ran out, while the body was read.
        return {
            problem: signal.aborted
                ? `no answer within ${timeoutMs / 1000} s`
                : describeFetchError(err),
        };
    }
}

/**
 * Downloads WinSW, retrying when the failure may be temporary.
 *
 * @param {object} io - What it uses.
 * @param {typeof fetch} io.fetchImpl - The fetch function.
 * @param {(ms: number) => Promise<void>} io.sleep - Waits.
 * @param {(line: string) => void} io.log - Prints a line.
 * @param {number[]} io.delaysMs - The wait before each retry.
 * @param {number} io.attemptTimeoutMs - How long one attempt may take.
 * @returns {Promise<{ bytes?: Buffer, problem?: string }>} The pinned file, or why there is none.
 */
async function download({ fetchImpl, sleep, log, delaysMs, attemptTimeoutMs }) {
    const attempts = delaysMs.length + 1;
    let last;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        last = await downloadOnce(fetchImpl, attemptTimeoutMs);
        if (last.bytes) {
            const digest = sha256Hex(last.bytes);
            if (digest === WINSW_SHA256) {
                return { bytes: last.bytes };
            }
            // A different file, not a passing error: another try would fetch the same one.
            return {
                problem: `the downloaded file's SHA-256 is ${digest}, and the pinned one is ${WINSW_SHA256}`,
            };
        }
        if (!isRetryableStatus(last.status)) {
            break;
        }
        if (attempt < attempts) {
            const wait = delaysMs[attempt - 1];
            log(
                `Fetching WinSW failed (${last.problem}), attempt ${attempt} of ${attempts}. Trying again in ${wait / 1000} s.`
            );
            await sleep(wait);
        }
    }
    return { problem: last.problem };
}

/**
 * Reads the runner's copy of WinSW, if there is one with the pinned digest.
 *
 * @param {string} cacheDir - The cache folder.
 * @param {(line: string) => void} log - Prints a line.
 * @returns {Promise<Buffer|null>} The file, or null when there is no usable copy.
 */
async function readCachedCopy(cacheDir, log) {
    const file = cachedWinswPath(cacheDir);
    let bytes;
    try {
        bytes = await readFile(file);
    } catch {
        log(`No copy of WinSW ${WINSW_VERSION} at ${file}.`);
        return null;
    }
    if (!isPinnedWinsw(bytes)) {
        log(`The copy at ${file} does not have the pinned SHA-256, so it was not used.`);
        return null;
    }
    return bytes;
}

/**
 * Keeps a copy of a downloaded WinSW in the cache folder. A copy already there with the pinned
 * digest is left alone. Otherwise the copy is written beside its final name and then renamed, so
 * a build that reads the folder at the same time never sees half a file, and the temporary file is
 * removed again if the rename fails. A failure here does not fail the build: the copy is only for
 * later builds.
 *
 * @param {string} cacheDir - The cache folder.
 * @param {Buffer} bytes - The pinned file.
 * @param {(line: string) => void} log - Prints a line.
 */
async function refreshCachedCopy(cacheDir, bytes, log) {
    const file = cachedWinswPath(cacheDir);
    try {
        if (isPinnedWinsw(await readFile(file))) {
            return;
        }
    } catch {
        // No copy yet.
    }
    const partial = `${file}.${process.pid}.partial`;
    try {
        await mkdir(cacheDir, { recursive: true });
        await writeFile(partial, bytes);
        await rename(partial, file);
        log(`Kept a copy of WinSW ${WINSW_VERSION} at ${file}.`);
    } catch (err) {
        await rm(partial, { force: true }).catch(() => {});
        log(`Could not keep a copy of WinSW at ${file}: ${err.message}. The build goes on.`);
    }
}

/**
 * Puts the pinned WinSW at a path for the build.
 *
 * 1. A file already there with the pinned digest is kept.
 * 2. Otherwise it is downloaded from GitHub, with retries on temporary failures. A successful
 *    download also refreshes the runner's copy, when a cache folder is set.
 * 3. When every download fails, the runner's copy is used, if it has the pinned digest.
 *
 * @param {object} options - Options.
 * @param {string} options.target - Where the build needs the file.
 * @param {string} [options.cacheDir] - The runner's cache folder, or none.
 * @param {typeof fetch} [options.fetchImpl] - The fetch function.
 * @param {(ms: number) => Promise<void>} [options.sleep] - Waits.
 * @param {(line: string) => void} [options.log] - Prints a line.
 * @param {number[]} [options.delaysMs] - The wait before each retry.
 * @param {number} [options.attemptTimeoutMs] - How long one attempt may take.
 * @returns {Promise<{ source: 'present'|'download'|'cache'|null, problem?: string }>} Where the
 *     file came from, or, with source null, why there is none.
 */
export async function obtainWinsw({
    target,
    cacheDir,
    fetchImpl = fetch,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log = console.log,
    delaysMs = RETRY_DELAYS_MS,
    attemptTimeoutMs = ATTEMPT_TIMEOUT_MS,
}) {
    try {
        if (isPinnedWinsw(await readFile(target))) {
            log(`WinSW ${WINSW_VERSION} is already at ${target}, with the pinned SHA-256.`);
            return { source: 'present' };
        }
        log(`The file at ${target} is not WinSW ${WINSW_VERSION} as released. Fetching it again.`);
    } catch {
        // Not there yet.
    }

    log(`Fetching ${WINSW_URL}`);
    const downloaded = await download({ fetchImpl, sleep, log, delaysMs, attemptTimeoutMs });
    if (downloaded.bytes) {
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, downloaded.bytes);
        log(`WinSW ${WINSW_VERSION} written to ${target}, SHA-256 ${WINSW_SHA256}.`);
        if (cacheDir) {
            await refreshCachedCopy(cacheDir, downloaded.bytes, log);
        }
        return { source: 'download' };
    }

    if (!cacheDir) {
        return {
            source: null,
            problem: `${downloaded.problem}. No cached copy to fall back on: set ${WINSW_CACHE_DIR_VARIABLE} to a folder on the build runner to keep one`,
        };
    }
    log(`Fetching WinSW failed: ${downloaded.problem}. Trying the cached copy.`);

    const cached = await readCachedCopy(cacheDir, log);
    if (!cached) {
        return {
            source: null,
            problem: `${downloaded.problem}, and there is no usable cached copy`,
        };
    }
    // The bytes that were checked are written, not the file copied again, which could have changed.
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, cached);
    log(
        `Used the cached copy ${cachedWinswPath(cacheDir)} instead, SHA-256 ${WINSW_SHA256}, written to ${target}.`
    );
    return { source: 'cache' };
}

import { jest, describe, expect, test, beforeEach, afterEach } from '@jest/globals';
import * as crypto from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Stands in for the WinSW release asset: the pinned digest is this file's, so the tests need
// neither the real 0.6 MB binary nor the network.
const PINNED = Buffer.from('the pinned WinSW release asset');
const OTHER = Buffer.from('some other file');
const sha256Hex = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

jest.unstable_mockModule('../../src/lib/windows-service/winsw.js', () => ({
    WINSW_VERSION: '2.12.0',
    WINSW_URL: 'https://github.example/winsw/WinSW.NET461.exe',
    WINSW_SHA256: sha256Hex(PINNED),
    sha256Hex,
    isPinnedWinsw: (bytes) => sha256Hex(bytes) === sha256Hex(PINNED),
}));

const { obtainWinsw, cachedWinswPath, describeFetchError, isRetryableStatus, RETRY_DELAYS_MS } =
    await import('../lib/winsw-fetch.mjs');

/**
 * A fetch that answers with each of the given answers in turn: an HTTP status, an Error to throw,
 * or a Buffer to return with status 200.
 *
 * @param {...(number|Error|Buffer)} answers - The answers, in order.
 * @returns {(url: string) => Promise<object>} The fetch function, with `calls` counting its calls.
 */
function fakeFetch(...answers) {
    const fn = async () => {
        const answer = answers[Math.min(fn.calls, answers.length - 1)];
        fn.calls += 1;
        if (answer instanceof Error) throw answer;
        if (Buffer.isBuffer(answer)) return new Response(answer, { status: 200 });
        // A plain object, as Response refuses a status above 599, and GitHub answers with 618.
        return { ok: false, status: answer, statusText: 'jwt:expired' };
    };
    fn.calls = 0;
    return fn;
}

describe('obtainWinsw', () => {
    let dir;
    let target;
    let cacheDir;
    let lines;
    let waits;
    const io = () => ({
        log: (line) => lines.push(line),
        sleep: async (ms) => {
            waits.push(ms);
        },
    });

    beforeEach(async () => {
        dir = await mkdtemp(join(tmpdir(), 'winsw-fetch-'));
        target = join(dir, 'build', 'winsw', 'WinSW.NET461.exe');
        cacheDir = join(dir, 'runner-cache');
        lines = [];
        waits = [];
    });

    afterEach(async () => {
        await rm(dir, { recursive: true, force: true });
    });

    test('keeps a file already there with the pinned digest, without fetching', async () => {
        await mkdir(join(dir, 'build', 'winsw'), { recursive: true });
        await writeFile(target, PINNED);
        const fetchImpl = fakeFetch(PINNED);

        expect(await obtainWinsw({ target, fetchImpl, ...io() })).toEqual({ source: 'present' });
        expect(fetchImpl.calls).toBe(0);
    });

    test('downloads the file, and refreshes the runner copy when a cache folder is set', async () => {
        const fetchImpl = fakeFetch(PINNED);

        expect(await obtainWinsw({ target, cacheDir, fetchImpl, ...io() })).toEqual({
            source: 'download',
        });
        expect(await readFile(target)).toEqual(PINNED);
        expect(await readFile(cachedWinswPath(cacheDir))).toEqual(PINNED);
        expect((await readdir(cacheDir)).filter((name) => name.endsWith('.partial'))).toEqual([]);
    });

    test("retries GitHub's 618 jwt:expired and a dropped connection, with growing waits", async () => {
        const fetchImpl = fakeFetch(618, new TypeError('fetch failed'), PINNED);

        expect(await obtainWinsw({ target, fetchImpl, ...io() })).toEqual({ source: 'download' });
        expect(fetchImpl.calls).toBe(3);
        expect(waits).toEqual(RETRY_DELAYS_MS.slice(0, 2));
        expect(lines.join('\n')).toContain('HTTP 618 jwt:expired');
        expect(lines.join('\n')).toContain('attempt 1 of 4');
    });

    test('gives up after four attempts, and says how to keep a cached copy', async () => {
        const fetchImpl = fakeFetch(503);

        const result = await obtainWinsw({ target, fetchImpl, ...io() });

        expect(result.source).toBeNull();
        expect(result.problem).toContain('HTTP 503');
        expect(result.problem).toContain('BUTLER_SOS_WINSW_CACHE_DIR');
        expect(fetchImpl.calls).toBe(4);
        expect(waits).toEqual(RETRY_DELAYS_MS);
        await expect(readFile(target)).rejects.toThrow();
    });

    test('gives up on an attempt that gets no answer in time, and tries again', async () => {
        let calls = 0;
        // Never answers until the attempt's signal ends it; the second attempt answers at once.
        const fetchImpl = (url, { signal }) => {
            calls += 1;
            if (calls > 1) return Promise.resolve(new Response(PINNED, { status: 200 }));
            return new Promise((_, reject) =>
                signal.addEventListener('abort', () => reject(signal.reason))
            );
        };

        expect(await obtainWinsw({ target, fetchImpl, attemptTimeoutMs: 50, ...io() })).toEqual({
            source: 'download',
        });
        expect(calls).toBe(2);
        expect(lines.join('\n')).toContain('no answer within 0.05 s');
    });

    test('does not retry a 404, which another try would not change', async () => {
        const fetchImpl = fakeFetch(404);

        expect((await obtainWinsw({ target, fetchImpl, ...io() })).source).toBeNull();
        expect(fetchImpl.calls).toBe(1);
        expect(waits).toEqual([]);
    });

    test('uses the runner copy when every download fails', async () => {
        await mkdir(cacheDir, { recursive: true });
        await writeFile(cachedWinswPath(cacheDir), PINNED);
        const fetchImpl = fakeFetch(618);

        expect(await obtainWinsw({ target, cacheDir, fetchImpl, ...io() })).toEqual({
            source: 'cache',
        });
        expect(fetchImpl.calls).toBe(4);
        expect(await readFile(target)).toEqual(PINNED);
        expect(lines.join('\n')).toContain('Used the cached copy');
    });

    test('ignores a runner copy whose digest is not the pinned one', async () => {
        await mkdir(cacheDir, { recursive: true });
        await writeFile(cachedWinswPath(cacheDir), OTHER);
        const fetchImpl = fakeFetch(618);

        const result = await obtainWinsw({ target, cacheDir, fetchImpl, ...io() });

        expect(result.source).toBeNull();
        expect(result.problem).toContain('no usable cached copy');
        expect(lines.join('\n')).toContain('does not have the pinned SHA-256');
        await expect(readFile(target)).rejects.toThrow();
    });

    test('refuses a download with another digest without retrying, then falls back on the runner copy', async () => {
        await mkdir(cacheDir, { recursive: true });
        await writeFile(cachedWinswPath(cacheDir), PINNED);
        const fetchImpl = fakeFetch(OTHER);

        expect(await obtainWinsw({ target, cacheDir, fetchImpl, ...io() })).toEqual({
            source: 'cache',
        });
        expect(fetchImpl.calls).toBe(1);
        expect(lines.join('\n')).toContain("the downloaded file's SHA-256 is");
        expect(await readFile(target)).toEqual(PINNED);
    });

    test('refuses a download with another digest, and writes nothing, when there is no runner copy', async () => {
        const result = await obtainWinsw({ target, fetchImpl: fakeFetch(OTHER), ...io() });

        expect(result.source).toBeNull();
        await expect(readFile(target)).rejects.toThrow();
    });

    test('leaves a runner copy that already has the pinned digest alone', async () => {
        await mkdir(cacheDir, { recursive: true });
        await writeFile(cachedWinswPath(cacheDir), PINNED);
        const old = new Date('2026-01-01T00:00:00Z');
        await utimes(cachedWinswPath(cacheDir), old, old);

        await obtainWinsw({ target, cacheDir, fetchImpl: fakeFetch(PINNED), ...io() });

        expect((await stat(cachedWinswPath(cacheDir))).mtime).toEqual(old);
        expect(lines.join('\n')).not.toContain('Kept a copy');
    });

    test('removes its temporary file when the copy cannot be renamed into place', async () => {
        // A folder with something in it where the copy should go: the rename onto it fails.
        await mkdir(join(cachedWinswPath(cacheDir), 'inside'), { recursive: true });

        expect(
            await obtainWinsw({ target, cacheDir, fetchImpl: fakeFetch(PINNED), ...io() })
        ).toEqual({ source: 'download' });
        expect((await readdir(cacheDir)).filter((name) => name.endsWith('.partial'))).toEqual([]);
        expect(lines.join('\n')).toContain('Could not keep a copy of WinSW');
    });

    test('goes on when the runner copy cannot be written', async () => {
        // A file where the cache folder should be: the folder cannot be made.
        await writeFile(cacheDir, 'not a folder');

        expect(
            await obtainWinsw({ target, cacheDir, fetchImpl: fakeFetch(PINNED), ...io() })
        ).toEqual({ source: 'download' });
        expect(lines.join('\n')).toContain('Could not keep a copy of WinSW');
    });
});

describe('isRetryableStatus', () => {
    test.each([
        [undefined, true],
        [408, true],
        [429, true],
        [500, true],
        [503, true],
        [618, true],
        [403, true],
        [400, false],
        [404, false],
    ])('%s is retried: %s', (status, retried) => {
        expect(isRetryableStatus(status)).toBe(retried);
    });
});

describe('describeFetchError', () => {
    test("uses the cause's message, as Node's fetch puts the reason there", () => {
        const err = new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') });
        expect(describeFetchError(err)).toBe('connect ECONNREFUSED');
    });

    test('uses the code when the cause has an empty message, as an AggregateError can', () => {
        const cause = Object.assign(new AggregateError([], ''), { code: 'ECONNREFUSED' });
        expect(describeFetchError(new TypeError('fetch failed', { cause }))).toBe('ECONNREFUSED');
    });

    test('is never empty', () => {
        expect(describeFetchError(new Error(''))).toBe('Error');
        expect(describeFetchError(undefined)).toBe('the request failed with no reason given');
    });
});

describe('cachedWinswPath', () => {
    test('names the copy by version and pinned digest', () => {
        expect(cachedWinswPath('/cache')).toBe(
            join('/cache', `WinSW-2.12.0-${sha256Hex(PINNED)}.exe`)
        );
    });
});

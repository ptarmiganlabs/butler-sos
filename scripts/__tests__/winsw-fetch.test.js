import { jest, describe, expect, test, beforeEach, afterEach } from '@jest/globals';
import * as crypto from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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

const { obtainWinsw, cachedWinswPath, isRetryableStatus, RETRY_DELAYS_MS } =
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
        [403, false],
        [404, false],
    ])('%s is retried: %s', (status, retried) => {
        expect(isRetryableStatus(status)).toBe(retried);
    });
});

describe('cachedWinswPath', () => {
    test('names the copy by version and pinned digest', () => {
        expect(cachedWinswPath('/cache')).toBe(
            join('/cache', `WinSW-2.12.0-${sha256Hex(PINNED)}.exe`)
        );
    });
});

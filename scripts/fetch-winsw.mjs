#!/usr/bin/env node
// Platform: Cross-platform (macOS, Linux, Windows)
// Requires: Node.js 24, network access to github.com

/**
 * Fetches WinSW, the Windows service wrapper behind `--install-service`, and checks it.
 *
 * The file is the WinSW release asset pinned in `src/lib/windows-service/winsw.js`, by version
 * and SHA-256. A file whose digest differs is refused and not written, so a changed or corrupted
 * download can never be built into a release.
 *
 * It goes to `build/winsw/`, where the Windows builds embed it from (see
 * `node scripts/bundle.mjs sea-config-win`) and where Butler SOS run from source finds it. A file
 * already there with the right digest is kept, so running this again does nothing.
 *
 * Run it from the repository root:
 *   node scripts/fetch-winsw.mjs
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import {
    WINSW_BUILD_PATH,
    WINSW_SHA256,
    WINSW_URL,
    WINSW_VERSION,
    isPinnedWinsw,
    sha256Hex,
} from '../src/lib/windows-service/winsw.js';

const target = resolve(WINSW_BUILD_PATH);

try {
    if (isPinnedWinsw(await readFile(target))) {
        console.log(`WinSW ${WINSW_VERSION} is already at ${target}, with the pinned SHA-256.`);
        process.exit(0);
    }
    console.log(
        `The file at ${target} is not WinSW ${WINSW_VERSION} as released. Fetching it again.`
    );
} catch {
    // Not there yet.
}

console.log(`Fetching ${WINSW_URL}`);
const response = await fetch(WINSW_URL);
if (!response.ok) {
    console.error(`Fetching WinSW failed: HTTP ${response.status} ${response.statusText}`);
    process.exit(1);
}

const bytes = Buffer.from(await response.arrayBuffer());
const digest = sha256Hex(bytes);
if (digest !== WINSW_SHA256) {
    console.error(
        `Refused: the downloaded file's SHA-256 is ${digest}, and the pinned one is ${WINSW_SHA256}. Nothing was written.`
    );
    process.exit(1);
}

await mkdir(dirname(target), { recursive: true });
await writeFile(target, bytes);
console.log(`WinSW ${WINSW_VERSION} written to ${target}, SHA-256 ${digest}.`);

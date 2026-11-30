#!/usr/bin/env node
// Platform: Cross-platform (macOS, Linux, Windows)
// Requires: Node.js 24, network access to github.com, or a cached copy (see below)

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
 * The download is retried when it fails in a way that may pass, such as an HTTP 5xx or GitHub's
 * own 6xx answers. A build runner can also keep a copy in a folder outside the checkout, named by
 * the BUTLER_SOS_WINSW_CACHE_DIR environment variable: a successful download refreshes it, and
 * when every download fails, the copy is used if it has the pinned SHA-256. The details are in
 * `scripts/lib/winsw-fetch.mjs`.
 *
 * Run it from the repository root:
 *   node scripts/fetch-winsw.mjs
 */

import { resolve } from 'node:path';

import { WINSW_BUILD_PATH } from '../src/lib/windows-service/winsw.js';
import { WINSW_CACHE_DIR_VARIABLE, obtainWinsw } from './lib/winsw-fetch.mjs';

const cacheDir = process.env[WINSW_CACHE_DIR_VARIABLE] || undefined;
const result = await obtainWinsw({ target: resolve(WINSW_BUILD_PATH), cacheDir });
if (!result.source) {
    console.error(`Fetching WinSW failed: ${result.problem}. Nothing was written.`);
    process.exit(1);
}

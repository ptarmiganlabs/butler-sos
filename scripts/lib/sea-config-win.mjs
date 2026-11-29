// Platform: Cross-platform (macOS, Linux, Windows)
// Requires: Node.js

/**
 * The single-executable config of a Windows build: `src/sea-config.json`, plus WinSW.
 *
 * WinSW is the service wrapper `--install-service` writes to disk, so a Windows build carries it
 * as an asset. Only the Windows build does: the other platforms keep using `src/sea-config.json`
 * as it is, and need no download to build. A module of its own so that it can be tested.
 */

import { readFileSync } from 'node:fs';

import {
    WINSW_ASSET_KEY,
    WINSW_BUILD_PATH,
    WINSW_VERSION,
    isPinnedWinsw,
} from '../../src/lib/windows-service/winsw.js';

/** Where the Windows config is written. `build/` is not committed. */
export const WINDOWS_SEA_CONFIG = 'build/sea-config-win.json';

/**
 * Adds WinSW to a single-executable config.
 *
 * Paths in the config are relative to the folder the build runs in, the repository root, not to
 * the config file, so the result can be written anywhere.
 *
 * @param {object} base - The config, as `src/sea-config.json` has it.
 * @returns {object} A copy with the WinSW asset added.
 */
export function withWinsw(base) {
    return {
        ...base,
        assets: { ...base.assets, [WINSW_ASSET_KEY]: `./${WINSW_BUILD_PATH}` },
    };
}

/**
 * Checks that the WinSW file a Windows build embeds is there, and is the pinned release.
 *
 * @param {(file: string) => Buffer} [read] - Reads a file.
 * @returns {void}
 * @throws {Error} When the file is missing or is not the pinned release, so the build stops.
 */
export function assertWinswReady(read = readFileSync) {
    let bytes;
    try {
        bytes = read(WINSW_BUILD_PATH);
    } catch {
        throw new Error(
            `${WINSW_BUILD_PATH} is missing. Run node scripts/fetch-winsw.mjs before a Windows build.`
        );
    }
    if (!isPinnedWinsw(bytes)) {
        throw new Error(
            `${WINSW_BUILD_PATH} is not WinSW ${WINSW_VERSION} as released: its SHA-256 differs. Delete it and run node scripts/fetch-winsw.mjs again.`
        );
    }
}

/**
 * The WinSW release Butler SOS runs its Windows service with, pinned by version and digest.
 *
 * WinSW (https://github.com/winsw/winsw, MIT) answers the Windows service control manager on
 * Butler SOS's behalf, which a Node program cannot do itself. The .NET Framework 4.6.1 build is
 * used: about 0.6 MB, against 18 MB for the self-contained builds, and every supported Windows
 * Server has that framework.
 *
 * Both `scripts/fetch-winsw.mjs`, which downloads it for a build, and the service install, which
 * writes it to disk, refuse a file whose SHA-256 is not the one pinned here. The release publishes
 * no digest of its own, so this one was taken from the release asset when it was pinned.
 *
 * The binary is not signed by its publisher: it has no Authenticode signature.
 */

import * as crypto from 'node:crypto';

/** The WinSW release. */
export const WINSW_VERSION = '2.12.0';

/** The release asset: the .NET Framework 4.6.1 build. */
export const WINSW_FILE = 'WinSW.NET461.exe';

/** Where the release asset is downloaded from. */
export const WINSW_URL = `https://github.com/winsw/winsw/releases/download/v${WINSW_VERSION}/${WINSW_FILE}`;

/** SHA-256 of the release asset, as lower-case hex. */
export const WINSW_SHA256 = 'b5066b7bbdfba1293e5d15cda3caaea88fbeab35bd5b38c41c913d492aadfc4f';

/**
 * Where `scripts/fetch-winsw.mjs` puts the file, relative to the repository root. A Windows build
 * embeds it from here, and Butler SOS run from source reads it from here.
 */
export const WINSW_BUILD_PATH = `build/winsw/${WINSW_FILE}`;

/** The key the file has among the single-executable assets of a Windows build. */
export const WINSW_ASSET_KEY = `/winsw/${WINSW_FILE}`;

/**
 * SHA-256 of some bytes, as lower-case hex.
 *
 * @param {Buffer|Uint8Array} bytes - The bytes.
 * @returns {string} The digest.
 */
export function sha256Hex(bytes) {
    return crypto.createHash('sha256').update(bytes).digest('hex');
}

/**
 * Whether some bytes are the pinned WinSW release asset.
 *
 * @param {Buffer|Uint8Array} bytes - The bytes.
 * @returns {boolean} True when their SHA-256 is the pinned one.
 */
export function isPinnedWinsw(bytes) {
    return sha256Hex(bytes) === WINSW_SHA256;
}

/**
 * A fingerprint of a file's content, to tell whether the file has changed since it was read.
 */

import { readFileSync } from 'fs';
import crypto from 'crypto';

/**
 * A fingerprint of a file's content.
 *
 * @param {string} file - The file.
 * @returns {string|undefined} The fingerprint, or undefined when the file cannot be read.
 */
export function fileFingerprint(file) {
    try {
        return crypto.createHash('sha256').update(readFileSync(file)).digest('hex');
    } catch {
        return undefined;
    }
}

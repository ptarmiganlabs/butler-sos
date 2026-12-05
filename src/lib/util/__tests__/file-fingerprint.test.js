import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { fileFingerprint } from '../file-fingerprint.js';

describe('fileFingerprint', () => {
    let dir;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-fingerprint-'));
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    test('is the same for the same content, and differs when the content changes', () => {
        const file = path.join(dir, 'production.yaml');
        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: info\n');
        const first = fileFingerprint(file);

        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: info\n');
        expect(fileFingerprint(file)).toBe(first);

        fs.writeFileSync(file, 'Butler-SOS:\n  logLevel: debug\n');
        expect(fileFingerprint(file)).not.toBe(first);
    });

    test('is undefined for a file that cannot be read', () => {
        expect(fileFingerprint(path.join(dir, 'missing.yaml'))).toBeUndefined();
        expect(fileFingerprint(undefined)).toBeUndefined();
    });
});

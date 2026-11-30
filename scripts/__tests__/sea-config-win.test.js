import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

import { assertWinswReady, withWinsw } from '../lib/sea-config-win.mjs';

// A Windows build carries WinSW, the service wrapper --install-service writes, as an asset. The
// other platforms keep src/sea-config.json as it is.

describe('withWinsw', () => {
    test('adds WinSW to the shared config, and keeps everything else', () => {
        const base = JSON.parse(readFileSync('src/sea-config.json', 'utf8'));

        const config = withWinsw(base);

        expect(config.assets['/winsw/WinSW.NET461.exe']).toBe('./build/winsw/WinSW.NET461.exe');
        expect({ ...config, assets: base.assets }).toEqual(base);
        for (const [key, value] of Object.entries(base.assets)) {
            expect(config.assets[key]).toBe(value);
        }
        expect(base.assets['/winsw/WinSW.NET461.exe']).toBeUndefined();
    });
});

describe('assertWinswReady', () => {
    test('stops the build when WinSW has not been fetched', () => {
        const read = () => {
            throw new Error('ENOENT');
        };

        expect(() => assertWinswReady(read)).toThrow(
            /missing\. Run node scripts\/fetch-winsw\.mjs/
        );
    });

    test('stops the build when the file is not the pinned release', () => {
        expect(() => assertWinswReady(() => Buffer.from('something else'))).toThrow(
            /not WinSW 2\.12\.0 as released/
        );
    });
});

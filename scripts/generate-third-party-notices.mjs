#!/usr/bin/env node
// Platform: Cross-platform (macOS, Linux, Windows)
// Requires: Node.js, and `npm ci` run first

/**
 * Writes THIRD-PARTY-NOTICES.md from the lockfile's production packages.
 *
 * Run after any dependency change: npm run notices:generate
 * With --check it writes nothing, and exits 1 when the committed file is out of date.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildNotices } from './lib/third-party-notices.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'THIRD-PARTY-NOTICES.md');
const notices = buildNotices(root);

if (process.argv.includes('--check')) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== notices) {
        console.error(
            'THIRD-PARTY-NOTICES.md is out of date. Run "npm run notices:generate" and commit it.'
        );
        process.exit(1);
    }
    console.log('THIRD-PARTY-NOTICES.md is up to date.');
} else {
    fs.writeFileSync(file, notices);
    console.log(`Wrote ${path.relative(root, file)}.`);
}

import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    buildNotices,
    fenced,
    licenseOf,
    productionPackages,
    repositoryOf,
} from '../lib/third-party-notices.mjs';

// THIRD-PARTY-NOTICES.md ships in every release zip and in the Docker image. It must list every
// package Butler SOS ships, with its licence text (#1662), and a dependency change must not leave
// it behind.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const committed = fs.readFileSync(path.join(root, 'THIRD-PARTY-NOTICES.md'), 'utf8');
// The first test proves the committed file is what the generator writes, so the others check the
// generator's own list of packages.
const shipped = productionPackages(root);
const listed = new Set(shipped.map((p) => p.name));
const listedVersions = new Set(shipped.map((p) => `${p.name}@${p.version}`));

describe('THIRD-PARTY-NOTICES.md', () => {
    test('is up to date with the lockfile', () => {
        // When this fails after a dependency change: run "npm run notices:generate", and commit
        // the file it writes.
        expect(committed === buildNotices(root)).toBe(true);
    });

    test('lists every runtime dependency', () => {
        const { dependencies } = JSON.parse(
            fs.readFileSync(path.join(root, 'package.json'), 'utf8')
        );
        const missing = Object.keys(dependencies).filter((name) => !listed.has(name));
        expect(missing).toEqual([]);
    });

    test('lists no package that only development uses', () => {
        // By name and version: several packages are in the tree at one version for production and
        // at another for development only.
        const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
        const keys = (dev) =>
            new Set(
                Object.entries(lock.packages)
                    .filter(([location, entry]) => location !== '' && Boolean(entry.dev) === dev)
                    .map(
                        ([location, entry]) =>
                            `${location.slice(location.lastIndexOf('node_modules/') + 13)}@${entry.version}`
                    )
            );
        const production = keys(false);
        const devOnly = [...keys(true)].filter((key) => !production.has(key));
        expect(devOnly.length).toBeGreaterThan(0);
        expect(devOnly.filter((key) => listedVersions.has(key))).toEqual([]);
        expect(listedVersions.size).toBe(production.size);
    });
});

describe('third-party notices generator', () => {
    let dir;

    beforeAll(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'butler-sos-notices-'));
    });

    afterAll(() => {
        fs.rmSync(dir, { recursive: true, force: true });
    });

    /**
     * Writes a small project: a lockfile and the packages it names.
     *
     * @param {string} name - The project's folder name.
     * @param {object} packages - The lockfile's `packages`, by location.
     * @param {object} files - File contents, by path inside the project.
     * @returns {string} The project's folder.
     */
    function project(name, packages, files) {
        const projectDir = path.join(dir, name);
        fs.mkdirSync(projectDir);
        fs.writeFileSync(
            path.join(projectDir, 'package-lock.json'),
            JSON.stringify({ lockfileVersion: 3, packages: { '': {}, ...packages } })
        );
        for (const [file, text] of Object.entries(files)) {
            fs.mkdirSync(path.dirname(path.join(projectDir, file)), { recursive: true });
            fs.writeFileSync(path.join(projectDir, file), text);
        }
        return projectDir;
    }

    test('lists production packages once each, in name order, with their licence files', () => {
        const projectDir = project(
            'small',
            {
                'node_modules/zeta': { version: '1.0.0' },
                'node_modules/alpha': { version: '2.0.0' },
                'node_modules/zeta/node_modules/alpha': { version: '2.0.0' },
                'node_modules/jest-ish': { version: '3.0.0', dev: true },
            },
            {
                'node_modules/zeta/package.json': JSON.stringify({ license: 'MIT' }),
                'node_modules/zeta/LICENSE': 'Copyright zeta\r\nMIT text  \r\n',
                'node_modules/alpha/package.json': JSON.stringify({
                    license: 'ISC',
                    author: { name: 'A. Author' },
                }),
                'node_modules/zeta/node_modules/alpha/package.json': JSON.stringify({
                    license: 'ISC',
                }),
            }
        );

        expect(productionPackages(projectDir).map((p) => `${p.name}@${p.version}`)).toEqual([
            'alpha@2.0.0',
            'zeta@1.0.0',
        ]);

        const notices = buildNotices(projectDir, [
            {
                name: 'Wrapper',
                version: '9.9',
                license: 'MIT',
                url: 'https://example.com/wrapper',
                text: 'Wrapper licence',
            },
        ]);
        expect(notices).not.toContain('jest-ish');
        expect(notices).toContain(
            '## alpha 2.0.0\n\n- License: ISC\n\nThe package ships no licence file. It declares ' +
                'the ISC licence, with A. Author as its author.'
        );
        // Line endings and trailing space are the same whatever machine generates the file.
        expect(notices).toContain('LICENSE:\n\n```text\nCopyright zeta\nMIT text\n```');
        expect(notices).toMatch(/## zeta 1\.0\.0[\s\S]*## Wrapper 9\.9\n\n- License: MIT\n/);
    });

    test('stops when a package in the lockfile is not installed', () => {
        const projectDir = project('missing', { 'node_modules/gone': { version: '1.0.0' } }, {});
        expect(() => productionPackages(projectDir)).toThrow(
            'node_modules/gone is in package-lock.json but not installed. Run "npm ci" first.'
        );
    });

    test.each([
        [{ license: 'MIT' }, 'MIT'],
        [{ license: { type: 'BSD-3-Clause' } }, 'BSD-3-Clause'],
        [{ licenses: [{ type: 'MIT' }, { type: 'Apache-2.0' }] }, 'MIT OR Apache-2.0'],
        [{}, 'unknown'],
    ])('reads the licence %j as %s', (pkg, expected) => {
        expect(licenseOf(pkg)).toBe(expected);
    });

    test.each([
        ['git+https://github.com/a/b.git', 'https://github.com/a/b'],
        ['git://github.com/a/b.git', 'https://github.com/a/b'],
        ['git@github.com:a/b.git', 'https://github.com/a/b'],
        ['ssh://git@github.com/a/b.git', 'https://github.com/a/b'],
        ['git+ssh://git@github.com/a/b.git', 'https://github.com/a/b'],
        ['github:a/b', 'https://github.com/a/b'],
        ['a/b', 'https://github.com/a/b'],
    ])('turns the repository %s into %s', (repository, expected) => {
        expect(repositoryOf({ repository: { url: repository } })).toBe(expected);
        expect(repositoryOf({ repository })).toBe(expected);
    });

    test('fences a licence text that contains backticks with a longer fence', () => {
        expect(fenced('Use ```code``` here')).toBe('````text\nUse ```code``` here\n````');
    });
});

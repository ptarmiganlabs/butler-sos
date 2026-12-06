// Platform: Cross-platform (macOS, Linux, Windows)
// Requires: Node.js, and `npm ci` run so node_modules holds the production dependencies

/**
 * Builds THIRD-PARTY-NOTICES.md: every third-party package Butler SOS ships, with its licence.
 *
 * The packages are the lockfile's production tree, every entry not marked `dev`. That is exactly
 * what the Docker image's `npm ci --omit=dev` installs, and it holds everything the bundler can
 * pull into the single executable. Each package's version, licence and licence files are read
 * from its own folder in node_modules, so the result follows the lockfile and nothing else.
 *
 * Components that do not come from npm are listed in EXTRA_COMPONENTS.
 */

import fs from 'node:fs';
import path from 'node:path';

/**
 * A component Butler SOS ships that is not an npm package, with its licence text.
 *
 * @typedef {object} ExtraComponent
 * @property {string} name - Its name.
 * @property {string} version - The version shipped.
 * @property {string} license - SPDX licence id.
 * @property {string} url - Where it comes from.
 * @property {string} text - The full licence text.
 */

/** @type {ExtraComponent[]} */
const EXTRA_COMPONENTS = [
    {
        // The Windows service wrapper. The Windows build embeds it, and --install-service writes it
        // to disk as butler-sos-service.exe. Pinned in src/lib/windows-service/winsw.js; the licence
        // text is LICENSE.txt at the v2.12.0 tag.
        name: 'WinSW (Windows builds only)',
        version: '2.12.0',
        license: 'MIT',
        url: 'https://github.com/winsw/winsw/releases/tag/v2.12.0',
        text: `MIT License

Copyright (c) 2008-2020 Kohsuke Kawaguchi, Sun Microsystems, Inc., CloudBees, Inc., Oleg Nenashev and other contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
    },
];

/** A file in a package's root folder that holds its licence or notices. */
const LICENSE_FILE = /^(licen[cs]e|copying|notice)([.\-_].*)?$/i;

const HEADER = `# Third-Party Notices

Butler SOS includes the third-party software listed below. Each entry gives the package, its
version, its licence, and the licence text the package itself ships.

This file is generated from the package lockfile: run \`npm run notices:generate\` after any
dependency change. A test fails while it is out of date.

License review note: user-agent parsing uses \`bowser\` (MIT) rather than \`ua-parser-js\` v2 so
runtime builds avoid introducing an AGPL dependency. If user-agent parsing dependencies are
updated in the future, re-run \`npm run license:check\` and review the replacement license before
allow-listing it.
`;

/**
 * A package's licence as one string, from the forms package.json has used over time.
 *
 * @param {object} pkg - The parsed package.json.
 * @returns {string} The licence, or "unknown" when the package declares none.
 */
export function licenseOf(pkg) {
    /**
     * One licence entry as a string: older packages give `{ type, url }`.
     *
     * @param {string|{type?: string}} value - The entry.
     * @returns {string|undefined} Its licence id.
     */
    function one(value) {
        return typeof value === 'string' ? value : value?.type;
    }
    if (pkg.license) return one(pkg.license) ?? 'unknown';
    if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
        return pkg.licenses.map(one).filter(Boolean).join(' OR ') || 'unknown';
    }
    return 'unknown';
}

/**
 * A package's source repository as a browsable URL, when it names one.
 *
 * @param {object} pkg - The parsed package.json.
 * @returns {string|null} The URL.
 */
export function repositoryOf(pkg) {
    const raw = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
    if (!raw) return null;
    const github = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(raw);
    if (github) return `https://github.com/${github[1]}`;
    return raw
        .replace(/^git\+/, '')
        .replace(/^git:\/\//, 'https://')
        .replace(/^ssh:\/\/git@/, 'https://')
        .replace(/^git@([^:/]+):/, 'https://$1/')
        .replace(/\.git$/, '');
}

/**
 * A package's author, as package.json gives it.
 *
 * @param {object} pkg - The parsed package.json.
 * @returns {string|null} The author.
 */
function authorOf(pkg) {
    if (typeof pkg.author === 'string') return pkg.author;
    return pkg.author?.name ?? null;
}

/**
 * Text in a fenced block that no backtick run inside the text can close early.
 *
 * @param {string} text - The text.
 * @returns {string} The block.
 */
export function fenced(text) {
    const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
    const fence = '`'.repeat(Math.max(3, longest + 1));
    return `${fence}text\n${text}\n${fence}`;
}

/**
 * A licence file's text, with line endings and trailing space made the same on every machine.
 *
 * @param {string} file - The file.
 * @returns {string} The text.
 */
function readLicenseText(file) {
    return fs
        .readFileSync(file, 'utf8')
        .replace(/^﻿/, '')
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .trim();
}

/**
 * The production packages in a lockfile, each once, in name order.
 *
 * A package can sit at several places in node_modules at one version; it is listed once.
 *
 * @param {string} root - The repository root, holding package-lock.json and node_modules.
 * @returns {Array<{name: string, version: string, dir: string}>} The packages.
 * @throws {Error} When the lockfile lists a package node_modules does not hold.
 */
export function productionPackages(root) {
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
    const seen = new Map();
    for (const [location, entry] of Object.entries(lock.packages ?? {})) {
        if (location === '' || entry.dev || entry.link) continue;
        const name = location.slice(location.lastIndexOf('node_modules/') + 'node_modules/'.length);
        const dir = path.join(root, location);
        if (!fs.existsSync(path.join(dir, 'package.json'))) {
            throw new Error(
                `${location} is in package-lock.json but not installed. Run "npm ci" first.`
            );
        }
        const key = `${name}@${entry.version}`;
        if (!seen.has(key)) seen.set(key, { name, version: entry.version, dir });
    }
    return [...seen.values()].sort(
        (a, b) =>
            (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.version < b.version ? -1 : 1)
    );
}

/**
 * One package's section.
 *
 * @param {{name: string, version: string, dir: string}} entry - The package.
 * @returns {string} Its Markdown.
 */
function packageSection({ name, version, dir }) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const lines = [`## ${name} ${version}`, '', `- License: ${licenseOf(pkg)}`];
    const repository = repositoryOf(pkg);
    if (repository) lines.push(`- Source: ${repository}`);

    const files = fs
        .readdirSync(dir)
        .filter((file) => LICENSE_FILE.test(file) && fs.statSync(path.join(dir, file)).isFile())
        .sort();
    if (files.length === 0) {
        const author = authorOf(pkg);
        lines.push(
            '',
            `The package ships no licence file. It declares the ${licenseOf(pkg)} licence` +
                (author ? `, with ${author} as its author.` : '.')
        );
    }
    for (const file of files) {
        lines.push('', `${file}:`, '', fenced(readLicenseText(path.join(dir, file))));
    }
    return lines.join('\n');
}

/**
 * One extra component's section.
 *
 * @param {ExtraComponent} component - The component.
 * @returns {string} Its Markdown.
 */
function extraSection(component) {
    return [
        `## ${component.name} ${component.version}`,
        '',
        `- License: ${component.license}`,
        `- Source: ${component.url}`,
        '',
        fenced(component.text.replace(/\r\n?/g, '\n').trim()),
    ].join('\n');
}

/**
 * The whole of THIRD-PARTY-NOTICES.md.
 *
 * @param {string} root - The repository root.
 * @param {ExtraComponent[]} [extras] - Components that do not come from npm.
 * @returns {string} The file's contents.
 */
export function buildNotices(root, extras = EXTRA_COMPONENTS) {
    const sections = [
        ...productionPackages(root).map(packageSection),
        ...[...extras].sort((a, b) => (a.name < b.name ? -1 : 1)).map(extraSection),
    ];
    return `${HEADER}\n${sections.join('\n\n')}\n`;
}

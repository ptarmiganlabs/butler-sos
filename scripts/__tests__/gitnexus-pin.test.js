import { describe, test, expect } from '@jest/globals';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Guards the single owner of each GitNexus fact, and what keeps GitNexus from writing or fetching
 * anything it should not (docs/README.gitnexus.md). Taken from Butler SOS Plus's
 * src/__tests__/gitnexus-pin.test.js, as plabs-house-rules rules/agents/gitnexus.md asks.
 *
 * - The CLI version is pinned in scripts/gitnexus.sh and nowhere else. Here it once lived in five
 *   places at once, held together by a "keep this in sync" comment, while CLAUDE.md and AGENTS.md
 *   described two of them.
 * - Nothing is fetched from the registry except by `npm run gitnexus:install`, run by hand. The
 *   re-index runs after every commit; one that fetched would turn routine git activity into an
 *   unreviewed package install.
 * - analyze writes the index and nothing else: no GitNexus block in an agent file, no skill files.
 *   .gitnexusrc says so for every caller, and the runner says it again for a checkout from before
 *   .gitnexusrc existed.
 *
 * How pre-commit installs and runs the re-index hook, after git has changed the working tree and
 * never at the commit itself or in CI, is held by scripts/__tests__/git-hooks.test.js.
 *
 * Scope is what runs unattended: package.json, scripts/, the Claude Code hooks in .claude/hooks/
 * and .pre-commit-config.yaml.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUNNER = 'scripts/gitnexus.sh';
const HOOK = 'scripts/gitnexus-reindex.sh';

const read = (relative) => readFileSync(join(REPO_ROOT, relative), 'utf8');

// Shell comments explain the hazards this file guards against, naming the very commands it
// forbids; matching them would fail the test for describing what it prevents.
const shellCode = (relative) => read(relative).replace(/^\s*#.*$/gm, '');

const automatedFiles = () => {
    const files = ['package.json', '.pre-commit-config.yaml'];
    for (const dir of ['scripts', '.claude/hooks']) {
        for (const entry of readdirSync(join(REPO_ROOT, dir), { withFileTypes: true })) {
            if (entry.isFile()) files.push(`${dir}/${entry.name}`);
        }
    }
    return files;
};

const filesMatching = (pattern) => automatedFiles().filter((file) => pattern.test(read(file)));

describe('the pinned GitNexus version has exactly one owner', () => {
    test(`only ${RUNNER} names a gitnexus package version`, () => {
        expect(filesMatching(/gitnexus@/)).toEqual([RUNNER]);
    });

    test('GITNEXUS_VERSION is assigned exactly once, to an exact version, and interpolated', () => {
        const assignments = read(RUNNER).match(/^GITNEXUS_VERSION=.*$/gm) ?? [];

        expect(assignments).toEqual([expect.stringMatching(/^GITNEXUS_VERSION=\d+\.\d+\.\d+$/)]);
        expect(filesMatching(/^GITNEXUS_VERSION=/m)).toEqual([RUNNER]);
        expect(read(RUNNER)).not.toMatch(/gitnexus@\d/);
    });

    // Mode bits mean nothing on a Windows checkout. pre-commit runs the hook as a `script`, which
    // needs the bit, and .gitattributes keeps both files' line ends Unix everywhere.
    (process.platform === 'win32' ? test.skip : test)(
        'the runner and the hook are executable',
        () => {
            for (const file of [RUNNER, HOOK]) {
                expect({
                    file,
                    executable: (statSync(join(REPO_ROOT, file)).mode & 0o111) !== 0,
                }).toEqual({
                    file,
                    executable: true,
                });
            }
        }
    );
});

describe('nothing fetches GitNexus except `npm run gitnexus:install`', () => {
    const runner = shellCode(RUNNER);

    test('the runner fetches in its install mode alone, with the one install script it needs', () => {
        const fetching = runner.split('\n').filter((line) => /npx\s+--yes/.test(line));

        expect(fetching).toHaveLength(1);
        expect(fetching[0]).toMatch(
            /exec npx --yes --allow-scripts="\$ALLOW_SCRIPTS" "gitnexus@\$\{GITNEXUS_VERSION\}" --version/
        );
        expect(runner).toMatch(/^ALLOW_SCRIPTS=@ladybugdb\/core$/m);
        // The install mode is the only branch that reaches it.
        expect(runner.slice(runner.indexOf('install)'), runner.indexOf('check)'))).toContain(
            fetching[0].trim()
        );
    });

    test('every other npx in the runner runs a copy already there', () => {
        const npx = runner
            .split('\n')
            .filter((line) => /\bnpx\b/.test(line) && !/--yes/.test(line));

        expect(npx.length).toBeGreaterThan(0);
        for (const line of npx) {
            if (/command -v npx/.test(line)) continue;
            expect(line).toMatch(/npx --no-install "gitnexus@\$\{GITNEXUS_VERSION\}"/);
        }
    });

    test('no other automated file runs npx on gitnexus or names the package', () => {
        const others = automatedFiles().filter((file) => file !== RUNNER);
        const code = (file) => (file.endsWith('.sh') ? shellCode(file) : read(file));

        expect(others.filter((file) => /npx[^\n]*gitnexus/i.test(code(file)))).toEqual([]);
    });
});

describe('analyze writes the index and nothing else', () => {
    const config = JSON.parse(read('.gitnexusrc'));

    test('.gitnexusrc names the repository and turns every file GitNexus would write off', () => {
        expect(config).toEqual({ name: 'butler-sos', indexOnly: true });
    });

    test('.gitnexusrc sets no embeddings endpoint, which would send the source off this machine', () => {
        expect(JSON.stringify(config)).not.toMatch(/embedding/i);
    });

    test('every analyze the runner starts passes --index-only as well', () => {
        const analyze = shellCode(RUNNER)
            .split('\n')
            .filter((line) => /\banalyze\b/.test(line));

        expect(analyze.length).toBeGreaterThan(0);
        for (const line of analyze) {
            expect(line).toMatch(/set -- analyze --index-only\b/);
        }
    });

    test('the runner checks for a remote embeddings endpoint before it indexes', () => {
        const runner = shellCode(RUNNER);

        // The call, on a line of its own; the definition, `refuse_remote_embeddings() {`, is not it.
        // Without the call, indexOf is -1, which is less than anything, so its presence is asserted
        // first: the behavioural test in gitnexus-hooks.test.js does not run on Windows.
        const call = runner.search(/^\s+refuse_remote_embeddings$/m);

        expect(runner).toMatch(/GITNEXUS_EMBEDDING_URL/);
        expect(call).toBeGreaterThan(-1);
        expect(call).toBeLessThan(runner.indexOf('exec gitnexus "$@"'));
        expect(call).toBeLessThan(runner.lastIndexOf('exec npx --no-install'));
    });
});

describe('the gitnexus npm scripts delegate rather than duplicate', () => {
    const { scripts } = JSON.parse(read('package.json'));
    const names = Object.keys(scripts).filter((name) => name.startsWith('gitnexus:'));

    test('all four modes are wired up', () => {
        expect(names.sort()).toEqual([
            'gitnexus:index',
            'gitnexus:install',
            'gitnexus:refresh',
            'gitnexus:status',
        ]);
    });

    test.each(names)('%s hands its mode to the runner, and nothing more', (name) => {
        expect(scripts[name]).toBe(`sh ${RUNNER} ${name.slice('gitnexus:'.length)}`);
    });
});

describe('the re-index hook delegates and never fails a git operation', () => {
    const hook = read(HOOK);
    const code = shellCode(HOOK);

    test('re-indexes through the runner, found from its own location, after checking for it', () => {
        expect(hook).toMatch(/dirname -- "\$0"/);
        expect(code.indexOf('"$RUNNER" check')).toBeGreaterThan(-1);
        expect(code.indexOf('"$RUNNER" check')).toBeLessThan(code.indexOf('"$RUNNER" index'));
    });

    test('leaves the version, the flags and the name to the runner', () => {
        expect(code).not.toMatch(/gitnexus@|--name|--index-only|\banalyze\b/);
    });

    test('does not use set -e, and every exit is an explicit exit 0', () => {
        expect(code).not.toMatch(/^\s*set\s+-[a-z]*e/m);

        // A bare `exit` returns the previous command's status, which is how a hook ends up failing
        // a git operation; so does any other number.
        const exits = code.match(/\bexit\b[^\n;|&)]*/g) ?? [];

        expect(exits.length).toBeGreaterThan(0);
        expect(exits.map((statement) => statement.trim())).toEqual(exits.map(() => 'exit 0'));
    });
});

import { afterAll, beforeAll, describe, test, expect } from '@jest/globals';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Guards what keeps the GitNexus graph honest when work happens in linked worktrees, and what the
 * re-index hook decides on its own (docs/README.gitnexus.md). Taken from Butler SOS Plus's
 * src/__tests__/gitnexus-hooks.test.js, as plabs-house-rules rules/agents/gitnexus.md asks.
 *
 * - The runner registers the main checkout under .gitnexusrc's name and a worktree under a name of
 *   its own, and refuses an embeddings endpoint on another machine.
 * - The re-index hook keeps whichever index the checkout it runs in has, says so when the main
 *   checkout has none, stays quiet in a worktree without one, and skips what git does not need it
 *   for: a file checkout, a checkout that leaves HEAD where it was, and every step of a rebase but
 *   the last.
 * - A SessionStart hook refreshes an index that git moved past without a hook, through the same
 *   re-index script, detached, and within a wait shorter than its own timeout.
 * - detect_changes places a diff's new line numbers on the addressed index's symbol ranges, so from
 *   a worktree against the shared index it names symbols nobody edited. A PreToolUse hook says so
 *   before the call, and never refuses.
 *
 * The behaviour is exercised against throwaway repositories, with a stand-in gitnexus that records
 * the arguments it was given. POSIX only: the scripts are sh, and nobody runs them on Windows.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUNNER = join(REPO_ROOT, 'scripts', 'gitnexus.sh');
const REINDEX = join(REPO_ROOT, 'scripts', 'gitnexus-reindex.sh');
const HOOKS = '.claude/hooks';
const SESSION_START = `${HOOKS}/gitnexus-session-start.cjs`;
const GRAPH_CHECK = `${HOOKS}/gitnexus-graph-check.cjs`;
const LIB = `${HOOKS}/gitnexus-lib.cjs`;
const ALIAS = 'butler-sos';

const read = (relative) => readFileSync(join(REPO_ROOT, relative), 'utf8');
const hookSettings = () => JSON.parse(read('.claude/settings.json')).hooks ?? {};
const lib = createRequire(import.meta.url)(join(REPO_ROOT, LIB));

const posix = process.platform !== 'win32' && spawnSync('sh', ['-c', 'exit 0']).status === 0;
const describePosix = posix ? describe : describe.skip;

// Run from inside a git hook, GIT_DIR and friends would point every command at this repository
// instead of the throwaway one; a PRE_COMMIT_* or embeddings variable from the caller would change
// what the scripts under test decide.
const cleanEnv = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(GIT_|PRE_COMMIT_|GITNEXUS_)/.test(key))
);

describePosix('against a main checkout and a linked worktree', () => {
    let dir;
    let main;
    let worktree;
    let log;
    let path;

    const git = (args, cwd) =>
        execFileSync(
            'git',
            ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args],
            { cwd, env: cleanEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
        ).trim();

    const run = (script, args, cwd, env = {}) => {
        writeFileSync(log, '');
        const result = spawnSync('sh', [script, ...args], {
            cwd,
            env: { ...cleanEnv, PATH: path, STUB_LOG: log, ...env },
            encoding: 'utf8',
        });
        const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean);

        return {
            status: result.status,
            stdout: result.stdout.trim(),
            stderr: result.stderr,
            calls,
        };
    };

    beforeAll(() => {
        dir = mkdtempSync(join(tmpdir(), 'gitnexus-hooks-'));
        main = join(dir, 'main');
        worktree = join(dir, 'wt-one');
        log = join(dir, 'calls.log');
        mkdirSync(main);
        writeFileSync(join(main, 'a.js'), 'export const a = 1;\n');
        git(['init', '--quiet'], main);
        git(['add', 'a.js'], main);
        git(['-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'init'], main);
        git(['worktree', 'add', '--quiet', '--detach', worktree], main);

        // The stand-in gitnexus records each call, one line of arguments, and exits with
        // STUB_EXIT. It is found before any real one, so nothing here touches a real index.
        const bin = join(dir, 'bin');
        mkdirSync(bin);
        writeFileSync(
            join(bin, 'gitnexus'),
            '#!/bin/sh\necho "$*" >> "$STUB_LOG"\nexit "${STUB_EXIT:-0}"\n',
            { mode: 0o755 }
        );
        path = `${bin}${delimiter}${process.env.PATH}`;
    });

    afterAll(() => {
        rmSync(dir, { recursive: true, force: true });
    });

    describe('the runner', () => {
        test('names the main checkout after .gitnexusrc, and a worktree after that and git', () => {
            expect(run(RUNNER, ['name'], main).stdout).toBe(ALIAS);
            expect(run(RUNNER, ['name'], worktree).stdout).toBe(`${ALIAS}--wt-one`);
        });

        test('indexes the index alone, under that name, with embeddings only on refresh', () => {
            expect(run(RUNNER, ['index'], main).calls).toEqual([
                `analyze --index-only --name ${ALIAS}`,
            ]);
            expect(run(RUNNER, ['index'], worktree).calls).toEqual([
                `analyze --index-only --name ${ALIAS}--wt-one`,
            ]);
            expect(run(RUNNER, ['refresh'], worktree).calls).toEqual([
                `analyze --index-only --embeddings --name ${ALIAS}--wt-one`,
            ]);
            expect(run(RUNNER, ['status'], worktree).calls).toEqual(['status']);
        });

        test('refuses an embeddings endpoint on another machine, and allows one on this', () => {
            for (const url of ['http://10.0.0.5:11434/v1', 'https://api.example.com/v1']) {
                const refused = run(RUNNER, ['index'], main, { GITNEXUS_EMBEDDING_URL: url });

                expect({ url, status: refused.status, calls: refused.calls }).toEqual({
                    url,
                    status: 1,
                    calls: [],
                });
                expect(refused.stderr).toMatch(/another machine/);
            }
            for (const url of [
                'http://localhost:11434/v1',
                'http://127.0.0.1',
                'http://[::1]:8080',
            ]) {
                expect(
                    run(RUNNER, ['refresh'], main, { GITNEXUS_EMBEDDING_URL: url }).calls
                ).toEqual([`analyze --index-only --embeddings --name ${ALIAS}`]);
            }
        });

        test('rejects a mode it does not know', () => {
            expect(run(RUNNER, ['wiki'], main)).toMatchObject({ status: 2, calls: [] });
        });

        test('refuses arguments after the mode instead of dropping them', () => {
            const refused = run(RUNNER, ['index', '--force'], main);

            expect(refused).toMatchObject({ status: 2, calls: [] });
            expect(refused.stderr).toMatch(/not passed on: --force/);
        });
    });

    describe('the re-index hook', () => {
        // Functions, because the throwaway repositories are made in beforeAll, after this runs.
        const index = () => join(main, '.gitnexus');
        const ownIndex = () => join(worktree, '.gitnexus');

        const withIndexes = (indexes, fn) => {
            for (const where of indexes) mkdirSync(where, { recursive: true });
            try {
                fn();
            } finally {
                for (const where of indexes) rmSync(where, { recursive: true, force: true });
            }
        };

        test('re-indexes the main checkout, quietly, through the runner', () => {
            withIndexes([index()], () => {
                expect(run(REINDEX, [], main)).toEqual({
                    status: 0,
                    stdout: '',
                    stderr: '',
                    calls: [`analyze --index-only --name ${ALIAS}`],
                });
            });
        });

        test('says so in the main checkout when there is no index to keep', () => {
            const result = run(REINDEX, [], main);

            expect(result).toMatchObject({ status: 0, calls: [] });
            expect(result.stderr).toMatch(/npm run gitnexus:index/);
        });

        test('stays quiet in a worktree with no index of its own, and keeps one it has', () => {
            withIndexes([index()], () => {
                expect(run(REINDEX, [], worktree)).toEqual({
                    status: 0,
                    stdout: '',
                    stderr: '',
                    calls: [],
                });
            });
            withIndexes([ownIndex()], () => {
                expect(run(REINDEX, [], worktree).calls).toEqual([
                    `analyze --index-only --name ${ALIAS}--wt-one`,
                ]);
            });
        });

        test('skips a file checkout, and a checkout that leaves HEAD where it was', () => {
            withIndexes([index()], () => {
                const checkout = (type, from, to) =>
                    run(REINDEX, [], main, {
                        PRE_COMMIT_CHECKOUT_TYPE: type,
                        PRE_COMMIT_FROM_REF: from,
                        PRE_COMMIT_TO_REF: to,
                    }).calls.length;

                expect(checkout('0', 'aaa', 'bbb')).toBe(0);
                expect(checkout('1', 'aaa', 'aaa')).toBe(0);
                expect(checkout('1', 'aaa', 'bbb')).toBe(1);
            });
        });

        test('waits out a rebase until its closing post-rewrite', () => {
            const state = join(main, '.git', 'rebase-merge');
            withIndexes([index(), state], () => {
                expect(run(REINDEX, [], main).calls).toEqual([]);
                expect(
                    run(REINDEX, [], main, {
                        PRE_COMMIT_CHECKOUT_TYPE: '1',
                        PRE_COMMIT_FROM_REF: 'aaa',
                        PRE_COMMIT_TO_REF: 'bbb',
                    }).calls
                ).toEqual([]);
                expect(
                    run(REINDEX, [], main, { PRE_COMMIT_REWRITE_COMMAND: 'rebase' }).calls
                ).toHaveLength(1);
            });
        });

        test('tries twice, then says so, and still lets git carry on', () => {
            withIndexes([index()], () => {
                const result = run(REINDEX, [], main, { STUB_EXIT: '1' });

                expect(result).toMatchObject({ status: 0, calls: expect.any(Array) });
                expect(result.calls).toHaveLength(2);
                expect(result.stderr).toMatch(/failed twice/);
            });
        });
    });
});

describe('the session-start hook refreshes the index, detached and within its time', () => {
    const source = read(SESSION_START);
    const entry = (hookSettings().SessionStart ?? []).find((e) => /startup/.test(e.matcher ?? ''));

    test('is wired for new and resumed sessions, through $CLAUDE_PROJECT_DIR', () => {
        expect(entry).toBeDefined();
        expect(entry.matcher).toMatch(/resume/);
        expect(entry.hooks[0].command).toMatch(
            /\$CLAUDE_PROJECT_DIR\/\.claude\/hooks\/gitnexus-session-start\.cjs/
        );
    });

    test('waits less than the timeout it is given', () => {
        // A session holds its first request until SessionStart hooks finish. If the timeout fired
        // first, the hook would be killed before saying that an index could not be brought up to
        // date.
        const wait = Number(/const WAIT_MS = (\d+);/.exec(source)?.[1]);

        expect(wait).toBeGreaterThan(0);
        expect((entry.hooks[0].timeout ?? 600) * 1000).toBeGreaterThanOrEqual(wait + 15000);
    });

    test('re-indexes through the script the git hooks run, never with an analyze of its own', () => {
        expect(source).toMatch(/'scripts', 'gitnexus-reindex\.sh'/);
        expect(existsSync(REINDEX)).toBe(true);
        expect(source).not.toMatch(/['"`]analyze['"`]/);
    });

    test('detaches the re-index and never holds a session back', () => {
        expect(source).toMatch(/detached: true/);
        expect(source).not.toMatch(/permissionDecision|"decision"|continue: false/);
        expect(source).toMatch(/process\.exit\(0\)/);
    });
});

describe('the graph check advises before detect_changes, impact and context', () => {
    const entry = (hookSettings().PreToolUse ?? []).find((e) =>
        /mcp__gitnexus__detect_changes/.test(e.matcher ?? '')
    );

    test('is wired to the graph tools, through $CLAUDE_PROJECT_DIR', () => {
        expect(entry).toBeDefined();
        expect(entry.matcher).toMatch(/mcp__gitnexus__impact/);
        expect(entry.matcher).toMatch(/mcp__gitnexus__context/);
        expect(entry.hooks[0].command).toMatch(
            /\$CLAUDE_PROJECT_DIR\/\.claude\/hooks\/gitnexus-graph-check\.cjs/
        );
    });

    test('advises and never refuses', () => {
        const source = read(GRAPH_CHECK);

        expect(source).not.toMatch(/permissionDecision/);
        expect(source).toMatch(/process\.exit\(0\)/);
    });
});

describe('every GitNexus hook takes where the index is, and what it is called, from one place', () => {
    test.each([SESSION_START, GRAPH_CHECK])('%s requires the shared module', (file) => {
        expect(read(file)).toMatch(/require\('\.\/gitnexus-lib\.cjs'\)/);
    });

    test("finds the index through the common git dir, the alias in .gitnexusrc, and a worktree's name through the runner", () => {
        const source = read(LIB);

        expect(source).toMatch(/--git-common-dir/);
        expect(source).toMatch(/\.gitnexusrc/);
        expect(source).toMatch(/'scripts', 'gitnexus\.sh'/);
    });

    test('no hook writes the index name, which .gitnexusrc owns', () => {
        for (const file of [SESSION_START, GRAPH_CHECK, LIB]) {
            expect({ file, named: read(file).includes(ALIAS) }).toEqual({ file, named: false });
        }
    });
});

describe('the shared module', () => {
    test('holds a diff only when the index holds every changed file as it is now', () => {
        const fileHashes = { 'src/a.js': 'hash-a', 'docs/b.md': 'hash-b' };

        expect(
            lib.unindexedChanges(fileHashes, [
                { path: 'src/a.js', hash: 'hash-a' },
                { path: 'docs/b.md', hash: 'edited' },
                { path: 'src/new.js', hash: 'hash-new' },
                // Nothing of this kind is indexed, so its absence says nothing.
                { path: 'assets/logo.png', hash: 'hash-png' },
                // Deleted: a deletion has no new line numbers to misplace.
                { path: 'src/gone.js', hash: null },
            ])
        ).toEqual({ differ: ['docs/b.md'], absent: ['src/new.js'] });
        expect(lib.unindexedChanges(fileHashes, [{ path: 'src/a.js', hash: 'hash-a' }])).toEqual({
            differ: [],
            absent: [],
        });
        expect(lib.unindexedChanges(undefined, [{ path: 'src/a.js', hash: 'hash-a' }])).toEqual({
            differ: [],
            absent: [],
        });
    });

    test('does not count a file GitNexus leaves out by its own rules as missing', () => {
        // Kinds the index holds, so only the rules below keep these out of `absent`.
        const fileHashes = { 'src/a.js': 'hash-a', 'docs/b.md': 'hash-b', 'conf/c.yaml': 'hash-c' };
        const changed = [
            '.github/workflows/ci.yaml',
            '.github/copilot-instructions.md',
            '.pre-commit-config.yaml',
            'src/.hidden/x.js',
            'src/__tests__/a.test.js',
            'test/fixtures/data.js',
            'src/new.js',
        ].map((path) => ({ path, hash: `hash-${path}` }));

        expect(lib.unindexedChanges(fileHashes, changed)).toEqual({
            differ: [],
            absent: ['src/new.js'],
        });
        // A file already in the tree at the indexed commit, yet not indexed, was left out on
        // purpose; one added since is what a re-index would pick up.
        const existed = (file) => file === 'src/new.js';
        expect(lib.unindexedChanges(fileHashes, changed, existed)).toEqual({
            differ: [],
            absent: [],
        });
    });

    test("matches a tool call's repo argument to the index it addresses, and only to ours", () => {
        const main = resolve('/repo');
        const worktree = resolve('/repo/.claude/worktrees/wt');
        const loc = { repoRoot: worktree, mainRoot: main, linked: true, alias: 'demo', own: false };
        const nameOf = (where) => (where === worktree ? 'demo--wt' : null);
        const at = (repo, where = loc) => lib.addressedIndex(repo, where, nameOf);

        expect(at('demo')).toEqual({ root: main, shared: true });
        expect(at(main)).toEqual({ root: main, shared: true });
        expect(at('demo--wt')).toEqual({ root: worktree, shared: false });
        expect(at(worktree)).toEqual({ root: worktree, shared: false });
        // Another worktree's index, another repository, or no repo at all (which GitNexus rejects
        // by itself) are not this check's to judge.
        expect(at('demo--other')).toBeNull();
        expect(at('butler')).toBeNull();
        expect(at(undefined)).toBeNull();
        // The main checkout has no worktree index to address.
        expect(at('demo--wt', { ...loc, repoRoot: main, linked: false })).toBeNull();
    });

    test("consults a worktree's own index when it has one", () => {
        const main = resolve('/repo');
        const worktree = resolve('/repo/.claude/worktrees/wt');
        const loc = { repoRoot: worktree, mainRoot: main, linked: true, alias: 'demo' };

        expect(lib.consulted({ ...loc, own: true })).toEqual({
            root: worktree,
            repo: worktree,
            own: true,
        });
        expect(lib.consulted({ ...loc, own: false })).toEqual({
            root: main,
            repo: 'demo',
            own: false,
        });
    });
});

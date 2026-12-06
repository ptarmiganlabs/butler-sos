import { afterEach, beforeEach, describe, expect, test } from '@jest/globals';
import { execFileSync, spawnSync } from 'node:child_process';
import {
    chmodSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';

/**
 * Holds the repository's git hooks in place: one hook manager, pre-commit, installed by
 * `npm install` and run again in CI.
 *
 * Each piece looks optional on its own, and the failure they guard against is silent. From
 * 2026-08-04 husky held core.hooksPath for the GitNexus re-index, and git ran no hook from
 * .pre-commit-config.yaml at any commit: no secret scan, no detect-private-key, no
 * extension-point allowlist. Nothing failed and nothing said so.
 */

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (relativePath) => readFileSync(join(repoRoot, relativePath), 'utf8');

const POST_HOOKS = ['post-commit', 'post-merge', 'post-checkout', 'post-rewrite'];
const INSTALLER = 'scripts/install-git-hooks.mjs';
const REINDEX = 'scripts/gitnexus-reindex.sh';

describe('one hook manager', () => {
    const pkg = JSON.parse(read('package.json'));

    test('husky is not a dependency', () => {
        expect(pkg.dependencies?.husky).toBeUndefined();
        expect(pkg.devDependencies?.husky).toBeUndefined();
    });

    test('no husky hook directory is committed', () => {
        expect(existsSync(join(repoRoot, '.husky'))).toBe(false);
    });

    test('`npm install` installs the hooks through the installer', () => {
        expect(pkg.scripts.prepare).toBe(`node ${INSTALLER}`);
    });
});

describe('.pre-commit-config.yaml', () => {
    const config = load(read('.pre-commit-config.yaml'));
    const hooks = config.repos.flatMap((repo) => repo.hooks);
    const reindex = hooks.find((hook) => hook.id === 'gitnexus-reindex');

    test('`pre-commit install` writes the commit guard and the four hooks after it', () => {
        expect(config.default_install_hook_types).toEqual(['pre-commit', ...POST_HOOKS]);
    });

    test('the installer checks for the same hooks', () => {
        const list = /const HOOK_TYPES = \[([^\]]*)\];/.exec(read(INSTALLER));

        expect(list).not.toBeNull();
        expect(JSON.parse(`[${list[1].replace(/'/g, '"')}]`)).toEqual(
            config.default_install_hook_types
        );
    });

    test('the stage names are the current ones, which pre-commit 3.2.0 introduced', () => {
        // `commit`, `push` and `merge-commit` are the names pre-commit 3.2.0 replaced. They
        // still work, with a deprecation warning, until the release that drops them.
        expect(config.minimum_pre_commit_version).toBe('3.2.0');

        const stages = [config.default_stages, ...hooks.map((hook) => hook.stages)]
            .filter(Boolean)
            .flat();

        expect(
            stages.filter((stage) => ['commit', 'push', 'merge-commit'].includes(stage))
        ).toEqual([]);
    });

    test('the re-index runs the hook script, after git and only then, with its notices shown', () => {
        expect(reindex).toEqual({
            id: 'gitnexus-reindex',
            name: expect.any(String),
            entry: REINDEX,
            language: 'script',
            stages: POST_HOOKS,
            always_run: true,
            pass_filenames: false,
            verbose: true,
        });
    });

    test('every other hook stays at the commit, so none of them runs after a checkout', () => {
        const others = hooks.filter((hook) => hook.id !== 'gitnexus-reindex');

        expect(config.default_stages).toEqual(['pre-commit']);
        for (const hook of others) {
            expect({ id: hook.id, stages: hook.stages ?? config.default_stages }).toEqual({
                id: hook.id,
                stages: ['pre-commit'],
            });
        }
    });

    test.each(['ggshield', 'detect-private-key', 'extension-point-allowlist'])(
        'the %s guard is configured',
        (id) => {
            expect(hooks.map((hook) => hook.id)).toContain(id);
        }
    );

    test('the prettier hook never fetches a package', () => {
        const prettier = hooks.find((hook) => hook.id === 'prettier');

        expect(prettier.entry).toMatch(/^npx --no-install prettier\b/);
    });
});

describe('the pre-commit workflow', () => {
    const workflow = load(read('.github/workflows/pre-commit.yaml'));
    const job = workflow.jobs['pre-commit'];
    const run = job.steps.map((step) => step.run ?? '').join('\n');

    test('runs on every pull request', () => {
        expect(Object.keys(workflow.on)).toContain('pull_request');
    });

    test('runs every commit-stage hook over every file', () => {
        expect(run).toMatch(/\bpre-commit@\d+\.\d+\.\d+ run --all-files\b/);
    });

    test('skips ggshield alone, which needs a secret this job must not hold', () => {
        expect(job.env.SKIP).toBe('ggshield');
    });

    test('keeps its job name, which a required status check may name', () => {
        expect(job.name).toBe('hooks over all files');
    });
});

// The installer is run, not imported: importing it would run it against this repository. The
// stub pre-commit is a shell script, so this needs a POSIX shell.
const describePosix = process.platform === 'win32' ? describe.skip : describe;

describePosix('the installer, in a scratch repository', () => {
    let scratch;
    let bin;

    /** Run a git command in the scratch repository and return its trimmed output. */
    const git = (...args) =>
        execFileSync('git', args, { cwd: scratch, stdio: ['ignore', 'pipe', 'pipe'] })
            .toString()
            .trim();

    /** The scratch repository's core.hooksPath, or null when it is not set. */
    const hooksPath = () => {
        const result = spawnSync('git', ['config', '--get', 'core.hooksPath'], {
            cwd: scratch,
        });
        return result.status === 0 ? result.stdout.toString().trim() : null;
    };

    /**
     * Run the installer in the scratch repository, or in `cwd` when given, with the stub
     * pre-commit first on PATH unless `withPreCommit` is false.
     *
     * @param {object} [options] - How to run it.
     * @param {boolean} [options.withPreCommit] - Whether the stub pre-commit is on PATH.
     * @param {object} [options.env] - Variables to add to the installer's environment.
     * @param {string} [options.cwd] - The directory to run it in.
     * @returns {object} What `spawnSync` returned.
     */
    const install = ({ withPreCommit = true, env = {}, cwd = scratch } = {}) => {
        const path = withPreCommit
            ? `${bin}${delimiter}${process.env.PATH}`
            : dirname(process.execPath) + delimiter + '/usr/bin' + delimiter + '/bin';
        const childEnv = { ...process.env, ...env, PATH: path };
        if (!('CI' in env)) delete childEnv.CI;

        return spawnSync(process.execPath, [join(repoRoot, INSTALLER)], {
            cwd,
            env: childEnv,
            encoding: 'utf8',
        });
    };

    const hookFile = (type) => join(scratch, '.git', 'hooks', type);

    beforeEach(() => {
        scratch = mkdtempSync(join(tmpdir(), 'git-hooks-test-'));
        bin = join(scratch, '.stub-bin');
        mkdirSync(bin);

        // A stand-in for pre-commit: `install` writes each hook type with pre-commit's
        // banner, the way the real one does, refusing while core.hooksPath is set.
        writeFileSync(
            join(bin, 'pre-commit'),
            [
                '#!/bin/sh',
                'case "$1" in',
                '  --version) echo "pre-commit 4.5.0" ;;',
                '  install)',
                '    git config --get core.hooksPath >/dev/null && exit 1',
                `    for t in pre-commit ${POST_HOOKS.join(' ')}; do`,
                '      printf "#!/bin/sh\\n# File generated by pre-commit: https://pre-commit.com\\n" \\',
                '        > "$(git rev-parse --git-path hooks/$t)"',
                '    done ;;',
                'esac',
                '',
            ].join('\n')
        );
        chmodSync(join(bin, 'pre-commit'), 0o755);

        git('init', '-q');
    });

    afterEach(() => {
        rmSync(scratch, { recursive: true, force: true });
    });

    test("removes husky's core.hooksPath and installs every hook", () => {
        git('config', 'core.hooksPath', '.husky/_');

        const result = install();

        expect(result.status).toBe(0);
        expect(hooksPath()).toBeNull();
        for (const type of ['pre-commit', ...POST_HOOKS]) {
            expect(readFileSync(hookFile(type), 'utf8')).toContain(
                '# File generated by pre-commit:'
            );
        }
    });

    test('leaves husky in place where .husky/ still holds a hook', () => {
        git('config', 'core.hooksPath', '.husky/_');
        mkdirSync(join(scratch, '.husky'));
        writeFileSync(join(scratch, '.husky', 'pre-commit'), 'npx lint-staged\n');

        const result = install();

        expect(result.status).toBe(0);
        expect(hooksPath()).toBe('.husky/_');
        expect(result.stderr).toMatch(/still not live/);
    });

    test('leaves any other core.hooksPath alone', () => {
        git('config', 'core.hooksPath', '.githooks');

        install();

        expect(hooksPath()).toBe('.githooks');
    });

    test("removes husky's core.hooksPath written as an absolute path", () => {
        git('config', 'core.hooksPath', join(scratch, '.husky', '_'));

        const result = install();

        expect(result.status).toBe(0);
        expect(hooksPath()).toBeNull();
        expect(readFileSync(hookFile('pre-commit'), 'utf8')).toContain(
            '# File generated by pre-commit:'
        );
    });

    test('leaves an absolute path to husky in place where .husky/ still holds a hook', () => {
        const husky = join(scratch, '.husky', '_');
        git('config', 'core.hooksPath', husky);
        mkdirSync(join(scratch, '.husky'));
        writeFileSync(join(scratch, '.husky', 'pre-commit'), 'npx lint-staged\n');

        install();

        expect(hooksPath()).toBe(husky);
    });

    // A linked worktree can hold its own core.hooksPath, in its config.worktree, and the ones
    // made while husky was in use point at the main checkout's .husky/_ by an absolute path.
    // Commits from such a worktree ran no hook at all, and `npm install` did not change that.
    test("removes husky's core.hooksPath from a linked worktree's own config", () => {
        git(
            '-c',
            'user.name=test',
            '-c',
            'user.email=test@example.invalid',
            '-c',
            'commit.gpgsign=false',
            'commit',
            '-q',
            '--allow-empty',
            '-m',
            'init'
        );
        const worktree = join(scratch, 'wt');
        git('worktree', 'add', '-q', worktree);
        git('config', 'extensions.worktreeConfig', 'true');
        mkdirSync(join(scratch, '.husky', '_'), { recursive: true });
        execFileSync(
            'git',
            ['config', '--worktree', 'core.hooksPath', join(scratch, '.husky', '_')],
            {
                cwd: worktree,
            }
        );

        const result = install({ cwd: worktree });

        expect(result.status).toBe(0);
        const left = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: worktree });
        expect(left.status).not.toBe(0);
        for (const type of ['pre-commit', ...POST_HOOKS]) {
            expect(readFileSync(hookFile(type), 'utf8')).toContain(
                '# File generated by pre-commit:'
            );
        }
    });

    // git before 2.26 has no `git config --show-scope`. There the installer still removes
    // husky's value from the clone's own config, as it did before it learned about worktrees.
    test("removes husky's core.hooksPath where git has no --show-scope", () => {
        git('config', 'core.hooksPath', '.husky/_');
        const realGit = execFileSync('sh', ['-c', 'command -v git']).toString().trim();
        writeFileSync(
            join(bin, 'git'),
            [
                '#!/bin/sh',
                'for arg in "$@"; do',
                '  [ "$arg" = --show-scope ] && { echo "error: unknown option" >&2; exit 129; }',
                'done',
                `exec "${realGit}" "$@"`,
                '',
            ].join('\n')
        );
        chmodSync(join(bin, 'git'), 0o755);

        const result = install();

        expect(result.status).toBe(0);
        expect(hooksPath()).toBeNull();
        expect(readFileSync(hookFile('pre-commit'), 'utf8')).toContain(
            '# File generated by pre-commit:'
        );
    });

    test("leaves husky's value in the global config alone", () => {
        const globalConfig = join(scratch, '.gitconfig-global');
        writeFileSync(globalConfig, '[core]\n\thooksPath = .husky/_\n');

        install({ env: { GIT_CONFIG_GLOBAL: globalConfig } });

        expect(readFileSync(globalConfig, 'utf8')).toContain('hooksPath = .husky/_');
    });

    test('does nothing on a CI runner', () => {
        git('config', 'core.hooksPath', '.husky/_');

        const result = install({ env: { CI: 'true' } });

        expect(result.status).toBe(0);
        expect(hooksPath()).toBe('.husky/_');
        expect(existsSync(hookFile('pre-commit'))).toBe(false);
    });

    test('without pre-commit, says so and still succeeds', () => {
        const result = install({ withPreCommit: false });

        expect(result.status).toBe(0);
        expect(result.stderr).toMatch(/pre-commit is not installed/);
    });
});

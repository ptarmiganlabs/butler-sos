/**
 * Makes this repository's pre-commit hooks live, from `npm install`.
 *
 * Taken from Butler SOS Plus's scripts/install-git-hooks.js, with one addition for this
 * repository: it takes core.hooksPath back from husky.
 *
 * ## The gap this closes
 *
 * `.pre-commit-config.yaml` is configuration, not a control. `pre-commit` runs nothing until
 * somebody has executed `pre-commit install` in their own clone, and nothing in a checkout says
 * whether that ever happened. In Butler Sheet Icons Plus, where this script started, it never had:
 * a freshly generated private key was staged and committed cleanly, with `detect-private-key` in
 * the config the entire time. So the install stops being a step in a README that a new clone can
 * skip, and becomes a side-effect of the `npm install` nobody skips.
 * `.github/workflows/pre-commit.yaml` is the other half: it runs
 * the same hooks on every pull request, which catches both a clone without them and a
 * `git commit --no-verify`.
 *
 * ## Taking core.hooksPath back from husky
 *
 * husky ran this repository's GitNexus hooks from 2026-08-04 until they moved into
 * .pre-commit-config.yaml. It worked by setting `core.hooksPath` to `.husky/_` in each clone, and
 * while that is set git runs nothing from `.git/hooks`, where pre-commit's hooks are, and
 * `pre-commit install` refuses to run at all. A clone that had husky still has the setting, and its
 * `.husky/_/` directory is untracked and stays behind after a pull. So when `core.hooksPath` is
 * exactly husky's value, and `.husky/` no longer holds a hook of this repository's, it is removed
 * before the install. Any other value is somebody's own choice and is left alone.
 *
 * ## It checks the hook file, not `pre-commit install`'s exit code
 *
 * Because the two disagree. In a linked worktree whose `core.hooksPath` points at the main
 * checkout's hooks directory, `pre-commit install` refuses ("cowardly refusing", exit 1) even
 * though the hooks it would have written are already there and already firing. Looking at the hook
 * file answers the question actually being asked: not "did a command succeed" but "will a commit
 * from this working tree be checked".
 *
 * ## Why this never fails the install
 *
 * `pre-commit` is a Python tool, and a fresh machine may legitimately not have it yet. Failing
 * `npm install` over that would block someone from even getting started, so every case where this
 * can do nothing useful prints and exits zero. A tarball has no `.git` directory, and a CI runner
 * makes no commits; neither is told anything. The loud failure lives in CI, where no machine's
 * state can skip it.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The git hooks `pre-commit install` writes, as `default_install_hook_types` in
 * .pre-commit-config.yaml lists them; a test keeps the two lists equal. `pre-commit` guards the
 * commit, and the four after it keep the GitNexus index current (docs/README.gitnexus.md). A clone
 * with only some of them is reason enough to install again.
 */
const HOOK_TYPES = ['pre-commit', 'post-commit', 'post-merge', 'post-checkout', 'post-rewrite'];

/** The `core.hooksPath` husky sets, and the only value of it this script ever removes. */
const HUSKY_HOOKS_PATH = '.husky/_';

/**
 * Print a bordered block, so a warning in the middle of npm's output is not scrolled past.
 *
 * @param {string[]} lines - The lines to frame.
 * @returns {void}
 */
const banner = (lines) => {
    const rule = '-'.repeat(88);
    console.warn(`\n${rule}\n${lines.join('\n')}\n${rule}\n`);
};

/**
 * Run a command and return its stdout, or null if it could not be run or exited non-zero.
 *
 * Deliberately without `shell: true`: every argument here is a literal, so a shell buys nothing and
 * costs the usual quoting surface. On Windows, a `pre-commit` that installed itself as a `.cmd`
 * rather than a `.exe` may not resolve; that lands in the "not installed" branch below, whose
 * manual instructions are the right outcome anyway.
 *
 * @param {string} command - The executable to run.
 * @param {string[]} args - Its arguments.
 * @returns {string|null} Trimmed stdout on success, null on any failure.
 */
const output = (command, args) => {
    try {
        return execFileSync(command, args, { stdio: ['ignore', 'pipe', 'ignore'] })
            .toString()
            .trim();
    } catch {
        return null;
    }
};

/**
 * Whether a hook of the repository's is the one `pre-commit` generates.
 *
 * `git rev-parse --git-path` resolves this correctly in every layout the repository is used in: a
 * plain clone, a worktree, and a clone whose `core.hooksPath` points somewhere else. The marker is
 * pre-commit's own generated banner; a hand-written hook is not treated as ours, because it would
 * not run this config.
 *
 * @param {string} type - The hook, such as `pre-commit` or `post-merge`.
 * @returns {boolean} True when git runs this config's hooks at that point.
 */
const hookIsLive = (type) => {
    const hookPath = output('git', ['rev-parse', '--git-path', `hooks/${type}`]);
    if (hookPath === null) return false;

    try {
        return readFileSync(resolve(process.cwd(), hookPath), 'utf8').includes('pre-commit.com');
    } catch {
        return false;
    }
};

/**
 * Whether every hook in {@link HOOK_TYPES} is live.
 *
 * @returns {boolean} True when git runs this config's hooks at every point it names.
 */
const hooksAreLive = () => HOOK_TYPES.every(hookIsLive);

/**
 * Whether `core.hooksPath` is a leftover of husky's that would keep pre-commit's hooks unrun.
 *
 * @returns {boolean} True when it is husky's value and `.husky/` holds no hook of this repository.
 */
const huskyStillHoldsHooks = () => {
    if (output('git', ['config', '--get', 'core.hooksPath']) !== HUSKY_HOOKS_PATH) return false;

    const top = output('git', ['rev-parse', '--show-toplevel']);
    if (top === null) return false;

    // A hook file directly in .husky/ would mean the repository uses husky again, deliberately.
    return !HOOK_TYPES.some((type) => existsSync(resolve(top, '.husky', type)));
};

/**
 * Install the git hooks, unless there is a good reason not to.
 *
 * @returns {void}
 */
const main = () => {
    // A runner makes no commits, so a commit hook there is pure cost.
    if (process.env.CI) return;

    // No git directory: a tarball or an archive. Nothing to install into.
    if (output('git', ['rev-parse', '--git-dir']) === null) return;

    if (huskyStillHoldsHooks()) {
        // --local only: husky set it there, and a value in the global config is not ours to touch.
        if (output('git', ['config', '--local', '--unset', 'core.hooksPath']) !== null) {
            console.log(
                `Removed core.hooksPath=${HUSKY_HOOKS_PATH}, left by husky, so git runs pre-commit's hooks again.`
            );
        }
    }

    // Already covered, including the worktree case, where the hooks were installed somewhere else
    // and `pre-commit install` would refuse to confirm it.
    if (hooksAreLive()) return;

    if (output('pre-commit', ['--version']) === null) {
        banner([
            '  pre-commit is not installed, so this clone has NO commit-time guards.',
            '',
            '  That includes the GitGuardian secret scan and detect-private-key. They are configured',
            '  in .pre-commit-config.yaml and inert without the tool. Install it, then re-run',
            '  `npm install`:',
            '',
            '      pipx install pre-commit        (or: brew install pre-commit)',
            '',
            '  Pull requests are checked either way - .github/workflows/pre-commit.yaml runs the',
            '  same hooks over the whole tree - so this is about finding out before the commit',
            '  rather than after the push.',
        ]);
        return;
    }

    output('pre-commit', ['install']);

    if (hooksAreLive()) {
        console.log('pre-commit hooks installed.');
        return;
    }

    const missing = HOOK_TYPES.filter((type) => !hookIsLive(type));
    banner([
        `  pre-commit is installed but these git hooks are still not live: ${missing.join(', ')}.`,
        '  Without pre-commit, commits from this working tree are NOT checked; without the others,',
        '  the GitNexus index is not kept current. Run it by hand to see what it says:',
        '',
        '      pre-commit install',
        '',
        '  If it reports core.hooksPath, git is reading hooks from somewhere else. See where with',
        '  `git config --show-origin core.hooksPath`, and unset it if nothing needs it.',
    ]);
};

main();

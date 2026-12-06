#!/usr/bin/env node
/**
 * Claude Code SessionStart hook — bring the GitNexus index up to date before a
 * session's first request reaches the model.
 *
 * Taken from Butler SOS Plus, which has it from network.qs and textview.qs
 * with the re-index path changed; the change for Butler SOS is the timings
 * below.
 *
 * Why a session hook, when the pre-commit framework already re-indexes after
 * every commit, merge, checkout and rewrite (scripts/gitnexus-reindex.sh): a
 * checkout can move without git running any hook. The desktop app has
 * fast-forwarded the main checkout's default branch to origin when it started a
 * session in a worktree — with plumbing (`read-tree -m -u`, then `update-ref`)
 * and with `-c core.hooksPath=/dev/null` on every git command it ran for that —
 * so post-merge never fired. Its log recorded each move ("[createWorktree]
 * fast-forwarded local main ..."); in the sibling repository persona the index
 * fell nine merged pull requests behind main that way before this hook existed.
 * The app's logs since late November 2026 show it fetching only, but nothing
 * here depends on which it does. The session starting is the first code this
 * repository controls that runs after such a move, which is what makes it the
 * trigger.
 *
 * It refreshes each index whose recorded commit is not its checkout's HEAD:
 *   - the shared index in the main checkout;
 *   - this worktree's own index, when it has one. The app pools worktrees and
 *     re-leases them to new sessions on new branches, so an index an earlier
 *     session built can describe another branch by the time this one starts.
 *     Comparing its commit with HEAD here does not depend on whether git ran
 *     a hook for the switch.
 *
 * The re-index is scripts/gitnexus-reindex.sh, the file the git hooks run, so
 * "re-index this checkout" has one implementation. It is started DETACHED and
 * waited for up to WAIT_MS: a session holds its first request until SessionStart
 * hooks finish, so the wait is bounded, and if it runs out the re-index carries
 * on by itself instead of being killed halfway through a write when this hook's
 * timeout fires. Sessions starting together coordinate through a lock file, so
 * the second waits for the first rather than failing on the database lock.
 *
 * ADVISORY: every path ends in exit 0, and it speaks only when the model needs
 * to know something — the name that addresses this worktree's own index, or
 * that an index could not be brought up to date and what to run.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const {
    readInput,
    git,
    readMeta,
    locate,
    registryName,
    emit,
    short,
} = require('./gitnexus-lib.cjs');

const REINDEX = path.join(__dirname, '..', '..', 'scripts', 'gitnexus-reindex.sh');

// A re-index measured 3-9 s here on GitNexus 1.6.12 (2026-12-06). The slow case
// is a full rebuild — the first analyze after a GitNexus upgrade, about 15 s
// here without embeddings. Past the wait the refresh finishes in the background
// and the hook says so. settings.json gives this hook a timeout well above the
// wait; scripts/__tests__/gitnexus-hooks.test.js holds the two apart.
const WAIT_MS = 30000;

// A refresh older than this has died without removing its lock.
const LOCK_STALE_MS = 120000;

const LOCK_NAME = 'session-refresh.lock';

function indexedCommit(root) {
    const meta = readMeta(root);
    return meta && meta.lastCommit ? String(meta.lastCommit) : null;
}

function lockPath(root) {
    return path.join(root, '.gitnexus', LOCK_NAME);
}

function lockHeld(root) {
    try {
        return Date.now() - fs.statSync(lockPath(root)).mtimeMs < LOCK_STALE_MS;
    } catch {
        return false;
    }
}

/**
 * Take the refresh lock for `root`, or return null if a live refresh holds it.
 * Creating with wx is the atomic step; a lock is removed only once it is stale,
 * so a session cannot delete one another session has just taken.
 */
function claim(root) {
    const lock = lockPath(root);
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            fs.writeFileSync(lock, String(process.pid), { flag: 'wx' });
            return lock;
        } catch (err) {
            if (err.code !== 'EEXIST' || lockHeld(root)) return null;
            fs.rmSync(lock, { force: true });
        }
    }
    return null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolve when the child exits or the deadline passes, whichever is first. */
function exitOrDeadline(child, deadline) {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, Math.max(0, deadline - Date.now()));
        const done = () => {
            clearTimeout(timer);
            resolve();
        };
        child.once('exit', done);
        child.once('error', done);
    });
}

async function refresh(target, deadline) {
    const lock = claim(target.root);
    if (lock) {
        // The wrapper, not this process, removes the lock, so it is released
        // when the re-index ends even if this hook has long since returned.
        const child = spawn(
            'sh',
            [
                '-c',
                'sh "$1"; status=$?; rm -f "$2"; exit $status',
                'gitnexus-refresh',
                REINDEX,
                lock,
            ],
            {
                cwd: target.root,
                detached: true,
                stdio: 'ignore',
            }
        );
        // No shell to run it (Windows without one): nothing will release the
        // lock, so release it here rather than make the next sessions wait.
        child.on('error', () => fs.rmSync(lock, { force: true }));
        child.unref();
        await exitOrDeadline(child, deadline);
        return;
    }
    // Another session is refreshing this index: wait for it to land.
    while (
        Date.now() < deadline &&
        lockHeld(target.root) &&
        indexedCommit(target.root) !== target.head
    ) {
        await sleep(500);
    }
}

async function main() {
    const input = readInput();
    const cwd = input.cwd || process.cwd();
    if (!path.isAbsolute(cwd)) return;
    const loc = locate(cwd);
    if (!loc) return;

    const targets = [];
    if (readMeta(loc.mainRoot)) targets.push({ root: loc.mainRoot, shared: true });
    if (loc.own) targets.push({ root: loc.repoRoot, shared: false });
    for (const t of targets) {
        t.before = indexedCommit(t.root);
        t.head = git(['rev-parse', 'HEAD'], t.root);
    }

    const stale = targets.filter((t) => t.head && t.before !== t.head);
    const deadline = Date.now() + WAIT_MS;
    await Promise.all(stale.map((t) => refresh(t, deadline)));

    const notes = [];
    for (const t of stale) {
        // HEAD can move again while this runs — another session starting makes
        // the app fast-forward main once more — and the re-index follows it.
        const now = indexedCommit(t.root);
        if (now === t.head || now === git(['rev-parse', 'HEAD'], t.root)) continue;
        const which = t.shared ? `The shared index "${loc.alias}"` : "This worktree's own index";
        const retry = t.shared
            ? `npm --prefix "${loc.mainRoot}" run gitnexus:index`
            : 'npm run gitnexus:index';
        notes.push(
            lockHeld(t.root)
                ? `[GitNexus] ${which} is still being brought up to date, from ${short(t.before)} to ${short(t.head)}. ` +
                      `Until that lands, graph answers describe ${short(t.before)}.`
                : `[GitNexus] ${which} is at ${short(t.before)} but its checkout is at ${short(t.head)}, and bringing it up to date failed. ` +
                      `Graph answers miss everything in between. Retry with: ${retry}`
        );
    }

    if (loc.own) {
        const name = registryName(loc.repoRoot);
        if (name) {
            notes.push(
                `[GitNexus] This worktree has an index of its own, registered as "${name}". Pass repo: "${name}" to the GitNexus tools ` +
                    `to see this branch's code; "${loc.alias}" is the main checkout's.`
            );
        }
    }

    if (notes.length) emit('SessionStart', notes.join('\n'));
}

main()
    .catch(() => {
        /* advisory only: nothing here may disturb a session starting */
    })
    .finally(() => process.exit(0));

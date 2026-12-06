#!/usr/bin/env node
/**
 * Claude Code PreToolUse hook on the GitNexus graph tools — say when the index
 * a call is about to read does not hold the code the call is about.
 *
 * detect_changes is the one that goes wrong silently. It runs `git diff -U0` in
 * the session's checkout, takes each hunk's NEW line numbers, and asks the
 * addressed index which symbols span them. That is right only when the index
 * was built from the content the diff ends in, and from a worktree against the
 * shared index it is not. Measured in the sibling repository persona on
 * 2026-09-27, with the shared index at the worktree's exact base: a diff that
 * inserted 100 lines near the top of one file and edited one function further
 * down came back with 12 "touched" symbols, none of them edited, and without
 * either real change. The same diff against an index of the worktree itself
 * named exactly the three right ones.
 *
 * So for detect_changes it compares, file by file, what the diff ends in with
 * what the index holds — meta.json keeps the SHA-256 of every file as indexed —
 * and when they differ it says so, loudly, with the one command that fixes it.
 *
 * impact and context get a lighter note, once per session and index state:
 * from a worktree that has moved past the index, a symbol the graph cannot find
 * is not evidence that nothing uses it.
 *
 * Taken from Butler SOS Plus, which has it from network.qs and textview.qs;
 * the change for Butler SOS is the time a worktree index takes to build, in
 * the advice.
 *
 * ADVISORY: it never denies a call, and every path ends in exit 0. An index that
 * does not hold a diff makes the answer unreliable rather than always wrong, and
 * the command that fixes it takes seconds. Silence means the index holds the
 * code the call is about.
 */
'use strict';

const path = require('path');
const {
    readInput,
    git,
    readMeta,
    locate,
    registryName,
    addressedIndex,
    sha256File,
    unindexedChanges,
    claimOnce,
    emit,
    short,
} = require('./gitnexus-lib.cjs');

const TOOL = /^mcp__gitnexus__(detect_changes|impact|context)$/;

/** detect_changes' four scopes, as the `git diff` GitNexus runs for each. */
function diffArgs(scope, baseRef) {
    switch (scope || 'unstaged') {
        case 'unstaged':
            return ['diff', '--name-only'];
        case 'staged':
            return ['diff', '--staged', '--name-only'];
        case 'all':
            return ['diff', 'HEAD', '--name-only'];
        case 'compare':
            return baseRef ? ['diff', baseRef, '--name-only'] : null;
        default:
            return null;
    }
}

function listed(files) {
    const shown = files.slice(0, 4).join(', ');
    return files.length > 4 ? `${shown} and ${files.length - 4} more` : shown;
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function ownName(loc) {
    return registryName(loc.repoRoot) || `${loc.alias}--<worktree>`;
}

/** Whether `file` was in the tree at `commit`: if so, an index of that commit left it out on purpose. */
function existedAt(commit, root) {
    return (file) => Boolean(commit) && git(['cat-file', '-e', `${commit}:${file}`], root) !== null;
}

function checkDiff(args, loc, target, meta) {
    // main() locates the checkout from the worktree argument when there is one.
    const diffRoot = loc.repoRoot;
    const gitArgs = diffArgs(args.scope, args.base_ref);
    if (!gitArgs) return null;
    const out = git(gitArgs, diffRoot, 5000);
    if (!out) return null;
    const changed = out
        .split('\n')
        .filter(Boolean)
        .map((file) => ({ path: file, hash: sha256File(path.join(diffRoot, file)) }));
    const { differ, absent } = unindexedChanges(
        meta.fileHashes,
        changed,
        existedAt(meta.lastCommit, diffRoot)
    );
    if (!differ.length && !absent.length) return null;

    const counted = [];
    if (differ.length)
        counted.push(
            `${count(differ.length, 'differs', 'differ')} from what it indexed (${listed(differ)})`
        );
    if (absent.length)
        counted.push(`${count(absent.length, 'is', 'are')} not in it at all (${listed(absent)})`);
    const index = target.shared
        ? `"${loc.alias}" was built from the main checkout at ${short(meta.lastCommit)}`
        : `This worktree's index was built at ${short(meta.lastCommit)}`;

    let fix;
    if (target.shared && loc.linked) {
        const name = ownName(loc);
        const own = loc.own ? readMeta(loc.repoRoot) : null;
        const ownHolds =
            own &&
            (() => {
                const gap = unindexedChanges(
                    own.fileHashes,
                    changed,
                    existedAt(own.lastCommit, diffRoot)
                );
                return !gap.differ.length && !gap.absent.length;
            })();
        fix = ownHolds
            ? `This worktree's own index does hold this diff: call detect_changes with repo: "${name}" instead.`
            : `Index this worktree first — npm run gitnexus:index, about 15 s, registers it as "${name}" — ` +
              `then call detect_changes with repo: "${name}".`;
    } else {
        fix = 'Re-index first — npm run gitnexus:index — then call detect_changes again.';
    }

    return (
        `[GitNexus] detect_changes is about to read this diff against an index that does not hold it. ` +
        `${index}; of the ${count(changed.length, 'file', 'files')} this diff touches, ${counted.join(' and ')}.\n` +
        `It places every hunk by its new line numbers on the index's symbol ranges, so its changed-symbol list will ` +
        `name symbols nobody edited and leave out ones that were edited. Do not report that list as what changed.\n` +
        fix
    );
}

function checkProvenance(sessionId, loc, target, meta) {
    // The main checkout's own sessions: the reindex git hooks and the
    // session-start hook keep that index at its HEAD.
    if (target.shared && !loc.linked) return null;
    const head = git(['rev-parse', 'HEAD'], loc.repoRoot);
    const status = git(['status', '--porcelain'], loc.repoRoot, 5000);
    if (!head || status === null) return null;
    const dirty = status.length > 0;
    if (meta.lastCommit === head && !dirty) return null;
    if (!claimOnce(sessionId, `graph:${target.root}:${meta.lastCommit}:${head}:${dirty}`))
        return null;

    const tree =
        meta.lastCommit === head
            ? 'this worktree has uncommitted changes since'
            : `this worktree is at ${short(head)}${dirty ? ', with uncommitted changes' : ''}`;
    if (!target.shared) {
        return (
            `[GitNexus] This worktree's own index is at ${short(meta.lastCommit)}; ${tree}. ` +
            'Re-index — npm run gitnexus:index — before relying on it for what has changed.'
        );
    }
    const name = ownName(loc);
    return (
        `[GitNexus] "${loc.alias}" is the main checkout's index, at ${short(meta.lastCommit)}; ${tree}. ` +
        'Whatever this branch added or moved is not in it, so a symbol it cannot find is not evidence that nothing uses it. ' +
        (loc.own
            ? `This worktree has an index of its own: pass repo: "${name}".`
            : `To see this branch's code, index the worktree — npm run gitnexus:index, about 15 s — and pass repo: "${name}".`)
    );
}

function main() {
    const input = readInput();
    const tool = TOOL.exec(String(input.tool_name || ''));
    if (!tool) return;
    const cwd = input.cwd || process.cwd();
    if (!path.isAbsolute(cwd)) return;
    const args = input.tool_input || {};
    // detect_changes takes a worktree when the MCP server runs from elsewhere, as
    // GitNexus advises for a server started in the main checkout. The diff is that
    // worktree's, so the index it needs, and the advice, are worked out from there.
    const where =
        typeof args.worktree === 'string' && path.isAbsolute(args.worktree) ? args.worktree : cwd;
    const loc = locate(where);
    if (!loc) return;
    const target = addressedIndex(args.repo, loc);
    if (!target) return;
    const meta = readMeta(target.root);
    if (!meta || !meta.lastCommit) return;

    const note =
        tool[1] === 'detect_changes'
            ? checkDiff(args, loc, target, meta)
            : checkProvenance(input.session_id, loc, target, meta);
    if (note) emit('PreToolUse', note);
}

try {
    main();
} catch {
    /* advisory only: a check that fails must never disturb the call */
}
process.exit(0);

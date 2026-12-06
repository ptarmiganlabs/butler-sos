#!/bin/sh
#
# Refresh the GitNexus knowledge-graph index after git changes the working tree.
#
# Run by pre-commit after a commit, merge, checkout or rewrite: the gitnexus-reindex hook in
# .pre-commit-config.yaml. It used to sit in .husky/, behind four husky wrappers. husky took git's
# core.hooksPath for them, which left the hooks pre-commit installs in .git/hooks unrun, so every
# commit-time guard in .pre-commit-config.yaml went dead without a word. The repository now has
# one hook manager, pre-commit, and this script is one of its hooks.
#
# Why a hook rather than documentation: CLAUDE.md already tells agents to re-index
# when the index goes stale, and it still went stale (indexed at b9838d0 while
# master sat at eff55fc). Instructions are a backstop; the hook is the mechanism.
#
# This runs SYNCHRONOUSLY because an incremental index is fast. Running in the
# background would buy little and risks concurrent writers corrupting KuzuDB.
#
# It never blocks a git operation: every failure path exits 0. Its one-line notices still reach
# the terminal, because the hook is `verbose`, which shows a passing hook's output.

set -u

# post-checkout. pre-commit hands git's arguments over as environment variables, which is what the
# husky wrapper read from $1-$3. Only a branch checkout moves the tree enough to matter (type 1; a
# file checkout or `git stash pop` is type 0), and one that leaves HEAD where it was
# (`git switch -c` from HEAD) changes nothing.
if [ -n "${PRE_COMMIT_CHECKOUT_TYPE:-}" ]; then
    [ "$PRE_COMMIT_CHECKOUT_TYPE" = 1 ] || exit 0
    [ "${PRE_COMMIT_FROM_REF:-}" != "${PRE_COMMIT_TO_REF:-}" ] || exit 0
fi

# A rebase in progress. A rebase runs post-checkout once and post-commit for every commit it
# replays, then post-rewrite once at the end, all while its state directory is still there.
# Re-indexing once per replayed commit would add seconds per commit for nothing, so everything but
# the closing post-rewrite is skipped.
if [ -z "${PRE_COMMIT_REWRITE_COMMAND:-}" ]; then
    for state in rebase-merge rebase-apply; do
        if [ -d "$(git rev-parse --path-format=absolute --git-path "$state" 2>/dev/null)" ]; then
            exit 0
        fi
    done
fi

TOP="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$TOP" || exit 0

# A missing index means a FULL build, which is far too slow to run inside a hook.
# Leave it to the developer and say so, in the main checkout only: a linked worktree
# (.claude/worktrees/*) has no index of its own as a rule, and saying so after its every
# commit would be noise. The two git dirs differing identifies one.
if [ ! -d ".gitnexus" ]; then
    COMMON_DIR="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || exit 0
    GIT_DIR="$(git rev-parse --path-format=absolute --git-dir 2>/dev/null)" || exit 0
    if [ "$COMMON_DIR" = "$GIT_DIR" ]; then
        echo "gitnexus: no index in this checkout — run 'npm run gitnexus:refresh' to build one." >&2
    fi
    exit 0
fi

# node runs the wrapper, npx runs GitNexus itself. Both are checked, and both exit
# silently: an environment without them cannot act on any advice we could print.
command -v node >/dev/null 2>&1 || exit 0
command -v npx >/dev/null 2>&1 || exit 0

# The pinned version, the analyze flags and the npx invocation all live in
# scripts/gitnexus.js — one definition shared by this hook and the gitnexus:* npm
# scripts, so there is no second copy to keep in sync.
#
# The wrapper is absent from every commit made before it was introduced, and
# post-checkout fires on exactly those. That is not the same as GitNexus being
# missing, so it does not get the same message: `npm run gitnexus:install` would
# not fix it, and telling someone to run it wastes their time.
if [ ! -f scripts/gitnexus.js ]; then
    echo "gitnexus: scripts/gitnexus.js not in this checkout — skipping re-index." >&2
    exit 0
fi

# `check` probes for an already-installed copy without fetching one. Nothing on this
# path may download: a hook that installed and executed a package after every commit
# would be a supply-chain surface (SonarCloud shell:S6505, and a fair point). GitNexus
# is not a devDependency either — ~40 MB unpacked with native tree-sitter builds is a
# lot to add to every CI install for a local developer convenience — so it is fetched
# once, deliberately, by `npm run gitnexus:install`.
if ! node scripts/gitnexus.js check >/dev/null 2>&1; then
    echo "gitnexus: not installed — run 'npm run gitnexus:install' to enable auto-reindexing." >&2
    exit 0
fi

# Retried once: the KuzuDB index is held open by the GitNexus MCP server when an
# agent session is running, and a write from here can lose that lock race. A silent
# stale index defeats the whole point, so give it a second chance before giving up.
reindex() {
    node scripts/gitnexus.js index >/dev/null 2>&1
}

if ! reindex; then
    sleep 2
    if ! reindex; then
        echo "gitnexus: index refresh failed twice; run 'npm run gitnexus:index' manually." >&2
        exit 0
    fi
fi

exit 0

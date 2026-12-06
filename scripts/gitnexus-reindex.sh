#!/bin/sh
#
# Bring the GitNexus index of this checkout up to date after git has changed its working tree.
#
# Run by pre-commit after a commit, merge, checkout or rewrite (the gitnexus-reindex hook in
# .pre-commit-config.yaml), and by the SessionStart hook in .claude/hooks for the moves git runs no
# hook for. It used to sit in .husky/, behind four husky wrappers. husky took git's core.hooksPath
# for them, which left the hooks pre-commit installs in .git/hooks unrun, so every commit-time guard
# in .pre-commit-config.yaml went dead without a word. The repository now has one hook manager,
# pre-commit, and this script is one of its hooks; the decisions a husky wrapper made before calling
# it are made in it instead.
#
# Why a hook rather than an instruction: agents were told to re-index when the index went stale, and
# it went stale anyway (indexed at b9838d0 while master sat at eff55fc). Instructions are a
# backstop; the hook is the mechanism.
#
# It runs synchronously, because two writers at once would fight over the database. It never fails
# a git operation: every path exits 0. Its one-line notices still reach the terminal, because the
# pre-commit hook is `verbose`, which shows a passing hook's output.
#
# What to run, the pinned version and the index name live in scripts/gitnexus.sh, so this file and
# `npm run gitnexus:index` cannot drift apart. What stays here is hook policy: when a re-index is
# worth doing, and how to give up without breaking git.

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

# A linked worktree (.claude/worktrees/*) has its own git dir and shares the common one, so the two
# paths differing identifies one. A worktree has no index until `npm run gitnexus:index` is run in
# it, and that is the intended state, not a mistake: until then it uses the main checkout's.
COMMON_DIR="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || exit 0
GIT_DIR="$(git rev-parse --path-format=absolute --git-dir 2>/dev/null)" || exit 0

# A missing index means a full build, which is too slow for a hook. Leave it to the developer, and
# mention it in the main checkout only.
if [ ! -d ".gitnexus" ]; then
    if [ "$COMMON_DIR" = "$GIT_DIR" ]; then
        echo "gitnexus: no index in this checkout - run 'npm run gitnexus:index' to build one." >&2
    fi
    exit 0
fi

# Resolved from this script's own location, so the path holds wherever the hook is run from.
RUNNER="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)/gitnexus.sh"
[ -f "$RUNNER" ] || exit 0

# Checked here rather than left to the runner: a missing toolchain must not fail a git operation,
# and this file owns that guarantee. `check` fetches nothing.
if ! sh "$RUNNER" check >/dev/null 2>&1; then
    echo "gitnexus: not installed - run 'npm run gitnexus:install' to keep the index current." >&2
    exit 0
fi

# Retried once. What remains to lose a race against is a second writer, such as a session's
# refresh, holding the database's file lock: the MCP servers open the index read-only, and an
# analyze succeeds while they hold it. A silently stale index defeats the point of the hook, so it
# gets a second try before it gives up.
reindex() {
    sh "$RUNNER" index >/dev/null 2>&1
}

if ! reindex; then
    sleep 2
    if ! reindex; then
        echo "gitnexus: index refresh failed twice; run 'npm run gitnexus:index' to see why." >&2
        exit 0
    fi
fi

exit 0

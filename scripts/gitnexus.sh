#!/bin/sh
#
# Invoke the GitNexus CLI. Everything in this repository that runs GitNexus goes through this file:
# the gitnexus:* npm scripts, the re-index git hook (scripts/gitnexus-reindex.sh), and through that
# hook the Claude Code hooks in .claude/hooks. docs/README.gitnexus.md explains the set-up as a
# whole, and plabs-house-rules rules/agents/gitnexus.md is the rule it follows. It is Butler SOS
# Plus's runner, with only the index name and the wording changed.
#
# Usage: gitnexus.sh install|check|status|index|refresh|name
#
# WHICH GITNEXUS RUNS. The globally installed binary when there is one: it is the build the GitNexus
# MCP server runs, so the index written here and the graph an agent reads are made by the same
# version. Otherwise the pinned version, from npx's cache.
#
# From the cache only, with --no-install, never `npx --yes`. A hook that fetched a package from the
# registry after a commit would turn routine git activity into an unreviewed install, with its
# install scripts (SonarCloud shell:S6505). `install` is the one mode that fetches, and it is only
# ever run by hand. GitNexus is not a devDependency: it is about 40 MB with native builds, too much
# to add to every CI install for a tool only developers' machines run.
#
# WHAT IT WRITES. The index, and nothing else. --index-only keeps analyze from writing into the
# checkout: no GitNexus block in CLAUDE.md or AGENTS.md, no skill files under .claude/skills/.
# .gitnexusrc sets the same for everything that does not come through here (a bare
# `gitnexus analyze`, the MCP server, the gitnexus-cli skill).
#
# --index-only is passed here as well, on purpose. .gitnexusrc covers only a checkout that has one,
# and the SessionStart hook re-indexes the main checkout with this worktree's copy of this file. The
# main checkout can be on a commit from before .gitnexusrc existed, and an analyze there without the
# flag would write GitNexus's files into it.
#
# UNDER WHICH NAME. The main checkout registers under .gitnexusrc's `name`; that is the shared index.
# A linked worktree (.claude/worktrees/*) registers under that name followed by git's name for the
# worktree; that is its own index. The registry holds one path per name, and the plain name belongs
# to the main checkout. The name is read from the .gitnexusrc next to this file, so it is there
# even when the checkout being indexed has none, and the CLI gets it as --name every time.
#
# WHERE THE CODE MAY GO. Nowhere off this machine, as a rule rather than a secret: this repository
# is public, but the house rule keeps the refusal below in every repository, because it costs
# nothing. GitNexus keeps all of the index on the machine except in one configuration: embeddings
# computed by a remote endpoint, which receives the code to embed. index and refresh refuse to run
# with one set.

set -eu

# The pinned version: used when GitNexus is not installed globally, and what `install` fetches.
# This is the only place it is written; scripts/__tests__/gitnexus-pin.test.js fails on a second
# copy.
GITNEXUS_VERSION=1.6.12

# The dependencies whose install scripts `install` lets run, and nothing else. npm 12 blocks
# dependency install scripts by default, and GitNexus's graph database needs its script: it copies
# the native binary for this platform into place. Without it the install looks fine, and `--version`
# and `status` succeed, but every analyze fails, including every re-index the git hook runs.
# docs/README.gitnexus.md says why none of GitNexus's other install scripts is needed.
ALLOW_SCRIPTS=@ladybugdb/core

HERE="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"

# A worktree's git dir is .git/worktrees/<name> under the common one; in the main checkout the two
# are the same directory. Both are asked in the working directory: the checkout being indexed.
GIT_DIR="$(git rev-parse --path-format=absolute --git-dir 2>/dev/null || true)"
COMMON_DIR="$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)"
LINKED=false
if [ -n "$GIT_DIR" ] && [ "$GIT_DIR" != "$COMMON_DIR" ]; then
    LINKED=true
fi

usage() {
    echo "usage: gitnexus.sh install|check|status|index|refresh|name" >&2
}

registry_name() {
    base="$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).name ?? ""' \
        "$HERE/.gitnexusrc")"
    if [ -z "$base" ]; then
        echo "gitnexus.sh: .gitnexusrc has no name to register this checkout under" >&2
        return 1
    fi
    if [ "$LINKED" = true ]; then
        echo "${base}--$(basename "$GIT_DIR")"
    else
        echo "$base"
    fi
}

# The host of a URL, without scheme, user, port, path or IPv6 brackets. The port is taken off a name
# with one colon only, so an IPv6 address out of its brackets keeps its colons.
host_of() {
    printf '%s' "$1" | sed -E \
        -e 's#^[A-Za-z][A-Za-z0-9+.-]*://##' \
        -e 's#[/?\#].*$##' \
        -e 's#^.*@##' \
        -e 's#^\[([^]]*)\](:[0-9]*)?$#\1#' \
        -e 's#^([^:]*):[0-9]*$#\1#'
}

# Refuse an embeddings endpoint on another machine. GITNEXUS_EMBEDDING_URL is the one setting that
# sends code to one; the CLI flag for it cannot reach GitNexus through this file, and
# scripts/__tests__/gitnexus-pin.test.js keeps the .gitnexusrc key for it out.
refuse_remote_embeddings() {
    url="${GITNEXUS_EMBEDDING_URL:-}"
    [ -n "$url" ] || return 0
    case "$(host_of "$url")" in
        localhost | 127.0.0.1 | ::1) return 0 ;;
    esac
    echo "gitnexus.sh: GITNEXUS_EMBEDDING_URL is set to $url, which would send this" >&2
    echo "repository's source to another machine to be embedded. The index is built on this" >&2
    echo "machine alone: unset it for this command, or point it at localhost." >&2
    return 1
}

MODE="${1:-}"

# One mode and nothing after it. The modes set GitNexus's arguments themselves, so anything more,
# such as `npm run gitnexus:index -- --force`, would be dropped without a word, and the run that
# follows would not be the one asked for. Refusing says so.
if [ "$#" -gt 1 ]; then
    shift
    echo "gitnexus.sh: takes a mode and nothing else; not passed on: $*" >&2
    usage
    exit 2
fi

case "$MODE" in
    install)
        exec npx --yes --allow-scripts="$ALLOW_SCRIPTS" "gitnexus@${GITNEXUS_VERSION}" --version
        ;;
    check)
        # Whether a re-index could run, answered by the exit code alone. Nothing is fetched.
        if command -v gitnexus >/dev/null 2>&1; then
            exit 0
        fi
        command -v npx >/dev/null 2>&1 || exit 1
        exec npx --no-install "gitnexus@${GITNEXUS_VERSION}" --version >/dev/null 2>&1
        ;;
    name)
        registry_name
        exit
        ;;
    status)
        set -- status
        ;;
    index)
        # No --embeddings here: computing them is the slow part, and an analyze without the flag
        # keeps the embeddings already in the index.
        set -- analyze --index-only
        ;;
    refresh)
        set -- analyze --index-only --embeddings
        ;;
    *)
        usage
        exit 2
        ;;
esac

if [ "$MODE" != status ]; then
    refuse_remote_embeddings
    NAME="$(registry_name)"
    if [ "$LINKED" = true ]; then
        echo "gitnexus.sh: indexing this worktree as ${NAME}" >&2
    fi
    set -- "$@" --name "$NAME"
fi

if command -v gitnexus >/dev/null 2>&1; then
    exec gitnexus "$@"
fi
exec npx --no-install "gitnexus@${GITNEXUS_VERSION}" "$@"

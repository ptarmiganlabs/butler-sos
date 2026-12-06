# GitNexus in Butler SOS

GitNexus builds a knowledge graph of this repository's code: every function, class and constant,
what calls what, and the execution flows through them. Its MCP server lets a coding agent ask the
graph instead of grepping: what calls a function, what breaks if it changes, which symbols a diff
touches. Everything happens on this machine.

This file covers how the index is set up here and how it is kept current. The rule it follows is
plabs-house-rules
[`rules/agents/gitnexus.md`](https://github.com/ptarmiganlabs/plabs-house-rules/blob/main/rules/agents/gitnexus.md),
and Butler SOS Plus is the set-up it was taken from. `CLAUDE.md` has the short version for agents.

## Contents

- [What is set up where](#what-is-set-up-where)
- [Setting up a machine and a clone](#setting-up-a-machine-and-a-clone)
- [Two kinds of index](#two-kinds-of-index)
- [How the index is kept current](#how-the-index-is-kept-current)
- [Commands](#commands)
- [Nothing written into the checkout but the index](#nothing-written-into-the-checkout-but-the-index)
- [What is indexed](#what-is-indexed)
- [The pinned version, and the one install script](#the-pinned-version-and-the-one-install-script)
- [Windows](#windows)

## What is set up where

Some of GitNexus belongs to the machine and some to this repository.

| Per machine (`gitnexus setup`) | In this repository |
| --- | --- |
| The global `gitnexus` binary, and the MCP server Claude Code starts from it | `.gitnexusrc`: the index's name, and `indexOnly` |
| GitNexus's standard skills in `~/.claude/skills/` | `scripts/gitnexus.sh`: the one place GitNexus is run from, and its pinned version |
| Claude Code hooks in `~/.claude/hooks/gitnexus/` | `scripts/gitnexus-reindex.sh`, run by pre-commit after git changes the working tree |
| The registry of indexes, `~/.gitnexus/registry.json` | `.claude/hooks/` and `.claude/settings.json`: a SessionStart refresh and a check before `detect_changes`, `impact` and `context` |
| | The index itself, `.gitnexus/`, in each checkout that has one; gitignored, never committed |

## Setting up a machine and a clone

**The machine.** Install GitNexus globally at the version `GITNEXUS_VERSION` in
`scripts/gitnexus.sh` names, then let it configure Claude Code:

```bash
npm install -g --allow-scripts=@ladybugdb/core gitnexus@<GITNEXUS_VERSION>
```

npm 12 needs `--allow-scripts` for the reason under
[the one install script](#the-pinned-version-and-the-one-install-script); npm 11 runs the script
regardless.

```bash
gitnexus setup
```

On a machine without the global binary, `npm run gitnexus:install` puts the pinned version in npx's
cache instead, and everything here runs that copy. The MCP server, though, comes from
`gitnexus setup`.

**The clone.** `npm install` runs `scripts/install-git-hooks.mjs`, which installs pre-commit's hooks:
the commit-time guards, and the four that run after git has changed the working tree
([README.git-hooks.md](README.git-hooks.md)). Git keeps hooks in the common git directory, so
installing them once covers the main checkout and every worktree.

Then build the shared index, once, in the main checkout:

```bash
npm run gitnexus:index
```

From then on the hooks keep it current.

## Two kinds of index

| Index | Registered as | Built from | Exists |
| --- | --- | --- | --- |
| Shared | `butler-sos` | The main checkout, `~/code/butler-sos` | Once `npm run gitnexus:index` has run there |
| A worktree's own | `butler-sos--<worktree>`, for example `butler-sos--gitnexus-standard` | That worktree, under `.claude/worktrees/` | Only after `npm run gitnexus:index` in that worktree |

GitNexus refuses a second path under a name given with `--name`, and the plain name belongs to the
main checkout, so a worktree registers under a name of its own. (Without `--name`, two paths can
end up sharing a name, and then `repo` cannot tell them apart; before this set-up, three indexes on
one machine were all named `butler-sos`.) `scripts/gitnexus.sh` derives the worktree's name from
`.gitnexusrc` and git's name for the worktree, and passes it every time; `npm run gitnexus:index`
prints it, and so does the SessionStart hook.

**Removing a worktree leaves its entry behind.** Deleting the worktree deletes its `.gitnexus/`,
but not its line in `~/.gitnexus/registry.json`, so `gitnexus list` keeps showing the dead path.
Git reuses a removed worktree's name, and GitNexus will not register that name at a new path while
the old entry is there: a later worktree of the same name at another place then fails every
re-index, and the hook reports only `index refresh failed twice`. Remove the entry when you remove
the worktree, giving its name or its old path:

```bash
gitnexus remove --force butler-sos--<worktree>
```

**Which to use.** The shared index describes the main checkout, which usually sits on `master`,
often some commits behind. It answers "what calls this" and "how does this work" well enough for
most reading. It cannot see what a branch added or moved, and `detect_changes` in a worktree goes
wrong against it: GitNexus takes each hunk's new line numbers from the worktree's diff and asks the
index which symbols span them. Against an index of other content, that names symbols nobody edited
and misses the ones that were. The sibling repository persona measured it: a diff that inserted
100 lines near the top of a file and edited one function further down came back with 12 "touched"
symbols, none of them edited, and without either real change. An index of the worktree itself named
exactly the right three.

So before `detect_changes`, or `impact` on code the branch changed, build the worktree's own index
(about 15 s here on 2026-12-06) and pass its name as `repo`. The graph-check hook says so whenever a
call is about to read a diff against an index that does not hold it.

GitNexus tools take a `repo` argument. Pass it on every call: with more than one index registered,
GitNexus does not guess.

## How the index is kept current

### After git changes the working tree

The `gitnexus-reindex` hook in `.pre-commit-config.yaml` runs `scripts/gitnexus-reindex.sh` after a
commit, merge, checkout or rewrite. `default_install_hook_types` makes `pre-commit install` write
those four git hooks as well as `pre-commit`.

The hook re-indexes the checkout it runs in, if that checkout has an index, incrementally: 3 s when
nothing changed and 9 s after a one-file change, measured here on 2026-12-06. It runs
synchronously, because two writers at once would fight over the database. What it skips:

| Git operation | Hooks git runs | Re-indexes |
| --- | --- | --- |
| `git commit` | post-commit | once |
| `git commit --amend` | post-commit, post-rewrite | twice, the second a no-op |
| `git switch`, `git checkout <branch>` | post-checkout | once, unless HEAD stays where it was (`git switch -c`) |
| `git checkout -- <file>`, `git stash pop` | post-checkout, file checkout | never |
| `git merge`, `git pull` | post-merge | once |
| `git rebase` of n commits | post-checkout, n × post-commit, post-rewrite | once, at post-rewrite |
| `git worktree add` | post-checkout, in the new worktree | never: a new worktree has no index |
| `git reset --hard`, `git am` | none that re-indexes | never: run `npm run gitnexus:index` |

It never fails a git operation: every path exits 0. Its notices still reach the terminal, because
the pre-commit hook is `verbose`, which shows a passing hook's output, at the cost of two lines (the
hook id and its duration) after each of those git operations. The notices:

- `no index in this checkout` — the main checkout has none: run `npm run gitnexus:index`. A worktree
  without an index of its own says nothing; that is the normal state.
- `not installed` — no global `gitnexus`, and no pinned copy in npx's cache: install one as above.
- `index refresh failed twice` — run `npm run gitnexus:index` to see why. A second writer holding the
  database, such as a session's refresh, is the usual cause, and the hook already retries once. An
  install without its database binary fails the same way every time; see
  [the one install script](#the-pinned-version-and-the-one-install-script).

The pre-commit workflow runs the `pre-commit` stage alone, so the re-index never runs in CI.

### When a session starts

Git does not run a hook for every way a checkout moves. The desktop app has fast-forwarded a main
checkout's default branch with git hooks switched off, and it pools worktrees and hands them to new
sessions on new branches. So `.claude/hooks/gitnexus-session-start.cjs` compares each index this
session could use (the shared one, and this worktree's own if it has one) with its checkout's HEAD,
and re-indexes any that are behind, through the same `scripts/gitnexus-reindex.sh`. It waits at
most 30 s, and lets a longer refresh finish in the background. It tells the session which name its
own index has, and says so when an index could not be brought up to date.

### Before a graph call

`.claude/hooks/gitnexus-graph-check.cjs` runs before `detect_changes`, `impact` and `context`.
Before `detect_changes` it compares, file by file, what the diff ends in with what the addressed
index holds (GitNexus keeps each indexed file's SHA-256 in `meta.json`), and says so when they
differ. Before `impact` and `context` it notes, once per session, when the index is behind the
worktree. It advises and never refuses a call.

## Commands

| Command | Does |
| --- | --- |
| `npm run gitnexus:index` | Brings the index of this checkout up to date, incrementally; builds it the first time. In a worktree, builds or updates the worktree's own index |
| `npm run gitnexus:refresh` | The same, with embeddings for semantic search. They are the slow part, so the hook leaves them out; an analyze without them keeps the ones already there |
| `npm run gitnexus:status` | Whether this checkout's index matches its HEAD |
| `npm run gitnexus:install` | Puts the pinned version in npx's cache, for a machine without the global binary. The one command that fetches |

Every one of them goes through `scripts/gitnexus.sh`, and so do the git hook and the Claude Code
hooks, so the version, the flags and the index name are each written once. Never run a bare
`gitnexus analyze` or `npx gitnexus`. The read-only subcommands (`impact`, `context`, `query`,
`detect-changes`) are safe to run directly with the global binary, given `-r` and the index's name.

## Nothing written into the checkout but the index

`indexOnly` in `.gitnexusrc` stops every analyze, a bare one and the MCP server's included, from
writing into the checkout: no GitNexus block in `CLAUDE.md` or `AGENTS.md`, no copies of GitNexus's
standard skills in `.claude/skills/`, and no generated area skills. `scripts/gitnexus.sh` passes
`--index-only` as well, because the SessionStart hook can index the main checkout while it is on a
commit from before `.gitnexusrc` existed.

Until December 2026 this repository did the opposite: it kept GitNexus's generated block in both
agent files, a copy of the standard skills, and 20 generated area skills, all committed. The block
named only the main checkout's index and so pointed agents in a worktree at the wrong one, and each
analyze rewrote it; the standard skills are installed per machine by `gitnexus setup`; and the area
skills described the code's clusters as they were at the last refresh, which nothing kept current.
The graph answers the same questions live, through `query` and the `clusters` resource. So the
GitNexus section of `CLAUDE.md` and `AGENTS.md` is written by hand, and nothing else is kept.

The index itself, `.gitnexus/`, holds the full text of every indexed file. It is gitignored, by
`.gitignore` and by the `*` file GitNexus writes into it. `scripts/gitnexus.sh` also refuses to
index with `GITNEXUS_EMBEDDING_URL` pointing anywhere but `localhost`, `127.0.0.1` or `::1`, since
such an endpoint receives the code to embed. This repository is public, so nothing secret is at
stake; the house rule keeps the refusal in every repository because it costs nothing.

## What is indexed

314 files on 2026-12-06: the source under `src/`, `scripts/` and `tools/`, the configuration files,
and the Markdown under `docs/`. GitNexus leaves out what it takes for tests and build output by
default: every `__tests__` and `fixtures` directory, `dist/`, `build/`, `coverage/`, and whatever
`.gitignore` names. It leaves out every dot-folder and dot-file too, so `.github/`, `.claude/` and
`.pre-commit-config.yaml` are not in the graph. The graph-check hook knows these rules, and does not
count a changed file it leaves out as missing from the index.

So `impact` does not list the tests that cover a symbol. Run the whole suite, `npm test`, not the
tests the graph points at.

## The pinned version, and the one install script

`GITNEXUS_VERSION` in `scripts/gitnexus.sh` is the only place the version is written;
`scripts/__tests__/gitnexus-pin.test.js` fails on a second copy. Read the version there, not from
here. The global binary is used when there is one, because it is the build the MCP server runs, so
the index written and the graph read come from the same version. Keep the two the same: upgrade the
global binary when the pin moves.

Nothing runs `npx --yes`, which would fetch whatever the registry serves, except
`npm run gitnexus:install`, run by hand. Every other path runs `npx --no-install`, which uses a copy
already in the cache and never fetches one. A hook that installed a package after every commit would
turn routine git work into an unreviewed install, with its install scripts (SonarCloud
`shell:S6505`). GitNexus is not a devDependency either: it is about 40 MB unpacked with native
builds, too much to add to every CI install for a tool only developers' machines run.

**The install script.** npm 12 blocks dependency install scripts by default. One of GitNexus's
needs its script: `@ladybugdb/core`, the graph database, copies the native binary for this platform
(`lbugjs.node`) into place. `npm run gitnexus:install` allows that script and no other
(`ALLOW_SCRIPTS` in `scripts/gitnexus.sh`), and the global install above does the same. The grant is
made on that one command and nowhere else:

- **Not on the other commands.** npm runs install scripts only while it installs, and every other
  command runs `npx --no-install`.
- **Not in `.npmrc`**, this repository's or your own. `npm run` hands `.npmrc` settings to
  everything it starts as `npm_config_*` environment variables, and npm 12 refuses `allow-scripts`
  from the environment in project commands such as `npm audit` and `npm ci`. `npm run deps:audit`
  would then fail with `EALLOWSCRIPTS`, because `audit-ci` runs `npm audit`.
- **Not in `package.json`.** `npx` ignores the `allowScripts` field by design, so it would never
  reach this install.

The rest stay blocked, and none is needed: the tree-sitter grammars ship prebuilt binaries,
`onnxruntime-node` bundles its CPU binaries (its script only fetches CUDA libraries on Linux x64),
`@scarf/scarf` reports installs to an analytics service, and `protobufjs` checks version ranges.

**Repairing an install made without the binary.** Without the database binary the install looks
healthy: `--version` and `npm run gitnexus:status` succeed. Every analyze fails, with
`LadybugDB native binary (lbugjs.node) is missing`, and the hook reports only
`index refresh failed twice`. Installing again does not help, because npx reuses its cache folder
for a version it already holds. Find that folder, then either run the skipped script or delete the
folder and install again:

```bash
grep -H '"gitnexus@' "$(npm config get cache)"/_npx/*/package.json
```

```bash
node <folder>/node_modules/@ladybugdb/core/install.js
```

Confirm with `npm run gitnexus:index`, not `gitnexus:status`, which succeeds either way.

**Bumping the pin.** Change `GITNEXUS_VERSION`, upgrade the global binary to match, and run
`npm run gitnexus:index`. A new version can rebuild the index from scratch on its first run. If the
new version brings another dependency that needs its install script, `gitnexus:index` is where it
shows: add it to `ALLOW_SCRIPTS`, and repair the cache folder as above. Under npm 12, this
repository's `min-release-age` (`.npmrc`) applies to `npm run gitnexus:install` too, so a release
younger than that cannot be installed that way.

## Windows

`scripts/gitnexus.sh` and the re-index hook are `sh` scripts. Git runs its hooks with `sh` on every
platform, Git for Windows included, so the re-index works there. The npm scripts and the Claude
Code hooks start `sh` by name, though, and npm runs scripts through `cmd.exe`, which finds no `sh`
unless Git for Windows was installed with its Unix tools on `PATH`. On Windows, run the
`gitnexus:*` npm scripts from Git Bash, or set npm's `script-shell` to Git for Windows' `bash.exe`.

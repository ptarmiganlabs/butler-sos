## Butler SOS — Agent Guide

<!-- gitnexus:start -->
## GitNexus

This repository is indexed by GitNexus: a knowledge graph of the code, on this machine, with an MCP
server that answers what calls what, what a change breaks and which symbols a diff touches.
[`docs/README.gitnexus.md`](docs/README.gitnexus.md) has the whole set-up. This section is written
by hand: `indexOnly` in `.gitnexusrc` keeps GitNexus from writing a block of its own here.

### Which index, under which name

Pass `repo` on every GitNexus call. With more than one index registered, GitNexus does not guess.

- **`butler-sos`** is the shared index, of the main checkout, `~/code/butler-sos`. That checkout
  usually sits on `master`, often some commits behind. Use it for "what calls this" and "how does
  this work".
- **`butler-sos--<worktree>`**, after git's name for the worktree, is a worktree's own index. It
  exists once `npm run gitnexus:index` has run in that worktree, which prints the name; the
  SessionStart hook names it too.

Before `detect_changes`, or `impact` on code this branch changed, build the worktree's own index and
pass its name. Against the shared index, `detect_changes` maps the worktree diff's line numbers onto
other content: it names symbols nobody edited and misses the ones that were. The graph-check hook
warns when a call is about to do that.

### Using the graph

- Run `impact` (upstream) before changing a function, class or method others call. Report the blast
  radius, and stop to tell the user when it says HIGH or CRITICAL.
- Run `detect_changes` before committing, against the worktree's own index, to check that the change
  touches only what it should.
- Use `query` to find execution flows instead of grepping, and `context` for one symbol's callers,
  callees and flows.
- Rename a symbol with `rename`, not find-and-replace.
- **Tests are not in the graph.** GitNexus leaves `__tests__` and `fixtures` out, so `impact` lists
  no tests. Run the whole suite, `npm test`, not the tests the graph points at.

### Keeping it current

The git hooks re-index after a commit, merge, checkout or rebase, and the SessionStart hook catches
what git runs no hook for. To re-index by hand, use the npm scripts and nothing else:

```bash
npm run gitnexus:index
```

`npm run gitnexus:status` says whether this checkout's index matches its HEAD, and
`npm run gitnexus:refresh` adds embeddings for semantic search. Never run a bare `gitnexus analyze`
or `npx gitnexus`: the scripts carry the pinned version, the index's name and `--index-only`.
<!-- gitnexus:end -->

## Ask before building when the goal is unclear

**Ask up to four clarifying questions before starting** whenever anything about the intended
goal, the requirements, which files to touch, or the existing conventions is ambiguous. Ask them
up front, together, not one at a time mid-task.

Ambiguous means two readings would lead to materially different work. It does not mean every
judgement call — if the repo, the code or an obvious default settles it, settle it and say which
way you went. The test is whether being wrong would waste the work.

Ask especially about **what the change is meant to prevent or achieve**, not just what to build.
A task framed only as an implementation invites verification that confirms the code does what it
says, rather than that it solves the problem — which is how a change can pass every check and
still miss the point.

## Git workflow

- **STOP when the solution is done. Do not commit, push, open a PR, or merge until Göran says
  so.** Finish the work, leave it in the working tree, and report what changed and what you
  verified. This is not a gate you can decide you have satisfied. Only an explicit instruction
  releases it, and it releases only the step named — "commit this" is not permission to push,
  and "push" is not permission to merge.
- **Branch names MUST be prefixed with `claude/`.** When creating a branch for ongoing work,
  name it `claude/<short-description>` — e.g. `claude/fix-udp-source-validation`. This keeps
  agent-created branches clearly namespaced and easy to filter or bulk-clean.
- Never commit directly to `master` — branch first, then open a PR
- **One topic per commit.** Group changes by the subject they address, not by the order you
  happened to make them. Work that touches three unrelated things is three commits, and often
  three branches. A commit message that needs the word "and" to describe itself is usually two
  commits. An unrelated fix noticed in passing does not belong in the current commit.
- Conventional Commits required; release-please derives the changelog and version bump from
  the commit type, so the type is load-bearing, not decoration. Format the subject as
  `<type>: <imperative summary>`. Sections defined in `release-please-config.json`: `feat`,
  `fix`, `chore`, `refactor`, `docs`, `build`, `test`

## Releases

- **Releases are drafts, tagged as they are made** (`"draft": true` and
  `"force-tag-creation": true` in `release-please-config.json`). Merging the release pull
  request creates the draft and the tag `butler-sos-vX.Y.Z` together, and ci's `publish-*`
  jobs attach the SBOM and the Linux, macOS and Windows zips. So a tag does not mean a release
  is out; ask the release: `gh release view butler-sos-vX.Y.Z --json isDraft`.
- **Publishing the draft is what ships it.** `docker-image-build.yaml` (Docker Hub, including
  `latest`) and `virus-scan.yaml` run on `release: published`. Keep them there: moved to a tag
  push, they would run for a draft nobody has published.
- **Why the tag comes with the draft.** release-please finds the previous release by its tag,
  and the run that creates a release goes straight on to build the next release pull request.
  Before this setting a draft had no tag, so release-please found no previous release, took
  the last 200 commits, and proposed a new version repeating everything already released: the
  15.1.0 run opened #1514 (15.2.0, 115 entries, none of them new) that way. A release pull
  request carrying more than the commits since the last release means the tag was not found.
- **Check the draft before publishing it:** four assets, `manifest.spdx.json` and the
  `linux-x64`, `macos-arm64` and `win` zips. The first 15.1.0 draft had only the Linux zip and
  the SBOM.
- **The Windows binary is signed through Azure Artifact Signing**, in three ci jobs on
  GitHub-hosted runners: `build-win64` builds it unsigned, `sign-win64` signs it and holds the
  only credential (the `release-signing` environment, which admits `master` alone), and
  `publish-win64` zips it, checks that the zip holds the binary that was signed, and attaches it.
  Never add a checkout, npm or `./scripts` step to `sign-win64`. To prove signing works without
  releasing anything:
  `gh workflow run ci.yaml --ref master -f rehearse_signing=true`.
- **The macOS binary is signed the same way**, in ci's `build-macos-arm64`, `sign-macos-arm64`
  and `publish-macos-arm64`. The middle one calls `sign-macos.yaml`. Its `sign` job signs and
  notarizes with the Apple credentials, in the same `release-signing` environment. The same rule
  holds for it: no checkout, no npm, no `./scripts`. What it needs, the entitlements included, is
  written out in the workflow. `scripts/release-macos.sh` only builds. The rehearsal above covers
  macOS as well.
- **Insiders builds are not signed**, on any platform. They are for testing, and signing every one
  would spend the signing identity on builds nobody ships. So no merge shows that signing works: run
  the rehearsal after changing anything about it, and before a release that comes long after the
  last one.
- **The Linux binary is not signed**, and is still built and attached by two ci jobs.
  `build-linux-x64` runs npm code and can only read. `publish-linux-x64` can change the release, and
  attaches the zip only if it is the one the first job made. The rehearsal runs the first of them.
- **The SBOM is made and attached the same way**, by `build-sbom` and `publish-sbom`. The first runs
  Microsoft's `sbom-tool` in the one version that `ci.yaml` pins, and only if the download has the
  hash written there. To move to another version, change `SBOM_TOOL_VERSION` and `SBOM_TOOL_SHA256`
  together, and run the rehearsal.
- **No `publish-*` job may check out the repository, run npm or `./scripts`, or download a tool, and
  a job that does check it out may only read.** The publishing jobs can write to the repository, and
  a rehearsal skips them: `scripts/__tests__/release-jobs.test.js` and `macos-signing.test.js` run
  their shell instead.
- **Every signing job runs on a GitHub-hosted runner.** Do not move one to a self-hosted runner:
  the runner groups do not admit public repositories, and the job waits until one is opened by
  hand.
- **If a release job fails, use "Re-run failed jobs", within three days.** After that GitHub has
  deleted the run and its artifacts, and the signing and publishing jobs cannot be re-run without
  them. The repository's retention setting is three days, and a longer `retention-days` in a
  workflow is cut down to it. "Re-run all jobs" builds nothing: release-please finds the release
  already made and reports no new one, so every job that waits for it is skipped.
- **Never re-run a release job after the release is published** unless its upload step sets
  `omitDraftDuringUpdate: true`. One that sets only `draft: true` turns the release back into a
  draft.
- **List release pull requests by their branch, not by search:**
  `gh pr list --state all --head release-please--branches--master--components--butler-sos`.
  GitHub's search index lags.

## Finish by recommending what is worth doing next

Every time you hand work back, close with what remains and what it is worth. Rank the remaining
items by value against cost — not by the order you happened to find them — and say which one you
would do next, and why. State explicitly anything you chose not to do, and what it would take.

Be willing to recommend against work. "Not worth doing" is a useful answer; an exhaustive list of
everything technically possible is not. If the most valuable next step is outside the current
task — a different file, a different branch, or a decision only Göran can make — say so rather
than filling the space with what happens to be nearby.

## Doc site staging — `docs/to-doc-site`

User-visible changes must be documented in `docs/to-doc-site`, in the same PR as the code
change — otherwise the change ships and the doc site never learns about it. That covers new
or changed features, config settings, bug fixes an administrator would notice, and new log
messages or status codes an operator might search for.

Skip it for changes with no admin-visible effect: internal refactors, test-only changes,
CI/tooling, and dependency bumps.

**Read `docs/to-doc-site/README.md` before writing.** It is the single source of truth for
when a file is required, who the audience is, and how the file must be named and structured.

## Commands

- `npm ci` — install deps
- `npm run lint:fix` then `npm run test:unit` — required quality gates before commit
- `npm run test:unit` — Jest with ESM (uses `node --experimental-vm-modules`)
- Single test: `node --experimental-vm-modules node_modules/jest/bin/jest.js src/path/to/file.test.js`
- `npm run format` — Prettier (100 printWidth, 4 tabWidth, single quotes)

## Architecture

- **Runtime entrypoint**: `src/butler-sos.js` — requires YAML config via `-c/--configfile`
- **Global singleton**: `src/globals.js` (Settings class) — many modules depend on it; prefer existing patterns
- **Config**: YAML file loaded via `config` package; template at `src/config/production_template.yaml`
- **Plugins**: Fastify plugins in `src/plugins/`; use `fastify-plugin` patterns
- **Tests**: `__tests__/` folders next to code, `*.test.js` naming, ESM imports from `@jest/globals`

## Conventions

- **ESM only** (`"type": "module"`) — use `import`/`export`, avoid `require`
- **JSDoc enforced** — ESLint with `eslint-plugin-jsdoc`; document all params, returns, and Promise types
- **Logging** — use `globals.logger` (winston-based), never `console.log`; use `src/lib/log-error.js` helpers for SEA compatibility
- **Config-driven** — prefer YAML config + `config` package over env vars or hard-coded values
- **Dependencies** — Docker/SEA builds use `--omit=dev`; runtime deps must be in `dependencies`, not `devDependencies`

## SEA (Single Executable App)

- `src/lib/sea-wrapper.js` provides `isSea()` and path helpers
- In SEA binaries, `__dirname`/`__filename` are unavailable; use the sea wrapper
- Suppression of `DEP0169` warnings from `@influxdata/influxdb3-client` is in `src/butler-sos.js:34-48`

## Security

- No real secrets/keys/certs in repo — config templates/examples only
- `systeminformation` package may execute privileged OS commands on Windows — respect `Butler-SOS.systemInfo.enable` config option

## OpenWiki

This repository has documentation located in the /openwiki directory.

Start here:
- [OpenWiki quickstart](openwiki/quickstart.md)

OpenWiki includes repository overview, architecture notes, workflows, domain concepts, operations, integrations, testing guidance, and source maps.

When working in this repository, read the OpenWiki quickstart first, then follow its links to the relevant architecture, workflow, domain, operation, and testing notes.

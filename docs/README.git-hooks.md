# Git hooks

Butler SOS's git hooks all belong to one hook manager, [pre-commit](https://pre-commit.com), and
`.pre-commit-config.yaml` lists every one of them.

| Hook | When | What it does |
| --- | --- | --- |
| `ggshield` | commit | GitGuardian's secret scan of what is staged |
| `detect-private-key` | commit | Refuses a file holding a private key |
| `check-case-conflict`, `check-json`, `check-xml`, `check-yaml` | commit | Parse checks |
| `prettier` | commit | Formats staged code and configuration with the project's own prettier |
| `extension-point-allowlist` | commit | Refuses a file under `src/lib/extensions/` that is not on its allowlist |
| `gitnexus-reindex` | after a commit, merge, checkout or rewrite | Keeps the GitNexus index current ([README.gitnexus.md](README.gitnexus.md)) |

## Installing them

Install pre-commit once per machine, then run `npm install`:

```bash
pipx install pre-commit
```

```bash
npm install
```

`npm install` runs `scripts/install-git-hooks.mjs`, which installs the hooks and checks that each
one is in place. Without pre-commit it prints a warning and carries on: `npm install` never fails
over a missing hook. A clone without the hooks has no commit-time checks, which is what the
warning says.

ggshield needs a GitGuardian account, once per machine: `ggshield auth login`.

## On every pull request

`.github/workflows/pre-commit.yaml` runs the commit-time hooks over every file, on every pull
request. That is what catches a clone without the hooks and a `git commit --no-verify`. ggshield
is the one hook it skips, because it needs an API key and the job runs code from the pull request;
the GitGuardian app checks every pull request instead.

## Why not husky

From 2026-08-04 the GitNexus hooks were run by husky (`11512dd`). husky sets git's
`core.hooksPath`, and from then on git looks for hooks only there, not in `.git/hooks`, where
pre-commit installs its hooks. So from that day no hook in `.pre-commit-config.yaml` ran at any
commit, and nothing said so. A hook added to it in that time, the extension-point allowlist, never
fired once.

One hook manager means the hooks either all run or the installer says why not. Do not add a second
one.

A clone that had husky still has `core.hooksPath=.husky/_` in its `.git/config`. The next
`npm install` removes that exact value, and nothing else, then installs pre-commit's hooks. Until
then the clone runs no hooks, so run `npm install` once after pulling this change.

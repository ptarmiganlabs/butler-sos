# Scripts

This directory contains build, release, and utility scripts for Butler SOS and the OpenWiki LLM Stack.

## LLM Stack Scripts

### start-openwiki-llm-stack.sh

Starts llama-server and litellm proxy in a tmux session.

**Platform:** macOS only

**Usage:**

```bash
./scripts/start-openwiki-llm-stack.sh [options]
```

**Options:**

| Option | Description |
|--------|-------------|
| `--attach` | Attach to tmux session in the current terminal (default: open new window) |
| `--detach` | Start tmux session without attaching |
| `--background` | Run without tmux (background processes, old behavior) |
| `--split DIRECTION` | Window split direction: `horizontal` (default) or `vertical` |
| `--session NAME` | tmux session name (default: `llm`) |

**Examples:**

```bash
./scripts/start-openwiki-llm-stack.sh                           # New terminal window
./scripts/start-openwiki-llm-stack.sh --attach                  # Attach in current terminal
./scripts/start-openwiki-llm-stack.sh --detach                  # Headless
./scripts/start-openwiki-llm-stack.sh --split vertical          # Left/right layout
./scripts/start-openwiki-llm-stack.sh --session my-llm          # Custom session name
./scripts/start-openwiki-llm-stack.sh --background              # Old behavior (no tmux)
```

**Services:**

- llama-server: http://localhost:8080
- litellm proxy: http://localhost:4000

**Notes:**

- When opening a new terminal window, the script checks for installed terminal applications in this order: iTerm2 (preferred), Ghostty, or Terminal.app (fallback).
- The new terminal window closes automatically when the tmux session ends.
- If no supported terminal is detected, use `--detach` or `--attach` instead.

---

### stop-openwiki-llm-stack.sh

Stops the LLM stack. Works for both tmux and background modes.

**Platform:** macOS only

**Usage:**

```bash
./scripts/stop-openwiki-llm-stack.sh
```

---

### attach-openwiki-llm-stack.sh

Reattach to a running tmux session.

**Platform:** macOS only

**Usage:**

```bash
./scripts/attach-openwiki-llm-stack.sh
```

**Notes:**

- Only works when the stack was started in tmux mode (default, `--attach`, or `--detach`).
- Will error if the stack is running in `--background` mode.

---

## Build Scripts

### bundle.mjs

The two packaging steps every build script below shares, defined once: bundling the source into
`build.cjs` with esbuild, and injecting the SEA blob into a copy of the Node executable with
postject. The build scripts call it rather than running esbuild or postject themselves, so a flag
cannot change on one platform and not the others. `scripts/__tests__/bundle-options.test.js` fails
if a build script runs either tool directly again.

**Platform:** Cross-platform

**Usage:**

```bash
node scripts/bundle.mjs bundle                  # writes build.cjs
node scripts/bundle.mjs sea-config-win          # Windows: writes build/sea-config-win.json
node scripts/bundle.mjs inject <binary path>    # injects sea-prep.blob into that file
```

Run it from the repository root. Between the two steps, `node --experimental-sea-config
src/sea-config.json` turns `build.cjs` into `sea-prep.blob`. The esbuild options are in
`scripts/lib/bundle-options.mjs`.

A Windows build makes the blob from `build/sea-config-win.json` instead: `src/sea-config.json` plus
WinSW, the service wrapper `--install-service` writes to disk. `sea-config-win` stops the build
unless `fetch-winsw.mjs` has fetched the pinned WinSW first (`scripts/lib/sea-config-win.mjs`).

### fetch-winsw.mjs

Downloads WinSW v2.12.0 (`WinSW.NET461.exe`, MIT), the Windows service wrapper behind
`--install-service`, to `build/winsw/`. The version, URL and SHA-256 are pinned in
`src/lib/windows-service/winsw.js`, and a download with any other digest is refused and not
written. A file already there with the right digest is kept.

**Platform:** Cross-platform

**Usage:**

```bash
node scripts/fetch-winsw.mjs
```

The Windows build scripts run it before they make the blob. To use `--install-service` when
running Butler SOS from source, run it once by hand.

GitHub's release download sometimes fails for a moment (it has answered `HTTP 618 jwt:expired`),
so a failed download is tried again: four attempts in all, with about 17 seconds of waiting
between them, and each attempt gives up after a minute. A 403 is retried too, since the download
goes through a short-lived signed link. A failure that another try cannot change, such as a 404 or
a file with another digest, is not retried.

A build runner can also keep a copy, so that a longer outage on GitHub's side does not stop its
builds. Set `BUTLER_SOS_WINSW_CACHE_DIR` to a folder on the runner, outside the checkout:

- after a successful download, the copy there is refreshed, unless it already has the pinned
  digest;
- when every download fails, the copy is used, but only if its SHA-256 is the pinned one.

The copy is named after the version and the pinned digest, so copies of different WinSW
releases can share the folder. With the variable unset, nothing is cached. The logic is in
`scripts/lib/winsw-fetch.mjs`.

Every bundle is stamped with its build date, derived from `SOURCE_DATE_EPOCH` or the commit date
rather than the clock (`scripts/lib/build-date.mjs`), so two builds of one commit are identical.

Two environment variables let a variant build change the result. Every build here leaves both unset:

- `EXTENSIONS_MODULE` names a module to bundle behind the `#extensions` specifier instead of the
  committed stub, `src/lib/extensions/index.js`. That module describes command-line options, config
  settings, a startup step, and a step after startup that writes through Butler SOS's InfluxDB and
  MQTT outputs (`src/lib/extension-writers.js`); `src/lib/extensions/apply.js` documents the shape. A variant
  build's `--version` names the variant and lists both versions and the build date.
- `BUNDLE_TRANSFORM_MODULE` names a module whose default export takes the bundle's text and returns
  the text to package. It runs after esbuild, before the blob is made; see
  `scripts/lib/bundle-transform.mjs`.

---

### extensions-canary.mjs

Builds two SEA binaries from the current tree and checks them: one with a throw-away extensions
module, which must register its option, config setting and startup step, and run its step after
startup once core's services are up, with the right writers and without stopping Butler SOS when it
throws; and one without, which must be unchanged. Run in CI by `extensions-canary.yaml` on Linux and Windows.

**Platform:** Cross-platform (macOS needs `codesign`, for the ad-hoc signature)

**Usage:**

```bash
node scripts/extensions-canary.mjs
```

---

### check-extension-point.mjs

Refuses any file under `src/lib/extensions/` that is not on its allowlist. That directory is the one
place a build can substitute, so a file added there is a deliberate change to the extension point.
Run by the `extension-point-allowlist` pre-commit hook with the staged paths, and by
`src/__tests__/extension-point-allowlist.test.js` over the whole directory.

**Usage:**

```bash
node scripts/check-extension-point.mjs [path...]
```

---

### build-binary-macos.sh

Builds a standalone Butler SOS binary for macOS (arm64) for local use.

**Platform:** macOS only

**Usage:**

```bash
./scripts/build-binary-macos.sh
```

**Output:**

Binary placed in the repository root with a date and commit SHA suffix, e.g. `./butler-sos--local--2025-Jan-31--a1b2c3d`.

**Notes:**

- Code signing and notarization are NOT performed (CI-only steps).
- Binary has an ad-hoc signature for local use only.

### build-binary-linux.sh

Builds a standalone Butler SOS binary for Linux.

**Platform:** Linux only

**Usage:**

```bash
./scripts/build-binary-linux.sh
```

### build-binary-win.ps1

Builds a standalone Butler SOS binary for Windows (PowerShell script).

**Platform:** Windows only

**Usage:**

```powershell
.\scripts\build-binary-win.ps1
```

---

## Release Scripts

### release-macos.sh

Builds the macOS release binary, not yet signed for distribution. In CI it is the build step of
the macOS release; signing, notarizing and packaging happen in later CI jobs that run none of this
code.

**Platform:** macOS only

**Usage:**

```bash
bash scripts/release-macos.sh
```

**Output:**

- `butler-sos` in the repository root.
- `macos-arm64-extras/`: the files that ship beside the executable in the release zip
  (`config/log_appender_xml/`, `config/production_template.yaml`, `THIRD-PARTY-NOTICES.md`).
  The script is the one place that layout is defined.

**Notes:**

- Fails unless the binary runs and reports the version in `package.json`.
- Gives the binary an ad-hoc signature, because Apple silicon runs nothing unsigned. It needs no
  certificate and touches no keychain, so it is safe to run on your own Mac.
- In a release, CI's `sign-macos.yaml` signs and notarizes the binary and zips it with
  `macos-arm64-extras/`, and `publish-macos-arm64` attaches the zip to the release.

### release-linux.sh

Builds the Linux release binary and zips it in the release layout. In CI it is the build step of the
Linux release; a later CI job, which runs none of this code, attaches the zip.

**Platform:** Linux only

**Usage:**

```bash
DIST_FILE_NAME=butler-sos RELEASE_VERSION=15.7.0 ./scripts/release-linux.sh
```

**Output:**

- `butler-sos-<version>-linux-x64.zip` in the repository root: the binary, `THIRD-PARTY-NOTICES.md`,
  `config/production_template.yaml` and `config/log_appender_xml/`. The script is the one place that
  layout is defined.

**Notes:**

- The version is only used in the zip's name. The binary reports the one in `package.json`, and a
  release checks that the two agree before it runs the script.
- Signs nothing: the Linux binary ships unsigned.
- In a release, CI's `build-linux-x64` runs the script, and `publish-linux-x64` attaches the zip to
  the release if its SHA-256 is the one that job reported.

### release-win.ps1

Builds the unsigned Windows release binary (PowerShell script). In CI it is the build step of
the Windows release; signing and packaging happen in later CI jobs that run none of this code.

**Platform:** Windows only

**Usage:**

```powershell
.\scripts\release-win.ps1
.\scripts\release-win.ps1 -Zip
```

**Output:**

- `butler-sos.exe` and `butler-sos.exe.sha256` (its SHA-256 digest) in the repository root.
- `win64-extras/`: the files that ship beside the executable in the release zip
  (`config/log_appender_xml/`, `config/production_template.yaml`, `THIRD-PARTY-NOTICES.md`).
  The script is the one place that layout is defined.
- With `-Zip`, also `butler-sos-<version>-win.zip` in the release layout, but unsigned.

**Notes:**

- Requires `signtool.exe` from the Windows SDK, to remove the signature `node.exe` arrives with
  before the app is injected. It is found by search, so any installed SDK version works.
- Fails unless the binary runs, reports the version in `package.json`, and carries no signature.
- Signs nothing. In a release, CI's `sign-win64` job signs the binary through Azure Artifact
  Signing, and `publish-win64` zips the signed binary with `win64-extras/`. It attaches the zip only
  if the binary in it is the one that was signed. A zip made with `-Zip` is for local use only: a
  release must ship the signed binary.

---

## Insider Build Scripts

### insider-build-mac.sh

Builds a Butler SOS insider (pre-release) binary for macOS and zips it: `release-macos.sh`, with the
git SHA and the date added to the version the binary reports.

**Platform:** macOS only

**Usage:**

```bash
./scripts/insider-build-mac.sh
```

**Output:**

- What `release-macos.sh` leaves behind, and `butler-sos--macos-arm64--<commit>.zip` with all of it, laid
  out as in a release.

**Notes:**

- Injects git SHA and date into the version string, which changes `package.json`.
- The binary has an ad-hoc signature only, so Gatekeeper stops a downloaded one until
  `xattr -d com.apple.quarantine butler-sos` has been run on it.
- Intended for CI/CD use.

### insider-build-linux.sh

Builds a Butler SOS insider binary for Linux.

**Platform:** Linux only

**Usage:**

```bash
./scripts/insider-build-linux.sh
```

### insider-build-win.ps1

Builds a Butler SOS insider binary for Windows (PowerShell script).

**Platform:** Windows only

**Usage:**

```powershell
.\scripts\insider-build-win.ps1
```

---

## Git Hook Scripts

All git hooks belong to pre-commit and are listed in `.pre-commit-config.yaml`. See
`docs/README.git-hooks.md`.

### install-git-hooks.mjs

Installs the pre-commit hooks and checks that each one is in place. Run by `npm install`, as the
`prepare` script. Removes `core.hooksPath` when it is exactly `.husky/_`, the value husky left in
clones from before the hooks moved to pre-commit. Never fails the install: without pre-commit it
prints a warning, and on a CI runner or outside a git checkout it does nothing.

**Platform:** Cross-platform (macOS, Linux, Windows)

**Usage:**

```bash
node scripts/install-git-hooks.mjs
```

### gitnexus.sh

The one place GitNexus is run from, and the owner of its pinned version. Run through the
`gitnexus:install`, `gitnexus:status`, `gitnexus:index` and `gitnexus:refresh` npm scripts, and by
`gitnexus-reindex.sh`. Registers the main checkout's index as `butler-sos` and a worktree's as
`butler-sos--<worktree>`, and never fetches a package except in `install`. See
`docs/README.gitnexus.md`.

**Platform:** macOS and Linux; on Windows, from Git Bash

**Usage:**

```bash
npm run gitnexus:index
```

### gitnexus-reindex.sh

Brings the GitNexus index of the checkout up to date, through `gitnexus.sh`. Run by the
`gitnexus-reindex` pre-commit hook after a commit, merge, checkout or rewrite, and by the Claude Code
SessionStart hook in `.claude/hooks/`. Exits 0 on every path, so it never fails a git operation. See
`docs/README.gitnexus.md`.

**Platform:** macOS, Linux, and Windows through Git for Windows' `sh`

---

## Utility Scripts

### check-licenses.js

License compliance checker. Fails (exit code 1) if any dependency uses a license not in the allowlist.

**Platform:** Cross-platform (macOS, Linux, Windows)

**Usage:**

```bash
npm run license:check
```

**Notes:**

- Allowed licenses are defined in the `ALLOWED_LICENSES` array in the script.
- To add a new license, update the array in `scripts/check-licenses.js`.

### generate-third-party-notices.mjs

Writes `THIRD-PARTY-NOTICES.md` in the repository root: every third-party package Butler SOS
ships, with its version, licence and the licence text the package itself includes. The release
zips and the Docker image ship that file.

**Platform:** Cross-platform (macOS, Linux, Windows)

**Usage:**

```bash
npm run notices:generate
npm run notices:check
```

**Notes:**

- Run `npm ci` first. The packages are the lockfile's production tree, read from `node_modules`.
- Run `notices:generate` after any dependency change, and commit the file it writes. The test
  `scripts/__tests__/third-party-notices.test.js` fails while the committed file is out of date,
  and `notices:check` does the same check without writing anything.
- Components that are not npm packages are listed in `EXTRA_COMPONENTS` in
  `scripts/lib/third-party-notices.mjs`.

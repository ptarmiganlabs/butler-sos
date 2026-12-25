# Operations

## Docker

### Dockerfile

The `Dockerfile` uses a **multi-stage build** with `node:24-bookworm-slim`:

**Stage 1 (build):** Copies `package.json` + `package-lock.json`, runs `npm ci --omit=dev` (production-only dependencies).

**Stage 2 (runtime):**
- Copies `node_modules` from build stage + all source files
- Runs as non-root `node` user
- **HEALTHCHECK:** Runs `node src/docker-healthcheck.js` every 12s (12s timeout, 30s start period)
- **CMD:** `node src/butler-sos.js`

The healthcheck script (`src/docker-healthcheck.js`) makes an HTTP GET to `localhost:12398/health` and exits 0 on success, 1 on failure.

### Docker Compose Stacks

Full-stack Docker Compose configurations are available in `docs/docker-compose/`:

| Stack | File | Includes |
|---|---|---|
| InfluxDB v1 | `docker-compose_fullstack_influxdb_v1.yml` | Butler SOS + InfluxDB v1 + Grafana |
| InfluxDB v2 | `docker-compose_fullstack_influxdb_v2.yml` | Butler SOS + InfluxDB v2 + Grafana |
| InfluxDB v3 | `docker-compose_fullstack_influxdb_v3.yml` | Butler SOS + InfluxDB v3 + Grafana |
| Prometheus | `docker-compose_fullstack_prometheus.yml` | Butler SOS + Prometheus + Grafana |

Each stack includes sample production configs in `docs/docker-compose/config/` and Grafana provisioning in `docs/docker-compose/grafana/`.

### Grafana Dashboards

- `docs/grafana/senseops_15-0_dashboard_influxql.json` — Standalone Grafana dashboard for Butler SOS metrics
- `docs/docker-compose/grafana/` — Dashboard and datasource provisioning for Docker Compose stacks

## Binary Builds (SEA)

Butler SOS can be built as a **Single Executable Application (SEA)** — a standalone binary that embeds the Node.js runtime + application code.

### Build Pipeline

All builds follow the same 4-step core pipeline. Steps 1 and 4 are `scripts/bundle.mjs`, which every
build script calls:

1. **Bundle with esbuild** — `node scripts/bundle.mjs bundle`: `src/bundle.js` → `build.cjs` (CommonJS, Node 22 target)
2. **Generate SEA blob** — `node --experimental-sea-config src/sea-config.json` produces `sea-prep.blob` + draft binary
3. **Copy Node.js executable** — Fresh copy of the running `node` binary as the host
4. **Inject blob** — `node scripts/bundle.mjs inject <binary>` runs postject, which embeds the JavaScript application into the Node binary

`src/bundle.js` is a 2-line entry point that sets `NODE_ENV=production` and requires `./butler-sos`.

`src/sea-config.json` maps `build.cjs` as the main blob and embeds static assets (404.html, logo, config visualization HTML/JS/CSS).

### Platform-Specific Extras

| Platform | Script | Extras |
|---|---|---|
| **Linux** | `scripts/build-binary-linux.sh` | `chmod +x` |
| **macOS** | `scripts/build-binary-macos.sh` | Remove codesign → inject → ad-hoc sign |
| **Windows** | `scripts/build-binary-win.ps1` | No signing |

## Releases

Release builds use separate scripts in `scripts/` with three tiers:

| Tier | Scripts | Versioning | Signing |
|---|---|---|---|
| **Local dev** | `build-binary-*` | `butler-sos--local--DATE--SHA` | Ad-hoc (macOS only) |
| **Insider (CI)** | `insider-build-*` | `butler-sos--platform--GITHUB_SHA.zip` | Ad-hoc (macOS only) |
| **Release (CI)** | `release-*` | `butler-sos-VERSION-platform.zip` | Full (macOS: codesign + notarize; Windows: Azure Artifact Signing) |

### macOS Signing

The macOS scripts give the binary an ad-hoc signature and nothing more: `release-macos.sh` builds it, and `insider-build-mac.sh` also zips it. An insiders build ships like that, so Gatekeeper stops a downloaded one until `xattr -d com.apple.quarantine butler-sos` has been run on it. For a release, `.github/workflows/sign-macos.yaml`, which `ci.yaml` calls, does the rest in two jobs. Its `sign` job holds the Apple credentials and runs no repository code:

1. **Keychain setup** — Create a temporary keychain, import the `.p12` certificate and Apple's own certificates
2. **Codesign** — Hardened runtime, timestamp and the entitlements written out in the workflow, then a check of the signature
3. **Notarization** — Submit via `xcrun notarytool submit --wait`, and read Apple's verdict from the result

Its `package` job holds no credential. It zips the signed binary with the files that ship beside it, and runs the binary once, out of the zip.

The entitlements include what Node.js needs for V8's JIT (`allow-jit`, `allow-unsigned-executable-memory`, `disable-executable-page-protection`).

### Windows Signing

Windows CI scripts use `signtool.exe` to remove the Authenticode signature from the copied `node.exe` before SEA blob injection. They sign nothing themselves, and an insiders build ships unsigned. A release is signed in three jobs in `.github/workflows/ci.yaml`:

1. **`build-win64`** — Runs `release-win.ps1`. It runs npm code and holds no credential
2. **`sign-win64`** — Signs the binary through Azure Artifact Signing, checks the signature and reports the SHA-256 of what it signed. It runs no repository code
3. **`publish-win64`** — Zips the signed binary with the files that ship beside it, and attaches the zip to the release only if it holds the binary that was signed

### Linux

The Linux binary is not signed. `build-linux-x64` runs `release-linux.sh` and can only read the repository. `publish-linux-x64` runs none of its code, and attaches the zip to the release only if it is the one the first job made.

### SBOM

`build-sbom` makes `manifest.spdx.json` with one pinned version of Microsoft's `sbom-tool`, whose hash it checks before running it, and can only read the repository. `publish-sbom` attaches it to the release only if it is the one the first job made.

### Release-Please

Automated release PRs and changelog generation are configured via `release-please-config.json`:

- **Type:** `node` (semantic versioning)
- **Commit types:** `feat` → Features, `fix` → Bug Fixes, `refactor` → Refactoring, `docs` → Documentation
- **Draft releases:** Enabled (creates draft GitHub releases)

## License Compliance

`scripts/check-licenses.js` scans all dependencies using `license-checker-rseidelsohn`. It fails if any package uses a license not in the allowlist (MIT, Apache-2.0, BSD-2/3-Clause, ISC, 0BSD, BlueOak, Unlicense, CC0, CC-BY).

## Change Guidance

| If you change... | Watch for... |
|---|---|
| `Dockerfile` | Ensure `npm ci --omit=dev` picks up any new runtime dependencies |
| `src/sea-config.json` | Static asset paths must match `static/` directory structure |
| `src/bundle.js` | esbuild output is `build.cjs`; any changes should keep it as a minimal entry point |
| Build scripts | All three platforms must be updated consistently |
| `.github/workflows/sign-macos.yaml` | Its `sign` job must never check out the repository or run its code; entitlement changes need a signing rehearsal |
| `.github/workflows/ci.yaml` | Its `sign-*` and `publish-*` jobs must never check out the repository or run its code; changes to the build and signing jobs need a signing rehearsal |

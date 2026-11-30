# Platform: Windows only
# Requires: Node.js, the npm dependencies (npm ci), PowerShell
# Build a standalone Butler SOS binary for Windows (x64).
# Run this script from the repository root: powershell -ExecutionPolicy Bypass -File scripts/build-binary-win.ps1
# The resulting binary is placed in the repository root with a date and commit SHA suffix,
# e.g. .\butler-sos--local--2025-Jan-31--a1b2c3d.exe
# Note: Code signing is NOT performed (CI-only step).

$ErrorActionPreference = "Stop"

$BASE_NAME = "butler-sos"
$GIT_SHA = (git rev-parse --short HEAD)
$DATE_STR = (Get-Date -Format "yyyy-MMM-dd")
$DIST_FILE_NAME = "${BASE_NAME}--local--${DATE_STR}--${GIT_SHA}"

Write-Output "=== Building Butler SOS binary for Windows ==="
Write-Output "Output file: .\${DIST_FILE_NAME}.exe"

Write-Output "Step 1: Bundle source with esbuild..."
node scripts/bundle.mjs bundle
if ($LASTEXITCODE -ne 0) { throw "Bundling failed with exit code $LASTEXITCODE" }

Write-Output "Step 2: Generate SEA blob, with the WinSW service wrapper in it..."
node scripts/fetch-winsw.mjs
if ($LASTEXITCODE -ne 0) { throw "Fetching WinSW failed with exit code $LASTEXITCODE" }
node scripts/bundle.mjs sea-config-win
if ($LASTEXITCODE -ne 0) { throw "Writing the Windows SEA config failed with exit code $LASTEXITCODE" }
node --experimental-sea-config build/sea-config-win.json
if ($LASTEXITCODE -ne 0) { throw "Generating the SEA blob failed with exit code $LASTEXITCODE" }

Write-Output "Step 3: Copy Node.js executable..."
# In CI, we remove the existing Authenticode signature from the copied node.exe
# using `signtool remove` before injecting the SEA blob (see .github/workflows/ci.yaml).
# This local script intentionally skips that step because `signtool.exe` from the
# Windows SDK is unlikely to be available on most developer machines. Running
# `postject` on a signed binary can cause Windows to treat the signature as invalid
# and may trigger SmartScreen/antivirus warnings; this is acceptable for local
# testing, but for distribution use the CI/CD pipeline which handles signing.
node -e "require('fs').copyFileSync(process.execPath, '${DIST_FILE_NAME}.exe')"

Write-Output "Step 4: Inject blob into binary..."
node scripts/bundle.mjs inject "${DIST_FILE_NAME}.exe"
if ($LASTEXITCODE -ne 0) { throw "Injecting the SEA blob failed with exit code $LASTEXITCODE" }

Write-Output "=== Build complete: .\${DIST_FILE_NAME}.exe ==="
Write-Output "Note: This binary is not code-signed."
Write-Output "      For distribution, use the CI/CD pipeline which handles signing."

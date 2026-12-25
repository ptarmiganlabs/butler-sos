#!/usr/bin/env bash
# Platform: macOS only
# Requires: Node.js, the npm dependencies (npm ci), codesign (for the ad-hoc signature)
#
#   bash scripts/release-macos.sh     # what CI runs
#
# Builds the macOS release binary, butler-sos, in the repository root, and stages the files that
# ship beside it in macos-arm64-extras/. The binary gets an ad-hoc signature only. Signing for
# distribution happens elsewhere.
#
# In a release, ci.yaml's build-macos-arm64 job runs this script, sign-macos.yaml signs and
# notarizes the binary and zips it with macos-arm64-extras/, and publish-macos-arm64 attaches the
# zip to the release. The job that signs holds the Apple credentials and runs none of this code,
# which is why this script stops where it does. scripts/insider-build-mac.sh builds the insiders
# binary with this script too, and zips it unsigned.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Fixed rather than configurable: sign-macos.yaml and ci.yaml's macOS jobs use them too.
name=butler-sos
extras=macos-arm64-extras

# -------------------
# Bundle the app into one file, and turn that into the blob the executable carries.
node scripts/bundle.mjs bundle
node --experimental-sea-config src/sea-config.json

# -------------------
# Start from a copy of the Node.js executable running this script. Its own signature goes first:
# the blob changes the file, and the signature would no longer match it. An earlier build is
# removed rather than written over, because macOS kills a signed binary that changed in place.
rm -f "$name"
cp "$(node -p 'process.execPath')" "$name"
chmod 755 "$name"
codesign --remove-signature "$name"
node scripts/bundle.mjs inject "$name"

# Apple silicon runs nothing that is not signed, so an ad-hoc signature for now. In a release the
# Developer ID signature replaces it.
codesign --sign - "$name"

# -------------------
# Smoke-test it, here because the job that signs it never runs it. Its report must say it is the
# version being built. A stock build prints its version alone, so a line has to be exactly that:
# finding the version somewhere in the output would also accept 15.1.10 for 15.1.1. A variant build
# names itself on its first line, as "butler-sos <version> (<variant>)"
# (src/lib/util/version-report.js). scripts/lib/version-report.ps1 has the same rule for Windows.
expected=$(node -p "require('./package.json').version")
escaped=${expected//./\\.}
if ! reported=$("./$name" --version); then
    echo "::error::The built binary failed to run: --version did not succeed."
    exit 1
fi
if ! grep -qE "^(v?${escaped}|butler-sos ${escaped} \([^)]+\))\$" <<< "$reported"; then
    echo "::error::The built binary reports version '$reported', expected '$expected'."
    exit 1
fi
echo "smoke test: --version reports $reported"

# -------------------
# Stage what ships beside the binary, laid out as it is in the zip. This is the one place that
# layout is defined for macOS; sign-macos.yaml zips the signed binary with whatever is staged here.
rm -rf "$extras"
mkdir -p "$extras/config"
cp -R src/config/log_appender_xml "$extras/config/"
cp src/config/production_template.yaml "$extras/config/"
cp THIRD-PARTY-NOTICES.md "$extras/"

ls -la "$name"
find "$extras" -type f

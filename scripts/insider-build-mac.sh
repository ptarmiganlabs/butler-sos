#!/usr/bin/env bash
# Platform: macOS only
# Requires: Node.js, the npm dependencies (npm ci), codesign (for the ad-hoc signature)
#
# Builds the macOS insiders binary and zips it as a release is zipped, for insiders-build.yaml to
# upload. release-macos.sh does the building, so every insiders build exercises the build a release
# uses. This adds the date and the commit to the version the binary reports, and makes the zip.
#
# The binary keeps the ad-hoc signature it is built with, without which Apple silicon runs nothing.
# It is not signed with the Developer ID and not notarized, so Gatekeeper stops a downloaded one.
# Insiders builds are for testing, and signing every one would spend the signing identity on builds
# nobody ships.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Named for the commit being built, which CI has in GITHUB_SHA.
archive="butler-sos--macos-arm64--${GITHUB_SHA:-$(git rev-parse HEAD)}.zip"

# Inject git SHA and date into package.json. The -i has a suffix because that is the one form that
# the sed of macOS and that of Linux, where this script is tested, both take.
GIT_SHA=$(git rev-parse --short HEAD)
DATE_STR=$(date +"%Y-%b-%d")
VERSION=$(grep -o '"version": "[^"]*"' package.json | cut -d'"' -f4)
sed -i.bak "s/\"version\": \".*\"/\"version\": \"${VERSION}_${DATE_STR}_${GIT_SHA}\"/" package.json
rm package.json.bak

bash scripts/release-macos.sh

# The binary at the top, and beside it what release-macos.sh staged, as it staged it.
rm -f "$archive"
zip -9 "$archive" butler-sos
(cd macos-arm64-extras && zip -9 -r "../$archive" .)
unzip -l "$archive"

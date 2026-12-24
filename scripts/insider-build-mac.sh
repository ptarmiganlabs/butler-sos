#!/usr/bin/env bash
# Platform: macOS only
# Requires: Node.js, the npm dependencies (npm ci), codesign (for the ad-hoc signature)
#
# Builds the macOS insiders binary: the release build, with the date and the commit added to the
# version it reports. release-macos.sh does everything but that, and says what it leaves behind, so
# every insiders build exercises the build a release uses.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Inject git SHA and date into package.json
GIT_SHA=$(git rev-parse --short HEAD)
DATE_STR=$(date +"%Y-%b-%d")
VERSION=$(grep -o '"version": "[^"]*"' package.json | cut -d'"' -f4)
sed -i '' "s/\"version\": \".*\"/\"version\": \"${VERSION}_${DATE_STR}_${GIT_SHA}\"/" package.json

exec bash scripts/release-macos.sh

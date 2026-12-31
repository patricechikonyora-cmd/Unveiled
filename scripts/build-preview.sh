#!/usr/bin/env bash
# Puts together the simulated preview (fictional data, no server) in a folder. The web preview and the Android
# preview app both use it, so both always run the real app code.
set -euo pipefail
cd "$(dirname "$0")/.."
out="${1:?usage: scripts/build-preview.sh <folder>}"
mkdir -p "$out"
cp -r apps/web/preview/. "$out/"
rm -f "$out/README.md" "$out/preview.css"
cp apps/web/public/{app.js,icons.js,yes-moment.js,legal-text.js,icon.svg} "$out/"
cp -r apps/web/public/assets "$out/"
cat apps/web/public/styles.css apps/web/preview/preview.css > "$out/styles.css"
echo "Preview written to $out"

#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Builds the Linux download for a release: dist/SonaBookz-Linux.tar.gz
# and dist/SonaBookz-Linux-Installer.sh.
#   bash scripts/make-linux-download.sh [TAG]     (default: the newest tag)
# The download holds the app's code from TAG, with the Linux installer
# scripts from the current branch. The starter "sona-bookz" at the top runs it.
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${1:-$(git describe --tags --abbrev=0)}
OUT=dist; mkdir -p "$OUT"
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
git archive --prefix=SonaBookz/ "$TAG" | tar x -C "$W"
mkdir -p "$W/SonaBookz/scripts"
cp scripts/build-linux.sh scripts/linux-installer.sh scripts/make-linux-download.sh "$W/SonaBookz/scripts/"
cp sona-bookz "$W/SonaBookz/sona-bookz"
# Only the starter and the .sh scripts may be marked as programs.
find "$W/SonaBookz" -type f ! -name '*.sh' -exec chmod a-x {} +
chmod +x "$W/SonaBookz/sona-bookz" "$W/SonaBookz"/scripts/*.sh
tar czf "$OUT/SonaBookz-Linux.tar.gz" --owner=0 --group=0 --sort=name -C "$W" SonaBookz
cp scripts/linux-installer.sh "$OUT/SonaBookz-Linux-Installer.sh"
echo "Made $OUT/SonaBookz-Linux.tar.gz and $OUT/SonaBookz-Linux-Installer.sh from $TAG."

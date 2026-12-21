#!/usr/bin/env bash
# Runs tests/web_test.py with a private home folder and no display.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
w=$(mktemp -d /tmp/bookz-web.XXXX); trap 'rm -rf "$w"' EXIT
env -u DISPLAY -u WAYLAND_DISPLAY -u DBUS_SESSION_BUS_ADDRESS HOME="$w" XDG_RUNTIME_DIR="$w" XDG_CONFIG_HOME="$w/c" \
  nix-shell -p python3Packages.playwright --run "python3 $here/tests/web_test.py"

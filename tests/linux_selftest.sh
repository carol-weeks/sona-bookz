#!/usr/bin/env bash
# The Linux app on a hidden screen: every page, and a real book played into nothing (fakesink).
# Private folders, no speech, no sound, no accessibility bus: safe while a screen reader runs.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
app=${1:-$here/result/bin/sona-bookz}
w=$(mktemp -d /tmp/bookz-gui.XXXX); chmod 700 "$w"; trap 'rm -rf "$w"' EXIT
mkdir -p "$w/home" "$w/run"
xvfb=$(nix-build '<nixpkgs>' -A xvfb-run --no-out-link 2>/dev/null | tail -1)
dbus=$(nix-build '<nixpkgs>' -A dbus --no-out-link 2>/dev/null | tail -1)
env -u DISPLAY -u WAYLAND_DISPLAY -u DBUS_SESSION_BUS_ADDRESS -u AT_SPI_BUS_ADDRESS \
  HOME="$w/home" XDG_DATA_HOME="$w/home/data" XDG_CONFIG_HOME="$w/home/config" XDG_CACHE_HOME="$w/home/cache" \
  XDG_RUNTIME_DIR="$w/run" NO_AT_BRIDGE=1 SONA_BOOKZ_SILENT=1 SONA_BOOKZ_FAKESINK=1 SONA_BOOKZ_SELFTEST=1 \
  timeout 300 "$dbus/bin/dbus-run-session" -- "$xvfb/bin/xvfb-run" -a "$app" 2>&1 | grep -v -e Gtk-WARNING -e '^$' | tail -5

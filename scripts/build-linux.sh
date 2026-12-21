#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Book Adventures With Sona for Linux: build and install it for your user. No root needed.
# Copyright (C) 2026 Carol and Josh (jhdrummer3).
#
# From a copy of the source:   bash scripts/build-linux.sh
# Or download and install the newest version in one step:
#   curl -fsSL https://raw.githubusercontent.com/sona-groop/sona-bookz/main/scripts/build-linux.sh | bash
#
# With Nix (Sona, NixOS) it builds with Nix and adds it to your Nix profile.
# Elsewhere it needs GJS with GTK 3 and GStreamer, and copies the app into
# ~/.local/share/sona-bookz-program. Your books, places and settings are not touched.
set -euo pipefail

REPO=sona-groop/sona-bookz
APP=sona-bookz
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
BIN=$HOME/.local/bin
say() { printf '%s\n' "$*"; }
die() { say "Error: $*" >&2; exit 1; }

case "$(uname -s)" in
  Linux) ;;
  *) die "this script is for Linux. Windows has SonaBookz-Setup.exe on the GitHub release page, and any web browser can open https://sona-groop.github.io/sona-bookz/" ;;
esac

# Run from a copy of the source? Then build that copy; else download it.
HERE=$(dirname "${BASH_SOURCE[0]:-/nonexistent/x}")
WORK=""
if [ -f "$HERE/../www/bookz.js" ]; then
  SRC=$(cd "$HERE/.." && pwd)
else
  WORK=$(mktemp -d "${TMPDIR:-/tmp}/sona-bookz-build.XXXXXX")
  trap 'rm -rf "$WORK"' EXIT
  say "Downloading Book Adventures With Sona from GitHub (less than 1 MB; it makes its own sounds)."
  curl -fsSL --retry 3 "https://github.com/$REPO/archive/refs/heads/main.tar.gz" | tar xz -C "$WORK"
  SRC=$(echo "$WORK"/*/); SRC=${SRC%/}
fi

if command -v nix-build >/dev/null && [ -z "${SONA_BOOKZ_NO_NIX:-}" ]; then
  say "Nix found. Building with Nix."
  OUT=$(nix-build -Q "$SRC" --no-out-link)
  NIX="nix --extra-experimental-features nix-command"
  if [ -f "$HOME/.nix-profile/manifest.json" ] && command -v nix >/dev/null; then
    $NIX profile remove "$APP" >/dev/null 2>&1 || true
    $NIX profile add "$OUT" 2>/dev/null || $NIX profile install "$OUT"
  else
    nix-env -i "$OUT" >/dev/null
  fi
  say "Installed. Open Book Adventures With Sona from the applications menu, or run: $APP"
  exit 0
fi

say "Checking what the app needs."
command -v gjs >/dev/null || die "GJS is missing. On Debian or Ubuntu: sudo apt install gjs. On Fedora: sudo dnf install gjs. On Arch: sudo pacman -S gjs."
missing=()
gjs -c 'imports.gi.versions.Gtk = "3.0"; imports.gi.Gtk;' 2>/dev/null || missing+=("GTK 3")
gjs -c 'imports.gi.versions.Gst = "1.0"; imports.gi.Gst;' 2>/dev/null || missing+=("GStreamer")
gjs -c 'imports.gi.versions.Soup = "3.0"; imports.gi.Soup;' 2>/dev/null || missing+=("libsoup 3")
command -v python3 >/dev/null || missing+=("python3 (for speech)")
if [ ${#missing[@]} -gt 0 ]; then
  say "These are missing: ${missing[*]}"
  say "On Debian or Ubuntu: sudo apt install gjs gir1.2-gtk-3.0 gir1.2-gstreamer-1.0 gir1.2-soup-3.0 gstreamer1.0-plugins-good gstreamer1.0-libav glib-networking python3 espeak-ng speech-dispatcher"
  say "On Fedora: sudo dnf install gjs gtk3 libsoup3 gstreamer1-plugins-good glib-networking python3 espeak-ng speech-dispatcher"
  say "On Arch: sudo pacman -S gjs gtk3 libsoup3 gst-plugins-good gst-libav glib-networking python espeak-ng speech-dispatcher"
  die "install them, then run this script again."
fi
command -v espeak-ng >/dev/null || command -v spd-say >/dev/null || say "Note: no speech found. Install espeak-ng or speech-dispatcher to hear the app talk."

D=$DATA/sona-bookz-program
say "Installing into $D."
rm -rf "$D.new"
mkdir -p "$D.new/www" "$D.new/linux" "$BIN" "$DATA/applications" "$DATA/icons/hicolor/scalable/apps"
cp "$SRC"/www/books_data.js "$SRC"/www/bookz.js "$SRC"/www/sounds.js "$D.new/www/"
cp "$SRC"/linux/main.js "$SRC"/linux/makesounds.js "$SRC"/linux/speak_helper.py "$SRC"/linux/app_voices.py "$D.new/linux/"
cp "$SRC/LICENSE" "$D.new/"
rm -rf "$D"; mv "$D.new" "$D"
cat > "$BIN/$APP" <<SH
#!/bin/sh
exec gjs "$D/linux/main.js" "\$@"
SH
chmod +x "$BIN/$APP"
cp "$SRC/data/org.sona.Bookz.svg" "$DATA/icons/hicolor/scalable/apps/"
sed "s|^Exec=.*|Exec=$BIN/$APP|" "$SRC/data/org.sona.Bookz.desktop" > "$DATA/applications/org.sona.Bookz.desktop"
command -v update-desktop-database >/dev/null && update-desktop-database "$DATA/applications" 2>/dev/null || true
say "Installed. Open Book Adventures With Sona from the applications menu, or run: $BIN/$APP"
case ":$PATH:" in *":$BIN:"*) ;; *) say "Note: $BIN is not on your PATH, so use the full path above or the menu." ;; esac

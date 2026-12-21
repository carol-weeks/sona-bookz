// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona: makes every sound and the calm tune as a 24-bit, 48,000 Hz stereo
// WAV file, in the background, so the app never has to wait.
// Usage: gjs makesounds.js <sound folder> <www folder>
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
const { GLib } = imports.gi;
const [dir, www] = ARGV;
const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([www, "sounds.js"]));
const SKIT = (0, eval)(new TextDecoder().decode(bytes) + "\n;SK");
GLib.mkdir_with_parents(dir, 0o755);
function make(file, fn) {
  const path = GLib.build_filenamev([dir, file + ".wav"]);
  if (!GLib.file_test(path, GLib.FileTest.EXISTS)) GLib.file_set_contents(path, SKIT.wavBytes(fn()));
}
for (const n of SKIT.SOUND_NAMES) make(n, () => SKIT.makeSound(n));
for (const n of SKIT.MUSIC_NAMES) make("music_" + n, () => SKIT.makeMusic(n));

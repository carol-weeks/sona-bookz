// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona: every sound effect is made here, by a
// small synthesizer, at 48,000 samples a second in stereo. The Linux app saves
// them as 24-bit WAV files; the phone, Windows and web app plays them with Web Audio.
// Copyright (C) 2026 Carol and Josh (jhdrummer3). The tune is original.
"use strict";
// One function, so the apps can also run it in the background (a Web Worker).
function SonaSoundKit() {
var SOUND_RATE = 48000;
function sbuf(sec) { const n = Math.max(1, Math.ceil(sec * SOUND_RATE)); return { l: new Float32Array(n), r: new Float32Array(n) }; }
function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
var WAVES = {
  tri: x => 4 * Math.abs(x - 0.5) - 1,
  sine: x => Math.sin(6.2832 * x),
  bell: x => 0.6 * Math.sin(6.2832 * x) + 0.25 * Math.sin(6.2832 * 2.76 * x) + 0.12 * Math.sin(6.2832 * 5.4 * x),
  organ: x => 0.6 * Math.sin(6.2832 * x) + 0.3 * Math.sin(12.566 * x) + 0.15 * Math.sin(25.13 * x)
};
// One note. env: "pluck" fades away, "pad" swells, else a short attack and release.
function tone(b, t0, dur, f0, f1, kind, vol, pan, env) {
  const R = SOUND_RATE, s0 = Math.floor(t0 * R), full = Math.floor(dur * R), n = Math.min(full, b.l.length - s0);
  if (n <= 0) return;
  const w = WAVES[kind] || WAVES.sine;
  const gl = vol * Math.min(1, 1 - (pan || 0)), gr = vol * Math.min(1, 1 + (pan || 0));
  const att = env === "pad" ? Math.min(0.3, dur / 3) * R : 0.004 * R, rel = Math.min(0.08, dur / 4) * R;
  const decay = env === "pluck" ? Math.exp(-5 / full) : 1, df = (f1 - f0) / full / R;
  let ph = 0, e2 = 1, f = f0 / R;
  for (let i = 0; i < n; i++) {
    ph += f; ph -= Math.floor(ph); f += df;
    let e = e2; e2 *= decay;
    if (i < att) e *= i / att;
    if (i > full - rel) e *= (full - i) / rel;
    const v = w(ph) * e, k = s0 + i;
    b.l[k] += v * gl; b.r[k] += v * gr;
  }
}
function noise(b, t0, dur, vol, pan, decay) {
  const R = SOUND_RATE, s0 = Math.floor(t0 * R), n = Math.floor(dur * R);
  let seed = 12345 + s0, last = 0;
  const gl = vol * Math.min(1, 1 - (pan || 0)), gr = vol * Math.min(1, 1 + (pan || 0));
  for (let i = 0; i < n; i++) {
    const k = s0 + i; if (k >= b.l.length) break;
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    const w = seed / 0x3fffffff - 1, v = w - last * 0.9; last = w;
    const e = Math.exp(-(decay || 8) * i / R) * (i < 48 ? i / 48 : 1) * (i > n - 200 ? Math.max(0, n - i) / 200 : 1);
    b.l[k] += v * e * gl; b.r[k] += v * e * gr;
  }
}
function arp(b, t0, notes, step, kind, vol, pan, len) { notes.forEach((m, i) => tone(b, t0 + i * step, len || step * 2, mtof(m), mtof(m), kind, vol, pan, "pluck")); }

// ---- Sound effects ---------------------------------------------------------------------
var SOUND_GUIDE = {
  click: "a soft tick when you move or press a button", hello: "a warm rising chime when the app opens",
  chime: "wind chimes for a quote", bell: "a church bell for a Bible verse", page: "a page turning for a word",
  drum: "a short drum roll before a joke", rimshot: "a ba-dum-tss after the punchline", sparkle: "a sparkle when you save a favorite",
  unsave: "a soft falling tone when you take away a favorite", quiz: "a game-show ding-ding for a question", tune: "a little melody for a song",
  right: "a happy rising chime for a right answer", animal: "bird chirps for an animal", party: "a party horn for a silly holiday", food: "a sizzle and a fork on a plate when a recipe opens", timer: "a bell when the kitchen timer is done", step: "a soft tick when you move to another step", saved: "a warm chime when a recipe is saved", copy: "a quick pop when something is copied", wrong: "a gentle low tone when something can't be done"
};
var SOUNDS = {
  click: b => tone(b, 0, 0.04, 1400, 1200, "sine", 0.25, 0, "pluck"),
  hello: b => { arp(b, 0, [60, 64, 67, 72, 76], 0.09, "bell", 0.25, 0, 0.9); tone(b, 0.45, 1.2, mtof(84), mtof(84), "sine", 0.08, 0.3, "pluck"); },
  chime: b => { [88, 91, 95, 93, 98, 96].forEach((m, i) => tone(b, i * 0.11, 1.1, mtof(m), mtof(m), "bell", 0.12, -0.6 + i * 0.24, "pluck")); },
  bell: b => { tone(b, 0, 2.2, mtof(55), mtof(55), "bell", 0.35, -0.1, "pluck"); tone(b, 0, 2.2, mtof(67), mtof(67), "sine", 0.1, 0.2, "pluck"); },
  page: b => { noise(b, 0, 0.22, 0.18, -0.4, 14); noise(b, 0.08, 0.18, 0.12, 0.4, 18); },
  drum: b => { for (let i = 0; i < 14; i++) noise(b, i * 0.045, 0.06, 0.06 + i * 0.012, (i % 2 ? 0.25 : -0.25), 40); },
  rimshot: b => { tone(b, 0, 0.12, 220, 180, "tri", 0.35, -0.2, "pluck"); noise(b, 0, 0.08, 0.15, -0.2, 30);
    tone(b, 0.16, 0.12, 200, 170, "tri", 0.35, 0.2, "pluck"); noise(b, 0.16, 0.08, 0.15, 0.2, 30); noise(b, 0.34, 0.7, 0.16, 0.4, 5); },
  sparkle: b => { for (let i = 0; i < 7; i++) tone(b, i * 0.05, 0.35, mtof(84 + i * 2), mtof(84 + i * 2), "sine", 0.15, -0.6 + i * 0.2, "pluck"); },
  unsave: b => tone(b, 0, 0.35, 660, 330, "tri", 0.22, 0, "pluck"),
  copy: b => { tone(b, 0, 0.07, 400, 1000, "sine", 0.3, 0, "pluck"); tone(b, 0.07, 0.1, mtof(88), mtof(88), "sine", 0.12, 0, "pluck"); },
  wrong: b => tone(b, 0, 0.3, 300, 200, "tri", 0.3, 0, "pluck"),
  quiz: b => { tone(b, 0, 0.5, mtof(84), mtof(84), "bell", 0.3, -0.3, "pluck"); tone(b, 0.18, 0.7, mtof(79), mtof(79), "bell", 0.3, 0.3, "pluck"); },
  tune: b => { [67, 72, 76, 79, 76, 81, 79].forEach((m, i) => tone(b, i * 0.14, 0.3, mtof(m), mtof(m), "tri", 0.18, -0.4 + i * 0.13, "pluck")); tone(b, 0, 1.1, mtof(48), mtof(48), "sine", 0.12, 0, "pad"); },
  animal: b => { for (let i = 0; i < 3; i++) { const t = i * 0.16, p = i % 2 ? 0.4 : -0.4; tone(b, t, 0.07, 3200, 4200, "sine", 0.18, p, "pluck"); tone(b, t + 0.07, 0.06, 4200, 3000, "sine", 0.15, p, "pluck"); } },
  party: b => { tone(b, 0, 0.35, 330, 520, "tri", 0.25, -0.2, ""); tone(b, 0, 0.35, 335, 525, "tri", 0.12, 0.2, ""); tone(b, 0.38, 0.5, 520, 520, "tri", 0.25, 0, "pluck"); for (let i = 0; i < 6; i++) tone(b, 0.4 + i * 0.05, 0.25, 1500 + i * 300, 1500 + i * 300, "sine", 0.06, -0.6 + i * 0.25, "pluck"); },
  timer: b => { for (let r = 0; r < 3; r++) { const t = r * 0.7; tone(b, t, 0.6, mtof(88), mtof(88), "bell", 0.3, -0.2, "pluck"); tone(b, t + 0.12, 0.6, mtof(84), mtof(84), "bell", 0.25, 0.2, "pluck"); } },
  step: b => { tone(b, 0, 0.08, 900, 1100, "sine", 0.22, -0.2, "pluck"); tone(b, 0.09, 0.1, 1300, 1300, "sine", 0.18, 0.2, "pluck"); },
  saved: b => { [67, 72, 76].forEach((m, i) => tone(b, i * 0.08, 0.35, mtof(m), mtof(m), "bell", 0.2, -0.3 + i * 0.3, "pluck")); },
  food: b => { noise(b, 0, 0.6, 0.06, -0.3, 3); noise(b, 0.05, 0.55, 0.05, 0.3, 4); tone(b, 0.15, 0.4, 2600, 2600, "bell", 0.15, 0.2, "pluck"); tone(b, 0.35, 0.4, 2900, 2900, "bell", 0.12, -0.2, "pluck"); },
  right: b => { [72, 76, 79, 84].forEach((m, i) => tone(b, i * 0.07, 0.35, mtof(m), mtof(m), "tri", 0.25, -0.3 + i * 0.2, "pluck")); tone(b, 0.28, 0.5, mtof(88), mtof(88), "sine", 0.12, 0, "pluck"); }
};
var SOUND_NAMES = Object.keys(SOUNDS);
function finish(b) {
  let peak = 0; for (let i = 0; i < b.l.length; i++) peak = Math.max(peak, Math.abs(b.l[i]), Math.abs(b.r[i]));
  if (peak > 0.95) { const g = 0.95 / peak; for (let i = 0; i < b.l.length; i++) { b.l[i] *= g; b.r[i] *= g; } }
  return b;
}
var SOUND_LEN = { timer: 2.2, step: 0.3, saved: 0.7, food: 0.8, animal: 0.6, party: 1, quiz: 1, tune: 1.3, right: 0.9, hello: 1.8, chime: 1.8, bell: 2.4, rimshot: 1.2, drum: 0.8, sparkle: 0.8 };
function makeSound(name) { const b = sbuf(SOUND_LEN[name] || 0.5); (SOUNDS[name] || SOUNDS.click)(b); return finish(b); }

// ---- The calm tune (original): soft chords with a gentle melody, about 32 seconds, loops.
var MUSIC_NAMES = ["calm"];
function makeMusic() {
  const beat = 0.6, chords = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
  const b = sbuf(beat * 4 * 4 * 3 + 0.01);
  const melody = [76, 74, 72, 74, 76, 76, 76, 0, 74, 72, 71, 72, 74, 0, 72, 0];
  for (let rep = 0; rep < 3; rep++) chords.forEach((ch, bar) => {
    const t = (rep * 4 + bar) * 4 * beat, root = 48;
    ch.forEach((x, i) => tone(b, t, 4 * beat, mtof(60 + x), mtof(60 + x), "organ", 0.045, -0.4 + i * 0.4, "pad"));
    tone(b, t, 4 * beat * 0.95, mtof(root + ch[0]), mtof(root + ch[0]), "sine", 0.12, 0, "pad");
    for (let k = 0; k < 4; k++) { const m = melody[(bar * 4 + k) % 16]; if (m && rep > 0) tone(b, t + k * beat, beat * 1.5, mtof(m), mtof(m), "bell", 0.07, 0.25, "pluck"); }
  });
  return finish(b);
}

// 24-bit PCM WAV, 48,000 Hz, two channels.
function wavBytes(b) {
  const n = b.l.length, data = n * 6, out = new Uint8Array(44 + data), v = new DataView(out.buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, 36 + data, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, SOUND_RATE, true); v.setUint32(28, SOUND_RATE * 6, true); v.setUint16(32, 6, true); v.setUint16(34, 24, true);
  str(36, "data"); v.setUint32(40, data, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (const ch of [b.l, b.r]) {
    let s = Math.round(Math.max(-1, Math.min(1, ch[i])) * 8388607); if (s < 0) s += 16777216;
    out[o++] = s & 255; out[o++] = (s >> 8) & 255; out[o++] = (s >> 16) & 255;
  }
  return out;
}
return { SOUND_RATE: SOUND_RATE, SOUND_GUIDE: SOUND_GUIDE, SOUND_NAMES: SOUND_NAMES, MUSIC_NAMES: MUSIC_NAMES, makeSound: makeSound, makeMusic: makeMusic, wavBytes: wavBytes };
}
var SK = SonaSoundKit();

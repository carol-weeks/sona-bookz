// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona for phones (Android), Windows and web browsers (iPhone too).
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
// The shelves and rules are the same files the Linux app uses (books_data.js, bookz.js).
"use strict";
const NAME = "Book Adventures With Sona";
const $ = id => document.getElementById(id);
const native = window.AppNative || null;
const KEY = "sonabookz";
const CACHE = "sona-bookz-books";
function load() { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.users) return v; } catch (e) { /* none yet */ } return { last: null, users: {} }; }
const P = load();
function persist() { if (!user) return; try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { say("Could not save. The storage for this app may be full.", true); } }
const DEFAULTS = { speech: true, rate: 1, sounds: true, effectsVolume: 70, big: false, contrast: false, playRate: 1, autoNext: true };
function fillSettings(s) { s = s || {}; for (const k in DEFAULTS) if (!(k in s)) s[k] = DEFAULTS[k]; for (const k of Object.keys(s)) if (!(k in DEFAULTS)) delete s[k]; return s; }
let user = null, S = fillSettings({}), guestSave = newSave();
const prof = () => user ? P.users[user] : null;
function save() { const p = prof(); if (!p) { guestSave = fixSave(guestSave); return guestSave; } p.save = fixSave(p.save); return p.save; }
async function hashPin(pin, salt) {
  const text = salt + ":" + pin;
  if (window.crypto && crypto.subtle) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); }
  let h = 2166136261; for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return "f" + h.toString(16);
}

// ---- Speech: the device's voice says what happens (unless turned off). It pauses the book while it talks.
let alt = false;
function say(text, urgent) {
  if (!text) return;
  alt = !alt; $("status").textContent = text + (alt ? "" : " ");
  if (!S.speech) return;
  if (native && native.speak) native.speak(text, S.rate, !!urgent);
  else if (window.speechSynthesis) { if (urgent) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = S.rate; u.lang = "en-US"; speechSynthesis.speak(u); }
}

// ---- Sound effects (made by sounds.js) ------------------------------------------------------------------
let ac = null; const buffers = {};
function audioCtx() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SK.SOUND_RATE }); } catch (e) { try { ac = new AudioContext(); } catch (e2) { ac = null; } } }
  if (ac && ac.state === "suspended") ac.resume();
  return ac;
}
function play(name, vol) {
  if (!S.sounds) return; const a = audioCtx(); if (!a) return;
  if (!buffers[name]) { const b = SK.makeSound(name); const buf = a.createBuffer(2, b.l.length, SK.SOUND_RATE); buf.copyToChannel(b.l, 0); buf.copyToChannel(b.r, 1); buffers[name] = buf; }
  const src = a.createBufferSource(); src.buffer = buffers[name];
  const g = a.createGain(); g.gain.value = (vol === undefined ? 1 : vol) * S.effectsVolume / 100;
  src.connect(g).connect(a.destination); src.start();
}
function applyLooks() { document.body.classList.toggle("contrast", !!S.contrast); document.body.classList.toggle("big", !!S.big); }

// ---- Building pages ------------------------------------------------------------------------------------
let backFn = null, pageId = "";
function el(tag, props, kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) { if (k === "text") e.textContent = props[k]; else if (k === "cls") e.className = props[k]; else e.setAttribute(k, props[k]); }
  for (const kid of kids || []) if (kid) e.appendChild(kid);
  return e;
}
function btn(label, fn, desc) {
  const b = el("button", { type: "button", text: label });
  if (desc) b.setAttribute("aria-description", desc);
  if (desc) b.title = desc;
  b.addEventListener("click", () => { audioCtx(); play("click", 0.5); fn(); });
  return b;
}
const p_ = (text, cls) => el("p", { text: text, cls: cls || "" });
const h2 = text => el("h2", { text: text });
const row = kids => el("div", { cls: "row" }, kids);
function field(label, id, value, kind) {
  const inp = el("input", { type: kind || "text", id: id, autocomplete: "off" }); inp.value = value || "";
  return [el("label", { for: id, text: label }), inp];
}
function page(id, title, kids, focus, back) {
  pageId = id; backFn = back || null;
  const m = $("main"); m.innerHTML = "";
  const h = el("h1", { text: title, tabindex: "-1" }); m.appendChild(h);
  for (const k of kids.flat()) if (k) m.appendChild(k);
  document.title = title + " - " + NAME; (focus || h).focus(); window.scrollTo(0, 0);
  updateNowBar();
}

// ---- Profiles ------------------------------------------------------------------------------------------
function signInPage(first) {
  if (cur) stopBook(true);           // signing out stops the book (its place is saved first)
  user = null;
  const names = Object.keys(P.users).sort((a, b) => (b === P.last) - (a === P.last) || a.localeCompare(b));
  const people = names.map(n => btn(n, () => signIn(n), (P.users[n].salt ? "Has a password. " : "") + fixSave(P.users[n].save).shelf.length + " books on the bookshelf"));
  const fresh = btn("New person", () => newPersonPage(), "Make a profile to save your bookshelf, places and bookmarks");
  page("signin", "Who is reading today?", [p_(names.length ? "Choose your name. Your bookshelf, your place in every book, and your bookmarks are saved for you." : "Make a profile to save your bookshelf, your place in every book and your bookmarks, or continue as a guest."),
    ...people, fresh, btn("Continue as a guest", () => useProfile(null), "Nothing is saved"), btn("Help", () => helpPage(() => signInPage()))], people[0] || fresh);
  say((first ? "Welcome to " + NAME + ", free audiobooks for everyone! " : "") + "Who is reading today? Choose your name, make a new profile, or continue as a guest.", true);
}
function signIn(n) {
  const u = P.users[n]; if (!u.salt) { useProfile(n); return; }
  const [l, inp] = field("Password", "pw", "", "password");
  const go = async () => { if (await hashPin(inp.value, u.salt) === u.hash) useProfile(n); else { play("wrong"); say("That password is not right. Try again.", true); inp.value = ""; inp.focus(); } };
  inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  page("password", "Password for " + n, [l, inp, btn("Sign in", go), btn("Back", () => signInPage())], inp, () => signInPage());
  say("Type the password for " + n + ", then press Sign in.", true);
}
function newPersonPage() {
  const [nl, name] = field("Your name", "nm"), [l1, pw] = field("Password (you can leave it empty)", "p1", "", "password"), [l2, pw2] = field("Type the password again", "p2", "", "password");
  name.maxLength = 30;
  const make = btn("Make my profile", async () => {
    const n = name.value.trim(); let err = "";
    if (!n) err = "Type your name first."; else if (Object.keys(P.users).some(k => k.toLowerCase() === n.toLowerCase())) err = "There is already a profile called " + n + "."; else if (pw.value !== pw2.value) err = "The two passwords are not the same.";
    if (err) { play("wrong"); say(err, true); return; }
    const salt = pw.value ? Math.random().toString(36).slice(2) + Date.now().toString(36) : "";
    P.users[n] = { salt: salt, hash: salt ? await hashPin(pw.value, salt) : "", settings: fillSettings({}), save: newSave(), age: "" };
    user = n; persist(); useProfile(n, true);
  });
  page("newperson", "New profile", [nl, name, l1, pw, l2, pw2, make, btn("Back", () => signInPage())], name, () => signInPage());
  say("Let's make your profile. Type your name. A password is only needed if you want one. Then press Make my profile.", true);
}
function useProfile(n, fresh) {
  stopBook(true);
  user = n;
  if (n) { const u = P.users[n]; u.settings = fillSettings(u.settings); u.save = fixSave(u.save); S = u.settings; P.last = n; persist(); }
  else { S = fillSettings({}); guestSave = newSave(); }
  applyLooks();
  homePage(n ? (fresh ? "Welcome, " + n + "!" : "Welcome back, " + n + "!") : "Hello, guest! Your places and bookshelf won't be saved.");
}

// ---- Home ---------------------------------------------------------------------------------------------
function homePage(greet) {
  const s = save(), last = s.last && savedBook(s, s.last);
  const cont = last ? btn("Continue listening: " + last.t, () => openPlayer(last), "Alt+P. Goes on from where you stopped") : null;
  if (cont) cont.className = "main";
  const ages = AGES.map(([a, n]) => btn(n + " (" + BOOKS.filter(b => okFor(b, a)).length + " books)", () => shelvesPage(a), "Shelves for " + n.toLowerCase()));
  page("home", (user ? user + "'s " : "") + NAME, [p_("Free audiobooks read by people, for kids, teens and adults."), cont,
    btn("My Books (" + s.shelf.length + ")", myBooksPage, "Alt+M. Your bookshelf, recently played and downloaded books"), h2("Browse by age"), ...ages,
    btn("All shelves (" + SHELVES.length + ")", () => shelvesPage("")), btn("Find a book", () => searchPage(), "Alt+F. Search by title or author, or all of LibriVox"),
    btn("Bookmarks (" + allBookmarks(s).length + ")", bookmarksPage), btn("Settings", settingsPage), btn("Help", () => helpPage(() => homePage())),
    btn(user ? "Sign out" : "Sign in", () => signInPage())], cont || ages[0], () => signInPage());
  say((greet ? greet + " " : "") + (last ? "Continue listening to " + last.t + ", or " : "") + "choose My Books, browse for kids, teens or adults, or find a book.", true);
}

// ---- Shelves and lists -----------------------------------------------------------------------------------
let listState = null;
function shelvesPage(age) {
  const shelves = shelvesFor(age);
  const items = shelves.map(sh => btn(sh.name + " (" + booksIn(sh.id, age).length + ")", () => listPage(booksIn(sh.id, age), sh.name + (age ? " for " + ageName(age).toLowerCase() : ""), () => shelvesPage(age), 0, sh.about, sh.store), sh.about));
  page("shelves", age ? ageName(age) : "All shelves", [p_(age === "kids" ? "Books for children: stories, fairy tales, animals, poems and adventures." : age === "teens" ? "Books for teens, and the children's classics too." : age === "adults" ? "Every shelf, for grown-ups." : "Every shelf, for every age."),
    ...items, btn("Back", () => homePage())], items[0], () => homePage());
  say((age ? ageName(age) + ". " : "All shelves. ") + shelves.length + " shelves. The first is " + shelves[0].name + ".", true);
}
function openStore(url) {
  say(STORE_NOTE, true);
  if (native && native.openUrl) { try { native.openUrl(url); return; } catch (e) { /* use the browser */ } }
  window.open(url, "_blank", "noopener");
}
function listPage(list, title, back, start, about, store) {
  start = start || 0; listState = [list, title, back, start];
  const s = save(), part = list.slice(start, start + PAGE_SIZE);
  const items = part.map(b => btn(bookLine(b, s) + (onShelf(s, b.id) ? " On My Books." : ""), () => bookPage(b, () => listPage(list, title, back, start))));
  const more = start + PAGE_SIZE < list.length ? btn("More books (" + (list.length - start - PAGE_SIZE) + " more)", () => listPage(list, title, back, start + PAGE_SIZE, about, store)) : null;
  const prev = start ? btn("Earlier books", () => listPage(list, title, back, Math.max(0, start - PAGE_SIZE), about, store)) : null;
  const storeB = store ? btn("Buy GraphicAudio books (opens their store)", () => openStore(store), STORE_NOTE) : null;
  page("list", title, [about ? p_(about) : null, storeB, p_(list.length ? "Books " + (start + 1) + " to " + (start + part.length) + " of " + list.length + ", most listened to first." : "No books here."), ...items, more, prev, btn("Back", back)], items[0], back);
  say(title + ". " + (about && !start ? about + " " : "") + (list.length ? (start ? "Books " + (start + 1) + " to " + (start + part.length) + "." : list.length + " books. The first is " + list[0].t + ".") : "No books here."), true);
}

// ---- One book ---------------------------------------------------------------------------------------------
let bookBack = null;
function bookPage(b, back) {
  bookBack = back || (() => homePage());
  const s = save(), st = s.books[b.id], marks = s.bookmarks[b.id] || [];
  const started = st && (st.chapter || st.pos) && !st.finished;
  const playB = btn(started ? "Resume: chapter " + (st.chapter + 1) + ", at " + clock(st.pos) : "Play from the beginning", () => openPlayer(b));
  playB.className = "main";
  const shelfB = btn(onShelf(s, b.id) ? "Remove from My Books" : "Add to My Books", () => { const on = toggleShelf(s, b); persist(); play(on ? "sparkle" : "unsave"); bookPage(b, bookBack); say(on ? b.t + " is on My Books." : b.t + " was taken off My Books.", true); });
  const dl = s.downloads.indexOf(b.id) >= 0;
  page("book", b.t, [row([playB, started ? btn("Start over", () => { rememberPlace(s, b, 0, 0); persist(); openPlayer(b); }) : null, btn("Chapters", () => chaptersPage(b)), shelfB,
    btn(dl ? "Delete the download" : "Download to listen without internet", () => dl ? deleteDownload(b) : download(b)), marks.length ? btn("Bookmarks in this book (" + marks.length + ")", () => bookmarksPage(b)) : null, btn("Back", bookBack)]),
    el("section", { cls: "card", "aria-label": "About this book" }, bookAbout(b).map(t => p_(t))),
    p_(sourceLine(b), "source")], playB, bookBack);
  play("page");
  say(b.t + ", by " + b.a + ". " + lengthText(b) + "." + (started ? " You stopped in chapter " + (st.chapter + 1) + "." : "") + " " + (b.d || ""), true);
}
const chapterCache = {};
// The Internet Archive is sometimes busy (errors 429, 500 to 504): try again, up to 3 more times.
async function fetchRetry(url, tries) {
  tries = tries === undefined ? 3 : tries;
  try {
    const r = await fetch(url);
    if (r.ok || tries <= 0 || !(r.status === 429 || (r.status >= 500 && r.status <= 504))) return r;
  } catch (e) { if (tries <= 0) throw e; }
  await new Promise(res => setTimeout(res, (4 - tries) * 2000));
  return fetchRetry(url, tries - 1);
}
async function getChapters(b) {
  if (chapterCache[b.id]) return chapterCache[b.id];
  const s = save();
  try {
    const r = await fetchRetry(metadataUrl(b.id)); const meta = await r.json();
    const ch = parseChapters(meta);
    if (ch.length) { chapterCache[b.id] = ch; const st = s.books[b.id]; if (st) st.chapters = ch; return ch; }
  } catch (e) { /* offline: use the copy saved with a download */ }
  const st = s.books[b.id];
  if (st && st.chapters && st.chapters.length) { chapterCache[b.id] = st.chapters; return st.chapters; }
  return [];
}
async function chaptersPage(b) {
  say("Getting the chapters...", true);
  const ch = await getChapters(b); if (!ch.length) { play("wrong"); say("The chapters could not be found. Check the internet connection and try again.", true); return; }
  const s = save(), st = s.books[b.id];
  const items = ch.map((c, i) => btn((i + 1) + ". " + c.title + (c.secs ? ", " + spokenTime(c.secs) : "") + (st && st.chapter === i && (st.pos || i) ? ". You are here." : ""), () => openPlayer(b, i, 0)));
  page("chapters", "Chapters of " + b.t, [p_(ch.length + " chapters."), ...items, btn("Back", () => bookPage(b, bookBack))], items[st && st.chapter < items.length ? st.chapter : 0], () => bookPage(b, bookBack));
  say(ch.length + " chapters. Choose one to play it.", true);
}

// ---- The player ------------------------------------------------------------------------------------------
const audio = () => $("book-audio");
let cur = null;      // { book, chapters, chapter }
let sleepAt = 0, sleepEnd = false, sleepTimer = 0, lastSaved = 0, blobUrl = null;
async function openPlayer(b, chapter, pos) {
  const s = save();
  if (!cur || cur.book.id !== b.id || chapter !== undefined) {
    say("Opening " + b.t + "...", true);
    const ch = await getChapters(b);
    if (!ch.length) { play("wrong"); say("This book could not be opened. Check the internet connection and try again.", true); return; }
    const st = bookState(s, b);
    if (st.finished && chapter === undefined) { st.finished = false; st.chapter = 0; st.pos = 0; }
    const c = chapter !== undefined ? chapter : Math.min(st.chapter || 0, ch.length - 1);
    const p = chapter !== undefined ? (pos || 0) : (st.pos || 0);
    stopBook();
    cur = { book: b, chapters: ch, chapter: c };
    await loadChapter(c, p, true);
  }
  playerPage();
}
async function chapterSrc(c) {
  if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  if (save().downloads.indexOf(cur.book.id) >= 0 && window.caches) {
    try { const hit = await (await caches.open(CACHE)).match(c.url); if (hit) { blobUrl = URL.createObjectURL(await hit.blob()); return blobUrl; } } catch (e) { /* stream it */ }
  }
  return c.url;
}
async function loadChapter(i, pos, start) {
  const a = audio(), c = cur.chapters[i]; cur.chapter = i;
  a.src = await chapterSrc(c); a.playbackRate = S.playRate; a.defaultPlaybackRate = S.playRate;
  const seek = () => { if (pos) { try { a.currentTime = pos; } catch (e) { /* not ready */ } } a.playbackRate = S.playRate; };
  a.addEventListener("loadedmetadata", seek, { once: true });
  rememberPlace(save(), cur.book, i, pos || 0, cur.chapters.length); persist();
  mediaSession();
  if (start) { try { await a.play(); } catch (e) { /* the page will show Play */ } }
  updatePlayer();
}
function stopBook(quiet) {
  const a = audio(); if (!a) return;
  if (cur) savePlace();
  a.pause(); a.removeAttribute("src"); try { a.load(); } catch (e) { /* nothing loaded */ }
  if (quiet) { cur = null; if (native && native.stopped) { try { native.stopped(); } catch (e) { /* not on a phone */ } } }
  setSleep(0, true);
}
// Android: show the book in the Now playing notification, which keeps it playing in the background.
function tellPhone() {
  if (!native || !native.playing || !cur) return;
  const a = audio(), c = cur.chapters[cur.chapter];
  try { native.playing(!a.paused && !a.ended, cur.book.t, "Chapter " + (cur.chapter + 1) + " of " + cur.chapters.length + ": " + c.title); } catch (e) { /* not on a phone */ }
}
function savePlace() { if (!cur) return; const a = audio(); rememberPlace(save(), cur.book, cur.chapter, a.currentTime || 0, cur.chapters.length); persist(); lastSaved = Date.now(); }
function togglePlay() {
  if (!cur) { say("Choose a book first.", true); return; }
  const a = audio();
  if (a.paused) { a.play().catch(() => say("The book could not play. Check the internet connection.", true)); say("Playing.", false); }
  else { a.pause(); savePlace(); say("Paused at " + spokenTime(a.currentTime) + ".", true); }
  updatePlayer();
}
function skip(secs) {
  if (!cur) return; const a = audio();
  const t = (a.currentTime || 0) + secs;
  if (t < 0 && cur.chapter > 0) { goChapter(cur.chapter - 1, true); return; }
  a.currentTime = Math.max(0, Math.min(t, (a.duration || t) - 1));
  play("click", 0.4); savePlace();
  say((secs < 0 ? "Back " : "Forward ") + Math.abs(secs) + " seconds. " + spokenTime(a.currentTime) + ".", true);
}
async function goChapter(i, fromEnd) {
  if (!cur) return;
  if (i < 0) { say("This is the first chapter.", true); play("wrong"); return; }
  if (i >= cur.chapters.length) { say("This is the last chapter.", true); play("wrong"); return; }
  const wasPlaying = !audio().paused || fromEnd;
  play("step");
  await loadChapter(i, 0, wasPlaying);
  say("Chapter " + (i + 1) + " of " + cur.chapters.length + ". " + cur.chapters[i].title, true);
  if (pageId === "player") playerPage(true);
}
function changeRate(up) {
  S.playRate = nextRate(S.playRate, up); audio().playbackRate = S.playRate; persist();
  say(rateText(S.playRate) + ".", true); updatePlayer();
}
function whereAmI() { if (!cur) { say("No book is open.", true); return; } const a = audio(); say(placeSpeech(cur.book, cur.chapters, cur.chapter, a.currentTime, a.duration || cur.chapters[cur.chapter].secs) + " " + rateText(S.playRate) + ". " + (a.paused ? "Paused." : "Playing."), true); }
function setSleep(mins, quiet) {
  clearTimeout(sleepTimer); sleepTimer = 0; sleepAt = 0; sleepEnd = false;
  if (mins > 0) { sleepAt = Date.now() + mins * 60000; sleepTimer = setTimeout(() => { audio().pause(); savePlace(); play("timer"); say("Sleep timer: the book is paused. Good night!", true); sleepAt = 0; updatePlayer(); }, mins * 60000); }
  if (mins < 0) sleepEnd = true;
  if (!quiet) say(mins > 0 ? "The book stops in " + spokenTime(mins * 60) + "." : mins < 0 ? "The book stops at the end of this chapter." : "Sleep timer off.", true);
  updatePlayer();
}
function sleepText() { return sleepEnd ? "Stops at the end of this chapter." : sleepAt ? "Stops in " + spokenTime(Math.max(0, (sleepAt - Date.now()) / 1000)) + "." : "Sleep timer off."; }
function onEnded() {
  if (!cur) return;
  if (sleepEnd) { sleepEnd = false; savePlace(); play("timer"); say("Sleep timer: the chapter is over, so the book is paused.", true); updatePlayer(); if (cur.chapter + 1 < cur.chapters.length) { rememberPlace(save(), cur.book, cur.chapter + 1, 0); persist(); } return; }
  if (cur.chapter + 1 < cur.chapters.length) { if (S.autoNext) goChapter(cur.chapter + 1, true); return; }
  markFinished(save(), cur.book); persist(); play("saved"); say("You finished " + cur.book.t + ". Well done!", true); updatePlayer();
}
function addMark() {
  if (!cur) return; const a = audio(), c = cur.chapters[cur.chapter];
  const m = addBookmark(save(), cur.book, "", cur.chapter, a.currentTime, c.title); persist(); play("saved");
  say(m.name + " added: chapter " + (cur.chapter + 1) + ", at " + spokenTime(m.pos) + ". You can rename it in Bookmarks.", true);
}
function playerPage(quiet) {
  if (!cur) { say("Choose a book first. Your last book is under Continue listening.", true); return; }
  const b = cur.book, a = audio();
  const playB = btn(a.paused ? "Play" : "Pause", togglePlay, "Space"); playB.id = "playbtn"; playB.className = "main";
  const sleepSel = el("select", { id: "sleep" }); SLEEP_CHOICES.forEach(([m, t]) => { const o = el("option", { value: String(m), text: t }); if ((m === -1 && sleepEnd) || (m === 0 && !sleepEnd && !sleepAt)) o.selected = true; sleepSel.appendChild(o); });
  sleepSel.addEventListener("change", () => setSleep(parseInt(sleepSel.value, 10)));
  page("player", b.t, [el("p", { id: "where", cls: "big" }), el("p", { id: "times" }),
    row([playB, btn("Back " + SKIP_SECONDS + " seconds", () => skip(-SKIP_SECONDS), "Left arrow"), btn("Forward " + SKIP_SECONDS + " seconds", () => skip(SKIP_SECONDS), "Right arrow"),
      btn("Previous chapter", () => goChapter(cur.chapter - 1), "Page Up"), btn("Next chapter", () => goChapter(cur.chapter + 1), "Page Down"),
      btn("Slower", () => changeRate(false), "Minus"), btn("Faster", () => changeRate(true), "Plus"), btn("Add a bookmark", addMark, "B"), btn("Where am I?", whereAmI, "W"),
      btn("Chapters", () => chaptersPage(b)), btn("About this book", () => bookPage(b, () => playerPage())), btn("Back", () => homePage(), "Escape")]),
    el("label", { for: "sleep", text: "Sleep timer" }), sleepSel, el("p", { id: "sleeptext" })], playB, () => homePage());
  updatePlayer();
  if (!quiet) say(placeSpeech(b, cur.chapters, cur.chapter, a.currentTime || 0, 0) + " " + (a.paused ? "Press Play." : "Playing."), true);
}
function updatePlayer() {
  updateNowBar();
  if (pageId !== "player" || !cur) return;
  const a = audio(), c = cur.chapters[cur.chapter];
  $("where").textContent = "Chapter " + (cur.chapter + 1) + " of " + cur.chapters.length + ": " + c.title;
  $("times").textContent = clock(a.currentTime) + " of " + clock(a.duration || c.secs) + ". " + rateText(S.playRate) + ".";
  $("sleeptext").textContent = sleepText();
  const pb = $("playbtn"); if (pb) pb.textContent = a.paused ? "Play" : "Pause";
}
function updateNowBar() {
  const bar = $("nowbar"); if (!bar) return;
  if (!cur) { bar.hidden = true; return; }
  bar.hidden = pageId === "player";
  $("nowtext").textContent = (audio().paused ? "Paused: " : "Playing: ") + cur.book.t + ", chapter " + (cur.chapter + 1);
  $("nowplay").textContent = audio().paused ? "Play" : "Pause";
}
function mediaSession() {
  if (!("mediaSession" in navigator) || !cur) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: cur.chapters[cur.chapter].title, artist: cur.book.a, album: cur.book.t });
  const on = (k, f) => { try { navigator.mediaSession.setActionHandler(k, f); } catch (e) { /* not supported */ } };
  on("play", togglePlay); on("pause", togglePlay); on("seekbackward", () => skip(-SKIP_SECONDS)); on("seekforward", () => skip(SKIP_SECONDS));
  on("previoustrack", () => goChapter(cur.chapter - 1)); on("nexttrack", () => goChapter(cur.chapter + 1));
}

// ---- Downloads (kept by the browser or the app, to listen without internet) -----------------------------
async function download(b) {
  if (!window.caches) { say("This browser cannot keep books. You can still listen while online.", true); return; }
  const ch = await getChapters(b); if (!ch.length) { say("The chapters could not be found. Check the internet connection.", true); return; }
  const s = save(), cache = await caches.open(CACHE);
  bookState(s, b).chapters = ch;
  let done = 0, next = 0, failed = -1, told = -1;
  say("Downloading " + b.t + ", " + ch.length + " chapters. You can keep using the app.", true);
  const worker = async () => {
    while (next < ch.length && failed < 0) {
      const i = next++;
      try { if (!(await cache.match(ch[i].url))) { const r = await fetchRetry(ch[i].url); if (!r.ok) throw new Error("error " + r.status); await cache.put(ch[i].url, r); } }
      catch (e) { failed = i; return; }
      done++;
      const pct = Math.floor(done * 10 / ch.length) * 10;      // a word every 10 percent
      if (pct > told && done < ch.length) { told = pct; say("Downloading " + b.t + ": " + pct + " percent.", false); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (failed >= 0) { play("wrong"); say("The download stopped at chapter " + (failed + 1) + ". There may not be enough room, or the internet stopped. Try again later; the chapters already downloaded are kept.", true); return; }
  if (s.downloads.indexOf(b.id) < 0) s.downloads.unshift(b.id);
  persist(); play("saved");
  if (pageId === "book") bookPage(b, bookBack);
  say(b.t + " is downloaded. You can listen without the internet.", true);
}
async function deleteDownload(b) {
  const s = save(), st = s.books[b.id], ch = (st && st.chapters) || chapterCache[b.id] || [];
  if (window.caches) { const cache = await caches.open(CACHE); for (const c of ch) await cache.delete(c.url); }
  s.downloads = s.downloads.filter(x => x !== b.id); persist(); play("unsave");
  if (pageId === "book") bookPage(b, bookBack);
  say("The download of " + b.t + " is deleted.", true);
}

// ---- My Books, bookmarks, search -----------------------------------------------------------------------
function myBooksPage() {
  const s = save(), back = () => myBooksPage();
  const list = ids => ids.map(id => savedBook(s, id)).filter(Boolean);
  const shelfBooks = list(s.shelf), recent = list(s.history).slice(0, 15), dls = list(s.downloads);
  const items = shelfBooks.map(b => btn(bookLine(b, s), () => bookPage(b, back)));
  page("mybooks", "My Books", [h2("My bookshelf (" + shelfBooks.length + ")"), ...items, shelfBooks.length ? null : p_("No books yet. On a book's page, press Add to My Books."),
    h2("Recently played (" + recent.length + ")"), ...recent.map(b => btn(bookLine(b, s), () => bookPage(b, back))),
    h2("Downloaded (" + dls.length + ")"), ...dls.map(b => btn(b.t + ", by " + b.a, () => bookPage(b, back))), btn("Back", () => homePage())], items[0], () => homePage());
  say("My Books. " + shelfBooks.length + " on your bookshelf, " + recent.length + " played recently, " + dls.length + " downloaded.", true);
}
function bookmarksPage(only) {
  const s = save(), marks = allBookmarks(s).filter(x => !only || x.book.id === only.id);
  const back = only ? () => bookPage(only, bookBack) : () => homePage();
  const items = marks.map(x => {
    const go = btn((only ? "" : x.book.t + ". ") + bookmarkLine(x.mark), () => openPlayer(x.book, x.mark.chapter, x.mark.pos));
    const ren = btn("Rename", () => { const n = prompt("New name for " + x.mark.name, x.mark.name); if (n && n.trim()) { x.mark.name = n.trim().slice(0, 60); persist(); bookmarksPage(only); say("Renamed to " + x.mark.name + ".", true); } });
    const del = btn("Delete", () => { deleteBookmark(s, x.book.id, x.index); persist(); play("unsave"); bookmarksPage(only); say("Bookmark deleted.", true); });
    return el("div", { cls: "mark" }, [go, row([ren, del])]);
  });
  page("bookmarks", only ? "Bookmarks in " + only.t : "Bookmarks", [marks.length ? p_("Choose a bookmark to play from there.") : p_("No bookmarks yet. In the player, press Add a bookmark (key B)."), ...items, btn("Back", back)], items[0] ? items[0].firstChild : null, back);
  say(marks.length + " bookmarks.", true);
}
function searchPage(q) {
  const [l, inp] = field("Title or author", "q", q || "", "search");
  const go = () => { const v = inp.value.trim(); if (!v) { say("Type a title or an author first.", true); return; } const found = searchBooks(v); if (found.length) listPage(found, "Found: " + v, () => searchPage(v)); else { say("No book on the shelves matches. Searching all of LibriVox...", true); onlineSearch(v); } };
  inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); go(); } });
  page("search", "Find a book", [l, inp, row([btn("Search the shelves", go), btn("Search all of LibriVox", () => inp.value.trim() ? onlineSearch(inp.value.trim()) : say("Type a title or an author first.", true), "About 20,000 books"), btn("Back", () => homePage())])], inp, () => homePage());
  say("Find a book. Type a title or an author, then press Enter.", true);
}
async function onlineSearch(q) {
  say("Searching all of LibriVox for " + q + "...", true);
  try {
    const res = parseSearch(await (await fetchRetry(searchUrl(q))).json());
    if (!res.books.length) { play("wrong"); say("Nothing found for " + q + ". Try other words.", true); return; }
    listPage(res.books, "LibriVox: " + q, () => searchPage(q));
  } catch (e) { play("wrong"); say("The search did not work. Check the internet connection and try again.", true); }
}

// ---- Settings and help -----------------------------------------------------------------------------------
function settingsPage() {
  const check = (label, k, desc) => { const b = btn(label + ": " + (S[k] ? "on" : "off"), () => { S[k] = !S[k]; persist(); applyLooks(); settingsPage(); say(label + " " + (S[k] ? "on." : "off."), true); }, desc); b.setAttribute("aria-pressed", S[k] ? "true" : "false"); return b; };
  page("settings", "Settings", [check("The app's voice", "speech", "Says what happens. Turn it off if your screen reader reads enough"), row([btn("Voice slower", () => { S.rate = Math.max(0.5, Math.round((S.rate - 0.1) * 10) / 10); persist(); say("Voice speed " + S.rate + ".", true); }), btn("Voice faster", () => { S.rate = Math.min(2.5, Math.round((S.rate + 0.1) * 10) / 10); persist(); say("Voice speed " + S.rate + ".", true); })]),
    check("Sound effects", "sounds"), check("Play the next chapter by itself", "autoNext"), check("Large text", "big"), check("High contrast", "contrast"), btn("Back", () => homePage())], null, () => homePage());
  say("Settings.", true);
}
function helpPage(back) {
  page("help", "Help", [...HELP_TEXT.split("\n\n").map(t => p_(t)), p_("Book Adventures With Sona " + VERSION + ". Free software under the GNU AGPL. Copyright 2026 Carol and Josh."), btn("Back", back)], null, back);
  say(HELP_TEXT.split("\n\n")[0], true);
}

// ---- Keys --------------------------------------------------------------------------------------------------
document.addEventListener("keydown", e => {
  const typing = e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if (e.key === "F1") { e.preventDefault(); helpPage(() => homePage()); return; }
  if (e.altKey && !e.ctrlKey) {
    const k = e.key.toLowerCase();
    if (k === "h") { e.preventDefault(); if (user !== undefined) homePage(); return; }
    if (k === "p") { e.preventDefault(); const s = save(), last = s.last && savedBook(s, s.last); if (cur) playerPage(); else if (last) openPlayer(last); else say("No book yet. Choose a book first.", true); return; }
    if (k === "m") { e.preventDefault(); myBooksPage(); return; }
    if (k === "f") { e.preventDefault(); searchPage(); return; }
  }
  if (e.key === "Escape" && backFn && !typing) { e.preventDefault(); backFn(); return; }
  if (pageId !== "player" || typing || e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.key;
  const act = { " ": togglePlay, "ArrowLeft": () => skip(-SKIP_SECONDS), "ArrowRight": () => skip(SKIP_SECONDS), "PageUp": () => goChapter(cur.chapter - 1), "PageDown": () => goChapter(cur.chapter + 1),
    "-": () => changeRate(false), "[": () => changeRate(false), "+": () => changeRate(true), "=": () => changeRate(true), "]": () => changeRate(true), "b": addMark, "B": addMark, "w": whereAmI, "W": whereAmI,
    "s": () => $("sleep").focus(), "S": () => $("sleep").focus() }[k];
  if (act) { if (k === " " && e.target.tagName === "BUTTON" && e.target.id !== "playbtn") return; e.preventDefault(); act(); }
});

window.addEventListener("DOMContentLoaded", () => {
  const a = audio();
  a.addEventListener("ended", onEnded);
  a.addEventListener("timeupdate", () => { if (Date.now() - lastSaved > 5000) savePlace(); updatePlayer(); });
  a.addEventListener("play", () => { updatePlayer(); tellPhone(); });
  a.addEventListener("pause", () => { updatePlayer(); tellPhone(); });
  a.addEventListener("ended", tellPhone);
  a.addEventListener("error", () => { if (cur && a.getAttribute("src")) { play("wrong"); say("This chapter could not be played. Check the internet connection, then press Play again.", true); } });
  $("nowplay").addEventListener("click", togglePlay);
  $("nowopen").addEventListener("click", () => playerPage());
  window.addEventListener("pagehide", savePlace);
  signInPage(true);
});
// The Android app calls these: the Back button, and saving the place when the app goes to the background.
window.appBack = () => { if (backFn) { backFn(); return true; } return false; };
window.appPause = () => { savePlace(); persist(); };
window.appToggle = () => togglePlay();        // Play or Pause in the Now playing notification

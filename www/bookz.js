// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona: the shelves, finding books, chapters, places and bookmarks.
// Shared by the Linux app (GJS) and the phone, Windows and web app.
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
"use strict";
var VERSION = "1.3.0";
var SK = SonaSoundKit();
var ARCHIVE = "https://archive.org";
var SKIP_SECONDS = 30;
var RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
var SLEEP_CHOICES = [[0, "Off"], [15, "15 minutes"], [30, "30 minutes"], [45, "45 minutes"], [60, "1 hour"], [-1, "At the end of this chapter"]];
var PAGE_SIZE = 25;

var HELP_TEXT = [
  "Book Adventures With Sona is a free audiobook library for blind and sighted readers, from children to adults.",
  "The books come from LibriVox, where volunteers read books that are in the public domain. They are free and legal for everyone. Book Adventures With Sona streams them from the Internet Archive, and you can download books to listen without the internet.",
  "Browse: choose Kids, Teens or Adults, then a shelf, such as Mystery and Detective, Fairy Tales, or Graphic Audio Books, with a full cast, music and sound effects. That shelf also has a button that opens the GraphicAudio store, where their own books are sold. Or search for a title or an author. Search all of LibriVox finds any of about 20,000 books.",
  "A book's page tells you about it. Play starts it, or goes on from where you stopped. Add to My Books keeps it on your bookshelf.",
  "The player: Play or pause, Back 30 seconds, Forward 30 seconds, Previous and Next chapter, Slower and Faster, Add a bookmark, the sleep timer, and the list of chapters.",
  "Keys in the player: Space plays or pauses. Left and Right arrows jump 30 seconds. Page Up and Page Down go to the previous or next chapter. Minus and plus (or the square brackets) change the speed. B adds a bookmark. W says where you are. S sets the sleep timer. Escape goes back.",
  "Keys everywhere: Alt+H goes home, Alt+P opens the player, Alt+M opens My Books, Alt+F finds a book. F1 is help.",
  "Book Adventures With Sona remembers your place in every book, for each person. Your bookmarks and bookshelf are saved for you too.",
  "Settings: the app's voice and its speed, sounds, large text and high contrast."
].join("\n\n");

// ---- The catalog ------------------------------------------------------------------------------------
var BY_ID = {};
BOOKS.forEach(function (b) { BY_ID[b.id] = b; });
function findBook(id) { return BY_ID[id] || null; }
function shelf(id) { for (var i = 0; i < SHELVES.length; i++) if (SHELVES[i].id === id) return SHELVES[i]; return null; }
function ageName(age) { for (var i = 0; i < AGES.length; i++) if (AGES[i][0] === age) return AGES[i][1]; return "Everyone"; }
// Shelves for an age group: its own shelves first, then the others that have books for that age.
function shelvesFor(age) {
  if (!age) return SHELVES.slice();
  var own = SHELVES.filter(function (s) { return s.age === age; });
  var more = SHELVES.filter(function (s) { return s.age !== age && countIn(s.id, age) >= 3; });
  return own.concat(more);
}
function booksIn(shelfId, age) {
  return BOOKS.filter(function (b) { return b.g.indexOf(shelfId) >= 0 && (!age || okFor(b, age)); });
}
// Kids see kids' books; teens see kids' and teen books; adults see everything.
function okFor(b, age) {
  if (age === "kids") return b.age === "kids";
  if (age === "teens") return b.age === "kids" || b.age === "teens";
  return true;
}
function countIn(shelfId, age) { return booksIn(shelfId, age).length; }
function words(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean); }
function searchBooks(q, age) {
  var w = words(q); if (!w.length) return [];
  return BOOKS.filter(function (b) {
    if (age && !okFor(b, age)) return false;
    var text = (b.t + " " + b.a).toLowerCase();
    return w.every(function (x) { return text.indexOf(x) >= 0; });
  });
}

// ---- Times ----------------------------------------------------------------------------------------
function secondsOf(text) {
  if (typeof text === "number") return text;
  var parts = String(text || "").split(":").map(function (x) { return parseFloat(x) || 0; });
  var s = 0; parts.forEach(function (p) { s = s * 60 + p; }); return s;
}
function clock(secs) {
  secs = Math.max(0, Math.floor(secs || 0));
  var h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), s = secs % 60;
  return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s;
}
function spokenTime(secs) {
  secs = Math.max(0, Math.round(secs || 0));
  var h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), s = secs % 60, out = [];
  if (h) out.push(h + (h === 1 ? " hour" : " hours"));
  if (m) out.push(m + (m === 1 ? " minute" : " minutes"));
  if (!h && (s || !m)) out.push(s + (s === 1 ? " second" : " seconds"));
  return out.join(" ");
}
function lengthText(b) { var s = secondsOf(b.r); return s ? spokenTime(Math.round(s / 60) * 60) : "length not known"; }

// ---- Words about a book -------------------------------------------------------------------------
// Who made the recording, and why it is free.
function sourceLine(b) {
  if (b.src === "drama") return "Made by " + b.a + ", who share it for free under the " + b.lic + " license: free to listen to and share, not to sell or change.";
  return "Read by LibriVox volunteers. Public domain.";
}
var STORE_NOTE = "This opens the GraphicAudio store in your web browser. Their books are sold there, not in this app.";
function shelfNames(b) { return (b.g || []).map(function (g) { var s = shelf(g); return s ? s.name : ""; }).filter(Boolean); }
function bookLine(b, save) {
  var st = save && save.books[b.id];
  var where = st && st.finished ? " Finished." : (st && (st.chapter || st.pos) ? " Started." : "");
  return b.t + ", by " + b.a + ". " + lengthText(b) + "." + where;
}
function bookAbout(b) {
  var out = [b.t + ", by " + b.a + "."];
  out.push("Length: " + lengthText(b) + ".");
  out.push("For: " + ageName(b.age) + (b.age === "adults" ? "" : " and up") + ".");
  var sh = shelfNames(b); if (sh.length) out.push("Shelves: " + sh.join(", ") + ".");
  if (b.src === "drama") out.push("An audio drama in " + b.parts + " episodes, with a full cast, music and sound effects.");
  else if (b.y) out.push("Recorded for LibriVox in " + b.y + ".");
  if (b.d) out.push(b.d);
  return out;
}

// ---- The Internet Archive --------------------------------------------------------------------------
function searchUrl(q, page) {
  var query = "collection:librivoxaudio AND (" + words(q).map(function (w) { return "(title:" + w + "* OR creator:" + w + "*)"; }).join(" AND ") + ")";
  var params = ["q=" + encodeURIComponent(query), "rows=50", "page=" + (page || 1), "output=json", "sort%5B%5D=downloads+desc"];
  ["identifier", "title", "creator", "runtime", "description", "downloads", "date", "subject", "language"].forEach(function (f) { params.push("fl%5B%5D=" + f); });
  return ARCHIVE + "/advancedsearch.php?" + params.join("&");
}
function first(v) { return Array.isArray(v) ? (v[0] || "") : (v || ""); }
function cleanDescription(d) {
  var t = String(first(d)).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
  t = /^LibriVox recording of .{0,200}? Read (in English )?by [^.]*\.\s*/i.test(t) ? t.replace(/^LibriVox recording of .{0,200}? Read (in English )?by [^.]*\.\s*/i, "") : t.replace(/^LibriVox recording of [^.]*\.\s*/i, "");
  t = t.replace(/For further information.*$/i, "").trim();
  return t.length > 420 ? t.slice(0, 420).replace(/\s+\S*$/, "") + "..." : t;
}
function parseSearch(json) {
  var docs = (json && json.response && json.response.docs) || [];
  return { total: (json && json.response && json.response.numFound) || 0, books: docs.filter(function (d) { return d.identifier && d.title; }).map(function (d) {
    var known = BY_ID[d.identifier]; if (known) return known;
    var subj = [].concat(d.subject || []).join(";").toLowerCase();
    return { id: d.identifier, t: String(first(d.title)), a: String(first(d.creator)) || "Unknown", r: String(first(d.runtime)), d: cleanDescription(d.description),
      y: String(first(d.date)).slice(0, 4), n: d.downloads || 0, g: [], age: /children|juvenile|fairy tale|nursery/.test(subj) ? "kids" : "adults", online: true };
  }) };
}
function metadataUrl(id) { return ARCHIVE + "/metadata/" + encodeURIComponent(id); }
function fileUrl(id, name) { return ARCHIVE + "/download/" + encodeURIComponent(id) + "/" + name.split("/").map(encodeURIComponent).join("/"); }
// The chapters of a book: its 64 kb MP3 files (small, quick to stream), in order.
function parseChapters(meta) {
  var files = (meta && meta.files) || [], id = meta && meta.metadata && meta.metadata.identifier;
  var mp3 = files.filter(function (f) { return /_64kb\.mp3$/i.test(f.name); });
  if (!mp3.length) mp3 = files.filter(function (f) { return /\.mp3$/i.test(f.name) && !/_128kb|_vbr/i.test(f.name); });
  if (!mp3.length) mp3 = files.filter(function (f) { return /\.mp3$/i.test(f.name); });
  mp3.sort(function (a, b) {
    var ta = parseInt(a.track, 10), tb = parseInt(b.track, 10);
    if (!isNaN(ta) && !isNaN(tb) && ta !== tb) return ta - tb;
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
  return mp3.map(function (f, i) {
    var title = String(f.title || "").trim() || ("Chapter " + (i + 1));
    return { n: i + 1, title: title.replace(/\s+/g, " "), file: f.name, url: fileUrl(id, f.name), secs: secondsOf(f.length) };
  });
}
function bookFromMeta(meta) {
  var m = (meta && meta.metadata) || {};
  var known = BY_ID[m.identifier]; if (known) return known;
  var subj = [].concat(m.subject || []).join(";").toLowerCase();
  return { id: m.identifier, t: String(first(m.title)), a: String(first(m.creator)) || "Unknown", r: String(first(m.runtime)), d: cleanDescription(m.description),
    y: String(first(m.date)).slice(0, 4), n: 0, g: [], age: /children|juvenile|fairy tale|nursery/.test(subj) ? "kids" : "adults", online: true };
}

// ---- Saved data: bookshelf, places, bookmarks, history --------------------------------------------
function newSave() { return { shelf: [], books: {}, bookmarks: {}, history: [], downloads: [], last: null }; }
function fixSave(s) {
  var n = newSave(); s = s && typeof s === "object" ? s : {};
  for (var k in n) {
    if (n[k] === null) { if (!(k in s) || (s[k] !== null && typeof s[k] !== "string")) s[k] = null; continue; }
    if (!(k in s) || typeof s[k] !== typeof n[k] || Array.isArray(n[k]) !== Array.isArray(s[k])) s[k] = n[k];
  }
  return s;
}
function bookState(save, b) {
  var st = save.books[b.id];
  if (!st) st = save.books[b.id] = { chapter: 0, pos: 0, finished: false, when: 0 };
  // Books found online are kept, so they still show on the bookshelf next time.
  if (!BY_ID[b.id]) st.book = { id: b.id, t: b.t, a: b.a, r: b.r, d: b.d, y: b.y, n: b.n || 0, g: [], age: b.age, online: true };
  return st;
}
function savedBook(save, id) { return BY_ID[id] || (save.books[id] && save.books[id].book) || null; }
function onShelf(save, id) { return save.shelf.indexOf(id) >= 0; }
function toggleShelf(save, b) {
  var i = save.shelf.indexOf(b.id);
  if (i >= 0) { save.shelf.splice(i, 1); return false; }
  bookState(save, b); save.shelf.unshift(b.id); return true;
}
function rememberPlace(save, b, chapter, pos, chapters) {
  var st = bookState(save, b);
  st.chapter = chapter; st.pos = Math.max(0, Math.floor(pos)); st.when = Date.now();
  if (chapters) st.count = chapters;
  save.last = b.id;
  var i = save.history.indexOf(b.id); if (i >= 0) save.history.splice(i, 1);
  save.history.unshift(b.id); if (save.history.length > 50) save.history.length = 50;
}
function markFinished(save, b) { var st = bookState(save, b); st.finished = true; st.chapter = 0; st.pos = 0; }
function addBookmark(save, b, name, chapter, pos, chapterTitle) {
  bookState(save, b);
  var list = save.bookmarks[b.id] || (save.bookmarks[b.id] = []);
  var mark = { name: String(name || "").trim() || ("Bookmark " + (list.length + 1)), chapter: chapter, pos: Math.floor(pos), title: chapterTitle || "", when: Date.now() };
  list.push(mark);
  list.sort(function (x, y) { return x.chapter - y.chapter || x.pos - y.pos; });
  return mark;
}
function deleteBookmark(save, id, index) { var list = save.bookmarks[id] || []; list.splice(index, 1); if (!list.length) delete save.bookmarks[id]; }
function bookmarkLine(m) { return m.name + ": chapter " + (m.chapter + 1) + (m.title ? ", " + m.title : "") + ", at " + spokenTime(m.pos) + "."; }
function allBookmarks(save) {
  var out = [];
  Object.keys(save.bookmarks).forEach(function (id) { var b = savedBook(save, id); if (b) save.bookmarks[id].forEach(function (m, i) { out.push({ book: b, mark: m, index: i }); }); });
  return out.sort(function (x, y) { return y.mark.when - x.mark.when; });
}
function placeSpeech(b, chapters, chapter, pos, dur) {
  var c = chapters[chapter];
  return b.t + ". Chapter " + (chapter + 1) + " of " + chapters.length + (c ? ", " + c.title : "") + ". " +
    spokenTime(pos) + (dur ? " of " + spokenTime(dur) : "") + ".";
}
function nextRate(r, up) {
  var i = RATES.indexOf(r); if (i < 0) i = RATES.indexOf(1);
  return RATES[Math.max(0, Math.min(RATES.length - 1, i + (up ? 1 : -1)))];
}
function rateText(r) { return r === 1 ? "normal speed" : (r + " times speed"); }

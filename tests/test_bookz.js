// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona: tests for the shared rules. Run: gjs -m tests/test_bookz.js  (or gjs tests/test_bookz.js)
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
const { GLib } = imports.gi;
const HERE = GLib.path_get_dirname(imports.system.programPath || imports.system.programInvocationName);
const read = p => new TextDecoder().decode(GLib.file_get_contents(GLib.build_filenamev([HERE, p]))[1]);
const NS = (0, eval)(["../www/sounds.js", "../www/books_data.js", "../www/bookz.js"].map(read).join("\n;\n") + "\n;({BOOKS, SHELVES, AGES, findBook, shelvesFor, booksIn, okFor, searchBooks, secondsOf, clock, spokenTime, lengthText, bookLine, bookAbout, searchUrl, parseSearch, parseChapters, bookFromMeta, newSave, fixSave, toggleShelf, onShelf, rememberPlace, addBookmark, deleteBookmark, allBookmarks, bookmarkLine, placeSpeech, nextRate, rateText, savedBook, markFinished, HELP_TEXT, SK})");
let n = 0, bad = 0;
function ok(c, msg) { n++; if (!c) { bad++; print("FAILED: " + msg); } }
ok(NS.BOOKS.length > 2000, "many books: " + NS.BOOKS.length);
ok(NS.SHELVES.length === 32, "32 shelves");
const fc = NS.SHELVES.find(s => s.id === "full-cast");
ok(fc && fc.name === "Full-Cast Audio Dramas" && /different reader plays each character/.test(fc.about), "full-cast shelf");
ok(NS.booksIn("full-cast").length >= 150, "full-cast books: " + NS.booksIn("full-cast").length);
ok(NS.booksIn("full-cast").filter(b => /dramatic reading/i.test(b.t)).length >= 100, "mostly dramatic readings");
ok(NS.shelvesFor("adults").some(s => s.id === "full-cast"), "adults see the full-cast shelf");
const ids = new Set(); for (const b of NS.BOOKS) { ok(!ids.has(b.id), "unique " + b.id); ids.add(b.id); ok(b.t && b.a && b.g.length && ["kids", "teens", "adults"].includes(b.age), "book fields " + b.id); }
for (const s of NS.SHELVES) ok(NS.booksIn(s.id).length >= 30, "shelf has books: " + s.name);
for (const s of NS.SHELVES.filter(s => s.age === "kids")) ok(NS.booksIn(s.id, "kids").length >= 30, "kids shelf for kids: " + s.name);
ok(NS.booksIn("horror", "kids").every(b => b.age === "kids"), "kids only see kids books");
ok(NS.shelvesFor("kids")[0].age === "kids" && NS.shelvesFor("adults").length >= 25, "shelves for ages");
ok(NS.searchBooks("sherlock holmes").length >= 3, "find Sherlock Holmes");
ok(NS.searchBooks("alice carroll")[0].t.includes("Alice"), "find Alice by title and author");
ok(NS.searchBooks("").length === 0, "empty search");
ok(NS.secondsOf("8:54:26") === 32066 && NS.secondsOf("16:50") === 1010, "seconds");
ok(NS.clock(3725) === "1:02:05" && NS.clock(65) === "1:05", "clock " + NS.clock(3725));
ok(NS.spokenTime(3725) === "1 hour 2 minutes" && NS.spokenTime(61) === "1 minute 1 second" && NS.spokenTime(0) === "0 seconds", "spoken " + NS.spokenTime(3725));
const meta = JSON.parse(read("fixture_meta.json"));
const ch = NS.parseChapters(meta);
ok(ch.length === 29, "29 chapters: " + ch.length);
ok(ch[0].title === "00 - PREFACE" && ch[1].title.includes("CHRISTMAS SHOPPING"), "chapter titles " + ch[0].title);
ok(ch[1].url === "https://archive.org/download/benpepper_1610_librivox/benpepper_01_sidney_64kb.mp3", ch[1].url);
ok(ch[1].secs === 1010, "chapter length");
const bp = NS.bookFromMeta(meta); ok(bp.id === "benpepper_1610_librivox" && bp.t === "Ben Pepper", "book from metadata");
const res = NS.parseSearch({ response: { numFound: 2, docs: [{ identifier: "x_librivox", title: "Some Book", creator: ["A", "B"], runtime: "1:00:00", description: "<b>LibriVox recording of Some Book.</b> A tale &amp; more." , subject: ["children's fiction"] }, { identifier: "" }] } });
ok(res.books.length === 1 && res.books[0].a === "A" && res.books[0].d === "A tale & more." && res.books[0].age === "kids", JSON.stringify(res.books[0]));
ok(NS.searchUrl("tom sawyer").includes("title%3Atom*") || NS.searchUrl("tom sawyer").includes("title%3Atom"), NS.searchUrl("tom sawyer"));
// saved data
const s = NS.fixSave({ shelf: "bad", extra: 1 });
ok(Array.isArray(s.shelf) && s.books && s.history, "fixSave");
const alice = NS.searchBooks("alice wonderland")[0];
ok(NS.toggleShelf(s, alice) && NS.onShelf(s, alice.id), "added to shelf");
ok(!NS.toggleShelf(s, alice) && !NS.onShelf(s, alice.id), "removed from shelf");
NS.rememberPlace(s, alice, 3, 125.7, 12);
ok(NS.fixSave(JSON.parse(JSON.stringify(s))).last === alice.id, "last book survives saving");
ok(s.books[alice.id].chapter === 3 && s.books[alice.id].pos === 125 && s.last === alice.id && s.history[0] === alice.id, "place");
ok(NS.bookLine(alice, s).endsWith("Started."), NS.bookLine(alice, s));
NS.rememberPlace(s, res.books[0], 0, 5, 3);
ok(NS.savedBook(s, "x_librivox").t === "Some Book", "online book kept");
const m = NS.addBookmark(s, alice, "", 2, 61, "Chapter Three");
ok(m.name === "Bookmark 1" && NS.bookmarkLine(m) === "Bookmark 1: chapter 3, Chapter Three, at 1 minute 1 second.", NS.bookmarkLine(m));
NS.addBookmark(s, alice, "Tea party", 1, 10);
ok(s.bookmarks[alice.id][0].name === "Tea party", "bookmarks in order");
ok(NS.allBookmarks(s).length === 2, "all bookmarks");
NS.deleteBookmark(s, alice.id, 0); NS.deleteBookmark(s, alice.id, 0);
ok(!s.bookmarks[alice.id], "bookmarks deleted");
NS.markFinished(s, alice); ok(NS.bookLine(alice, s).endsWith("Finished."), "finished");
ok(NS.placeSpeech(alice, ch, 1, 61, 1010).includes("Chapter 2 of 29, 01 - THE CHRISTMAS SHOPPING EXPEDITION. 1 minute 1 second of 16 minutes 50 seconds."), NS.placeSpeech(alice, ch, 1, 61, 1010));
ok(NS.nextRate(1, true) === 1.25 && NS.nextRate(3, true) === 3 && NS.nextRate(0.5, false) === 0.5, "rates");
ok(NS.rateText(1) === "normal speed" && NS.rateText(1.5) === "1.5 times speed", "rate text");
ok(NS.HELP_TEXT.includes("LibriVox"), "help");
const wav = NS.SK.wavBytes(NS.SK.makeSound("click")); const dv = new DataView(wav.buffer);
ok(dv.getUint32(24, true) === 48000 && dv.getUint16(22, true) === 2 && dv.getUint16(34, true) === 24, "sounds are 24-bit 48 kHz stereo");
print((bad ? "FAILED " + bad + " of " : "ALL PASSED: ") + n + " checks");
if (bad) imports.system.exit(1);

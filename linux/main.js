// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona for Linux: GTK 3, run with GJS. Copyright (C) 2026 Carol and Josh (jhdrummer3).
// Free audiobooks read by people (LibriVox, public domain), for kids, teens and adults,
// for blind and sighted readers. The shelves and rules are shared with the phone, Windows
// and web app (in ../www).
imports.gi.versions.Gtk = "3.0";
imports.gi.versions.Gdk = "3.0";
imports.gi.versions.Atk = "1.0";
imports.gi.versions.Soup = "3.0";
const { Gtk, Gdk, GLib, Gio, Atk, Soup } = imports.gi;
const System = imports.system;
let Gst = null;
try { imports.gi.versions.Gst = "1.0"; Gst = imports.gi.Gst; Gst.init(null); } catch (e) { Gst = null; }

const APP_ID = "org.sona.Bookz";
const NAME = "Book Adventures With Sona";
const HERE = GLib.path_get_dirname(System.programPath || System.programInvocationName);
const WWW = GLib.getenv("SONA_BOOKZ_WWW") || GLib.build_filenamev([HERE, "..", "www"]);
const SILENT = !!GLib.getenv("SONA_BOOKZ_SILENT");      // tests: no speech, no sound effects
const FAKESINK = !!GLib.getenv("SONA_BOOKZ_FAKESINK");  // tests: books play into nothing
function readText(path) { const [, bytes] = GLib.file_get_contents(path); return new TextDecoder().decode(bytes); }
const NS = (0, eval)(["sounds.js", "books_data.js", "bookz.js"].map(f => readText(GLib.build_filenamev([WWW, f]))).join("\n;\n") +
  "\n;({ VERSION, SK, sourceLine, STORE_NOTE, BOOKS, SHELVES, AGES, SKIP_SECONDS, SLEEP_CHOICES, PAGE_SIZE, HELP_TEXT, findBook, shelf, ageName, shelvesFor, booksIn, okFor, searchBooks, secondsOf, clock, spokenTime, lengthText, bookLine, bookAbout, searchUrl, parseSearch, metadataUrl, parseChapters, newSave, fixSave, bookState, savedBook, onShelf, toggleShelf, rememberPlace, markFinished, addBookmark, deleteBookmark, bookmarkLine, allBookmarks, placeSpeech, nextRate, rateText })");

// ---- Settings, people and folders ------------------------------------------------------------------
const CONFIG_DIR = GLib.build_filenamev([GLib.get_user_config_dir(), "sona-bookz"]);
const PROFILES = GLib.build_filenamev([CONFIG_DIR, "profiles.json"]);
const BOOK_DIR = GLib.build_filenamev([GLib.get_user_data_dir(), "sona-bookz", "books"]);
const META_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), "sona-bookz", "chapters"]);
const DEFAULTS = { speech: true, speakMenus: null, rate: 165, sounds: true, effectsVolume: 70, large: false, contrast: false, playRate: 1, autoNext: true };
function loadStore() { try { const st = JSON.parse(readText(PROFILES)); st.users = st.users || {}; return st; } catch (e) { return { last: null, users: {} }; } }
function saveStore(st) { try { GLib.mkdir_with_parents(CONFIG_DIR, 0o700); GLib.file_set_contents(PROFILES, JSON.stringify(st, null, 1)); GLib.chmod(PROFILES, 0o600); } catch (e) { /* not saved */ } }
function hashPin(pin, salt) { return GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, salt + ":" + pin, -1); }
function screenReaderRunning() { try { const [, out] = GLib.spawn_command_line_sync("pgrep -f -i -c /linda-|orca"); return parseInt(new TextDecoder().decode(out), 10) > 0; } catch (e) { return false; } }
function fillSettings(s) {
  s = s || {};
  for (const k in DEFAULTS) if (!(k in s)) s[k] = DEFAULTS[k];
  for (const k of Object.keys(s)) if (!(k in DEFAULTS)) delete s[k];
  if (s.speakMenus === null) s.speakMenus = !screenReaderRunning();
  return s;
}
const safeName = s => String(s).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
function localFile(bookId, file) { return GLib.build_filenamev([BOOK_DIR, safeName(bookId), safeName(file)]); }

// ---- The internet (Soup) ----------------------------------------------------------------------------------
const session = new Soup.Session({ user_agent: "SonaBookz/" + NS.VERSION, timeout: 60 });
// The Internet Archive is sometimes busy (errors 429, 500 to 504): try again, up to 3 more times.
function fetchBytes(url, done, tries) {
  tries = tries === undefined ? 3 : tries;
  let msg;
  try { msg = Soup.Message.new("GET", url); } catch (e) { done(null, "bad address"); return; }
  const again = err => { if (tries > 0) GLib.timeout_add(GLib.PRIORITY_DEFAULT, (4 - tries) * 2000, () => { fetchBytes(url, done, tries - 1); return false; }); else done(null, err); };
  session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (s, res) => {
    try {
      const bytes = s.send_and_read_finish(res), st = msg.get_status();
      if (st === 200) { done(bytes, null); return; }
      if (st === 429 || (st >= 500 && st <= 504)) again("error " + st); else done(null, "error " + st);
    } catch (e) { again(e.message); }
  });
}
function fetchJson(url, done) { fetchBytes(url, (b, err) => { if (!b) { done(null, err); return; } try { done(JSON.parse(new TextDecoder().decode(b.get_data())), null); } catch (e) { done(null, "bad answer"); } }); }

// ---- Speech and sound effects (from the recipe app family) -----------------------------------------------
class Speaker {
  constructor() { this.pipe = null; this.proc = null; if (SILENT) return; try { this.proc = Gio.Subprocess.new(["python3", GLib.build_filenamev([HERE, "speak_helper.py"])], Gio.SubprocessFlags.STDIN_PIPE); this.pipe = this.proc.get_stdin_pipe(); } catch (e) { this.proc = null; } }
  send(line) { if (!this.pipe) return; try { this.pipe.write_all(new TextEncoder().encode(line + "\n"), null); } catch (e) { this.pipe = null; } }
  say(text, urgent, rate) { this.send("SAY " + Math.round(rate || 165) + " " + (urgent ? 1 : 0) + " 0 " + String(text).replace(/\s+/g, " ")); }
  stop() { this.send("STOP"); }
  close() { this.stop(); if (this.proc) this.proc.force_exit(); }
}
class Effects {
  constructor(settings) {
    this.settings = settings; this.playing = new Set();
    this.dir = GLib.build_filenamev([GLib.get_user_cache_dir(), "sona-bookz", "sounds-" + NS.VERSION]);
    this.ok = Gst !== null && Gst.ElementFactory.find("playbin") !== null && !SILENT;
    this.maker = null;
    if (this.ok) { try { this.maker = Gio.Subprocess.new(["gjs", GLib.build_filenamev([HERE, "makesounds.js"]), this.dir, WWW], Gio.SubprocessFlags.NONE); } catch (e) { this.maker = null; } }
  }
  play(name, vol) {
    const path = GLib.build_filenamev([this.dir, name + ".wav"]);
    if (!this.ok || !this.settings.sounds || this.playing.size > 8 || !GLib.file_test(path, GLib.FileTest.EXISTS)) return;
    const pb = Gst.ElementFactory.make("playbin", null); if (!pb) return;
    pb.set_property("uri", GLib.filename_to_uri(path, null));
    pb.set_property("volume", Math.max(0, Math.min(1.5, (vol === undefined ? 1 : vol) * this.settings.effectsVolume / 100)));
    const bus = pb.get_bus(); bus.add_signal_watch();
    bus.connect("message", (_b, m) => { if (m.type === Gst.MessageType.EOS || m.type === Gst.MessageType.ERROR) { pb.set_state(Gst.State.NULL); bus.remove_signal_watch(); this.playing.delete(pb); } });
    this.playing.add(pb); pb.set_state(Gst.State.PLAYING);
  }
  stopAll() { for (const pb of this.playing) pb.set_state(Gst.State.NULL); this.playing.clear(); if (this.maker) this.maker.force_exit(); }
}

// ---- The book player (GStreamer: streams from the Internet Archive, or plays a download) ---------------
class BookPlayer {
  constructor(onEnd, onError) {
    this.pb = null; this.rate = 1; this.playing = false; this.onEnd = onEnd; this.onError = onError; this.pendingSeek = -1;
    this.seeking = null;     // where a jump is going, until the stream gets there (slow on the internet)
    if (!Gst || !Gst.ElementFactory.find("playbin")) return;
    this.pb = Gst.ElementFactory.make("playbin", "book");
    const st = Gst.ElementFactory.make("scaletempo", null);      // faster or slower without chipmunk voices
    if (st) this.pb.set_property("audio-filter", st);
    if (FAKESINK) this.pb.set_property("audio-sink", Gst.ElementFactory.make("fakesink", null));
    const bus = this.pb.get_bus(); bus.add_signal_watch();
    bus.connect("message", (_b, m) => {
      if (m.type === Gst.MessageType.EOS) { this.playing = false; this.onEnd(); }
      else if (m.type === Gst.MessageType.ERROR) { this.playing = false; this.seeking = null; this.pendingSeek = -1; this.pb.set_state(Gst.State.NULL); this.onError(m.parse_error()[0].message); }
      else if (m.type === Gst.MessageType.ASYNC_DONE) {
        if (this.pendingSeek >= 0) { const p = this.pendingSeek; this.pendingSeek = -1; this.seek(p); }
        else this.seeking = null;
      }
    });
  }
  get ok() { return !!this.pb; }
  load(uri, pos, play) {
    if (!this.pb) return;
    this.pb.set_state(Gst.State.NULL); this.pb.set_property("uri", uri);
    this.pendingSeek = pos > 0 || this.rate !== 1 ? pos : -1;
    this.seeking = pos > 0 ? pos : null;
    this.playing = !!play;
    this.pb.set_state(play ? Gst.State.PLAYING : Gst.State.PAUSED);
  }
  play() { if (this.pb) { this.pb.set_state(Gst.State.PLAYING); this.playing = true; } }
  pause() { if (this.pb) { this.pb.set_state(Gst.State.PAUSED); this.playing = false; } }
  stop() { if (this.pb) { this.pb.set_state(Gst.State.NULL); this.playing = false; this.seeking = null; this.pendingSeek = -1; } }
  position() {
    if (!this.pb) return 0;
    if (this.seeking !== null) return this.seeking;
    const [ok, p] = this.pb.query_position(Gst.Format.TIME); return ok && p > 0 ? p / Gst.SECOND : 0;
  }
  duration() { if (!this.pb) return 0; const [ok, d] = this.pb.query_duration(Gst.Format.TIME); return ok && d > 0 ? d / Gst.SECOND : 0; }
  seek(secs) {
    if (!this.pb) return;
    this.seeking = Math.max(0, secs);
    if (!this.pb.seek(this.rate, Gst.Format.TIME, Gst.SeekFlags.FLUSH | Gst.SeekFlags.ACCURATE, Gst.SeekType.SET, Math.max(0, secs) * Gst.SECOND, Gst.SeekType.NONE, -1)) this.seeking = null;
  }
  setRate(r) { this.rate = r; this.seek(this.position()); }
  quit() { if (this.pb) { this.pb.set_state(Gst.State.NULL); this.pb.get_bus().remove_signal_watch(); } }
}

// ---- The window ----------------------------------------------------------------------------------------------
class Win {
  constructor(app) {
    this.store = loadStore(); this.user = null; this.signedIn = false;
    this.settings = fillSettings({}); this.guestSave = NS.newSave();
    this.speaker = new Speaker(); this.fx = new Effects(this.settings);
    this.player = new BookPlayer(() => this.onEnded(), err => this.onPlayError(err));
    this.cur = null; this.chapterCache = {}; this.sleepId = 0; this.sleepAt = 0; this.sleepEnd = false; this.downloading = {};
    this.win = new Gtk.ApplicationWindow({ application: app, title: NAME, default_width: 960, default_height: 780 });
    this.css = new Gtk.CssProvider();
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), this.css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);
    const outer = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL });
    this.stack = new Gtk.Stack({ vexpand: true });
    this.now = new Gtk.Label({ label: "", wrap: true, xalign: 0, margin: 6, selectable: true, can_focus: true });
    this.now.get_style_context().add_class("now"); this.name(this.now, "Now playing");
    this.status = new Gtk.Label({ label: "", wrap: true, xalign: 0, margin: 8, selectable: true });
    this.status.get_style_context().add_class("status");
    try { this.status.get_accessible().set_role(Atk.Role.NOTIFICATION); } catch (e) { /* older ATK */ }
    outer.pack_start(this.stack, true, true, 0); outer.pack_start(this.now, false, false, 0); outer.pack_start(this.status, false, false, 0);
    this.win.add(outer);
    this.win.connect("key-press-event", (_w, ev) => this.onKey(ev));
    this.win.connect("set-focus", (_w, widget) => this.onFocus(widget));
    this.win.connect("delete-event", () => { this.quit(); return false; });
    this.applyStyle();
    this.signInPage(true);
    this.win.show_all(); this.now.hide();
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => { this.tick(); return true; });
    this.fx.play("hello");
  }
  // ---- small helpers
  say(text, urgent) { if (!text) return; this.status.set_text(text); const a = this.status.get_accessible(); if (a) Atk.Object.prototype.set_description.call(a, text); if (this.settings.speech) this.speaker.say(text, urgent, this.settings.rate); }
  name(widget, name, desc) {
    const acc = widget.get_accessible();
    if (acc) { if (name) Atk.Object.prototype.set_name.call(acc, name); if (desc) Atk.Object.prototype.set_description.call(acc, desc); }
    if (desc) widget.set_tooltip_text(desc);
    return widget;
  }
  button(label, fn, desc, spoken) {
    const b = Gtk.Button.new_with_mnemonic(label);
    b.connect("clicked", () => { this.fx.play("click", 0.5); fn(); });
    this.name(b, spoken || label.replace(/_/g, ""), desc);
    return b;
  }
  plain(text) { return String(text).replace(/_/g, "__"); }      // no accidental shortcut letters in book titles
  label(text, cls, focusable) {
    const l = new Gtk.Label({ label: text, wrap: true, xalign: 0, selectable: !!focusable, can_focus: !!focusable });
    if (cls) for (const c of cls.split(" ")) l.get_style_context().add_class(c);
    if (focusable) this.name(l, text);
    return l;
  }
  row(widgets) {
    const fb = new Gtk.FlowBox({ selection_mode: Gtk.SelectionMode.NONE, max_children_per_line: 4, min_children_per_line: 2, homogeneous: true, column_spacing: 6, row_spacing: 6 });
    for (const w of widgets) if (w) fb.add(w);
    return fb;
  }
  page(id, title, widgets, focus) {
    const old = this.stack.get_child_by_name(id); if (old) this.stack.remove(old);
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8, margin: 18 });
    box.pack_start(this.label(title, "title"), false, false, 0);
    for (const w of widgets) if (w) box.pack_start(w, false, false, 0);
    const scroll = new Gtk.ScrolledWindow({ hscrollbar_policy: Gtk.PolicyType.NEVER }); scroll.add(box);
    box.set_focus_vadjustment(scroll.get_vadjustment());
    this.stack.add_named(scroll, id); scroll.show_all(); this.stack.set_visible_child_name(id);
    this.pageId = id; this.win.set_title(title + " - " + NAME);
    if (focus) { this.quiet = true; focus.grab_focus(); this.quiet = false; }
    this.updateNow();
  }
  entry(labelText, secret, value) {
    const box = new Gtk.Box({ spacing: 8 }), e = new Gtk.Entry({ visibility: !secret, hexpand: true }), l = Gtk.Label.new_with_mnemonic(labelText);
    if (value) e.set_text(value);
    l.set_mnemonic_widget(e); this.name(e, labelText.replace(/_/g, "").replace(/:$/, ""));
    box.pack_start(l, false, false, 0); box.pack_start(e, true, true, 0); return [box, e];
  }
  onFocus(widget) {
    if (!widget || this.quiet || !this.settings.speech || !this.settings.speakMenus) return;
    const acc = widget.get_accessible(); let text = acc ? Atk.Object.prototype.get_name.call(acc) || "" : "";
    const desc = acc ? Atk.Object.prototype.get_description.call(acc) : ""; if (desc && desc !== text) text += ". " + desc;
    if (text) { this.fx.play("click", 0.3); this.speaker.say(text, true, this.settings.rate); }
  }
  applyStyle() {
    const size = this.settings.large ? 24 : 17;
    const colors = this.settings.contrast
      ? "window, scrolledwindow, viewport, box, label { background: #000; color: #fff; } button { background: #000; color: #ff0; border: 3px solid #ff0; } button:focus { background: #ff0; color: #000; } button label { background: transparent; color: inherit; } .card { border: 3px solid #fff; } .now { border-top: 2px solid #ff0; }"
      : "window, viewport { background: #f3f6ff; color: #14213d; } button { background: #ffffff; border: 2px solid #2e5aac; border-radius: 14px; } button:focus { background: #dde7ff; outline: 4px solid #f5a524; } .status { background: #e1e9fb; } .now { background: #14213d; color: #ffffff; } .card { background: #ffffff; border: 2px solid #2e5aac; border-radius: 18px; }";
    this.css.load_from_data(`* { font-size: ${size}px; } .title { font-size: ${size + 10}px; font-weight: bold; } button { padding: 10px; } .big { font-size: ${size + 4}px; font-weight: bold; } .head { font-size: ${size + 4}px; font-weight: bold; margin-top: 8px; } .card { padding: 16px; } ${colors}`);
  }
  persist() { if (this.user) saveStore(this.store); }
  profile() { return this.user ? this.store.users[this.user] : null; }
  save() { const p = this.profile(); if (!p) { this.guestSave = NS.fixSave(this.guestSave); return this.guestSave; } p.save = NS.fixSave(p.save); return p.save; }

  // ---- profiles
  signInPage(first) {
    this.stopBook(true); this.signedIn = false;
    const names = Object.keys(this.store.users).sort((a, b) => (b === this.store.last) - (a === this.store.last) || a.localeCompare(b));
    const people = names.map(n => this.button(this.plain(n), () => this.signIn(n), (this.store.users[n].salt ? "Has a password. " : "") + NS.fixSave(this.store.users[n].save).shelf.length + " books on the bookshelf", "Sign in as " + n));
    const fresh = this.button("_New person", () => this.newProfilePage(), "Make a profile to save your bookshelf, places and bookmarks");
    this.page("signin", "Who is reading today?", [this.label(names.length ? "Choose your name. Your bookshelf, your place in every book, and your bookmarks are saved for you." : "Make a profile to save your bookshelf, your place in every book and your bookmarks, or continue as a guest."),
      ...people, fresh, this.button("Continue as a _guest", () => this.useProfile(null), "Nothing is saved"), this.button("_Help", () => this.helpPage(() => this.signInPage())), this.button("_Quit", () => this.quit())], people[0] || fresh);
    this.say((first ? "Welcome to " + NAME + ", free audiobooks for everyone! " : "") + "Who is reading today? Choose your name, make a new profile, or continue as a guest. Press F1 for help.");
  }
  signIn(name) {
    const u = this.store.users[name]; if (!u.salt) { this.useProfile(name); return; }
    const [box, e] = this.entry("_Password:", true);
    const ok = this.button("_Sign in", () => { if (hashPin(e.get_text(), u.salt) === u.hash) this.useProfile(name); else { this.fx.play("wrong"); this.say("That password is not right. Try again.", true); e.set_text(""); e.grab_focus(); } });
    e.connect("activate", () => ok.clicked());
    this.page("password", "Password for " + name, [box, ok, this.button("_Back", () => this.signInPage())], e);
    this.say("Type the password for " + name + ", then press Enter.", true);
  }
  newProfilePage() {
    const [nb, name] = this.entry("_Name:"), [pb, pin] = this.entry("_Password (you can leave it empty):", true), [pb2, pin2] = this.entry("_Type the password again:", true);
    const make = this.button("_Make my profile", () => {
      const n = name.get_text().trim(); let err = "";
      if (!n) err = "Type your name first."; else if (n.length > 30) err = "Use a shorter name, 30 letters or fewer.";
      else if (Object.keys(this.store.users).some(k => k.toLowerCase() === n.toLowerCase())) err = "There is already a profile called " + n + ".";
      else if (pin.get_text() !== pin2.get_text()) err = "The two passwords are not the same.";
      if (err) { this.fx.play("wrong"); this.say(err, true); return; }
      const salt = pin.get_text() ? GLib.uuid_string_random() : "";
      this.store.users[n] = { salt: salt, hash: salt ? hashPin(pin.get_text(), salt) : "", settings: fillSettings({}), save: NS.newSave() };
      this.useProfile(n, true);
    });
    name.connect("activate", () => make.clicked());
    this.page("newprofile", "New profile", [nb, pb, pb2, make, this.button("_Back", () => this.signInPage())], name);
    this.say("Let's make your profile. Type your name. A password is only needed if you want one. Then press Make my profile.", true);
  }
  useProfile(name, fresh) {
    this.user = name; this.signedIn = true;
    if (name) { const u = this.store.users[name]; u.settings = fillSettings(u.settings); u.save = NS.fixSave(u.save); this.settings = u.settings; this.store.last = name; saveStore(this.store); }
    else { this.settings = fillSettings({}); this.guestSave = NS.newSave(); }
    this.fx.settings = this.settings; this.player.rate = this.settings.playRate; this.applyStyle();
    this.homePage(name ? (fresh ? "Welcome, " + name + "!" : "Welcome back, " + name + "!") : "Hello, guest! Your places and bookshelf won't be saved.");
  }

  // ---- home
  homePage(greet) {
    const s = this.save(), last = s.last && NS.savedBook(s, s.last);
    const cont = last ? this.button("_Continue listening: " + this.plain(last.t), () => this.openPlayer(last), "Alt+P. Goes on from where you stopped", "Continue listening: " + last.t) : null;
    const ages = NS.AGES.map(([a, n]) => this.button("_" + n + " (" + NS.BOOKS.filter(b => NS.okFor(b, a)).length + " books)", () => this.shelvesPage(a), "Shelves for " + n.toLowerCase()));
    this.page("home", (this.user ? this.user + "'s " : "") + NAME, [this.label("Free audiobooks read by people, for kids, teens and adults."), cont,
      this.button("_My Books (" + s.shelf.length + ")", () => this.myBooksPage(), "Alt+M. Your bookshelf, recently played and downloaded books"),
      this.label("Browse by age", "head"), ...ages, this.button("_All shelves (" + NS.SHELVES.length + ")", () => this.shelvesPage("")),
      this.button("_Find a book", () => this.searchPage(), "Alt+F. Search by title or author, or all of LibriVox"),
      this.button("_Bookmarks (" + NS.allBookmarks(s).length + ")", () => this.bookmarksPage(null)), this.button("Se_ttings", () => this.settingsPage()),
      this.button("_Help", () => this.helpPage(() => this.homePage())), this.button(this.user ? "Sign _out" : "Sign _in", () => this.signInPage()), this.button("_Quit", () => this.quit())], cont || ages[0]);
    this.say((greet ? greet + " " : "") + (last ? "Continue listening to " + last.t + ", or " : "") + "choose My Books, browse for kids, teens or adults, or find a book.", true);
  }

  // ---- shelves and lists
  shelvesPage(age) {
    const shelves = NS.shelvesFor(age);
    const items = shelves.map(sh => { const list = NS.booksIn(sh.id, age); return this.button(this.plain(sh.name) + " (" + list.length + ")", () => this.listPage(list, sh.name + (age ? " for " + NS.ageName(age).toLowerCase() : ""), () => this.shelvesPage(age), 0, sh.about, sh.store), sh.about || "", sh.name + ", " + list.length + " books"); });
    this.back = () => this.homePage();
    this.page("shelves", age ? NS.ageName(age) : "All shelves", [this.label(age === "kids" ? "Books for children: stories, fairy tales, animals, poems and adventures." : age === "teens" ? "Books for teens, and the children's classics too." : age === "adults" ? "Every shelf, for grown-ups." : "Every shelf, for every age."),
      ...items, this.button("_Back", () => this.homePage())], items[0]);
    this.say((age ? NS.ageName(age) + ". " : "All shelves. ") + shelves.length + " shelves. The first is " + shelves[0].name + ".", true);
  }
  openStore(url) {
    this.say(NS.STORE_NOTE, true);
    try { Gtk.show_uri_on_window(this.win, url, Gdk.CURRENT_TIME); } catch (e) { this.say("The web browser could not open. The store is at " + url + ".", true); }
  }
  listPage(list, title, back, start, about, store) {
    start = start || 0; this.back = back;
    const s = this.save(), part = list.slice(start, start + NS.PAGE_SIZE);
    const items = part.map(b => { const line = NS.bookLine(b, s) + (NS.onShelf(s, b.id) ? " On My Books." : ""); return this.button(this.plain(line), () => this.bookPage(b, () => this.listPage(list, title, back, start)), "", line); });
    const more = start + NS.PAGE_SIZE < list.length ? this.button("_More books (" + (list.length - start - NS.PAGE_SIZE) + " more)", () => this.listPage(list, title, back, start + NS.PAGE_SIZE, about, store)) : null;
    const prev = start ? this.button("_Earlier books", () => this.listPage(list, title, back, Math.max(0, start - NS.PAGE_SIZE), about, store)) : null;
    const storeB = store ? this.button("Buy _GraphicAudio books (opens their store)", () => this.openStore(store), NS.STORE_NOTE) : null;
    this.page("list", title, [about ? this.label(about, "", true) : null, storeB, this.label(list.length ? "Books " + (start + 1) + " to " + (start + part.length) + " of " + list.length + ", most listened to first." : "No books here."), ...items, more, prev, this.button("_Back", back)], items[0]);
    this.say(title + ". " + (about && !start ? about + " " : "") + (list.length ? (start ? "Books " + (start + 1) + " to " + (start + part.length) + "." : list.length + " books. The first is " + list[0].t + ".") : "No books here."), true);
  }

  // ---- one book
  bookPage(b, back) {
    this.bookBack = back || (() => this.homePage()); this.back = this.bookBack; this.book = b;
    const s = this.save(), st = s.books[b.id], marks = s.bookmarks[b.id] || [];
    const started = st && (st.chapter || st.pos) && !st.finished;
    const playB = this.button(started ? "_Resume: chapter " + (st.chapter + 1) + ", at " + NS.clock(st.pos) : "_Play from the beginning", () => this.openPlayer(b));
    const dl = s.downloads.indexOf(b.id) >= 0;
    const card = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 6 }); card.get_style_context().add_class("card");
    for (const t of NS.bookAbout(b)) card.pack_start(this.label(t, "", true), false, false, 0);
    card.pack_start(this.label(NS.sourceLine(b), "", true), false, false, 0);
    this.page("book", b.t, [this.row([playB, started ? this.button("_Start over", () => { NS.rememberPlace(s, b, 0, 0); this.persist(); this.openPlayer(b, 0, 0); }) : null,
      this.button("C_hapters", () => this.chaptersPage(b)), this.button(NS.onShelf(s, b.id) ? "_Remove from My Books" : "_Add to My Books", () => this.toggleShelf(b)),
      this.button(this.downloading[b.id] ? "Downloading..." : dl ? "_Delete the download" : "_Download to listen without internet", () => dl ? this.deleteDownload(b) : this.download(b)),
      marks.length ? this.button("Boo_kmarks in this book (" + marks.length + ")", () => this.bookmarksPage(b)) : null, this.button("_Back", this.bookBack)]), card], playB);
    this.fx.play("page");
    this.say(b.t + ", by " + b.a + ". " + NS.lengthText(b) + "." + (started ? " You stopped in chapter " + (st.chapter + 1) + "." : "") + " " + (b.d || ""), true);
  }
  toggleShelf(b) { const on = NS.toggleShelf(this.save(), b); this.persist(); this.fx.play(on ? "sparkle" : "unsave"); this.bookPage(b, this.bookBack); this.say(on ? b.t + " is on My Books." : b.t + " was taken off My Books.", true); }
  getChapters(b, done) {
    if (this.chapterCache[b.id]) { done(this.chapterCache[b.id]); return; }
    const cacheFile = GLib.build_filenamev([META_DIR, safeName(b.id) + ".json"]);
    const fromDisk = () => {
      try { const ch = JSON.parse(readText(cacheFile)); if (ch.length) { this.chapterCache[b.id] = ch; done(ch); return; } } catch (e) { /* none */ }
      const st = this.save().books[b.id]; done(st && st.chapters && st.chapters.length ? st.chapters : []);
    };
    fetchJson(NS.metadataUrl(b.id), (meta, err) => {
      if (!meta) { this.netError = err; fromDisk(); return; }
      const ch = NS.parseChapters(meta);
      if (!ch.length) { fromDisk(); return; }
      this.chapterCache[b.id] = ch;
      try { GLib.mkdir_with_parents(META_DIR, 0o755); GLib.file_set_contents(cacheFile, JSON.stringify(ch)); } catch (e) { /* not kept */ }
      done(ch);
    });
  }
  chaptersPage(b) {
    this.say("Getting the chapters...", true);
    this.getChapters(b, ch => {
      if (!ch.length) { this.fx.play("wrong"); this.say("The chapters could not be found. Check the internet connection and try again.", true); return; }
      const st = this.save().books[b.id];
      const items = ch.map((c, i) => { const line = (i + 1) + ". " + c.title + (c.secs ? ", " + NS.spokenTime(c.secs) : "") + (st && st.chapter === i && (st.pos || i) ? ". You are here." : ""); return this.button(this.plain(line), () => this.openPlayer(b, i, 0), "", line); });
      this.back = () => this.bookPage(b, this.bookBack);
      this.page("chapters", "Chapters of " + b.t, [this.label(ch.length + " chapters."), ...items, this.button("_Back", () => this.bookPage(b, this.bookBack))], items[st && st.chapter < items.length ? st.chapter : 0]);
      this.say(ch.length + " chapters. Choose one to play it.", true);
    });
  }

  // ---- the player
  openPlayer(b, chapter, pos) {
    if (!this.player.ok) { this.say("Sound playback is not available on this computer.", true); return; }
    const s = this.save();
    if (this.cur && this.cur.book.id === b.id && chapter === undefined) { this.playerPage(); return; }
    this.say("Opening " + b.t + "...", true);
    this.getChapters(b, ch => {
      if (!ch.length) { this.fx.play("wrong"); this.say("This book could not be opened. Check the internet connection and try again.", true); return; }
      const st = NS.bookState(s, b);
      if (st.finished && chapter === undefined) { st.finished = false; st.chapter = 0; st.pos = 0; }
      const c = chapter !== undefined ? chapter : Math.min(st.chapter || 0, ch.length - 1);
      const p = chapter !== undefined ? (pos || 0) : (st.pos || 0);
      this.stopBook();
      this.cur = { book: b, chapters: ch, chapter: c };
      this.loadChapter(c, p, true);
      this.playerPage();
    });
  }
  uriFor(c) {
    const f = localFile(this.cur.book.id, c.file);
    return GLib.file_test(f, GLib.FileTest.EXISTS) ? GLib.filename_to_uri(f, null) : c.url;
  }
  loadChapter(i, pos, play) {
    this.cur.chapter = i;
    this.player.rate = this.settings.playRate;
    this.player.load(this.uriFor(this.cur.chapters[i]), pos || 0, play);
    NS.rememberPlace(this.save(), this.cur.book, i, pos || 0, this.cur.chapters.length); this.persist();
    this.lastSaved = GLib.get_monotonic_time();
  }
  stopBook(forget) { if (this.cur) this.savePlace(); this.player.stop(); if (forget) this.cur = null; this.setSleep(0, true); this.updateNow(); }
  savePlace() { if (!this.cur) return; NS.rememberPlace(this.save(), this.cur.book, this.cur.chapter, this.player.position(), this.cur.chapters.length); this.persist(); this.lastSaved = GLib.get_monotonic_time(); }
  togglePlay() {
    if (!this.cur) { this.say("Choose a book first.", true); return; }
    if (this.player.playing) { this.player.pause(); this.savePlace(); this.say("Paused at " + NS.spokenTime(this.player.position()) + ".", true); }
    else { this.speaker.stop(); this.player.play(); this.fx.play("click", 0.3); this.status.set_text("Playing."); }
    this.updatePlayer();
  }
  skip(secs) {
    if (!this.cur) return;
    const t = this.player.position() + secs;
    if (t < 0 && this.cur.chapter > 0) { this.goChapter(this.cur.chapter - 1); return; }
    const d = this.player.duration();
    this.player.seek(Math.max(0, d ? Math.min(t, d - 1) : t)); this.savePlace();
    this.say((secs < 0 ? "Back " : "Forward ") + Math.abs(secs) + " seconds. " + NS.spokenTime(Math.max(0, t)) + ".", true);
  }
  goChapter(i) {
    if (!this.cur) return;
    if (i < 0) { this.fx.play("wrong"); this.say("This is the first chapter.", true); return; }
    if (i >= this.cur.chapters.length) { this.fx.play("wrong"); this.say("This is the last chapter.", true); return; }
    const was = this.player.playing || this.autoMoving; this.autoMoving = false;
    this.fx.play("step");
    this.loadChapter(i, 0, was);
    this.say("Chapter " + (i + 1) + " of " + this.cur.chapters.length + ". " + this.cur.chapters[i].title, true);
    if (this.pageId === "player") this.playerPage(true);
  }
  changeRate(up) {
    const r = NS.nextRate(this.settings.playRate, up); this.settings.playRate = r; this.persist();
    this.player.setRate(r); this.say(NS.rateText(r) + ".", true); this.updatePlayer();
  }
  whereAmI() {
    if (!this.cur) { this.say("No book is open.", true); return; }
    this.say(NS.placeSpeech(this.cur.book, this.cur.chapters, this.cur.chapter, this.player.position(), this.player.duration() || this.cur.chapters[this.cur.chapter].secs) + " " + NS.rateText(this.settings.playRate) + ". " + (this.player.playing ? "Playing." : "Paused."), true);
  }
  setSleep(mins, quiet) {
    if (this.sleepId) { GLib.source_remove(this.sleepId); this.sleepId = 0; }
    this.sleepAt = 0; this.sleepEnd = false;
    if (mins > 0) {
      this.sleepAt = GLib.get_monotonic_time() + mins * 60e6;
      this.sleepId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, mins * 60, () => { this.sleepId = 0; this.sleepAt = 0; this.player.pause(); this.savePlace(); this.fx.play("timer"); this.say("Sleep timer: the book is paused. Good night!", true); this.updatePlayer(); return false; });
    }
    if (mins < 0) this.sleepEnd = true;
    if (!quiet) this.say(mins > 0 ? "The book stops in " + NS.spokenTime(mins * 60) + "." : mins < 0 ? "The book stops at the end of this chapter." : "Sleep timer off.", true);
    this.updatePlayer();
  }
  sleepText() { return this.sleepEnd ? "Stops at the end of this chapter." : this.sleepAt ? "Stops in " + NS.spokenTime(Math.max(0, (this.sleepAt - GLib.get_monotonic_time()) / 1e6)) + "." : "Sleep timer off."; }
  onEnded() {
    if (!this.cur) return;
    const c = this.cur;
    if (this.sleepEnd) { this.sleepEnd = false; this.fx.play("timer"); this.say("Sleep timer: the chapter is over, so the book is paused.", true); if (c.chapter + 1 < c.chapters.length) { NS.rememberPlace(this.save(), c.book, c.chapter + 1, 0); this.persist(); this.cur.chapter += 1; this.player.load(this.uriFor(c.chapters[c.chapter]), 0, false); } this.updatePlayer(); return; }
    if (c.chapter + 1 < c.chapters.length) { if (this.settings.autoNext) { this.autoMoving = true; this.goChapter(c.chapter + 1); } return; }
    NS.markFinished(this.save(), c.book); this.persist(); this.fx.play("saved"); this.say("You finished " + c.book.t + ". Well done!", true); this.updatePlayer();
  }
  onPlayError(err) { this.fx.play("wrong"); this.say("This chapter could not be played. Check the internet connection, then press Play again. (" + err + ")", true); this.updatePlayer(); }
  addMark() {
    if (!this.cur) return; const c = this.cur.chapters[this.cur.chapter];
    const m = NS.addBookmark(this.save(), this.cur.book, "", this.cur.chapter, this.player.position(), c.title); this.persist(); this.fx.play("saved");
    this.say(m.name + " added: chapter " + (this.cur.chapter + 1) + ", at " + NS.spokenTime(m.pos) + ". You can rename it in Bookmarks.", true);
  }
  playerPage(quiet) {
    if (!this.cur) { this.say("Choose a book first. Your last book is under Continue listening.", true); return; }
    const b = this.cur.book;
    this.where = this.label("", "big", true); this.times = this.label("", "", true); this.sleepLabel = this.label("", "", true);
    this.playB = this.button(this.player.playing ? "_Pause" : "_Play", () => this.togglePlay(), "Space");
    const sleep = new Gtk.ComboBoxText(); NS.SLEEP_CHOICES.forEach(([m, t]) => sleep.append(String(m), t));
    sleep.set_active_id(this.sleepEnd ? "-1" : "0");
    sleep.connect("changed", () => this.setSleep(parseInt(sleep.get_active_id(), 10)));
    const sl = Gtk.Label.new_with_mnemonic("Sl_eep timer:"); sl.set_mnemonic_widget(sleep); this.name(sleep, "Sleep timer", "Pause the book after a while, or at the end of this chapter. Key S");
    const sbox = new Gtk.Box({ spacing: 8 }); sbox.pack_start(sl, false, false, 0); sbox.pack_start(sleep, false, false, 0); this.sleepCombo = sleep;
    this.back = () => this.homePage();
    this.page("player", b.t, [this.where, this.times, this.row([this.playB, this.button("Back 30 se_conds", () => this.skip(-NS.SKIP_SECONDS), "Left arrow"), this.button("_Forward 30 seconds", () => this.skip(NS.SKIP_SECONDS), "Right arrow"),
      this.button("Pre_vious chapter", () => this.goChapter(this.cur.chapter - 1), "Page Up"), this.button("_Next chapter", () => this.goChapter(this.cur.chapter + 1), "Page Down"),
      this.button("_Slower", () => this.changeRate(false), "Minus"), this.button("Fas_ter", () => this.changeRate(true), "Plus"), this.button("Add a _bookmark", () => this.addMark(), "B"),
      this.button("_Where am I?", () => this.whereAmI(), "W"), this.button("C_hapters", () => this.chaptersPage(b)), this.button("_About this book", () => this.bookPage(b, () => this.playerPage())),
      this.button("_Back", () => this.homePage(), "Escape")]), sbox, this.sleepLabel], this.playB);
    this.updatePlayer();
    if (!quiet) this.say(NS.placeSpeech(b, this.cur.chapters, this.cur.chapter, this.player.position(), 0) + " " + (this.player.playing ? "Playing." : "Press Play."), true);
  }
  updatePlayer() {
    this.updateNow();
    if (this.pageId !== "player" || !this.cur) return;
    const c = this.cur.chapters[this.cur.chapter];
    this.where.set_text("Chapter " + (this.cur.chapter + 1) + " of " + this.cur.chapters.length + ": " + c.title);
    this.times.set_text(NS.clock(this.player.position()) + " of " + NS.clock(this.player.duration() || c.secs) + ". " + NS.rateText(this.settings.playRate) + ".");
    this.sleepLabel.set_text(this.sleepText());
    const want = this.player.playing ? "_Pause" : "_Play";
    if (this.playB.get_label() !== want) { this.playB.set_label(want); this.name(this.playB, want.replace("_", ""), "Space"); }
  }
  updateNow() {
    if (!this.now) return;
    if (!this.cur || this.pageId === "player") { this.now.hide(); return; }
    this.now.set_text((this.player.playing ? "Playing: " : "Paused: ") + this.cur.book.t + ", chapter " + (this.cur.chapter + 1) + ". Alt+P opens the player.");
    this.now.show();
  }
  tick() {
    if (this.cur && this.player.playing && GLib.get_monotonic_time() - (this.lastSaved || 0) > 5e6) this.savePlace();
    if (this.pageId === "player") { this.times && this.updatePlayer(); }
  }

  // ---- downloads (kept in ~/.local/share/sona-bookz/books)
  download(b) {
    if (this.downloading[b.id]) { this.say("This book is already downloading.", true); return; }
    this.getChapters(b, ch => {
      if (!ch.length) { this.say("The chapters could not be found. Check the internet connection." + (this.netError ? " (" + this.netError + ")" : ""), true); return; }
      const s = this.save(), st = NS.bookState(s, b); st.chapters = ch; this.persist();
      const dir = GLib.build_filenamev([BOOK_DIR, safeName(b.id)]); GLib.mkdir_with_parents(dir, 0o755);
      let next = 0, done = 0, failed = -1, told = -1, running = 0;
      this.downloading[b.id] = true;
      this.say("Downloading " + b.t + ", " + ch.length + " chapters. You can keep using the app.", true);
      if (this.pageId === "book") this.bookPage(b, this.bookBack);
      const finish = () => {
        delete this.downloading[b.id];
        if (failed >= 0) { this.fx.play("wrong"); this.say("The download of " + b.t + " stopped at chapter " + (failed + 1) + ". There may not be enough room, or the internet stopped. Try again later; the chapters already downloaded are kept." + (this.netError ? " (" + this.netError + ")" : ""), true); }
        else { if (s.downloads.indexOf(b.id) < 0) s.downloads.unshift(b.id); this.persist(); this.fx.play("saved"); if (this.pageId === "book" && this.book && this.book.id === b.id) this.bookPage(b, this.bookBack); this.say(b.t + " is downloaded. You can listen without the internet.", true); }
      };
      const startOne = () => {
        if (failed >= 0 || next >= ch.length) { if (!running) finish(); return; }
        const i = next++, c = ch[i], path = localFile(b.id, c.file);
        if (GLib.file_test(path, GLib.FileTest.EXISTS)) { done++; startOne(); return; }
        running++;
        fetchBytes(c.url, (bytes, err) => {
          running--;
          if (!bytes) { failed = i; this.netError = err; }
          else { try { GLib.file_set_contents(path + ".part", bytes.get_data()); GLib.rename(path + ".part", path); done++; } catch (e) { failed = i; } }
          const pct = Math.floor(done * 10 / ch.length) * 10;     // a word every 10 percent
          if (failed < 0 && pct > told && done < ch.length) { told = pct; this.status.set_text("Downloading " + b.t + ": " + pct + " percent."); if (pct % 20 === 0) this.speaker.say("Download " + pct + " percent.", false, this.settings.rate); }
          startOne();
        });
      };
      for (let k = 0; k < 3; k++) startOne();
    });
  }
  deleteDownload(b) {
    const dir = GLib.build_filenamev([BOOK_DIR, safeName(b.id)]);
    try { const d = Gio.File.new_for_path(dir); const en = d.enumerate_children("standard::name", Gio.FileQueryInfoFlags.NONE, null); let info; while ((info = en.next_file(null))) d.get_child(info.get_name()).delete(null); en.close(null); d.delete(null); } catch (e) { /* already gone */ }
    const s = this.save(); s.downloads = s.downloads.filter(x => x !== b.id); this.persist(); this.fx.play("unsave");
    if (this.pageId === "book") this.bookPage(b, this.bookBack);
    this.say("The download of " + b.t + " is deleted.", true);
  }

  // ---- My Books, bookmarks, search
  myBooksPage() {
    const s = this.save(), back = () => this.myBooksPage();
    const list = ids => ids.map(id => NS.savedBook(s, id)).filter(Boolean);
    const shelfBooks = list(s.shelf), recent = list(s.history).slice(0, 15), dls = list(s.downloads);
    const mk = (b, text) => this.button(this.plain(text), () => this.bookPage(b, back), "", text);
    const items = shelfBooks.map(b => mk(b, NS.bookLine(b, s)));
    this.back = () => this.homePage();
    this.page("mybooks", "My Books", [this.label("My bookshelf (" + shelfBooks.length + ")", "head"), ...items, shelfBooks.length ? null : this.label("No books yet. On a book's page, press Add to My Books.", "", true),
      this.label("Recently played (" + recent.length + ")", "head"), ...recent.map(b => mk(b, NS.bookLine(b, s))),
      this.label("Downloaded (" + dls.length + ")", "head"), ...dls.map(b => mk(b, b.t + ", by " + b.a)), this.button("_Back", () => this.homePage())], items[0] || null);
    this.say("My Books. " + shelfBooks.length + " on your bookshelf, " + recent.length + " played recently, " + dls.length + " downloaded.", true);
  }
  bookmarksPage(only) {
    const s = this.save(), marks = NS.allBookmarks(s).filter(x => !only || x.book.id === only.id);
    const back = only ? () => this.bookPage(only, this.bookBack) : () => this.homePage();
    const widgets = []; let firstB = null;
    for (const x of marks) {
      const line = (only ? "" : x.book.t + ". ") + NS.bookmarkLine(x.mark);
      const go = this.button(this.plain(line), () => this.openPlayer(x.book, x.mark.chapter, x.mark.pos), "", line); firstB = firstB || go;
      const [rb, re] = this.entry("New _name:", false, x.mark.name);
      re.connect("activate", () => { const n = re.get_text().trim(); if (n) { x.mark.name = n.slice(0, 60); this.persist(); this.bookmarksPage(only); this.say("Renamed to " + x.mark.name + ".", true); } });
      widgets.push(go, rb, this.button("_Delete this bookmark", () => { NS.deleteBookmark(s, x.book.id, x.index); this.persist(); this.fx.play("unsave"); this.bookmarksPage(only); this.say("Bookmark deleted.", true); }, "", "Delete " + x.mark.name));
    }
    this.back = back;
    this.page("bookmarks", only ? "Bookmarks in " + only.t : "Bookmarks", [this.label(marks.length ? "Choose a bookmark to play from there. To rename one, type a new name and press Enter." : "No bookmarks yet. In the player, press Add a bookmark (key B)."), ...widgets, this.button("_Back", back)], firstB);
    this.say(marks.length + " bookmarks.", true);
  }
  searchPage(q) {
    const [box, e] = this.entry("_Title or author:", false, q || "");
    const local = () => { const v = e.get_text().trim(); if (!v) { this.say("Type a title or an author first.", true); return; } const found = NS.searchBooks(v); if (found.length) this.listPage(found, "Found: " + v, () => this.searchPage(v)); else { this.say("No book on the shelves matches. Searching all of LibriVox...", true); this.onlineSearch(v); } };
    e.connect("activate", local);
    this.back = () => this.homePage();
    this.page("search", "Find a book", [box, this.row([this.button("_Search the shelves", local), this.button("Search _all of LibriVox", () => e.get_text().trim() ? this.onlineSearch(e.get_text().trim()) : this.say("Type a title or an author first.", true), "About 20,000 books"), this.button("_Back", () => this.homePage())])], e);
    this.say("Find a book. Type a title or an author, then press Enter.", true);
  }
  onlineSearch(q) {
    this.say("Searching all of LibriVox for " + q + "...", true);
    fetchJson(NS.searchUrl(q), (json, err) => {
      if (!json) { this.fx.play("wrong"); this.say("The search did not work. Check the internet connection and try again.", true); return; }
      const res = NS.parseSearch(json);
      if (!res.books.length) { this.fx.play("wrong"); this.say("Nothing found for " + q + ". Try other words.", true); return; }
      this.listPage(res.books, "LibriVox: " + q, () => this.searchPage(q));
    });
  }

  // ---- settings and help
  settingsPage() {
    const st = this.settings, items = [];
    const check = (label, key, desc, after) => { const c = Gtk.CheckButton.new_with_mnemonic(label); c.set_active(!!st[key]); this.name(c, label.replace(/_/g, ""), desc); c.connect("toggled", () => { st[key] = c.get_active(); this.persist(); if (after) after(); this.say(label.replace(/_/g, "") + (st[key] ? " on." : " off."), true); }); items.push(c); return c; };
    check("The app's _voice", "speech", "Says what happens. Turn it off if your screen reader reads enough", () => { if (!st.speech) this.speaker.stop(); });
    check("Read each _button as you move", "speakMenus", "Off when a screen reader already does this");
    const rate = new Gtk.Scale({ orientation: Gtk.Orientation.HORIZONTAL, adjustment: new Gtk.Adjustment({ lower: 90, upper: 330, step_increment: 10, page_increment: 30, value: st.rate }), digits: 0, hexpand: true });
    rate.connect("value-changed", () => { st.rate = Math.round(rate.get_value()); this.persist(); });
    const rl = Gtk.Label.new_with_mnemonic("Voice _speed:"); rl.set_mnemonic_widget(rate); this.name(rate, "Voice speed", "Words a minute");
    const rb = new Gtk.Box({ spacing: 8 }); rb.pack_start(rl, false, false, 0); rb.pack_start(rate, true, true, 0); items.push(rb);
    check("Sound _effects", "sounds");
    check("Play the _next chapter by itself", "autoNext");
    check("_Large text", "large", "", () => this.applyStyle());
    check("High _contrast", "contrast", "", () => this.applyStyle());
    this.back = () => this.homePage();
    this.page("settings", "Settings", [...items, this.label("F2 turns the app's voice on or off. F3 turns sound effects on or off."), this.button("_Back", () => this.homePage())], items[0]);
    this.say("Settings.", true);
  }
  helpPage(back) {
    this.helpBack = back; this.back = back;
    const card = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8 });
    for (const t of NS.HELP_TEXT.split("\n\n")) card.pack_start(this.label(t, "", true), false, false, 0);
    card.pack_start(this.label("On Linux, downloaded books are kept in " + BOOK_DIR + ". F2 turns the app's voice on or off; F3 turns sound effects on or off.", "", true), false, false, 0);
    card.pack_start(this.label(NAME + " " + NS.VERSION + ". Free software under the GNU AGPL. Copyright 2026 Carol and Josh.", "", true), false, false, 0);
    this.page("help", "Help", [card, this.button("_Back", back)], card.get_children()[0]);
    this.say(NS.HELP_TEXT.split("\n\n")[0], true);
  }

  // ---- keys
  onKey(ev) {
    const name = Gdk.keyval_name(ev.get_keyval()[1]) || "", st = this.settings, mods = ev.get_state()[1];
    const alt = mods & Gdk.ModifierType.MOD1_MASK, ctrl = mods & Gdk.ModifierType.CONTROL_MASK;
    if (name === "F1") { if (this.pageId !== "help") this.helpPage(this.signedIn ? () => this.homePage() : () => this.signInPage()); return true; }
    if (name === "F2") { st.speech = !st.speech; this.persist(); if (!st.speech) this.speaker.stop(); this.speaker.say(st.speech ? "Voice on." : "Voice off.", true, st.rate); return true; }
    if (name === "F3") { st.sounds = !st.sounds; this.persist(); this.say(st.sounds ? "Sound effects on." : "Sound effects off.", true); return true; }
    if (alt && !ctrl && this.signedIn) {
      const k = name.toLowerCase();
      if (k === "h") { this.homePage(); return true; }
      if (k === "p") { const s = this.save(), last = s.last && NS.savedBook(s, s.last); if (this.cur) this.playerPage(); else if (last) this.openPlayer(last); else this.say("No book yet. Choose a book first.", true); return true; }
      if (k === "m") { this.myBooksPage(); return true; }
      if (k === "f") { this.searchPage(); return true; }
    }
    if (name === "Escape") {
      this.speaker.stop();
      if (this.pageId === "help") this.helpBack();
      else if (this.pageId === "password" || this.pageId === "newprofile") this.signInPage();
      else if (this.back && this.pageId !== "home" && this.pageId !== "signin") this.back();
      return true;
    }
    const focus = this.win.get_focus();
    if (focus instanceof Gtk.Entry || focus instanceof Gtk.ComboBox || alt || ctrl) return false;
    if (this.pageId !== "player" || !this.cur) return false;
    if (name === "space" && focus instanceof Gtk.Button && focus !== this.playB) return false;
    const act = { space: () => this.togglePlay(), Left: () => this.skip(-NS.SKIP_SECONDS), Right: () => this.skip(NS.SKIP_SECONDS), Page_Up: () => this.goChapter(this.cur.chapter - 1), Page_Down: () => this.goChapter(this.cur.chapter + 1),
      minus: () => this.changeRate(false), KP_Subtract: () => this.changeRate(false), bracketleft: () => this.changeRate(false), plus: () => this.changeRate(true), equal: () => this.changeRate(true), KP_Add: () => this.changeRate(true), bracketright: () => this.changeRate(true),
      b: () => this.addMark(), w: () => this.whereAmI(), s: () => this.sleepCombo.grab_focus() }[name];
    if (act) { act(); return true; }
    return false;
  }
  quit() { this.stopBook(); this.player.quit(); this.fx.stopAll(); this.speaker.close(); this.persist(); this.win.destroy(); }
}

// A check for tests: open every page on a hidden screen, play a real book a little, then quit.
function selfTest(w) {
  const steps = [];
  const fail = msg => { print("SELFTEST FAILED " + msg); w.quit(); };
  w.useProfile(null);
  for (const [a] of NS.AGES) w.shelvesPage(a);
  const fc = NS.shelf("full-cast"); w.listPage(NS.booksIn("full-cast"), fc.name, () => {}, 0, fc.about);
  if (w.status.get_text().indexOf("a different voice for each character") < 0) return fail("graphic audio shelf");
  const kidsShelves = NS.shelvesFor("kids").map(x => x.id);
  if (kidsShelves.indexOf("kids-full-cast") < 0 || kidsShelves.indexOf("kids-full-cast") > 5) return fail("kids graphic audio shelf: " + kidsShelves.join(","));
  w.bookPage(NS.findBook("RedPandaAdventures"));
  w.shelvesPage(""); const kids = NS.booksIn("kids-stories", "kids"); w.listPage(kids, "Kids", () => {}); w.listPage(kids, "Kids", () => {}, 25);
  const b = kids[0]; w.bookPage(b); w.toggleShelf(b); if (!NS.onShelf(w.save(), b.id)) return fail("shelf");
  w.myBooksPage(); w.searchPage("sherlock"); w.settingsPage(); w.helpPage(() => {}); w.bookmarksPage(null);
  w.openPlayer(b);
  let waited = 0;
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
    waited += 0.5;
    if (!w.cur || w.player.position() < 2) { if (waited > 60) { fail("the book did not play: " + w.status.get_text()); return false; } return true; }
    if (w.pageId !== "player") { fail("player page"); return false; }
    w.togglePlay(); if (w.player.playing) { fail("pause"); return false; }
    const p0 = w.player.position(); w.skip(30);
    let waitedSkip = 0;
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
      if (w.player.seeking !== null && ++waitedSkip < 40) return true;
      const p1 = w.player.position(); if (Math.abs(p1 - p0 - 30) > 3) { fail("skip " + p0 + " -> " + p1); return false; }
      w.changeRate(true); if (w.settings.playRate !== 1.25) { fail("rate"); return false; }
      w.addMark(); if (NS.allBookmarks(w.save()).length !== 1) { fail("bookmark"); return false; }
      w.whereAmI(); if (w.status.get_text().indexOf("Chapter 1 of") < 0) { fail("where: " + w.status.get_text()); return false; }
      w.goChapter(1); if (w.cur.chapter !== 1) { fail("next chapter"); return false; }
      w.setSleep(15); if (!w.sleepAt) { fail("sleep"); return false; } w.setSleep(0);
      w.chaptersPage(b); w.bookmarksPage(null); w.homePage();
      w.onlineSearch("twenty thousand leagues");
      let waitedSearch = 0;
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
        if (w.pageId !== "list") { if (++waitedSearch < 40) return true; fail("online search: " + w.status.get_text()); return false; }
        const small = NS.BOOKS.filter(x => NS.secondsOf(x.r) > 60).sort((x, y) => NS.secondsOf(x.r) - NS.secondsOf(y.r))[0];
        w.bookPage(small); w.download(small);
        let t = 0;
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
          t++;
          if (w.save().downloads.indexOf(small.id) < 0) { if (t > 180) { fail("download: " + w.status.get_text()); return false; } return true; }
          const ch = w.chapterCache[small.id];
          if (!ch.every(c => GLib.file_test(localFile(small.id, c.file), GLib.FileTest.EXISTS))) { fail("downloaded files"); return false; }
          w.cur = null; w.openPlayer(small);
          GLib.timeout_add(GLib.PRIORITY_DEFAULT, 3000, () => {
            if (!w.player.pb.get_property("current-uri").startsWith("file://")) { fail("plays the download: " + w.player.pb.get_property("current-uri")); return false; }
            w.deleteDownload(small); if (w.save().downloads.length) { fail("delete download"); return false; }
            w.signInPage(); w.newProfilePage();
            print("SELFTEST OK " + NS.BOOKS.length + " books on " + NS.SHELVES.length + " shelves; played " + b.t + "; downloaded " + small.t + " (" + ch.length + " chapters)");
            w.quit(); return false;
          });
          return false;
        });
        return false;
        print("SELFTEST OK " + NS.BOOKS.length + " books on " + NS.SHELVES.length + " shelves; played " + b.t + steps.join(""));
        w.quit(); return false;
      });
      return false;
    });
    return false;
  });
}
const app = new Gtk.Application({ application_id: APP_ID, flags: Gio.ApplicationFlags.FLAGS_NONE });
let main = null;
app.connect("activate", () => {
  if (main) { main.win.present(); return; }
  main = new Win(app);
  if (GLib.getenv("SONA_BOOKZ_SELFTEST")) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => { try { selfTest(main); } catch (e) { print("SELFTEST FAILED " + e + "\n" + e.stack); main.quit(); } return false; });
});
app.run([System.programInvocationName].concat(ARGV));

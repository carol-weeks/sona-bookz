#!/usr/bin/env python3
"""Book Adventures With Sona web app in a hidden browser (Brave, muted), with real books from the Internet Archive.
Run: tests/web_test.sh   (private home, no display)

Book Adventures With Sona. Copyright (C) 2026 Carol and Josh (jhdrummer3). AGPL-3.0-or-later."""
import functools
import http.server
import os
import sys
import threading
import time

assert os.environ["HOME"].startswith("/tmp/") and "DISPLAY" not in os.environ
from playwright.sync_api import sync_playwright  # noqa: E402

WWW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "www")
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=WWW)
handler.log_message = lambda *a: None
httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
threading.Thread(target=httpd.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{httpd.server_address[1]}/index.html"
errors, n = [], [0]


def check(cond, msg):
    n[0] += 1
    if not cond:
        errors.append(msg)
        print("FAILED:", msg, flush=True)


def status(pg):
    return pg.evaluate("document.getElementById('status').textContent")


def click(pg, text):
    pg.get_by_role("button", name=text).first.click()


def wait_for(pg, js, secs=30):
    end = time.time() + secs
    while time.time() < end:
        if pg.evaluate(js):
            return True
        pg.wait_for_timeout(250)
    return False


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/run/current-system/sw/bin/brave", headless=True,
                          args=["--no-sandbox", "--mute-audio", "--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context()
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("page error: " + str(e)))
    # When the Internet Archive is busy its error pages have no CORS header, so the browser logs
    # "blocked by CORS" and ERR_FAILED; the app tries again by itself. Those are noted, not failures.
    hiccups = []

    def on_console(m):
        if m.type != "error" or "favicon" in m.text:
            return
        if "archive.org" in m.text and "CORS" in m.text or m.text.startswith("Failed to load resource: net::ERR_FAILED"):
            hiccups.append(m.text)
        else:
            errors.append("console: " + m.text)
    pg.on("console", on_console)
    pg.add_init_script("window.speechSynthesis && (window.speechSynthesis.speak = function(){})")
    # A pretend Android phone: records what the app tells the Now playing notification.
    pg.add_init_script("window.phoneCalls = []; window.AppNative = { playing: (on, t, d) => phoneCalls.push([on, t, d]), stopped: () => phoneCalls.push(['stopped']) };")
    pg.goto(URL)
    check(pg.evaluate("document.activeElement.textContent") == "New person", "first focus")
    check("Who is reading today?" in status(pg), status(pg))
    # a new profile
    click(pg, "New person")
    pg.fill("#nm", "Amy")
    click(pg, "Make my profile")
    check(pg.evaluate("document.querySelector('h1').textContent") == "Amy's Book Adventures With Sona", "home title")
    # kids shelves -> first shelf -> first book
    pg.get_by_role("button", name="Kids").first.click()
    check(pg.evaluate("document.querySelector('h1').textContent") == "Kids", "kids page")
    first_shelf = pg.evaluate("document.activeElement.textContent")
    check(first_shelf.startswith("Children's Stories"), first_shelf)
    kids_shelves = pg.evaluate("[...document.querySelectorAll('main button')].map(b => b.textContent)")
    check(any(t.startswith("Graphic Audio Books for Kids (") for t in kids_shelves[:6]), "kids graphic audio shelf: " + str(kids_shelves[:7]))
    pg.keyboard.press("Enter")
    check(pg.evaluate("document.querySelector('h1').textContent").startswith("Children's Stories"), "list")
    pg.keyboard.press("Enter")
    title = pg.evaluate("document.querySelector('h1').textContent")
    check("Alice" in title or len(title) > 3, "book page " + title)
    click(pg, "Add to My Books")
    check("is on My Books" in status(pg), status(pg))
    click(pg, "Play from the beginning")
    check(wait_for(pg, "document.querySelector('h1') && document.getElementById('where')"), "player page")
    check(wait_for(pg, "document.getElementById('book-audio').currentTime > 2", 60), "the book plays (streamed)")
    where = pg.evaluate("document.getElementById('where').textContent")
    check(where.startswith("Chapter 1 of "), where)
    check(pg.evaluate("document.activeElement.id") == "playbtn", "focus on Play or pause")
    pg.keyboard.press("Space")
    check(pg.evaluate("document.getElementById('book-audio').paused"), "paused")
    check("Paused at" in status(pg), status(pg))
    calls = pg.evaluate("phoneCalls")
    check(any(c[0] is True and c[1] == title and c[2].startswith("Chapter 1 of") for c in calls), f"phone told playing: {calls[:3]}")
    check(calls and calls[-1][0] is False, f"phone told paused: {calls[-2:]}")
    pg.evaluate("appToggle()")
    check(wait_for(pg, "!document.getElementById('book-audio').paused"), "notification Play button")
    check(pg.evaluate("phoneCalls[phoneCalls.length - 1][0]") is True, "phone told playing again")
    pg.evaluate("appToggle()")
    check(pg.evaluate("document.getElementById('book-audio').paused"), "notification Pause button")
    t0 = pg.evaluate("document.getElementById('book-audio').currentTime")
    pg.keyboard.press("ArrowRight")
    t1 = pg.evaluate("document.getElementById('book-audio').currentTime")
    check(abs(t1 - t0 - 30) < 2, f"forward 30: {t0} -> {t1}")
    pg.keyboard.press("ArrowLeft")
    check(abs(pg.evaluate("document.getElementById('book-audio').currentTime") - t0) < 2, "back 30")
    pg.keyboard.press("]")
    check(pg.evaluate("document.getElementById('book-audio').playbackRate") == 1.25, "faster")
    check("1.25 times speed" in status(pg), status(pg))
    pg.keyboard.press("[")
    check(pg.evaluate("document.getElementById('book-audio').playbackRate") == 1, "slower")
    pg.keyboard.press("b")
    check("Bookmark 1 added" in status(pg), status(pg))
    pg.keyboard.press("w")
    check(status(pg).startswith(title + ". Chapter 1 of"), status(pg))
    pg.keyboard.press("PageDown")
    check(wait_for(pg, "document.getElementById('where').textContent.startsWith('Chapter 2 of')"), "next chapter")
    pg.select_option("#sleep", "15")
    check("stops in 15 minutes" in status(pg), status(pg))
    pg.select_option("#sleep", "0")
    # place is remembered after reload
    pg.wait_for_timeout(500)
    pg.evaluate("signInPage()")
    check(pg.evaluate("phoneCalls[phoneCalls.length - 1][0]") == "stopped", "notification taken away on sign out")
    pg.reload()
    click(pg, "Amy")
    cont = pg.evaluate("document.activeElement.textContent")
    check(cont == "Continue listening: " + title, cont)
    pg.keyboard.press("Alt+M")
    check(pg.evaluate("document.querySelector('h1').textContent") == "My Books", "My Books")
    check(title in pg.evaluate("document.body.textContent"), "book on My Books")
    click(pg, "Back")
    pg.get_by_role("button", name="Bookmarks (1)").click()
    check("Bookmark 1: chapter 1" in pg.evaluate("document.body.textContent"), "bookmark listed")
    # search the shelves and all of LibriVox
    pg.keyboard.press("Alt+F")
    check(pg.evaluate("document.querySelector('h1').textContent") == "Find a book",
          "Alt+F: " + pg.evaluate("document.querySelector('h1').textContent") + " / " + pg.evaluate("document.activeElement.outerHTML.slice(0,80)"))
    pg.fill("#q", "sherlock holmes")
    pg.keyboard.press("Enter")
    check(pg.evaluate("document.querySelector('h1').textContent") == "Found: sherlock holmes", "local search: " + pg.evaluate("document.querySelector('h1').textContent") + " / " + status(pg))
    pg.keyboard.press("Escape")
    pg.fill("#q", "twenty thousand leagues")
    click(pg, "Search all of LibriVox")
    check(wait_for(pg, "document.querySelector('h1').textContent.startsWith('LibriVox:')", 40), "online search: " + status(pg))
    # the Graphic Audio Books shelf (1.2.0): free audio dramas first, and the store button
    pg.keyboard.press("Alt+H")
    pg.get_by_role("button", name="Adults").first.click()
    pg.get_by_role("button", name="Graphic Audio Books").first.click()
    check(pg.evaluate("document.querySelector('h1').textContent") == "Graphic Audio Books for adults", "graphic audio shelf page")
    check("a different voice for each character" in pg.evaluate("document.querySelector('main p').textContent"), "shelf description")
    check("a different voice for each character" in status(pg), "shelf description spoken")
    pg.evaluate("window.opened = []; window.open = function (u) { opened.push(u); return null; }; 0")
    click(pg, "Buy GraphicAudio books (opens their store)")
    check(pg.evaluate("opened") == ["https://www.graphicaudio.net/"], "store opened: " + str(pg.evaluate("opened")))
    check("GraphicAudio store in your web browser" in status(pg), status(pg))
    first_book = pg.evaluate("[...document.querySelectorAll('main button')].map(b => b.textContent).find(t => t.includes(', by '))")
    check(first_book.startswith("Red Panda Adventures") or first_book.startswith("Edict Zero") or first_book.startswith("Black Jack Justice"), "a drama first: " + first_book)
    pg.evaluate("bookPage(findBook('RedPandaAdventures'))")
    check("who share it for free under the Creative Commons" in pg.evaluate("document.querySelector('.source').textContent"), "drama credit")
    pg.evaluate("openPlayer(findBook('RedPandaAdventures'))")
    check(wait_for(pg, "document.getElementById('where') && document.getElementById('where').textContent.startsWith('Chapter 1 of 120')", 60), "drama has 120 episodes")
    check(wait_for(pg, "document.getElementById('book-audio').currentTime > 2", 60), "a drama episode plays")
    pg.evaluate("document.getElementById('book-audio').pause()")
    # every button has words; every page has one h1
    check(pg.evaluate("[...document.querySelectorAll('button')].every(b => b.textContent.trim())"), "buttons have words")
    check(pg.evaluate("document.querySelectorAll('h1').length") == 1, "one heading")
    # download a short book, then delete it
    short = pg.evaluate("""(() => { const s = BOOKS.filter(b => secondsOf(b.r) > 60 && secondsOf(b.r) < 10*60); return s.length ? s[0].id : null; })()""")
    check(short, "a short book")
    if short:
        pg.evaluate(f"getChapters(findBook('{short}')).then(ch => {{ chapterCache['{short}'] = ch.slice(0, 2); }})")
        pg.wait_for_timeout(3000)
        pg.evaluate(f"bookPage(findBook('{short}'))")
        click(pg, "Download to listen without internet")
        check(wait_for(pg, "status => true", 1), "")
        check(wait_for(pg, "document.getElementById('status').textContent.includes('is downloaded')", 300), "download: " + status(pg))
        check(pg.evaluate("caches.open('sona-bookz-books').then(c => c.keys()).then(k => k.length)") >= 1, "kept in the cache")
        click(pg, "Delete the download")
        check(wait_for(pg, "document.getElementById('status').textContent.includes('is deleted')"), "deleted")
    b.close()
print(f"{n[0]} checks.", f"Internet Archive hiccups the app recovered from: {len(hiccups)}.", "ERRORS:", errors if errors else "none")
sys.exit(1 if errors else 0)

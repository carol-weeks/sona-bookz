#!/usr/bin/env python3
"""Build www/books_data.js: the Book Adventures With Sona shelves, from LibriVox audiobooks on archive.org.

    python3 tools/build_catalog.py

LibriVox recordings are in the public domain. For each shelf, the most listened-to
English LibriVox books whose subjects match are kept. Chapters are fetched when a book
is opened, so the catalog stays small.

Book Adventures With Sona. Copyright (C) 2026 Carol and Josh (jhdrummer3). AGPL-3.0-or-later.
"""
import html
import json
import os
import re
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "www", "books_data.js")
PER_SHELF = 100

# id, name, age group, search words (archive.org subjects)
SHELVES = [
    ("kids-stories", "Children's Stories", "kids", ["children's fiction", "juvenile fiction", "children"]),
    ("fairy-tales", "Fairy Tales and Fables", "kids", ["fairy tales", "fables", "folklore", "fairy tale"]),
    ("kids-animals", "Animal Stories", "kids", ["animals", "animal stories", "dogs", "horses"]),
    ("kids-poems", "Poems and Nursery Rhymes for Children", "kids", ["nursery rhymes", "children's poetry", "children's verse"]),
    ("kids-adventure", "Adventure for Kids", "kids", ["juvenile adventure", "boys", "girls"]),
    # 1.3.0: the full-cast books for children, from the Graphic Audio Books shelf (no search of its own).
    ("kids-full-cast", "Graphic Audio Books for Kids", "kids", None),
    ("teen", "Teens and Young Adults", "teens", ["young adult", "teen", "school stories", "coming of age"]),
    ("adventure", "Action and Adventure", "adults", ["action & adventure fiction", "adventure"]),
    ("mystery", "Mystery and Detective", "adults", ["detective fiction", "mystery", "crime", "detective"]),
    ("scifi", "Science Fiction", "adults", ["science fiction", "sci-fi"]),
    ("fantasy", "Fantasy", "adults", ["fantasy", "fantastic fiction", "magic"]),
    ("horror", "Horror and Ghost Stories", "adults", ["horror", "ghost stories", "supernatural", "gothic"]),
    ("romance", "Romance", "adults", ["romance", "love stories", "love"]),
    ("western", "Westerns", "adults", ["westerns", "western", "cowboys"]),
    ("historical", "Historical Fiction", "adults", ["historical fiction"]),
    ("humor", "Humor", "adults", ["humorous fiction", "humor", "humour", "comedy"]),
    ("classics", "Classic Novels", "adults", ["literary fiction", "general fiction", "classics"]),
    ("short", "Short Stories", "adults", ["short stories", "short story", "anthologies"]),
    ("sea", "Sea Stories and Nautical", "adults", ["nautical & marine fiction", "sea stories", "sailing", "pirates"]),
    ("war", "War and Military", "adults", ["war & military fiction", "war", "military"]),
    ("myth", "Myths and Legends", "adults", ["myths", "mythology", "legends", "epics"]),
    ("christmas", "Christmas and Holidays", "adults", ["christmas", "holiday", "holidays"]),
    ("poetry", "Poetry", "adults", ["poetry", "poems"]),
    ("plays", "Plays and Drama", "adults", ["dramatic readings", "drama", "plays", "play"]),
    # 1.1.0: books read by a full cast, a different voice for each character, like a radio drama.
    ("full-cast", "Graphic Audio Books", "adults",
     'title:"dramatic reading" OR subject:"dramatic readings" OR subject:"dramatic reading" OR subject:"full cast"'),
    ("biography", "Biography and Memoir", "adults", ["biography & autobiography", "biography", "memoirs", "autobiography"]),
    ("history", "History", "adults", ["history"]),
    ("faith", "Faith and Religion", "adults", ["christianity", "religion", "bible", "spirituality"]),
    ("philosophy", "Philosophy", "adults", ["philosophy"]),
    ("science", "Science and Nature", "adults", ["science", "nature", "natural history"]),
    ("selfhelp", "Self-Help and Life Skills", "adults", ["self-help", "self help", "success", "personal development"]),
    ("travel", "Travel and Exploration", "adults", ["travel & geography", "travel", "exploration"]),
    ("cooking", "Cooking and Home", "adults", ["cooking", "household", "home economics"]),
]
ABOUT = {"full-cast": "Graphic audio books: a full cast, with a different voice for each character, often with music "
                     "and sound effects, like a radio drama. Free full-cast LibriVox books, and audio dramas their "
                     "makers share for free. GraphicAudio's own books are sold in their store; the button below opens it."}
STORE = {"full-cast": "https://www.graphicaudio.net/"}
ABOUT["kids-full-cast"] = ("Stories for children read by a full cast, with a different voice for each character, "
                           "like a play: Oz, Peter Pan, Alice, Winnie-the-Pooh, Beatrix Potter and more.")
# Children's classics among the full-cast books whose subjects do not say "children".
KIDS_FULL_CAST = re.compile(r"(?i)^(alice's adventures in wonderland|new adventures of alice|the marvelous land of oz|"
                            r"the wonderful wizard of oz|treasure island|a little princess|the book of dragons|"
                            r"little women|a christmas carol)\b")
# 1.2.0: full-cast audio dramas, with music and sound effects, that their makers share for free under a
# Creative Commons license (picked by hand: uploaders' license marks are not always right).
DRAMAS = [("RedPandaAdventures", "teens"), ("BlackJackJustice", "adults"), ("EdictZero", "adults")]
LICENSES = {"by-nc-nd/3.0": "Creative Commons Attribution-NonCommercial-NoDerivs 3.0"}
AGES = [("kids", "Kids"), ("teens", "Teens"), ("adults", "Adults")]
KIDS_WORDS = ("children", "juvenile", "fairy tale", "nursery", "fables")


KID_QUERY = ('subject:("children\'s fiction" OR "juvenile fiction" OR children OR juvenile OR "fairy tales" '
             'OR "nursery rhymes" OR fables OR "children\'s poetry")')


def search(words, rows, kids=False):
    if isinstance(words, str):           # a whole search of its own
        q = f"collection:librivoxaudio AND language:(eng OR English) AND ({words})"
    else:
        terms = " OR ".join('"%s"' % w.replace('"', '') for w in words)
        q = f"collection:librivoxaudio AND language:(eng OR English) AND subject:({terms})"
    if kids:
        q += " AND " + KID_QUERY
    params = [("q", q), ("rows", str(rows)), ("page", "1"), ("output", "json"), ("sort[]", "downloads desc")]
    for f in ("identifier", "title", "creator", "subject", "runtime", "description", "downloads", "date"):
        params.append(("fl[]", f))
    url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params)
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "SonaBookz-catalog/1.0"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)["response"]["docs"]
        except Exception as e:  # noqa: BLE001
            print("  retry:", e)
            time.sleep(5 * (attempt + 1))
    return []


def get_json(url):
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "SonaBookz-catalog/1.0"})
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            print("  retry:", e)
            time.sleep(5 * (attempt + 1))
    raise SystemExit("could not fetch " + url)


def text_of(v):
    if isinstance(v, list):
        v = v[0] if v else ""
    return str(v or "")


def short(desc):
    t = html.unescape(re.sub(r"<[^>]+>", " ", text_of(desc)))
    t = re.sub(r"\s+", " ", t).strip()
    if re.match(r"^LibriVox recording of .{0,200}? Read (in English )?by [^.]*\.", t, re.I):
        t = re.sub(r"^LibriVox recording of .{0,200}? Read (in English )?by [^.]*\.\s*", "", t, flags=re.I)
    else:
        t = re.sub(r"^LibriVox recording of [^.]*\.\s*", "", t, flags=re.I)
    t = re.sub(r"For further information.*$", "", t).strip()
    if len(t) > 420:
        t = t[:420].rsplit(" ", 1)[0] + "..."
    return t


def clean_title(t):
    t = re.sub(r"\s*\((version|dramatic reading|abridged)[^)]*\)\s*$", lambda m: " (" + m.group(1).title() + ")", t, flags=re.I)
    return re.sub(r"\s+", " ", t).strip()


def subjects(doc):
    s = doc.get("subject") or []
    if isinstance(s, str):
        s = re.split(r"[;,]", s)
    return [x.strip().lower() for x in s if x.strip()]


def main():
    books = {}
    for sid, name, age, words in SHELVES:
        if words is None:
            continue
        docs = search(words, 250 if sid == "full-cast" else PER_SHELF, kids=(age == "kids"))
        print(f"{name}: {len(docs)}", flush=True)
        for d in docs:
            ident = d.get("identifier")
            if not ident or not d.get("title"):
                continue
            b = books.get(ident)
            if not b:
                subj = subjects(d)
                kid = any(w in s for s in subj for w in KIDS_WORDS)
                b = books[ident] = {
                    "id": ident, "t": clean_title(text_of(d["title"])), "a": text_of(d.get("creator")) or "Unknown",
                    "r": text_of(d.get("runtime")), "d": short(d.get("description")),
                    "y": text_of(d.get("date"))[:4], "n": int(d.get("downloads") or 0),
                    "g": [], "age": "kids" if kid else ("teens" if any("young adult" in s or "teen" in s for s in subj) else "adults"),
                }
            if sid not in b["g"]:
                b["g"].append(sid)
            if age == "teens" and b["age"] == "adults":
                b["age"] = "teens"
        time.sleep(1)
    for ident, age in DRAMAS:
        meta = get_json(f"https://archive.org/metadata/{ident}")
        m = meta["metadata"]
        mp3 = [f for f in meta["files"] if f["name"].lower().endswith(".mp3")]
        secs = sum(float(f.get("length") or 0) for f in mp3)
        lic = next((v for k, v in LICENSES.items() if k in m.get("licenseurl", "")), None)
        assert lic, (ident, m.get("licenseurl"))
        books[ident] = {"id": ident, "t": clean_title(text_of(m["title"])).replace(" - The Complete Series", ""),
                        "a": text_of(m.get("creator")), "r": "%d:%02d:00" % (secs // 3600, secs % 3600 // 60),
                        "d": short(m.get("description")), "y": text_of(m.get("date") or m.get("publicdate"))[:4],
                        "n": 10 ** 7, "g": ["full-cast"], "age": age, "src": "drama", "lic": lic,
                        "licurl": m["licenseurl"], "parts": len(mp3)}
        print(f"  drama {ident}: {len(mp3)} episodes")
    for b in books.values():
        if "full-cast" in b["g"]:
            if KIDS_FULL_CAST.match(b["t"]):
                b["age"] = "kids"
            if b["age"] == "kids":
                b["g"].append("kids-full-cast")
    out = sorted(books.values(), key=lambda b: -b["n"])
    shelves = [dict({"id": s, "name": n, "age": a}, **({"about": ABOUT[s]} if s in ABOUT else {}),
                    **({"store": STORE[s]} if s in STORE else {})) for s, n, a, _w in SHELVES]
    with open(OUT, "w") as f:
        f.write("// SPDX-License-Identifier: AGPL-3.0-or-later\n"
                "// Book Adventures With Sona shelves: LibriVox audiobooks (public domain) listed on archive.org.\n"
                "// Made by tools/build_catalog.py on " + time.strftime("%Y-%m-%d") + ". Do not edit by hand.\n")
        f.write("var SHELVES = " + json.dumps(shelves, separators=(",", ":")) + ";\n")
        f.write("var AGES = " + json.dumps(AGES, separators=(",", ":")) + ";\n")
        f.write("var BOOKS = [\n" + ",\n".join(json.dumps(b, ensure_ascii=False, separators=(",", ":")) for b in out) + "\n];\n")
    print(f"{len(out)} books in {len(shelves)} shelves -> {OUT}")


if __name__ == "__main__":
    main()

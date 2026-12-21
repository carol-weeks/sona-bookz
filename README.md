# Book Adventures With Sona

(Formerly called Sona Bookz, then Always Reading With Sona. The repository, the command `sona-bookz` and the saved-data folders keep the old name, so your books and places stay.)

Free audiobooks read by people, for kids, teens and adults. Made for blind and sighted readers: every button works from the keyboard or a touch screen, has a name for screen readers, and the app says what happens.

Book Adventures With Sona works like a talking-book library. Browse shelves by age and genre, or search, then listen with a player that remembers your place, has bookmarks, a sleep timer and reading speed, and can download books to hear without the internet.

## The books

The books are **LibriVox** recordings: volunteers read books that are in the public domain, so they are free and legal for everyone, everywhere. Book Adventures With Sona plays them from the **Internet Archive**, where LibriVox keeps them.

- **2,378 books on 33 shelves**, most listened to first:
  - **Kids:** Children's Stories, Fairy Tales and Fables, Animal Stories, Poems and Nursery Rhymes, Adventure for Kids, **Graphic Audio Books for Kids**.
  - **Teens:** Teens and Young Adults.
  - **Adults:** Action and Adventure, Mystery and Detective, Science Fiction, Fantasy, Horror and Ghost Stories, Romance, Westerns, Historical Fiction, Humor, Classic Novels, Short Stories, Sea Stories, War and Military, Myths and Legends, Christmas and Holidays, Poetry, Plays and Drama, **Graphic Audio Books**, Biography and Memoir, History, Faith and Religion, Philosophy, Science and Nature, Self-Help, Travel and Exploration, Cooking and Home.
- **Graphic Audio Books:** books with a full cast, a different voice for each character, often with music and sound effects.
  - Three free audio dramas, with music and sound effects, that their makers share for free under a Creative Commons license (BY-NC-ND 3.0: free to listen to and share, not to sell or change): **Red Panda Adventures** (120 episodes) and **Black Jack Justice** (72) by Gregg Taylor of Decoder Ring Theatre, and **Edict Zero** (106) by Slipgate Nine Entertainment. They were picked by hand, because license marks on uploads are not always right.
  - 182 full-cast LibriVox books (dramatic readings).
  - **Graphic Audio Books for Kids:** 46 children's books read by a full cast, like a play: The Wonderful Wizard of Oz and more Oz books, Peter Pan, Alice's Adventures in Wonderland, Winnie-the-Pooh, Beatrix Potter stories, The Secret Garden, Black Beauty, Treasure Island and others.
  - A **Buy GraphicAudio books** button opens the GraphicAudio store in the web browser. GraphicAudio's own books are copyrighted and sold by that company, so they are not inside the app.
- **Search all of LibriVox:** about 20,000 books, by title or author.
- Kids see only books for children; teens see books for kids and teens; adults see everything.

Book Adventures With Sona is not BARD or Bookshare. Those lend newer, copyrighted books to people who qualify. Book Adventures With Sona only has public-domain books, so anyone can use it, with no sign-up.

## Using it

- **Who is reading today?** Each person has a profile (a password is optional) with their own bookshelf, places, bookmarks and settings. Or continue as a guest.
- **Home:** Continue listening, My Books, Kids, Teens, Adults, All shelves, Find a book, Bookmarks, Settings, Help.
- **A book's page:** what the book is about and how long it is, Play or Resume, Start over, Chapters, Add to My Books, Download to listen without internet, and its bookmarks.
- **The player:** Play or pause, Back and Forward 30 seconds, Previous and Next chapter, Slower and Faster (half speed to three times, the voice keeps its pitch), Add a bookmark, Where am I?, Chapters, and a sleep timer (15, 30, 45 minutes, an hour, or the end of the chapter). The next chapter plays by itself.
- **My Books:** your bookshelf, recently played books, and downloaded books.

### Keys

| Key | What it does |
| --- | --- |
| Space | Play or pause (in the player) |
| Left / Right arrow | Back or forward 30 seconds |
| Page Up / Page Down | Previous or next chapter |
| Minus / Plus (or [ and ]) | Slower or faster |
| B | Add a bookmark |
| W | Where am I? |
| S | Sleep timer |
| Alt+H, Alt+P, Alt+M, Alt+F | Home, the player, My Books, Find a book |
| Escape | Back |
| F1 | Help |
| F2, F3 (Linux) | The app's voice on or off, sound effects on or off |

## Get it

- **Linux:** `bash scripts/build-linux.sh`, or with Nix: `nix-build`, then `result/bin/sona-bookz`. Downloaded books go in `~/.local/share/sona-bookz/books`.
- **Windows:** SonaBookz-Setup.exe on the [release page](https://github.com/sona-groop/sona-bookz/releases).
- **Android:** SonaBookz.apk on the release page. While a book plays, a "Now playing" notification (with Play and Pause) keeps it going with the screen off or in other apps. Android 13 and newer ask once whether Book Adventures With Sona may show notifications; the book keeps playing either way.
- **iPhone, iPad and any web browser:** https://sona-groop.github.io/sona-bookz/ (add it to the Home Screen). Downloads are kept by the browser.

## For developers

- `www/books_data.js`: the shelves, made by `python3 tools/build_catalog.py` from the Internet Archive.
- When the Internet Archive is busy (errors 429 or 500 to 504), both apps quietly try again, up to three more times.
- `www/bookz.js`: shelves, search, chapters, places and bookmarks, shared by every version.
- `www/app.js`: the phone, Windows and web app. `linux/main.js`: the Linux app (GJS, GTK 3, GStreamer, libsoup).
- `www/sounds.js`: the sound effects, made by a small synthesizer; on Linux saved as 24-bit, 48,000 Hz stereo WAV.
- Tests: `gjs tests/test_bookz.js` (run by nix-build), `tests/web_test.sh` (hidden browser, real books), `tests/linux_selftest.sh` (hidden screen, real books, a download).
- Android: `cd mobile/android && nix-shell sdk.nix --run ./build.sh`. Windows: `nix-shell -p curl unzip zip nsis librsvg imagemagick python3 --run windows/build.sh`.

## License

Book Adventures With Sona is free software under the GNU Affero General Public License, version 3 or later. See [LICENSE](LICENSE).

Copyright (C) 2026 Carol and Josh (jhdrummer3).

The audiobooks are LibriVox recordings in the public domain. LibriVox and the Internet Archive are not part of Book Adventures With Sona.

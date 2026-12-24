# Speed reader for LNReader

A script that adds a focused reading mode to the [LNReader](https://github.com/lnreader/lnreader) app on Android. It has two views:

- **A few lines at a time.** Two to five lines on a clear screen. Move them with a tap anywhere, with no volume keys, or let them roll smoothly at your pace. Good on a treadmill, or one-handed on a train.
- **One word at a time.** Each word appears in the same spot, with one letter marked for your eye to rest on. This is sometimes called RSVP (rapid serial visual presentation).

It works for web novels and for EPUB files you have added to LNReader.

**This is an unofficial add-on.** It uses the app's own Custom Code setting and changes nothing in the app. If something goes wrong, please [open an issue here](../../issues), not on LNReader's tracker.

<p>
  <img src="images/lines-view.jpg" alt="Four lines of a chapter on screen" width="230">
  <img src="images/word-view.jpg" alt="One word on screen, with one letter in colour between two marks" width="230">
  <img src="images/settings.jpg" alt="The settings panel" width="230">
</p>

## Install

1. Open <https://reader.numinousworks.com/#lnreader> on your phone and tap **Copy the installer**.
2. In LNReader, open **More → Settings → Custom Code**.
3. Under **Code Snippets**, tap **+ JavaScript**.
4. Paste, give it a name such as "RSVP", and save. Check its switch is on.
5. Open a chapter. Tap the round button at the bottom right. It shows a word with one red letter.

### Installer or full script

- **The installer** ([installer.js](site/installer.js)) is a few lines. Each time you open a chapter it fetches the newest reader from `reader.numinousworks.com`, so updates arrive by themselves. Your phone contacts that site to do so. Nothing about you or your book is sent. Offline, it uses the last copy it fetched, where the app allows storage.
- **The full script** ([lnreader.js](site/lnreader.js)) is the whole reader. It never contacts any site and it works offline. To update it, copy and paste again.

The installer runs code that can change after you install it. If you would rather not, use the full script. That site is built from this repository, so the file the installer fetches is the one you can read here, with its history.

## Use

| Do this | To |
| --- | --- |
| Tap | Pause or play |
| Swipe up or down | Go faster or slower |
| Swipe right or left | Go back or forward a sentence |
| **≡** | Switch to a few lines. The same button switches back to one word |
| **⚙** | Open settings |
| **✕** | Close. The chapter scrolls to where you stopped |

The first time you open it, a short how-to shows these. In the lines view, choose in settings whether the lines move by themselves or when you tap.

## Settings

Words at a time, text size, pause at punctuation, focus colour, lines shown and how the lines move.

- **Smart speed** (off until you turn it on): slower for long sentences, names and numbers, faster for quick dialogue, and slower for a moment after you step back.
- **Skip notes and links** (on): leaves out translator notes, web links, repeated titles and divider lines.
- **Use LNReader's colours and font** (off): off uses the reader's own dark look.

LNReader is told how far you have read, so a finished chapter is marked as read. At the end the reader offers **Next chapter**.

## Limits

- For some sources, downloaded chapters among them, the app gives scripts no storage. Settings then reset when you leave the chapter. To keep them for good, open settings and follow the steps under **Keep these settings for good**.
- The phone's back button leaves the chapter. Use **✕** to close the reader.
- The speed you set is not the speed you get: pauses at punctuation add time. The reader shows the speed really achieved once you have read for a little while.
- Past about 400 words a minute, most people take in less of what they read.
- Written against LNReader 2.1.5. A later version of the app may break it. If it does, please open an issue.

## A version for any text

If you do not use LNReader, the same reader works in a browser for pasted text and EPUB files: <https://reader.numinousworks.com/>. Your text stays on your device.

## Licence

MIT. See [LICENSE](LICENSE). The heading font on the web page is Cormorant Garamond, under the SIL Open Font Licence (see `site/fonts`). Made by [Numinous Works](https://numinousworks.com).

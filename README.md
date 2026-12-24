# Speed reader for LNReader

A script that adds a speed-reading mode to the [LNReader](https://github.com/lnreader/lnreader) app on Android. It shows a chapter one word at a time, or a few lines at a time, at a pace you set. The one-word way is sometimes called RSVP (rapid serial visual presentation).

It works for web novels and for EPUB files you have added to LNReader.

**This is not made by the LNReader team.** It uses the app's own Custom Code setting and changes nothing in the app. If something goes wrong, please [open an issue here](../../issues), not on LNReader's tracker.

<p>
  <img src="images/word-view.jpg" alt="One word on screen, with one letter in colour between two marks" width="230">
  <img src="images/lines-view.jpg" alt="Four lines of a chapter on screen" width="230">
  <img src="images/settings.jpg" alt="The settings panel" width="230">
</p>

## Install

1. Open <https://lab.numinousworks.com/reader/#lnreader> on your phone and tap **Copy the installer**.
2. In LNReader, open **More → Settings → Custom Code**.
3. Under **Code Snippets**, tap **+ JavaScript**.
4. Paste, give it a name such as "RSVP", and save. Check its switch is on.
5. Open a chapter. Tap the round button at the bottom right. It shows a word with one red letter.

### Installer or full script

- **The installer** ([installer.js](installer.js)) is a few lines. Each time you open a chapter it fetches the newest reader from `lab.numinousworks.com`, so updates arrive by themselves. Your phone contacts that site to do so. Nothing about you or your book is sent. Offline, it uses the last copy it fetched, where the app allows storage.
- **The full script** ([lnreader.js](lnreader.js)) is the whole reader. It never contacts any site and it works offline. To update it, copy and paste again.

The installer runs code that can change after you install it. If you would rather not, use the full script. This repository holds the same file the installer fetches, with its history.

## Use

| Do this | To |
| --- | --- |
| Tap | Pause or play |
| Swipe up or down | Go faster or slower |
| Swipe right or left | Go back or forward a sentence |
| **≡** | Switch to a few lines. The same button switches back to one word |
| **⚙** | Open settings |
| **✕** | Close. The chapter scrolls to where you stopped |

In the lines view you can let the lines move by themselves or move them with a tap. The tap setting suits a treadmill.

## Settings

Words at a time, text size, pause at punctuation, focus colour, lines shown and how the lines move.

- **Smart speed** (off until you turn it on): slower for long sentences, names and numbers, faster for quick dialogue, and slower for a moment after you step back.
- **Skip notes and links** (on): leaves out translator notes, web links, repeated titles and divider lines.
- **Use LNReader's colours and font** (off): off uses the reader's own dark look.

LNReader is told how far you have read, so a finished chapter is marked as read. At the end the reader offers **Next chapter**.

## Limits

- For some sources, downloaded chapters among them, the app gives scripts no storage. Settings then reset when you leave the chapter. To keep them for good, open settings, tap **Copy the line**, and paste it as the first line of your snippet, above the installer or the script.
- The phone's back button leaves the chapter. Use **✕** to close the reader.
- The speed you set is not the speed you get: pauses at punctuation add time. The reader shows the speed really achieved once you have read for a little while.
- Past about 400 words a minute, most people take in less of what they read.
- Written against LNReader 2.1.5. A later version of the app may break it. If it does, please open an issue.

## A version for any text

If you do not use LNReader, the same reader works in a browser for pasted text and EPUB files: <https://lab.numinousworks.com/reader/>. Your text stays on your device.

## Licence

MIT. See [LICENSE](LICENSE). Made by [Numinous Works](https://numinousworks.com).

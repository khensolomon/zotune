# The store listings

What Google Play and the App Store show for Zotune, kept here and sent by a
tool command (Workspace → Tools; `docs/releasing.md`).

| Folder | Sent by | Holds |
|---|---|---|
| `play/<language>/` | `google listing` (`scripts/play-listing.mjs`) | `title.txt` (30), `short-description.txt` (80), `full-description.txt` (4000); image folders `phoneScreenshots`, `sevenInchScreenshots`, `tenInchScreenshots` (2–8 each), `featureGraphic` (1024×500), `icon` (512×512) |
| `app-store/en-US/` | `apple listing` (`scripts/app-store.mjs`) | `name.txt` (30), `subtitle.txt` (30), `description.txt`, `keywords.txt` (100), `promotional-text.txt` (170), the three URLs, `whats-new.txt` (not for a first version), `review-notes.txt`; image folders `iphone-6.9` (1320×2868), `ipad-13` (2064×2752) |

Only what a folder holds is touched: a file left out keeps the store's text,
an image folder left out keeps the store's images. Without Do it, a command
prints what it would change and changes nothing.

There are no screenshots here yet: each store needs them before a first
release, and they can also be uploaded in the store's own console.

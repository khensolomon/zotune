# Architecture

Zotune is a Zolai–English dictionary. The same HTML5 single-page application runs in
three places:

| Target | Audience | Shell |
| --- | --- | --- |
| Web (zotune.com) | Readers and testers, mostly on Android phones | Browser + service worker (installable PWA) |
| Desktop | Checkers and dataset maintainers on Windows, macOS, Linux | Tauri, frameless window |
| Phones | Readers on Android and iOS | Tauri, the same shell |
| Development | Maintainers | `npm run serve` (Node stdlib static server) |

The application code in `app/` never depends on the shell. What only an app can do
(window controls, OS deep links) is reached through a small, optional bridge,
`window.zotune`, which the shell puts in the page (`src-tauri/bridge.js`). When the
bridge is absent the app behaves as a website.

Rationale: most readers and testers use Android phones. One web codebase keeps
phone and desktop behaviour identical; Tauri gives it a native window on the
desktop and an app on Android and iOS from the same shell, using the system's own
webview (installers of a few MB, where Electron's were about 100 MB and had no
phone build).

## Repository layout

```
app/                    the SPA (runs as-is in development; bundled for release)
  index.html            shell: header, view outlet
  css/app.css           design tokens and components
  js/main.js            boot: router, header, status, service worker
  js/router.js          History API router with deep links
  js/store.js           IndexedDB wrapper (shared by window and workers)
  js/search-client.js   promise-based RPC to the search worker
  js/actions.js         bookmark, like, helpful/correct votes, proposals → outbox
  js/text.js            Zolai/English normalisation (shared by window and workers)
  js/cite.js            reader for the dictionary tables (shared, unit-tested)
  js/workers/           background workers (dataset load, indexing, search)
  js/views/             one module per route
  js/components/        header, search field, footer, window controls
  data/source.json      which version of the dictionary tables to read
  data/books.json       Bible book names for verse references
  sw.js                 service worker (web only)
worker/                 the Cloudflare Worker: serves the build, answers /api
shared/                 code the app and the Worker both use (errors)
assets/db/migrations/   tables of the D1 database, applied by hand
wrangler.toml           the Worker's three environments: local, beta, live
src-tauri/              the apps' shell (Rust): window, links, bridge.js
assets/icons/           sources of the apps' icons (assets/icons/README.md)
scripts/serve.mjs       development server with SPA fallback (--dist serves the build)
scripts/build.mjs       production build into dist/web (docs/releasing.md)
tests/                  node:test unit tests
docs/                   this document
```

No framework and no runtime dependencies. esbuild (the release build) and the
Tauri command line (the apps) are the only development dependencies.

## Front end

### Routing and deep links

Routes are real paths handled by the History API:

| Path | View |
| --- | --- |
| `/` | Home |
| `/definition` | Definition page with no query (how-to help) |
| `/definition/{word}` | Definition of a word (`{word}` is URL-encoded) |
| `/about` | About |
| `/settings` | Appearance, bookmarks and likes, the dictionary on this device, suggestions and pending changes (`/me` leads here) |
| `/workspace` | The workspace for signed-in members (`docs/workspace.md`) |
| `/contact` | The form that writes to the team |
| `/workspace/entry/{id}` | Proposal editor for one entry |

- Web: a path that is not a file gets `index.html`. On Cloudflare the Worker
  does this (`worker/index.js`, `asset()`): an app page gets the page, a
  missing file a 404, so a page open across a release is never handed the
  page in place of a script. `scripts/serve.mjs` serves the page locally.
- Hash form: `/#/definition/itna` is rewritten to `/definition/itna` before the
  first render, and again when such a hash is typed later, so both forms always
  open the same page, even on a host without the fallback. A hash without the
  leading slash (`/settings#words`) is an in-page anchor and is left alone.
- Desktop: the window loads `app://zotune/…` from a privileged custom scheme
  whose handler applies the same fallback, so paths and `pushState` work exactly as
  on the web. `file://` is not used because it breaks absolute paths and module
  workers.
- OS links: `zotune://definition/itna` opens the desktop app at that route
  (single-instance lock; `open-url` on macOS, `second-instance` elsewhere).
- Hidden navigation (no visible UI): `[` and `]` step to the previous and next
  headword, `/` focuses search.

### Background work

The dictionary is owned by a module worker (`js/workers/data.worker.js`):

1. On start it reads `data/source.json` to learn which version of the tables to
   use, then loads each table of the active tier from IndexedDB, or downloads it
   when that version is not stored yet.
2. It parses the tables, assembles the model and builds the search index, all off
   the main thread.
3. It answers `suggest`, `resolve`, `entry`, `neighbours`, `info` and
   `downloadExamples` requests.

The window talks to it through `search-client.js` (request ids + promises). The UI
never blocks on downloading, parsing or indexing. Status (`loading` with progress,
`ready`, `error`) is broadcast to the header indicator.

Dedicated workers are used rather than `SharedWorker`, which is unreliable on
Android browsers. Several tabs each run their own worker against the same
IndexedDB database.

### Search

- One input, no language switch. Each query is matched against Zolai headwords,
  alternative spellings and English glosses at the same time; results carry the
  side they matched on.
- Normalisation (`text.js`): lower case, Unicode NFKD with combining marks
  removed, curly quotes folded. Hyphens and spaces are removed for the matching
  key, so `amaute`, `amau te` and `amau-te` find the same rows while the data keeps
  the written form.
- Index: sorted array of `[key, wordId, side, text]` with binary-search prefix
  lookup. Exact matches rank first, then headword, variant spelling, English term.
- Spellings that differ only in capitals are one result when they mean the
  same: they share an English term written alike, and neither is only a name
  (`dawimangpa` and `Dawimangpa`; 408 such spellings in October 2026). The word
  is shown under the spelling with the fewest capitals, with the other spellings
  under "Also written", and their meanings together without repeats.
- Spellings that differ only in capitals and mean different things stay apart
  and point at each other: `Pasian` (God) and `pasian` (god), `Adah` (a name)
  and `adah` (addled egg). A query written exactly like one of them opens that
  one; otherwise matching ignores case.
- English irregular forms (`lang/eng/form`) reduce a query such as `ran` to `run`
  when nothing matches the form itself.

### Kinds of query

`js/query.js` reads a query before any lookup and each kind gets its own page,
so no search ends in a bare "not found":

| Kind | Answer |
| --- | --- |
| Word that is a headword (or an English term, or an English form of one) | The entry |
| Word that is not | Nearest spellings (edit distance 1–2), English forms and WordNet meanings, readings of its parts, words that start the same way, and a way to suggest it |
| Phrase (2–4 words) or sentence | Each word with its meaning, and sentences from the examples that contain it |
| Number | Its English number words and their Zolai |
| Another script (Myanmar, Devanagari, …) | What the dictionary reads, and that other languages are planned |
| Web or email address | A short explanation |
| Symbols | Left out, and the page says so |

The empty definition page is a guide: a word of the day, ways to search with
live examples taken from the data, recent words for a returning reader, and one
draft meaning to check. Words of the day are reviewed, native-looking words (no
loanword origin, none of the letters j, q, r, x, y), chosen by date.

### Persistent storage

IndexedDB database `zotune`, version 1:

| Store | Key | Holds |
| --- | --- | --- |
| `meta` | name | active table version, downloaded tiers |
| `files` | `[ref, path]` | table files as downloaded, one row per version and file |
| `marks` | `[kind, entryId]` | bookmarks and likes (`kind` = `bookmark`, `like`) |
| `votes` | `[kind, senseId]` | helpful / correct votes (`yes`, `no`) |
| `outbox` | auto id | actions waiting to be sent to the server |

`navigator.storage.persist()` is requested after the first bookmark, like or vote,
so the browser does not evict user data under storage pressure.

Every user action is applied locally first and then queued in `outbox`. The app is
fully usable offline; sending happens when an API is configured and the device is
online. Until the backend exists the outbox only fills; it is visible under `/me`.

### Styling

Plain CSS with custom properties. Rules carried over from the approved mockups:

- White background everywhere; no tinted page backgrounds.
- 2px band in the Tedim puan colour at the top.
- Header and footer span the full width; content is left-aligned with a max width.
  Header, body and footer share the same side gutter.
- Shared header on every page: menu (Home, Definition, About) on the left, icons
  only (status, user) on the right.
- Definition pages pin the logo + search bar under the header and add a shadow when
  scrolled. The menu row scrolls away.
- Search field: icon only, no "Search" or "Look up" button.
- Soft corners: inputs and menu items 8px.
- Footer on every page except Home.
- Logo: `app/assets/logo.svg` (the approved wordmark). Favicon and app icons:
  `app/assets/favicon.svg` (Zosia mark).
- Fonts are self-hosted (Figtree for UI, Source Serif 4 for Zolai headwords and
  examples) so the desktop app and offline web work without network access.

## The apps (Tauri)

One shell, `src-tauri/`, for Windows, macOS, Linux, Android and iOS. It shows the
release build of `app/` (`dist/web`, the files the website serves) and nothing
else.

- Identifier `com.zotune.app` on every system, the stores included.
- The page reaches the shell only through `window.zotune` (`src-tauri/bridge.js`,
  run before the page's own scripts). It carries `platform` (Node's names:
  `darwin`, `win32`, `linux`, `android`, `ios`), `kind` (`desktop` or `mobile`),
  `frame`, the window's buttons, moving the window by the top bar, and the
  `zotune://` links the app was opened with. Nothing else of the system is
  exposed; `capabilities/` grants exactly those calls.
- Window: no title bar on Windows and Linux, where the page draws minimise,
  maximise and close; on macOS the system's buttons stay, over the bar. The top
  bar moves the window and a double press on it maximises (WebKitGTK and
  WebView2 ignore CSS `app-region`, so the bridge asks the shell to move the
  window). Size and place are kept between runs.
- Navigation: the window stays on the app's own origin. http and https links,
  and anything opened in a new window, go to the system browser; any other
  address goes nowhere (`src/policy.rs`, tested by `cargo test`).
- Links: `zotune://definition/itna` opens `/definition/itna`, on every system. A
  link clicked while the app is open goes to the open window (one copy only on the
  desktop). Links that would open the app from `https://zotune.com/…` (Android
  App Links, iOS universal links) need files served by the site and are not set
  up yet.
- Phones: the page draws under the status bar and the home indicator and keeps
  its top bar and its end clear of them (`env(safe-area-inset-*)`). Not yet run
  on a device; CI compiles both.
- The service worker is web only.
- Security: the page's own Content Security Policy applies (it allows the shell's
  IPC, `ipc:` and `http://ipc.localhost`); the shell adds none of its own.
- The desktop apps are not signed yet and do not update themselves: both need
  keys (open decision 4). Tauri's updater can be added then, as Lai Siangtho has it.

## Back end (Cloudflare)

Built as MyOrdbok's is, piece by piece. In place now:

- **One Worker per site** (`wrangler.toml`): `zotune-beta` at beta.zotune.com,
  deployed from `dev` on every push, and `zotune-live` at zotune.com, deployed
  from `master`. Each serves the build and answers `/api/*` on its own
  origin, so the page needs no cross-origin requests and no second domain.
- **One database** for both, D1 `zotune` (binding `APP`). Beta runs newer code
  against the data live reads, so a migration only adds; it is applied by
  hand (`assets/db/migrations/README.md`).
- **`GET /api/health`**: the version deployed, the site and whether the
  database answers. Every error leaves as JSON with a stable code
  (`shared/errors.js`); the service worker never caches `/api`.
- Nothing runs on a self-hosted server.

- **Accounts** (`docs/accounts.md`): sign-in with Google, GitHub and Apple,
  sessions, and the levels member, editor, admin and owner.

- **Workspace** (`docs/workspace.md`): Overview, Contributions, Ratings,
  Inbox, Offline copy, Searches, Comments, Members, Notices, Settings, Tools.
- **Counting use** (`docs/usage.md`): the site's own, in Analytics Engine and D1.

- **Words before scripts**: `app/index.html` says what Zotune is and links
  to the privacy policy inside `<!--static-->`, and the build writes each
  page of `app/content/` as a file with its text in it (`/privacy` is
  `privacy.html`), for readers that run no scripts: link previews, and the
  crawler that checks the site for Google's sign-in. The app draws the same
  pages over them.
- **Home**: under the search box, this device's recent words and the words
  found most this week (`GET /api/searches/popular`).
- **Word of the day** (`worker/routes/today.js`, `app/js/today.js`): one
  headword a day, the same for everyone, on the home page with a way to
  share it. Picked from the `headwords` table by the day's own number; no
  table of days is kept.

- **Search engines** (`docs/search-engines.md`): each headword's page carries
  its title and one sentence, written by the Worker from the table
  `headwords`; a sitemap and `robots.txt`.
- **Rate limits** (`worker/lib/guard.js`): 120 requests a minute from one
  address for reading and counting, 30 for writing; on beta and live.

- **The apps** (`docs/apps.md`): they ask zotune.com through the shell, and
  are linked to an account by a code approved on the website.

Next: releasing the apps to the stores.

Planned pieces and what serves them:

| Need | Cloudflare piece |
| --- | --- |
| Relational data: users, votes, proposals, review state | D1 (`zotune`) |
| Mirror of the dictionary tables per version, email attachments, exports | R2 |
| Rate limits (in place: `worker/lib/guard.js`) | Workers rate limiting bindings |
| Contributions by email | Email Routing → Email Worker |

The public dictionary stays static: a reader never needs the API. The API is
for writing (votes, likes, suggestions, comments, messages), for sign-in,
for the workspace, and for what the site knows as a whole (the words
searched most, notices, a misspelling's right word).

## Contributions

Three ways in, one pipeline:

1. In the app: "Improve this entry" creates a structured proposal (fields, not free
   text), queued in the outbox and sent to the API.
2. Email: a message to a contributions address with a patch or Markdown file
   attached. The Email Worker stores the raw message in R2 and records a pending
   item in D1. Nothing in an email is executed.
3. Markdown files: a documented template (headword, part of speech, meaning,
   examples, source), so contributors who prefer text editors can write entries
   offline.

Core scripts (Python, stdlib only, dry run by default, `--apply` to commit):

- `inbox fetch`: pull pending items from R2/D1 into a local inbox folder.
- `inbox parse`: turn emails, patches and Markdown into cite markup (the
  `.cite` rows described under "Markup" in `Format.md`), reporting every line that
  cannot be parsed (fail fast, no guessing).
- `inbox check`: validate against the dataset rules, detect duplicates and spelling
  variants, and show a diff against current data.
- `inbox accept`: hand accepted rows to `python3 -m assist cite import` and mark the items
  done on the server.

These scripts sit next to the dataset tooling, so a contribution ends up in the
same files that maintainers edit.

## Bot protection — proposed, not implemented

Accounts are built (`docs/accounts.md`): sign-in with Google, GitHub or Apple, and
the levels member, editor, admin and owner. They replace the levels and the
passkey or email-link sign-in proposed below; what remains a proposal here is
the protection of writes (device keys, Turnstile, rate limits, weighted votes).

Goal: zero friction for genuine contributors; bots, spam and prompt testing filtered
out.

Trust grows with behaviour. There is no sign-up form or password.

| Level | How it is reached | Can do |
| --- | --- | --- |
| Reader | Opens the app | Read, search, bookmark and like locally |
| Device | First write action: an invisible Turnstile check plus a device key | Votes and likes counted, small rate limit |
| Contributor | Optional passkey or email link, at the moment a proposal is sent | Send proposals; votes weigh more |
| Reviewer | Promoted by a maintainer | Accept or reject proposals in the workspace |

- Device key: a non-extractable ECDSA key made with WebCrypto and kept in
  IndexedDB. Requests are signed, so a vote cannot be replayed or forged without the
  device. Clearing site data creates a new, untrusted device.
- Turnstile runs only when something is written, never while reading, and is
  invisible for most people.
- Rate limits per device, per IP range and per account; new devices get the
  smallest budget.
- Votes are recorded per device and weighted by trust level. One device cannot move
  a sense's status on its own.
- Every proposal goes to a review queue; nothing is published automatically.
- Prompt testing and injection: contributions are treated as data only. They are
  stored and displayed as text, never passed to a model or a shell as instructions.
  Any automated checking (including language models) receives them as quoted data
  with a fixed task. Proposals with links, very long text or text that looks like
  instructions are flagged for a reviewer.
- Honeypot fields and minimum time-to-submit on forms catch simple scripts.

## Dictionary data

Decision: the app reads the dictionary tables of `laisiangtho/bible/cite`
directly, in the format described by its `Format.md` and `configuration.json`.
There is no separate release file and no export step.

### Versions

- The app never reads the tables on `master`. `app/data/source.json` names a
  version: a commit id or a tag of the data repository. Changing that file is how
  a new version of the dictionary reaches readers.
- Files are fetched from `base` in `source.json`: GitHub's raw file host at that
  commit (`raw.githubusercontent.com/laisiangtho/bible/{ref}/cite/`), whose URL
  contains the version and is therefore immutable. jsDelivr's GitHub mirror was
  tried first and refused the larger tables (from `sense.tsv`, 2.8 MB, upwards).
  The Cloudflare back end can take over the same role later (R2 behind
  `zotune.com`) without changing the reader.
- `configuration.json` of that version acts as the manifest. Its `version` must
  equal `format` in `source.json`; any other value stops the app with a message
  naming both numbers. A table whose header differs from the columns listed in the
  configuration stops the app the same way. Nothing is guessed.
- Downloaded files are stored per version. A new version is activated only after
  all files of its tier are stored and parsed; until then the previous version
  stays in use, also offline. Older versions are deleted after a successful switch.

### Tiers

Compressed sizes as measured on the tables in October 2026:

| Tier | Tables | Download | Loaded |
| --- | --- | --- | --- |
| Core | `configuration.json`, `word`, `sense`, `relation`, `lang/eng/gloss`, `lang/eng/link`, `lang/eng/form` | ≈ 3.5 MB | On first open, every device |
| Examples | `usage`, `example`, `lang/eng/translation` | ≈ 6–7 MB | Desktop: at once. Web: on request (Workspace), later per word from the back end |
| English lexicon | `lang/eng/concept`, `lang/eng/sense`, `lang/eng/relation`, `lang/eng/equivalent` | ≈ 4.5 MB | Desktop: at once. Web: the first time an English word is not found |

- The core tier gives offline search and every meaning on any phone.
- Example sentences on the web: until the back end exists, a reader can download
  the examples tier from the Workspace. With the back end, a Worker reads the same
  tables at the same version and returns the examples of one word; the app keeps
  what it has shown. Offline, examples are then available for the words opened
  before.
- What readers never see is dropped while parsing: retired words and senses, and
  editor notes (`note.tsv` is not downloaded).

### English words in other forms

An English query that matches no term is reduced before anything else is
tried: irregular forms (`lang/eng/form`, `ran` → `run`), then regular endings in
up to two steps (`lovings` → `loving` → `love`, `activities` → `activity` →
`active`). With the English lexicon loaded, shorter words it derives from are
added (`creatures` → `creature` → `create`). The first root with a Zolai term
opens; the page says which root was used. When no root has a Zolai term, the
page lists the roots with their WordNet meanings and the Zolai senses linked to
those meanings through `lang/eng/equivalent`.

### Measured cost and follow-ups

On a desktop CPU the core tier parses and indexes in about 1.3 s and keeps about
100 MB in the worker (model 80 MB, index 20 MB). Phones will be slower. The work
is repeated on every cold start because only the table files are stored.

Follow-ups, to be measured on a low-end Android phone first:

- Store the built index (and model) in IndexedDB per version, so a cold start
  reads it back instead of rebuilding.
- Keep the table text plus row offsets and decode rows on demand, which would
  bring the model well under 30 MB.

### Mapping to the screen

| Screen | Table and column |
| --- | --- |
| Headword | `word.spelling` |
| Kind of word | `sense.type`, named by `configuration.json` `type` |
| Meaning | `lang/eng/gloss.terms` (as the gloss) and `definition` (as prose) |
| Remark | `lang/eng/gloss.text` |
| Similar, opposite, built from, joins, also written, grades | `relation.kind` `s`, `a`, `b`, `j`, `v`, `g` |
| Part of (redirect) | `relation.kind` `see` from the word |
| Status | `sense.status`, named by `configuration.json` `status.sense` |
| Found in | `sense.source`: Bible verses by book name (`data/books.json`), other sources by their name in `configuration.json` |
| Examples | `usage` → `example.text` with the keyword marked by word position, and `lang/eng/translation.text` |
| Links in prose | `<word>` and `<word.n>` become links; `{text}` is shown as Zolai |

## Open decisions

1. Contributor identity: passkeys only, email link only, or both.
2. Vote outcome: how many trusted "correct" votes move a sense from draft to
   reviewed, and whether a single "no" from a reviewer overrides them.
3. Email contributions: one public address, or per-contributor addresses.
4. App distribution: unsigned desktop builds for a small group of checkers first, or
   signed installers from the start; and when the Android and iOS apps go to the
   stores' test tracks.

# Changelog

Versions are written **vYY.MM.DD.N**: the date of the release and N, the build
number. From December 2026 the build number is one counter for the web and the
apps that goes up with every version and never starts again (v26.12.30.3 follows
v26.10.18.2); before that, N counted the releases of each day. `package.json`
holds the version as YY.MM.DD+N (`26.12.30+3`); README.md, "Versions", has the
other forms.

A new version is made with `node scripts/version.mjs --note "…" --apply`; without
`--apply` the script only shows the next version.

## What zotune does

### Looking up words
- One search box for Zolai and English, with no language switch.
- Words written joined, split or with a hyphen are found either way (itna, it na).
- Spellings that differ only in capitals and mean the same are one word
  (dawimangpa, Dawimangpa); those that mean different things point at each other
  (Pasian, God; pasian, god).
- English words in other forms open the Zolai for their root (loves → love,
  creatures → creature), using irregular forms, regular endings and Open English
  WordNet.
- Suggestions while typing, and on entering the box: recent words and words of
  the day.
- A query is read before it is looked up, and every kind gets a useful answer:
  - a word that is not a headword: nearest spellings, English forms and WordNet
    meanings, readings of its parts, words that start the same way;
  - a phrase or sentence: each word with its meaning, and example sentences that
    contain it;
  - a number: its English number words and their Zolai;
  - another script or a web address: what the dictionary reads instead;
  - symbols are left out, and the page says so.

### Definitions
- Meanings grouped by kind of word, with terms, explanation and remarks.
- How a word is built: base and suffix, joined words, a word written twice, and
  spelling notes from the patterns; otherwise a marked automatic reading.
- Other spellings, words built on the word, and words and phrases that contain it.
- Example sentences with the word marked, more on request and fewer again.
- Status of every meaning (low, draft, reviewed, confirmed, disputed), sources
  with Tedim Bible book names, origin and subject.
- For an English query, every Zolai word that has that English term.

### Taking part
- Bookmark and Like on every word.
- "Is this meaning correct?" and "Did it help you?" on every meaning.
- Suggest a change to an entry, or a new word.
- Everything is kept on the device first and queued until the zotune server is
  connected.

### Reading anywhere
- Works offline once the dictionary is downloaded; the core tables are about
  3.5 MB, example sentences and the English lexicon download when needed.
- The dictionary tables of laisiangtho/bible are read directly, at a pinned
  version; a new version is used only once it is fully downloaded.
- Light, dark and automatic themes.
- Every screen has its own address (/definition/itna); the desktop app also opens
  zotune:// links.
- A guide on the empty definition page that fits first-time and returning readers.
- Settings for appearance, bookmarks and likes, downloads and suggestions.

### Apps
- The same app on Windows, macOS and Linux (Tauri): a frameless window with its own
  window controls; macOS keeps its native buttons. The top bar moves the window.
- Android and iOS apps from the same shell (built in CI; not yet in the stores).
- zotune:// links open the app at that page.

## Versions

### v27.01.02.25 — 2027-01-02

- The workspace's icons are MyOrdbok's own; in the apps: no zoom and a tap felt on phones, and an update screen for a build the site no longer serves

### v27.01.02.24 — 2027-01-02

- Word of the day on the home page; Tools gains the stores: Play status, releases and listing, App Store status, listing, review and release; the store texts in store/

### v27.01.02.23 — 2027-01-02

- Every workspace section as MyOrdbok's: Overview, Suggestions and Contributions, Comments, Searches, Ratings, Offline copy, Inbox, Members, Notices, Settings and Account

### v27.01.02.22 — 2027-01-02

- The workspace's frame and Tools as MyOrdbok's: the list's head with filter groups, overflow and Reset, a resizable list, the rail's overflow and Collapse; Tools builds a command that the Run workflow runs

### v27.01.02.21 — 2027-01-02

- The desktop apps keep themselves current, as Lai Siangtho's: signed installers on a GitHub release, and Check for updates in Settings

### v27.01.02.20 — 2027-01-02

- As MyOrdbok: on iOS the website's sign-in opens in Apple's sheet over the app; the Play bundle can be put on a track from the workflow

### v27.01.02.19 — 2027-01-02

- A workflow that builds the apps for people: a test APK, the Play bundle, TestFlight, the desktop installers

### v27.01.02.18 — 2027-01-02

- The apps talk to zotune.com and are linked to an account by a code approved on the website

### v27.01.01.17 — 2027-01-01

- A careful run: a dead link, an abusable list, unsafe paths, a tight limit and a stale row fixed; the terms, cookies and privacy pages and the release guide brought up to date; Tools says when the headwords are due

### v27.01.01.16 — 2027-01-01

- A misspelling can be given its right spelling, and readers are shown the way; two faults at a phone's width

### v27.01.01.15 — 2027-01-01

- A page per headword for search engines, a sitemap and robots.txt; rate limits on the API

### v27.01.01.14 — 2027-01-01

- The site names itself Zotune in one way: the page's metadata, the manifest, the logo's name and the home page's line

### v27.01.01.13 — 2027-01-01

- A quieter entry: meanings first, sections under a rule, small answers, one line of facts; plain words in the top navigation

### v27.01.01.12 — 2027-01-01

- Corners as MyOrdbok's: the search field, buttons and chips are pills

### v27.01.01.11 — 2027-01-01

- The footer as MyOrdbok's: a plain band without a rule, and none on the home page

### v27.01.01.10 — 2027-01-01

- The workspace laid out as MyOrdbok's; comments, the footer, the home lists and the search field as MyOrdbok's; the privacy page and the pages' words for readers without scripts

### v26.12.31.9 — 2026-12-31

- The workspace's other sections: the site's own counting, Contributions, Ratings, Searches, Comments, Inbox, Notices, Tools and the Offline copy

### v26.12.31.8 — 2026-12-31

- The workspace: Overview, Members and Settings, as MyOrdbok

### v26.12.31.7 — 2026-12-31

- The person button in the header opens a panel, as MyOrdbok's does: sign in with Google, GitHub or Apple and come back to the page in view; signed in, who and at what level, sign out, add another way to sign in, and the theme. Settings shows the same card.
- An account can be deleted by its member, behind a typed confirmation; the only owner cannot.

### v26.12.31.6 — 2026-12-31

- The sign-in buttons work: a click on them now reaches the server instead of the page's own router, which answered "This page does not exist".

### v26.12.31.5 — 2026-12-31

- Sign in with Google, GitHub or Apple from Settings → Account, as MyOrdbok does it: one account across providers by verified email, sessions of 30 days kept only as hashes, and the levels member, editor, admin and owner. The header shows the member's picture.
- Settings opens at once while the dictionary is still loading.
- A Database workflow on the Actions tab applies migrations and gives a member a level, as a dry run unless apply is ticked.

### v26.12.31.4 — 2026-12-31

- Google Analytics is gone: nothing is sent to Google, no consent card, no statistics switch in Settings or reminder in the header. The choice and the cookies it left in a browser are removed on the next visit. Privacy and Cookies say so.

### v26.12.31.3 — 2026-12-31

- The site is served by a Cloudflare Worker that also answers /api (first route: /api/health), built as MyOrdbok's is. Every push to dev deploys to beta.zotune.com and master to zotune.com, two Workers on one database; the release: web commits are gone.
- The service worker never answers the API from its cache; a missing file is a 404 instead of the app page.

### v26.10.18.2 — 2026-10-18

- About has a "Support zotune" section with Donate with PayPal and GitHub Sponsor, set in a soft panel as an invitation rather than an advert; both open in a new tab. The links to Privacy, Terms, Cookies and Credits there are gone, since the footer has them.

### v26.10.18.1 — 2026-10-18

- The side column of a definition reads as a summary: the entry at a glance in a plain sentence, the English words that find it, and how many meanings are checked (with a short explanation). A list of meanings appears only for entries with four or more.
- While the search box is in use, the page behind it is lightly blurred under a soft veil instead of darkened, and the box keeps a gentle shadow.

### v26.10.17.10 — 2026-10-17

- A Credits page (/credits): an introduction written in app/content/credits.md, then every source the dictionary names, with its credit, owner, licence or permission and website, read from the dictionary's configuration.
- The source under an example is a short tag (Zomi Daily, PKKL p. 15, Late 45:15) that opens its credit on /credits; sources under "Found in" link there too.

### v26.10.17.9 — 2026-10-17

- The side column of a definition summarises the entry: with several meanings it lists them by part of speech, each linking to its place on the page. It never grows taller than the entry: meaning lines give way first (with a count of those left out), then the English words. More than 12 English words end in a +N button that shows the rest.
- Similar and opposite words are one row each, without a frame; chips in the side column have no border; the "Check this meaning" panel is lighter.
- Links to a part of the page in view only scroll; the page is not rendered again.

### v26.10.17.8 — 2026-10-17

- Similar and opposite words have a panel of their own under each meaning: each word as a chip with its meaning (and a +N count when terms are left out), similar marked ≈ and opposite ↔.
- Examples are set in the plain typeface with a thin rule at the left, so they no longer look like the meaning (which stays serif).
- The helpful and correct questions sit in a light panel titled "Check this meaning", with the entry's status as a tag and a gentle lift on hover.

### v26.10.17.7 — 2026-10-17

- Example sources (Late 45:15, Zomi Daily…) are shown as small tags.
- In "How it is built", a part's meaning shows the terms that fit and a +N count for the rest; the full list is in the tooltip.
- After "No thanks" to usage statistics, a small chart button in the header reminds that they help; one click allows them, says so, and the button goes away. Never shown with Global Privacy Control or in the desktop app.

### v26.10.17.6 — 2026-10-17

- Privacy, Terms and Cookies are pages of their own (/privacy, /terms, /cookies), written as Markdown files in app/content and shown by a small reader in the app, with no dependency. Old About links lead there.
- The consent card is plainer: no icon, the title "Share usage statistics?" (distinct from About's "Help improve it"), and lighter rounded buttons.

### v26.10.17.5 — 2026-10-17

- The version is written only in package.json. The release build, npm run serve and the desktop app fill it into the page's application-name meta, and Settings reads it from there; app/version.json is gone.
- Usage statistics can be tested locally: with npm run serve the consent card and the switch work, and each event is printed in the browser console instead of being sent. ?analytics=send sends events marked as debug for GA's DebugView. Settings can show the consent card again.

### v26.10.17.4 — 2026-10-17

- Usage statistics with Google Analytics, only after consent: a card at the bottom right asks once (Allow / No thanks), Settings can change the choice, and the browser's Global Privacy Control signal keeps it off. Page views, searches (a single word and whether it was found; phrases and sentences without their text), bookmarks, likes and answers are counted; advertising features are off. Not used in the desktop app or in local development.
- About: the privacy and cookie text says what is collected and when.

### v26.10.17.3 — 2026-10-17

- Releases are built and deployed by GitHub Actions: a commit on master whose first line is "release: web" is tested, bundled with esbuild (hashed file names, generated service worker list) and deployed to Cloudflare. Other pushes only run the tests. Nothing built is committed.
- npm run build writes the production site to dist/web; npm run serve -- --dist serves it.

### v26.10.17.2 — 2026-10-17

- The logo on the home page and above definitions opens /definition, the guide to using the dictionary.

### v26.10.17.1 — 2026-10-17

- The page source shows which version was delivered: <meta name="application-name" content="zotune.com" data-version="…"> in index.html, kept current by scripts/version.mjs.

### v26.10.16.2 — 2026-10-16

- Links such as /definition/itna open directly on Cloudflare: wrangler.jsonc makes every address that is not a file load the app.
- /#/definition/itna opens the same page as /definition/itna, and the address changes to the plain form.

### v26.10.16.1 — 2026-10-16

- First numbered release, with everything listed above.
- Includes the work after the first merge (pull request #1 was merged with the
  first three commits only): the zotune.com wordmark, reading the real
  dictionary tables, English roots, themes, query kinds, the guide, Settings,
  and one result for spellings that differ only in capitals.

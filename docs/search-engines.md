# Search engines and link previews

The app builds its pages in the browser and keeps the dictionary on the
reader's device. A reader that runs no scripts (most crawlers, every link
preview, the checker behind Google's sign-in) would get the same empty page
for every address. The Worker and the build put the words in first; the app
then draws the same page over them.

| Address | What a reader without scripts gets | Made by |
|---|---|---|
| `/` | What Zotune is, and links to About, Privacy, Terms, Contact | `app/index.html`, inside `<!--static-->` |
| `/privacy`, `/terms`, `/cookies`, `/credits` | The page's whole text | `scripts/build.mjs`, one file per page of `app/content/` |
| `/definition/{word}`, a headword | Title `{word} in English — Zotune`, a description, the word and one line of its meanings, `rel="canonical"` | `worker/routes/page.js` from the table `headwords` |
| `/definition/{anything else}` | The app's page, marked `noindex` | `worker/routes/page.js` |
| `/sitemap.xml`, `/sitemap/{n}.xml` | Every headword once, 25,000 to a file; the site's own pages in the first | `worker/routes/page.js` |
| `/robots.txt` | Live: all but `/api/`, `/workspace`, `/settings`, and the sitemap. Beta and local: nothing | `worker/routes/page.js` |

Beta is never indexed: every file carries `X-Robots-Tag: noindex`, and its
`robots.txt` refuses all.

## The headwords

The table `headwords` (migration `0004_headwords.sql`) is a copy of the
dictionary's headwords: the matching key, the spelling, and one line of
meanings (`shared/summary.js`: the parts of speech once, the first two
wordings of each meaning, twelve at most). Spellings that differ only in
capitals or hyphens share one page and one address.

`scripts/headwords.mjs` fills it from the release named in
`app/data/source.json`, with the app's own reader of the tables:

```bash
node scripts/headwords.mjs                # dry run: downloads, counts, shows a few
node scripts/headwords.mjs --out x.sql    # also writes the SQL
node scripts/headwords.mjs --apply        # replaces the table in the database
```

Or from GitHub: Actions › Database › Run workflow › task `headwords`, tick
apply. **Run it after each data release** (whenever `app/data/source.json`
changes), once the migration is applied. Beta and live share the database,
so once is enough for both. It refuses to replace the table with fewer than
1,000 headwords.

A page is never refused for the table's sake. When it cannot be read (the
migration not applied) or the page's shell has changed shape, the app's page
goes out unfilled and the Worker logs `page_not_filled`. Until the table is
filled, every definition page is `noindex`.

## Telling Google

In Search Console, property `zotune.com`: Sitemaps › add `sitemap.xml`.

## Not done

An English word's page (`/definition/love`) is answered by the app from the
English lexicon on the device and is `noindex`: the server does not hold the
English side.

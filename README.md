# zotune

Zolai–English dictionary. One HTML5 app (vanilla JavaScript; the source runs as it is,
and a release is bundled with esbuild) that runs on the web, and as an app on
Windows, macOS, Linux, Android and iOS (Tauri).

## Run

```bash
npm install          # esbuild and the Tauri command line (development only); the app itself has no dependencies
npm run serve        # web app from the source, at http://127.0.0.1:5173/
npm run serve -- --cite ../bible/cite   # same, reading a local checkout of the tables
npm run build        # production build in dist/web (not committed)
npm run serve -- --dist                 # serves that build
npm run dev:api      # the build and the API as deployed, at http://127.0.0.1:8787/ (Worker, local database)
npm test             # unit tests (node:test), including a checked build
```

The apps need Rust and, for each system, what
[Tauri's prerequisites](https://v2.tauri.app/start/prerequisites/) list (on
Linux, WebKitGTK; for Android, the Android SDK and NDK; for iOS, Xcode).

```bash
npm run app          # the desktop app, on the development server
npm run app:build    # installers for this system, in src-tauri/target/release/bundle
npm run test:rust    # the shell's own tests
npx tauri android init && npm run app:icons && npm run app:android   # Android
npx tauri ios init && npm run app:ios                                # iOS, on a Mac
```

The Android and iOS projects are generated (`src-tauri/gen/`, not committed); CI
generates them in each run. `npm run app:icons` writes the icons into them
(`assets/icons/README.md`).

## Layout

| Path | Contents |
| --- | --- |
| `app/` | The single-page app: routes, views, workers, styles, fonts, icons |
| `app/data/source.json` | Version of the dictionary tables the app reads |
| `app/content/` | Privacy, Terms and Cookies, written in Markdown and shown at `/privacy`, `/terms`, `/cookies` (read by `app/js/markdown.js`, no dependency) |
| `src-tauri/` | The apps' shell (Rust): window, `zotune://` links, and `bridge.js`, the page's only way to it |
| `assets/icons/` | Sources of the apps' icons |
| `scripts/serve.mjs` | Development server with deep-link fallback |
| `scripts/build.mjs` | Production build (esbuild) into `dist/web` |
| `scripts/app-version.mjs`, `scripts/version.mjs` | The version's forms; stamping |
| `worker/`, `shared/`, `wrangler.toml` | The Cloudflare Worker: serves the build and answers `/api`; code shared with the app; its beta and live settings |
| `assets/db/migrations/` | Tables of the D1 database both sites share |
| `docs/accounts.md` | Sign-in (Google, GitHub, Apple), levels, and where the secrets are kept |
| `docs/workspace.md` | The workspace: its sections, who may change what, and its API |
| `docs/usage.md` | The site's own counting of its use, and how to set it up |
| `store/README.md` | The store listings: the texts and pictures Google Play and the App Store show |
| `docs/apps.md` | The apps: how they talk to the site, and linking an app to an account |
| `docs/search-engines.md` | What search engines read: a page per headword, the sitemap, and loading the headwords |
| `.github/workflows/` | `deploy.yml`: tests on every push, `dev` to beta, `master` to live; `apps.yml`: the apps; `database.yml`: migrations and levels, run by hand |
| `tests/` | Unit tests |
| `docs/architecture.md` | Architecture, back-end plan and open decisions |

## Dictionary data

The app reads the tables of [laisiangtho/bible/cite](https://github.com/laisiangtho/bible/tree/master/cite)
directly, at the version named in `app/data/source.json` (a commit id or tag).
Publishing a new version of the dictionary means changing `ref` there. See
`docs/architecture.md`, "Dictionary data", for tiers and offline behaviour.

## Versions

Versions are the date and a build number, vYY.MM.DD.N, as in Lai Siangtho:
v26.12.30.3 is build 3, made on 30 December 2026. The build number is one counter
for the web and every app; it goes up with every stamp and never starts again,
because the stores take a build number once and only higher ones after it.
Versions are listed in `CHANGELOG.md`, together with what the app does.

The version is written in one place, `package.json`, as `26.12.30+3`;
`node scripts/version.mjs --note "…" --apply` makes the next one and writes what
follows from it: `package-lock.json`, and `src-tauri/tauri.conf.json` (installers
`26.12.30`, the stores' build number `3`). The page shows `26.12.30.3`. Whoever
serves the page fills it into
`<meta name="application-name" content="zotune.com" data-version="…">`: the
release build (which the apps also carry) and `npm run serve`
(`scripts/app-version.mjs`). The page source therefore shows which version a
server delivered, and Settings reads it from there.

## Links

Every screen has its own URL, for example `/definition/itna`. `/#/definition/itna`
opens the same page and the address changes to the plain form. The apps also answer
`zotune://definition/itna`.

Keyboard: `/` focuses search; on a definition, `[` and `]` go to the previous and
next word.

## Deploy

Work happens on `dev`. Every push to `dev` is tested, built and deployed to
https://beta.zotune.com; a push to `master` goes to https://zotune.com once
live deploys are switched on. Both sites are Cloudflare Workers on one
database. The Worker gives every address that is not a file the app page, so
links like `/definition/itna` open directly. Steps and one-time setup:
`docs/releasing.md`.

## Fonts

Figtree and Source Serif 4 are bundled under the SIL Open Font License
(`app/fonts/OFL-*.txt`).

# Releasing

The source in `app/` runs as it is during development. A deploy builds it
(`npm run build`, esbuild) and uploads the build with the Worker
(`worker/`), which serves the files and answers `/api`. Nothing built is
committed: `dist/` is ignored, and the workflow builds inside its own run.

## Branches and sites

| Branch | Site | Worker | Deployed |
|---|---|---|---|
| `dev` | beta.zotune.com | `zotune-beta` | on every push |
| `master` | zotune.com | `zotune-live` | on every push, once repository variable `LIVE_ENABLED` is `true` |

Work happens on `dev`, which is always ahead of `master`. Beta therefore
shows what live will be. The two Workers run different code on **one**
database (`zotune`, D1): beta never has data of its own.

`.github/workflows/deploy.yml` tests every push and pull request, then
deploys. `apps.yml` builds and checks the apps beside it.

## Day to day

| Command | Does |
|---|---|
| `npm run serve` | Serves the source in `app/`; edit and reload. No API. |
| `npm run dev:api` | Builds, then runs the Worker locally at http://127.0.0.1:8787/ with a local database: the site and `/api` as deployed. |
| `npm test` | Unit tests, including a build checked file by file and the Worker's routes. |
| `npm run build` | Writes the production site to `dist/web`. |
| `npm run build:beta` | The same, with `X-Robots-Tag: noindex` on every file. |
| `npm run serve -- --dist` | Serves `dist/web` without the Worker. |

`GET /api/health` on either site answers with the version deployed, the
site's name and whether the database answers.

## What the build does

- Bundles and minifies `js/main.js` and the data worker; minifies
  `js/theme.js` and `css/app.css`.
- Names each of these by a hash of its content (`main.4c14636c54.js`) and
  points `index.html` at the new names, so browsers can keep them for a year
  (`_headers`) and a release can never be mixed with an older one.
- Writes the service worker's cache name and file list. `app/sw.js` holds
  placeholders that the build replaces.
- Stops with the reason if any rewrite does not match exactly once.

Compression over the network is left to the host.

## Versions

```sh
node scripts/version.mjs --note "…" --apply
git commit -am "Version 26.12.31.3"
```

A version is stamped when a piece of work is finished, not for each deploy:
every push to `dev` deploys, whatever the version. README.md, "Versions",
has the version's forms.

## Going live

Merge `dev` into `master` (fast-forward) and push. With `LIVE_ENABLED` not
`true`, the push is tested and nothing is deployed.

Before the first live deploy:

1. `zotune.com` is still a Cloudflare Tunnel's hostname (its DNS record says
   auto-managed). Remove `zotune.com` from that tunnel's public hostnames
   (Networking → Tunnels), so the record goes: a Worker cannot take a domain
   while a DNS record of that name exists.
2. Repository → Settings → Secrets and variables → Actions → Variables:
   `LIVE_ENABLED` = `true`.

## One-time setup

1. **The database id.** `wrangler.toml` names the `zotune` database three
   times (local, beta, live) and needs its id, which is not a secret:
   Storage & databases → D1 → zotune, or `npx wrangler d1 list`. Until it is
   written in, the deploy stops and says so.
2. **Cloudflare API token** (My Profile → API Tokens → Create Token): start
   from the **Edit Cloudflare Workers** template and add **Account → D1 →
   Edit**. Account resources: only this account. Zone resources: only
   `zotune.com`. If the first deploy fails with a permission error while
   creating the custom domain, add **Zone → DNS → Edit**.
3. **GitHub secrets.** Repository → Settings → Secrets and variables →
   Actions: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **The address.** `beta.zotune.com` must be free before the first deploy:
   the earlier Worker `zotune` holds it as a custom domain. Workers & Pages →
   zotune → Domains → remove `beta.zotune.com` (or delete that Worker, which
   nothing else uses). `zotune-beta` then takes the name on its first deploy
   and makes the DNS record itself.
5. **Cloudflare's own Git build: off.** Releases arrive only from the
   workflow; Cloudflare builds nothing itself.
6. Recommended: GitHub environment **live** (created by the first live
   deploy; Settings → Environments) with required reviewers, so each live
   deploy waits for approval; and `master` protected from force pushes.

## The database

Tables are added by the files in `assets/db/migrations`. A deploy never
applies them, because both sites read the same database: **Actions →
Database → Run workflow** lists the ones not yet applied, and applies them
with **apply** ticked. Apply a migration before, or right after, the code
that uses it reaches beta; until then only the features that use its tables
fail. The same workflow gives a member a level (`docs/accounts.md`).

## The apps

`apps.yml` builds the Linux app on every push, and compiles the Android and iOS apps
(advisory until they have run on a device). Publishing them waits for keys,
which only the owner can make:

1. **Android**: an upload keystore (`keytool -genkeypair …`), kept as the
   secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`;
   a Google Play developer account with the app `com.zotune.app`.
2. **iOS**: an Apple developer account; the App ID `com.zotune.app`, a
   distribution certificate, an App Store profile and an App Store Connect API
   key, as secrets.
3. **Desktop**: a key for Tauri's updater (`npx tauri signer generate`) if the
   apps are to update themselves; a Developer ID (macOS) and a code-signing
   certificate (Windows) if they are to open without a warning.

Lai Siangtho's `docs/releasing.md` has the same steps worked through; its
workflows are the model for the app releases here.

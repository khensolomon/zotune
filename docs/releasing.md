# Releasing

The source in `app/` runs as it is during development. A release builds it
(`npm run build`, esbuild) and deploys the build. Nothing built is committed:
`dist/` is ignored, and the release workflow builds inside its own run.

## Day to day

| Command | Does |
|---|---|
| `npm run serve` | Serves the source in `app/`; edit and reload. |
| `npm test` | Unit tests, including a build checked file by file. |
| `npm run build` | Writes the production site to `dist/web`. |
| `npm run serve -- --dist` | Serves `dist/web`, exactly what a release deploys. |
| `npm run release:plan` | Shows what the last commit would release. |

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

## Making a release

```sh
node scripts/version.mjs --note "…" --apply
git commit -am "release: web 26.12.30.3"
```

The commit reaches master either pushed directly or as a pull request merged
with **Squash and merge** and titled `release: web …` (the title becomes the
commit message). A merge commit (`Merge pull request #…`) releases nothing.
**Actions → release → Run workflow** releases the current master without a
special commit.

| First line | Releases |
|---|---|
| `release: web` | Tests, build, deploy to Cloudflare |
| `release: desktop` | Not set up yet (the apps need signing keys, below); the plan stops with that reason |
| `release: all` | Both; stops for the same reason until desktop is set up |

A version written after the target must be the stamped one. The version is
the one in `package.json`; `package-lock.json` and `src-tauri/tauri.conf.json`
must agree and `CHANGELOG.md` must have a section for it. The build writes it into the page. Other pushes, a README change included,
only run the tests; they never deploy.

## One-time setup

1. **Cloudflare API token**, owned by the account, with only what a deploy
   needs: **Workers: Editor** scoped to the `zotune` Worker (creating the
   Worker on a first deploy needs **Workers: Admin** instead). On the older
   permission list this is Account → Workers Scripts → Edit. No routes
   permission is needed: `wrangler.jsonc` sets no routes or domains. The
   **Edit Cloudflare Workers** template grants far more (KV, R2, Pages,
   routes) and is not needed.
2. **Account ID.** Shown on the Workers & Pages overview.
3. **GitHub secrets.** Repository → Settings → Secrets and variables →
   Actions: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. **Live check (optional).** Repository variable `SITE_URL`. After
   deploying, the workflow reads that page and requires its
   `application-name` meta to carry the released version; it retries for a
   minute while the old version is still served. Use the Worker's
   workers.dev address (`https://zotune.<subdomain>.workers.dev`, printed by
   the deploy step). A custom domain behind Cloudflare bot protection answers
   GitHub's machines with 403; the check then stops at once and says so,
   while the deploy itself has succeeded.
5. **Cloudflare's own Git build: off.** Workers & Pages → the project →
   Settings → Build: disconnect the repository. Releases arrive only from the
   workflow; Cloudflare builds nothing itself. The Worker name in
   `wrangler.jsonc` (`zotune`) must match the project's name.

## The addresses

One Worker, `zotune`, serves the site, and one set of data stands behind it:
`beta.zotune.com` now, `zotune.com` when the site is opened to everyone. Both
names point at the same Worker; there is no second deployment and, once the API
exists, no second database.

`beta.zotune.com` has no DNS record of its own: the wildcard `*.zotune.com`
sends it to a Cloudflare Tunnel, which answers Error 1033 whenever the server
behind it is off. To put it on the Worker, once:

1. **Workers & Pages → zotune → Settings → Domains & Routes → Add → Custom
   domain**: `beta.zotune.com`. Cloudflare makes a record for that exact
   name, which wins over the wildcard, and its certificate.
2. Optional: on the same page, remove the custom domain `*.beta.zotune.com`.
   It covers only names under beta (`x.beta.zotune.com`), never
   `beta.zotune.com` itself, and nothing uses them.
3. Optional: repository variable `SITE_URL` = `https://beta.zotune.com`, if
   the bot protection on that name lets GitHub's machines read the page (see
   step 4 of the one-time setup).

`zotune.com` itself is still a tunnel's hostname (its record says
auto-managed). When the site opens to everyone: remove `zotune.com` from that
tunnel's public hostnames in Zero Trust → Networks → Tunnels, then add it as a
custom domain of the Worker as in step 1.

The custom domain is kept in the dashboard rather than in `wrangler.jsonc`, so
the deploy token needs no permission on the zone.

## The apps

CI builds the Linux app on every push, and compiles the Android and iOS apps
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
workflows are the model for `release: desktop` and a mobile release here.

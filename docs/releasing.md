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

Live follows `master`. To release what beta shows:

1. Apply any migration not yet applied, and load the headwords if the data
   release changed (The database, below). Both sites share the database, so
   live must not get code that needs a table it lacks.
2. Merge `dev` into `master`. A pull request merged on GitHub makes a merge
   commit, which puts `master` one commit ahead: bring `dev` level again
   (`git merge --ff-only origin/master` on `dev`, then push) before more work.
3. Watch **Actions → Test and deploy** for the run on `master`.
4. `GET https://zotune.com/api/health` names the version now live.

With repository variable `LIVE_ENABLED` not `true`, a push to `master` is
tested and nothing is deployed. A bad version on live is put back from
**Workers & Pages → zotune-live → Deployments**.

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

## Tools: one command, run on GitHub

As MyOrdbok's: every job done by hand is a command, described once in
`shared/commands.js`. **Workspace → Tools** builds the command line from a
form; **Actions → Run → Run workflow** (`run.yml`) takes the line in its
Command box, checks it word by word (`scripts/run.mjs plan`) and runs it.
The workspace holds no key to GitHub or the stores. `node scripts/run.mjs
list` prints every command.

| Command | Does |
|---|---|
| `database migrations [--apply]` | Lists the migrations not yet applied; with `--apply`, applies them |
| `database headwords [--apply]` | Loads the dictionary's headwords for search engines (`docs/search-engines.md`) |
| `database grant --email … --role … [--apply]` | Gives a member a level (`docs/accounts.md`) |
| `google status` | What every Play track holds |
| `google build apk` | A test APK |
| `google build bundle [--track …] [--notes …] [--apply]` | The Play bundle; with `--apply`, onto the track |
| `google release promote --from … --to … [--code …] [--rollout …] [--notes …] [--apply]` | A tested release onto another track |
| `google release rollout|halt|resume --track … [--apply]` | Widen, stop or resume a staged rollout |
| `google listing [--part …] [--language …] [--apply]` | The Play listing from `store/play/` (`store/README.md`) |
| `apple status` | The App Store versions and the newest builds |
| `apple build testflight [--apply]` | The iOS app; with `--apply`, to TestFlight |
| `apple listing [--part …] [--apply]` | The version being prepared, from `store/app-store/` |
| `apple review build [--build …] [--apply]` | Chooses the build for the version being prepared |
| `apple review submit [--release …] [--apply]` | Sends the version for review |
| `apple release [--apply]` | Releases the approved version |
| `desktop build [--apply]` | The installers; with `--apply`, a GitHub release |

A command that changes something only shows what it would do without
`--apply` (Tools: Check only / Do it). Each run is titled by its command,
and Tools lists the recent runs with what each found, read from GitHub's
public API; the newest Google and Apple status also shows beside their forms.
A script is given only the secrets its command names. One command runs at a
time.

## The database

Tables are added by the files in `assets/db/migrations`. A deploy never
applies them, because both sites read the same database:
`database migrations --apply` does (before, or right after, the code that
uses them reaches beta). `database headwords --apply` is due after the first
`0004` migration and after every data release; Workspace → Tools says when.

The Database workflow (`database.yml`) does the same three jobs from a form
and stays for now; the Run workflow is the one Tools writes for.

## Worker secrets and settings

Set on each Worker (`zotune-beta`, `zotune-live`) under Settings → Variables
and Secrets, type **Secret**. Nothing secret is in the repository.

| Secret | For | Without it |
|---|---|---|
| `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET`, `APPLE_SIGNIN_KEY` | Sign-in (`docs/accounts.md`) | That provider is not offered |
| `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` | Reading the usage counts back (`docs/usage.md`) | Counts are written; the Overview says it cannot read them |

`wrangler.toml` holds the rest: the public client ids, the database, the
Analytics Engine dataset, the hourly trigger, and the rate limits
(`worker/lib/guard.js`; their `namespace_id`s are unique in the account).

## The apps

`apps.yml` proves on every push that the Linux, Android and iOS apps still
compile. `release.yml` builds them for people: started by the Run workflow
for the build commands above, or by hand (**Actions → Release the apps →
Run workflow**). Choose branch `master` for anything sent to a store.

| Build | Gives | Needs |
|---|---|---|
| `android-apk` | An APK to install on a phone for testing (artifact). Signed with a key made for that run: it cannot update an install from Play | Nothing |
| `android-play` | The signed bundle `zotune-play-….aab` (artifact); with **upload** ticked, put on the Play track chosen (`scripts/play-upload.mjs`) | Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`; for the upload, `GOOGLE_PLAY_ACCOUNT` (a Google service account's JSON key, given “Release apps to testing tracks” for the app in the Play Console, Users and permissions) |
| `ios-testflight` | The iOS app, built and signed; with **upload** ticked, sent to App Store Connect, where it reaches TestFlight | Secrets `APPLE_API_ISSUER`, `APPLE_API_KEY` (the key's id), `APPLE_API_KEY_P8` (the `.p8` file's text); the app record `com.zotune.app` in App Store Connect |
| `desktop` | The Linux, macOS and Windows installers (artifacts); with **upload** ticked, published as the GitHub release `v<version>` with the updater's `latest.json` | Secrets `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` |

A missing or wrong secret stops the run at its first step, naming it.

- The App Store Connect API key (Users and Access → Integrations → App Store
  Connect API, role App Manager) lets Xcode make the distribution
  certificate and profile itself; none is kept as a secret.
- The Apple team is `bundle.iOS.developmentTeam` in
  `src-tauri/tauri.conf.json`.
- A store takes a build number once. The number is the version's build
  (`27.01.02+18`: 18), so the next upload comes from a later version
  (`node scripts/version.mjs --apply`).
- The apps ask zotune.com only (`docs/apps.md`): what they need must be live
  before they are released.

- Play's API takes a bundle only after the app's first was uploaded in the
  Play Console by hand; a new service account can take a day to be known.

### Desktop updates

An installed desktop copy asks
`github.com/khensolomon/zotune/releases/latest/download/latest.json` when
**Settings › About › Check for updates** is pressed
(`src-tauri/src/update.rs`, as Lai Siangtho's). A newer version is installed
in place on Windows, macOS and from an AppImage; a `.deb` or `.rpm` belongs
to the system's packages, and its reader is given the release page.

- Each self-updating installer is signed with the updater's key while it is
  built; its public half is `plugins.updater.pubkey` in
  `src-tauri/tauri.conf.json`. A build signed with another key stops the run.
- **The private key and its password cannot be replaced.** Installed copies
  accept only updates signed with it: if it is lost, they never update again
  and every reader must install by hand.
- The release is made in one step, after every installer is built, and a
  tag that exists is an error, not an overwrite: stamp a new version first.
- A local `npm run app:build` needs the key too
  (`TAURI_SIGNING_PRIVATE_KEY` in the environment), or
  `--config '{"bundle":{"createUpdaterArtifacts":false}}'`.

The installers carry no system signature: macOS and Windows warn on first
open. That needs an Apple Developer ID certificate and a Windows
code-signing certificate.

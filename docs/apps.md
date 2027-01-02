# The apps

The Android, iOS and desktop apps (`src-tauri/`, Tauri 2, `com.zotune.app`)
run the same pages as the website, from files inside the app. They are not
served by the site, so what the site knows reaches them another way.

## Talking to the site

| | Website | App |
|---|---|---|
| Address asked | its own origin | `https://zotune.com` only (`app/js/api.js`, `SITE`) |
| Through | `fetch` | the shell's HTTP plugin (`tauri-plugin-http`), allowed `https://zotune.com/api/*` and nothing else (`src-tauri/capabilities/app.json`) |
| Says who it is | the session cookie | `X-Zotune-App: android/27.01.02+18`, and `Authorization: Bearer …` once linked |
| Writes are trusted because | the `Origin` is the site's | a page of another site cannot send that header (`worker/lib/guard.js`, `appOf`) |

With that, the apps do what the website does: likes, answers, suggestions,
comments, messages, notices, the words searched most, and the usage counts
under their own platform's name (`docs/usage.md`).

## Signing in: linking the app

The app signs in nowhere itself; the website does, and hands the app a
session of its own (`worker/routes/link.js`, as MyOrdbok's).

1. Settings › Sign in, in the app: `POST /api/link/start` gives a code
   (`ABCD-EFGH`) and a secret only the app holds.
2. The app shows the code and opens `zotune.com/link?code=…`: in the system
   browser, or on iOS in Apple's sign-in sheet over the app
   (`src-tauri/plugins/tauri-plugin-web-sheet`, ASWebAuthenticationSession),
   as MyOrdbok does and the App Store asks. The sheet shares Safari's
   sign-ins; the page, opened with `&sheet=1`, ends it on `zotune://linked`.
3. The member signs in there and chooses **Link this device**
   (`app/js/views/link.js`). Only a page of the website can approve.
4. The app, asking every four seconds with its secret
   (`POST /api/link/poll`), receives a token, once. The code is then spent.
5. The token is kept on the device (`zo:app-token`) and lasts a year.

A code lasts ten minutes. The account card on the website lists the linked
apps, each with **Sign it out**; signing out in the app ends only that app's
session.

## Only in the app

`app/js/app-shell.js`, as MyOrdbok's app does at its start:

| What | Where |
|---|---|
| The screen does not zoom (no pinch, no double tap); the text size follows the device's own setting | Phones and tablets |
| A light tap is felt on the controls that keep a choice: a like, an answer, a switch, a tab (`tauri-plugin-haptics`, `capabilities/mobile.json`) | Phones and tablets |
| A build older than the setting **Oldest app build still served** (`app.min`, Workspace → Settings → Apps) is asked to update, over everything (`shared/stores.js` has where) | Every app |
| Check for updates, under Settings › About (`docs/releasing.md`, Desktop updates) | Desktop |

The App Store's address is not in `shared/stores.js` yet: it carries the
number the app record is given there.

## What the app leaves to the website

The workspace, the providers' sign-in, adding another way to sign in, and
deleting the account: the app links to zotune.com for each, and the system
browser opens it (`src-tauri/src/policy.rs`).

## Not done

- Links to zotune.com opening in the installed app (Android App Links, iOS
  Universal Links).

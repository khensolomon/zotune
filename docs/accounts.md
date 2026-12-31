# Accounts

Sign-in and levels, built as MyOrdbok's are (`worker/routes/auth.js`,
`worker/lib/session.js`, `worker/lib/apple.js`, `shared/roles.js`).

## Signing in

Google, GitHub and Apple. A reader signs in from Settings → Account; reading
and searching need no account.

| Route | Does |
|---|---|
| `GET /api/auth/{provider}/start?return=/path` | Goes to the provider's sign-in page |
| `GET /api/auth/{provider}/callback` | Comes back, starts the session, goes to `return` |
| `POST /api/auth/apple/callback` | Apple's form, answered with a 303 to the GET |
| `POST /api/auth/signout` | Ends the session (the site's own pages only) |
| `GET /api/me` | The member signed in, or `null` |
| `GET /api/site` | The providers this site offers |

A failed sign-in goes back to `/settings?error=…`, where the page explains it
(`app/js/account.js`, `SIGN_IN_ERRORS`).

Who the member is: a provider account seen before is its member; a second
provider used while signed in is linked to that member; otherwise a verified
email a member already has links the new provider account to that member, so
one person keeps one account. Unverified emails, and addresses Apple relays,
are neither stored nor matched. A suspended member cannot sign in, and their
sessions stop at once.

Sessions last 30 days: a random token in the cookie `__Host-zo_session`
(HttpOnly, Secure, SameSite=Lax), stored only as its SHA-256.

The apps (desktop, Android, iOS) are not served by the site and cannot sign
in yet; linking an app to an account is a later step.

## Levels

member < editor < admin < owner; each includes the ones below
(`shared/roles.js`). The Worker reads the level from the database on every
write; the page uses it only to decide what to show.

The first owner is made from the Actions tab, after signing in once:
**Actions → Database → Run workflow**, task `grant`, the email, level
`owner`, and **apply** ticked. Without **apply** it shows what would be done.
`node scripts/grant.mjs` is the same from a terminal.

## Settings

Kept in the `settings` table, read when used (`worker/lib/settings.js`):

| Key | Values | Does |
|---|---|---|
| `site.readonly` | `off`, `on` | On: every write but signing in and out is refused |
| `signup.open` | `on`, `off` | Whether a sign-in may create a new account |
| `signin.apple` | `on`, `existing`, `off` | Apple for everyone, for accounts that already use it, or not offered |

## Registrations

| Provider | Registered | Return addresses |
|---|---|---|
| GitHub | OAuth App `zotune` | `https://beta.zotune.com/api/auth/github/callback`, `https://zotune.com/api/auth/github/callback` |
| Google | OAuth client `zotune` (web) | `https://beta.zotune.com/api/auth/google/callback`, `https://zotune.com/api/auth/google/callback` |
| Apple | App ID `com.zotune.app`, Services ID `com.zotune.web`, a Sign in with Apple key | `https://<domain>/api/auth/apple/callback` for `beta.zotune.com` and `zotune.com` |

The ids are public and live in `wrangler.toml`. The secrets never enter the
repository: `GITHUB_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET` and
`APPLE_SIGNIN_KEY` (the whole `.p8` file) are Worker secrets, set once on
`zotune-beta` and once on `zotune-live` (Workers & Pages → the Worker →
Settings → Variables and Secrets). A provider whose id or secret is missing is
not offered.

Google keeps the consent screen in **Testing** until it is published: only
the test users listed there can sign in. Google deletes OAuth clients unused
for six months.

Locally (`npm run dev:api`) no provider has the address registered, so none is
offered unless `.dev.vars` names ids and secrets of a registration that
allows `http://localhost:8787/api/auth/{provider}/callback`.

## The database

`assets/db/migrations/0001_accounts.sql`: `users`, `identities`, `sessions`,
`role_grants`, `settings`. Applied from **Actions → Database → Run workflow**
(task `migrations`; tick **apply**), or by hand
(`assets/db/migrations/README.md`).

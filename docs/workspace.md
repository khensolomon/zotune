# Workspace

`/workspace` is the signed-in side of the site, for every member. What it
shows depends on the member's level (`shared/roles.js`); the Worker checks
the level again on every request, read from the database each time.

| Section | Address | For | Shows |
|---|---|---|---|
| Overview | `/workspace` | Every member | The member's own account; members by level for editors and above; the site as deployed for admins |
| Members | `/workspace?s=members` | Admin, owner | Everyone signed up: search, filter by level or suspended, one member with sign-ins and level history, CSV |
| Settings | `/workspace?s=settings` | Admin, owner | The site's switches, each in effect as soon as it is chosen |

Signed out, the page shows the sign-in card and returns to `/workspace`.

## Who changes what

| Level | May |
|---|---|
| Owner | Give and take every level; suspend anyone but themselves |
| Admin | Move members and editors between those two levels; suspend them |
| Editor, member | Nothing in Members or Settings |

Nobody changes their own level. The site keeps at least one active owner.
Suspending ends every session of that member at once. A member can be shown
the site's statistics (the Overview's figures) without any other level.
The first owner is made from the command line (`docs/accounts.md`).

## Settings

| Key | Choices | Default |
|---|---|---|
| `site.readonly` | `off`, `on` | `off` |
| `signup.open` | `on`, `off` | `on` |
| `signin.apple` | `on`, `existing`, `off` | `on` |

The keys, defaults and checks are in `worker/lib/settings.js`. Read-only
pauses every write except the setting that ends it. Beta and live share one
database, so a setting holds on both.

## API

| Route | For | Does |
|---|---|---|
| `GET /api/workspace/summary` | Member | `{ role, insights }` |
| `GET /api/workspace/overview` | Member | The Overview's figures, by level |
| `GET /api/workspace/members?q=&role=&status=&order=&offset=&format=csv` | Admin | The list, 100 a page, with counts |
| `GET /api/workspace/members/{id}` | Admin | One member with level history |
| `POST /api/workspace/members/{id}` | Admin | `{ role }`, `{ status }` or `{ insights }` |
| `GET /api/workspace/settings` | Admin | Every setting with its value |
| `POST /api/workspace/settings` | Admin | `{ key, value }` |
| `POST /api/workspace/account/delete` | Member | Deletes the member's own account |

## Code

| Part | Path |
|---|---|
| Page, rail and sections | `app/js/views/workspace.js` |
| Panes | `app/js/workspace/overview.js`, `members.js`, `settings.js` |
| Routes | `worker/routes/workspace.js`, `worker/routes/members.js` |
| Tests | `tests/workspace.test.mjs` |

## Not built yet

Counting of visits and searches for the Overview; Contributions, Ratings and
suggestion review; Searches; Comments; Inbox and Notices; Tools; the offline
copy.

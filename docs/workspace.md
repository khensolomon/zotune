# Workspace

`/workspace` is the signed-in side of the site, for every member. What it
shows depends on the member's level (`shared/roles.js`); the Worker checks
the level again on every request, read from the database each time.

| Section | Address | For | Shows |
|---|---|---|---|
| Overview | `/workspace` | Every member | The member's own account; the site's use and members by level for those who see the statistics; the site as deployed for admins |
| Contributions | `?s=contributions` | Every member | Suggestions: a member's own, to withdraw; everyone's for editors, to approve or reject |
| Ratings | `?s=ratings` | Every member | The member's likes and answers; for editors the site's most liked and most doubted meanings |
| Inbox | `?s=inbox` | Every member | Messages to the team and the answers; for admins what the contact form sent |
| Offline copy | `?s=offline` | Every member | The dictionary on this device, and the downloads |
| Searches | `?s=searches` | Editor and above | Words looked up, found or not, with labels: to add, misspelling, noise |
| Comments | `?s=comments` | Editor and above | Every comment, to hide or show again |
| Members | `?s=members` | Admin, owner | Everyone signed up: search, levels, suspending, CSV |
| Notices | `?s=notices` | Admin, owner | Bars shown on every page, scheduled |
| Settings | `?s=settings` | Admin, owner | The site's switches, each in effect as soon as it is chosen |
| Tools | `?s=tools` | Admin, owner | Totals now, export of approved suggestions, old search counts, the workflows on GitHub |

## Layout

The workspace is laid out and drawn as MyOrdbok's (`app/js/workspace/frame.js`):
it fills the window, and the site's header and footer give way.

| Part | What it is |
|---|---|
| Rail | The sections as icons, or icons and names (Collapse / Expand at its foot; kept per device). Folded, a name shows beside its icon at once; sections that do not fit the window's height go under ⋯ |
| List | A section with a list (Contributions, Ratings, Searches, Comments, Members, the admins' Inbox). Its head is three rows (`list-bar.js`): the title and a count; the filters, each a group of segments, with the ones that do not fit under ⋯ and a Reset there; the search field. A choice made is kept in the address. The line between the list and the work area is dragged to resize the column (kept per device). J and K, or the arrow keys on a row, move through the rows |
| Work area | The row opened |
| Inspector | What is known about it, and what can be done to it |
| One pane | Overview, Offline copy, Notices, Settings, Tools, Account and a member's own Inbox are the rail and one pane |

Under 1000px the inspector sits under the work area. On a phone the rail is a
floating bar (the logo, the section's name, and the member's face opening
the sections as a menu), and a row opens over its list, with a way back.

Signed out, the page shows the sign-in card and returns to `/workspace`, or
to the path in `?return=` (a path of this site only).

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
| `comments.open` | `on`, `off` | `on` |
| `usage.*` | see `docs/usage.md` | |

The keys, defaults and checks are in `worker/lib/settings.js`. Read-only
pauses every write except the setting that ends it and the counting, which
is not the database's. Beta and live share one database, so a setting holds
on both.

## Misspellings

In Searches, a word never found can be given its right spelling (a headword;
the Worker checks it against the table `headwords`). The word becomes a
misspelling, and a reader who looks it up is shown "This is written …"
above the app's own guesses (`GET /api/searches/meant`).

## What members give

Likes, answers on meanings and suggestions are applied on the device first
and kept in its outbox (`app/js/actions.js`). Signed in on the website, the
outbox is sent to `POST /api/contribute`, a batch at a time; what the server
refuses stays in the outbox with the reason (Settings › Waiting to be sent).
Signed out, and in the apps, everything waits. Bookmarks never leave the
device.

A suggestion is `pending` until an editor approves or rejects it, or its
author withdraws it. An editor's own is approved as it arrives. Nothing
writes to the dictionary: approved suggestions are downloaded from Tools and
then marked `exported`.

## API

| Route | For | Does |
|---|---|---|
| `GET /api/workspace/summary` | Member | Level, and the counts behind the rail's badges |
| `GET /api/workspace/overview` | Member | The Overview's figures, by level |
| `GET /api/counts`, `/api/counts/live`; `POST /api/counts/rollup` | Statistics; admin | The site's use (`docs/usage.md`) |
| `POST /api/contribute` | Member | `{ items: [{ type, payload }] }`: like, vote, proposal |
| `GET /api/workspace/suggestions`, `POST …/{id}/review`, `…/{id}/withdraw`, `…/exported` | Member; editor; author; admin | Suggestions |
| `GET /api/workspace/ratings?scope=mine\|site` | Member; editor | Likes and answers |
| `POST /api/searches`; `GET /api/workspace/searches`, `POST …/mark`, `…/prune` | Anyone; editor; admin | Searches |
| `GET\|POST /api/comments…`; `GET\|POST /api/workspace/comments…` | Anyone, member; editor | Comments |
| `GET\|POST /api/messages…`; `GET\|POST /api/workspace/messages…` | Anyone, member; admin | The contact form and the Inbox |
| `GET /api/notices`; `GET\|POST /api/workspace/notices…` | Anyone; admin | Notices |
| `GET\|POST /api/workspace/members…` | Admin | Members |
| `GET\|POST /api/workspace/settings` | Admin | Settings |
| `POST /api/workspace/account/delete` | Member | Deletes the member's own account, with what they gave |

Each route file's head lists its requests in full.

## What is MyOrdbok's

The workspace is MyOrdbok's, section by section: each pane's code is its
file there brought over (`app/js/workspace/mo.js` gives it the helpers it
leans on, under their names there), and the stylesheet carries its rules
with Zotune's colours.

| Section | As MyOrdbok's | Zotune's own in it |
|---|---|---|
| Frame, rail, list head, rows | `frame.js`, `list-bar.js`, `columns.js` | |
| Overview | Yours, Searches with the chart, Dictionary, Community, For editors | This site; the Use board (`usage.js`) |
| Suggestions, Contributions | Two sections: the editors' queue (A, D, J, K); a member's own, grouped, with its progress | A suggestion is the fields of an entry, shown as added lines |
| Comments | Visible or hidden, found by word, text or author | |
| Searches | Labels by key and in bulk, every filter, a word day by day, the period's counts, CSV | The right spelling of a misspelling |
| Ratings | Three columns: yours or the whole site's, meanings or whole entries; take one back | Likes, and the two questions asked of a meaning |
| Offline copy | Each part a row | The three parts of Zotune's data |
| Inbox | Admins: filters, saved answers, states by key, many at once. Members: their own messages | |
| Members | Every filter, a member's figures, level cards, history | |
| Notices | Grouped by state; form with a preview | One text, two kinds |
| Settings | Cards of rows, switches, a dot off the default, jump links | Zotune's own settings |
| Tools | The command form, the command line, recent runs | The site's own jobs under them |
| Account | In the workspace (`?s=account`): sign-ins, linked apps, sign out, delete | Links to Credits and Contact |

MyOrdbok's Studio, Questions, Votes, Guide and Sponsors have no counterpart:
Zotune has no editing of entries in place, no quizzes and no donations.
Not brought over inside a section: yearly and celebration notices, who last
handled a message, and a member's offline downloads.

## Code

| Part | Path |
|---|---|
| Page, rail and sections | `app/js/views/workspace.js` |
| Panes | `app/js/workspace/*.js` (`frame.js` the rail, `list-bar.js` a list's head and width, `columns.js` a list's three columns, `mo.js` and `icons.js` what the sections lean on) |
| Tool commands | `shared/commands.js`, `scripts/run.mjs`, `.github/workflows/run.yml` |
| Comments under an entry; notice bars; contact page | `app/js/components/comments.js`, `app/js/notices.js`, `app/js/views/contact.js` |
| Routes | `worker/routes/*.js` |
| Tables | `assets/db/migrations/0003_workspace.sql` |
| Tests | `tests/workspace.test.mjs`, `tests/community.test.mjs`, `tests/counting.test.mjs` |

## Not built yet

- Like counts and others' answers shown on an entry; a member's likes brought to a new device.
- Sponsors.

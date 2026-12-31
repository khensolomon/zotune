# Counting use

zotune counts its own use, with nothing that names a reader or a device, and
shows it in the workspace's Overview. No third-party analytics runs in the
website or the apps. The design is MyOrdbok's.

## What the page sends

`app/js/counting.js` gathers, and `worker/routes/counting.js` takes:

| Sent | When | Holds |
|---|---|---|
| `POST /api/ping` | once on each day the site is used | entries opened, features used and how often, minutes in front, days used of the last seven, first day, errors, the browser's language |
| `POST /api/ping` with `again` | later the same day, at most once an hour | what came since the last send; the device is not counted again |
| `POST /api/pulse` | once a minute while the site is in front (`usage.pulse`) | the page in front (the first word of its path) and the sitting: a random id made when the page starts, held in memory only |
| `POST /api/searches` | at each lookup of a word or short phrase | the word, and whether an entry answered (`app/js/searched.js`, the workspace's Searches) |

Features are counted where they happen, through `app/js/used.js`
(`used('like')`): `look`, `miss`, `like`, `bookmark`, `vote`, `suggest`,
`offline`, `comment`. The country comes from Cloudflare (`cf-ipcountry`) and
the city from Cloudflare's estimate (`request.cf.city`); the address is not
kept. The reader turns all of it off under Settings › Send usage counts.

The apps (Tauri) have no API behind them yet and send nothing. The routes
already take their header (`x-zotune-app: android/26.12.31+8`).

## Where it goes

```
page ──ping / pulse──▶ Worker ──writeDataPoint──▶ Analytics Engine (zotune_live, 3 months)
                                                   │
                              cron, hourly         ▼
                      lib/usage-rollup.js ──▶ D1 usage_daily (kept)
                                                   │
                     GET /api/counts ◀─────────────┘   (the Overview's totals)
                     GET /api/counts/live ◀── Analytics Engine, last 30 minutes (Reading now)
```

- beta and live count together: both write to the dataset `zotune_live` and
  keep their totals under the site `live` (`USAGE_SITE`). `zotune_local` is
  for `wrangler dev`.
- The rollup runs hourly on both Workers (minute 7 on live, 37 on beta) and
  writes only the totals that grew; a total is never lowered. An admin can
  run it at once (Overview, or Tools). Its last run, and any failure, is
  kept in `usage_rollups` and shown at the Overview's foot.
- Searches go straight to D1 (`search_counts`), one row per word and day.

## Settings

Workspace › Settings › Counting use (`worker/lib/settings.js`):

| Setting | Values | Does |
|---|---|---|
| `usage.counting` | on, off | Off: the site keeps nothing and the pages stop sending |
| `usage.live` | on, off | Off: no pulses, so no Reading now; the daily counts go on |
| `usage.pulse` | 30, 60, 120 | Seconds between pulses |
| `usage.staff` | skipped, counted | Whether signed-in admins' and owners' devices count |
| `usage.city` | on, off | Off: the country only |
| `usage.keep` | forever, 2y, 1y | How long the daily totals stay |

## Setting it up

`wrangler.toml` holds the `USAGE` dataset binding, `USAGE_DATASET`,
`USAGE_SITE` and the hourly triggers. Migration `0003_workspace.sql` adds
`usage_daily` and `usage_rollups`. Reading the counts back needs two secrets
on each Worker (`zotune-beta`, `zotune-live`):

| Secret | Value |
|---|---|
| `CF_ACCOUNT_ID` | The Cloudflare account's id |
| `CF_ANALYTICS_TOKEN` | An API token with one permission: Account › Account Analytics › Read |

Without them the rollup and Reading now say so; the counts are still written.

## Limits

Analytics Engine on Workers Free takes 100,000 data points a day and keeps
them three months. The rollup reads a day's pings one by one and refuses past
100,000 in a day. There is no rate limit on the routes yet; MyOrdbok's
(`worker/lib/guard.js`) is the one to bring over.

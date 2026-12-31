# Migrations

The tables of the `zotune` D1 database, which beta and live share
(`wrangler.toml`). Files are applied in name order: `0001_….sql`, `0002_….sql`.

Never applied by a deploy: the database serves both sites, so a migration is
applied by hand, after a look at what it would do.

```sh
npx wrangler d1 migrations list zotune --env beta --remote    # applied and pending
npx wrangler d1 migrations apply zotune --env beta --remote   # apply the pending ones
```

Every migration must keep working with the code on both sites: add columns
and tables; remove or rename only after neither site needs them.

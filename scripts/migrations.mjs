#!/usr/bin/env node
/**
 * The database's migrations (assets/db/migrations), for the Run workflow's
 * "database migrations" (shared/commands.js):
 *
 *   node scripts/migrations.mjs            lists the ones not yet applied
 *   node scripts/migrations.mjs --apply    lists them, then applies them
 *
 * Beta and live share the database (wrangler.toml), so it is reached through
 * the beta environment. Needs a Cloudflare login, or CLOUDFLARE_API_TOKEN and
 * CLOUDFLARE_ACCOUNT_ID. Node standard library only; wrangler is the
 * project's own (npm ci).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const WRANGLER = 'node_modules/wrangler/bin/wrangler.js';
const extra = process.argv.slice(2).filter((a) => a !== '--apply');
if (extra.length) {
  console.error(`migrations: unknown argument ${extra.join(' ')} (only --apply)`);
  process.exit(1);
}
if (!existsSync(WRANGLER)) {
  console.error('migrations: wrangler is not installed (npm ci first)');
  process.exit(1);
}
const apply = process.argv.includes('--apply');
const wrangler = (...args) => {
  const done = spawnSync(process.execPath, [WRANGLER, 'd1', 'migrations', ...args, 'zotune', '--remote', '--env', 'beta'], { stdio: 'inherit', env: { ...process.env, CI: 'true' } });
  if (done.status !== 0) process.exit(done.status ?? 1);
};
wrangler('list');
if (apply) wrangler('apply');
else console.log('\nDry run: nothing applied. Add --apply to apply the migrations listed above.');

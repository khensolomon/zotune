import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index.js';
import { regularOf, totalsOf } from '../worker/lib/usage-rollup.js';
import { site, failure } from './helpers/site.mjs';

const PING = { lang: 'en', lookups: 3, first: true, days: 2, minutes: 5, features: { look: 3, like: 1 }, errors: 0 };

test('a ping is checked, and written to Analytics Engine with nothing that names the device', async () => {
  const s = await site();
  assert.equal((await s.post(null, 'ping', PING, { 'cf-ipcountry': 'NO' })).status, 200);
  assert.equal(s.points.length, 1);
  const [p] = s.points;
  assert.deepEqual(p.indexes, ['ping']);
  assert.equal(p.blobs[0], 'web');
  assert.match(p.blobs[1], /^\d\d\.\d\d\.\d\d\.\d+$/);
  assert.deepEqual(p.blobs.slice(2, 5), ['NO', 'en', 'look:3,like:1']);
  assert.deepEqual(p.doubles, [3, 1, 2, 5, 0]);
  assert.match(await failure(await s.post(null, 'ping', { ...PING, features: { dance: 1 } })), /not counted/);
  assert.equal((await s.post(null, 'ping', { ...PING, lang: 'English' })).status, 400);
  assert.equal((await s.post(null, 'ping', { ...PING, lookups: -1 })).status, 400);
  // A top-up later the same day adds to the numbers, never to the devices.
  await s.post(null, 'ping', { lang: 'en', lookups: 2, again: true });
  assert.deepEqual(s.points[1].indexes, ['more']);
  assert.deepEqual(s.points[1].doubles.slice(0, 3), [2, 0, 0]);
  // An app names itself.
  await s.post(null, 'ping', PING, { 'x-zotune-app': 'android/26.12.31+8' });
  assert.deepEqual(s.points[2].blobs.slice(0, 2), ['android', '26.12.31.8']);
});

test('admins are not counted unless the site counts staff; counting off keeps nothing', async () => {
  const s = await site();
  assert.deepEqual(await (await s.post('Adam', 'ping', PING)).json(), { ok: true, counted: false });
  assert.equal((await s.post('Mya', 'pulse', { view: 'definition', sitting: 'abcdefgh12345678' })).status, 200);
  assert.equal(s.points.length, 1);
  assert.equal((await s.post(null, 'pulse', { view: 'definition', sitting: 'short' })).status, 400);
  await s.post('Adam', 'workspace/settings', { key: 'usage.staff', value: 'counted' });
  await s.post('Adam', 'ping', PING);
  assert.equal(s.points.length, 2);
  await s.post('Adam', 'workspace/settings', { key: 'usage.counting', value: 'off' });
  await s.post(null, 'ping', PING);
  assert.equal(s.points.length, 2);
  assert.equal((await (await s.get(null, 'site')).json()).usage.counting, 'off');
  // Read-only does not stop the counting: it is not the database's.
  await s.post('Adam', 'workspace/settings', { key: 'usage.counting', value: 'on' });
  await s.post('Adam', 'workspace/settings', { key: 'site.readonly', value: 'on' });
  assert.equal((await s.post(null, 'ping', PING)).status, 200);
});

test('a missing Analytics Engine binding is said, not worked around', async () => {
  const s = await site(undefined, { USAGE: undefined });
  const res = await s.post(null, 'ping', PING);
  assert.equal(res.status, 500);
  assert.match(await failure(res), /binding USAGE is missing/);
});

test("the day's totals from pings and pulses", () => {
  const ping = (o) => ({ index1: 'ping', blob1: 'web', blob2: '26.12.31.8', blob3: 'NO', blob4: 'en', blob5: '', blob6: 'Oslo', double1: 0, double2: 0, double3: 1, double4: 0, double5: 0, _sample_interval: 1, ...o });
  const t = totalsOf([ping({ blob5: 'look:4,like:1', double1: 4, double2: 1, double3: 7, double4: 12 }), ping({ blob1: 'android', blob3: 'MM', blob6: '', double1: 2 }), ping({ index1: 'more', double1: 5, blob5: 'look:5' })], {
    hours: [{ hour: '9', n: 2 }],
    views: [{ view: 'definition', n: 6 }],
    sittings: 2
  });
  assert.equal(t.get('devices\tweb'), 1);
  assert.equal(t.get('devices\tandroid'), 1);
  assert.equal(t.get('lookups\t'), 11);
  assert.equal(t.get('feature\tlook'), 9);
  assert.equal(t.get('new\tweb'), 1);
  assert.equal(t.get('regular\t7'), 1);
  assert.equal(t.get('city\tNO:Oslo'), 1);
  assert.equal(t.get('hour\t09'), 2);
  assert.equal(t.get('sittings\t'), 2);
  assert.equal(regularOf(5), '4-6');
});

test('the counts are for those who see the statistics; the rollup keeps what grew and says how it went', async () => {
  const s = await site(undefined, { CF_ACCOUNT_ID: 'acc', CF_ANALYTICS_TOKEN: 'tok' });
  assert.equal((await s.get(null, 'counts')).status, 401);
  assert.equal((await s.get('Mya', 'counts')).status, 403);
  assert.equal((await s.get('Edith', 'counts?days=3')).status, 400);
  const empty = await (await s.get('Edith', 'counts?days=7')).json();
  assert.equal(empty.daily.length, 7);
  assert.equal(empty.rollup, null);
  assert.equal((await s.post('Edith', 'counts/rollup', {})).status, 403);

  // The rollup, with Analytics Engine answered by hand.
  const { rollup } = await import('../worker/lib/usage-rollup.js');
  const asked = [];
  const fetcher = async (url, init) => {
    asked.push(String(init.body));
    assert.equal(init.headers.authorization, 'Bearer tok');
    const sql = String(init.body);
    const data = sql.includes("IN ('ping', 'more')")
      ? [{ index1: 'ping', blob1: 'web', blob2: '26.12.31.8', blob3: 'NO', blob4: 'en', blob5: 'look:2', blob6: '', double1: 2, double2: 1, double3: 1, double4: 3, double5: 0, _sample_interval: 1 }]
      : sql.includes('AS hour')
        ? [{ hour: '10', n: 1 }]
        : sql.includes('AS view')
          ? [{ view: 'home', n: 4 }]
          : [{ n: 1 }];
    return new Response(JSON.stringify({ data }), { status: 200 });
  };
  const now = new Date();
  now.setUTCHours(12);
  const out = await rollup(s.env, { now, fetcher });
  assert.equal(out.site, 'local');
  assert.ok(out.written > 5);
  assert.match(asked[0], /FROM zotune_test WHERE/);
  assert.equal((await rollup(s.env, { now, fetcher })).written, 0, 'nothing grew, nothing written');
  const week = await (await s.get('Edith', 'counts?days=7')).json();
  assert.equal(week.totals.devices, 1);
  assert.equal(week.totals.lookups, 2);
  assert.deepEqual(week.features, [{ key: 'look', n: 2 }]);
  assert.equal(week.rollup.ok, true);

  // A refusal is kept and shown.
  await assert.rejects(rollup(s.env, { now, fetcher: async () => new Response('no', { status: 403 }) }), /token was refused/);
  assert.equal((await (await s.get('Edith', 'counts?days=7')).json()).rollup.ok, false);
  // Without the secrets, reading back says which are missing.
  const bare = await site();
  assert.match(await failure(await bare.get('Edith', 'counts/live')), /CF_ACCOUNT_ID and CF_ANALYTICS_TOKEN/);
});

test('the Worker has an hourly rollup, and both sites count into one dataset', async () => {
  const { readFileSync } = await import('node:fs');
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.equal(typeof worker.scheduled, 'function');
  assert.equal([...toml.matchAll(/USAGE_DATASET = "zotune_live", USAGE_SITE = "live"/g)].length, 2);
  assert.equal([...toml.matchAll(/dataset = "zotune_live"/g)].length, 2);
  assert.match(toml, /\[env\.live\.triggers\]\ncrons = \["7 \* \* \* \*"\]/);
});

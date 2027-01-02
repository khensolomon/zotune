import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker, { asset } from '../worker/index.js';
import { AppError } from '../shared/errors.js';
import { errorResponse } from '../worker/lib/http.js';
import { MIGRATION, d1, sqlite } from './helpers/d1.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

/** A build holding index.html and one script. */
const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === '/' || pathname === '/index.html') return new Response('<title>zotune</title>', { headers: { 'content-type': 'text/html' } });
    if (pathname === '/js/main.abc.js') return new Response('1', { headers: { 'content-type': 'text/javascript' } });
    return new Response('', { status: 404 });
  }
};
const db = (first) => ({ prepare: () => ({ first }) });
const env = (extra = {}) => ({ ASSETS, APP: db(async () => ({ ok: 1 })), ENV_NAME: 'beta', ...extra });
const get = (path, e = env(), init) => worker.fetch(new Request(`https://beta.zotune.com${path}`, init), e);

test('health names the version and the site, and says whether the database answers', async () => {
  const version = JSON.parse(read('package.json')).version;
  const ok = await get('/api/health');
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, version, env: 'beta', database: true });
  assert.equal(ok.headers.get('cache-control'), 'no-store');

  const down = await get('/api/health', env({ APP: db(async () => Promise.reject(new Error('D1_ERROR: no such database'))) }));
  assert.equal(down.status, 503);
  assert.deepEqual(await down.json(), { ok: false, version, env: 'beta', database: false, error: 'D1_ERROR: no such database' });

  const unbound = await get('/api/health', env({ APP: undefined }));
  assert.equal(unbound.status, 503);
  assert.match((await unbound.json()).error, /no APP database is bound/);
});

test('an unknown API route is a JSON 404, never the app page', async () => {
  for (const path of ['/api/nothing', '/api', '/api/health/more']) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.equal((await res.json()).error.code, 'not_found');
  }
  const put = await get('/api/health', env(), { method: 'PUT' });
  assert.equal(put.status, 501);
  assert.equal((await put.json()).error.code, 'not_implemented');
});

test('beta tells search engines not to index the API; live does not', async () => {
  assert.equal((await get('/api/health', env({ NOINDEX: '1' }))).headers.get('x-robots-tag'), 'noindex');
  assert.equal((await get('/api/health', env({ ENV_NAME: 'live' }))).headers.get('x-robots-tag'), null);
});

test('a page of the app gets index.html; a missing file is a 404', async () => {
  for (const path of ['/', '/definition/itna', '/settings', '/definition/it%20na']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.equal(await res.text(), '<title>zotune</title>');
  }
  assert.equal(await (await get('/js/main.abc.js')).text(), '1');
  for (const path of ['/js/main.old.js', '/assets/none.svg', '/data/none.json']) {
    const res = await asset(new Request(`https://beta.zotune.com${path}`), { ASSETS });
    assert.equal(res.status, 404, path);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
});

test('plain http is sent to https, except in local development', async () => {
  const res = await worker.fetch(new Request('http://beta.zotune.com/api/health?x=1'), env());
  assert.equal(res.status, 308);
  assert.equal(res.headers.get('location'), 'https://beta.zotune.com/api/health?x=1');
  assert.equal((await worker.fetch(new Request('http://127.0.0.1:8787/api/health'), env())).status, 200);
});

test('errors leave as JSON with a stable code; an unexpected one says nothing of itself', async (t) => {
  const known = errorResponse(new AppError('forbidden', 'Access denied.'));
  assert.equal(known.status, 403);
  assert.deepEqual(await known.json(), { error: { code: 'forbidden', message: 'Access denied.' } });
  t.mock.method(console, 'error', () => {});
  const unknown = errorResponse(new Error('secret detail'));
  assert.equal(unknown.status, 500);
  assert.deepEqual(await unknown.json(), { error: { code: 'internal', message: 'Something went wrong on the server' } });
});

test('beta and live are two Workers on one database, each on its own address', () => {
  const toml = read('wrangler.toml');
  const section = (name) => {
    const start = toml.indexOf(`[env.${name}]`);
    assert.ok(start > 0, `wrangler.toml has [env.${name}]`);
    const next = toml.indexOf('\n[env.', start + 1) > 0 && name === 'beta' ? toml.indexOf('[env.live]') : toml.length;
    return toml.slice(start, next);
  };
  const one = (text, re, what) => {
    const m = re.exec(text);
    assert.ok(m, what);
    return m[1];
  };
  const beta = section('beta');
  const live = section('live');
  assert.equal(one(beta, /^name = "([^"]+)"/m, 'beta name'), 'zotune-beta');
  assert.equal(one(live, /^name = "([^"]+)"/m, 'live name'), 'zotune-live');
  assert.equal(one(beta, /pattern = "([^"]+)"/, 'beta address'), 'beta.zotune.com');
  assert.equal(one(live, /pattern = "([^"]+)"/, 'live address'), 'zotune.com');
  const ids = [toml.slice(0, toml.indexOf('[env.beta]')), beta, live].map((t) => one(t, /database_id = "([^"]+)"/, 'database_id'));
  assert.equal(new Set(ids).size, 1, 'local, beta and live name the same database');
  assert.match(beta, /NOINDEX = "1"/);
  assert.doesNotMatch(live, /NOINDEX/);
  assert.notEqual(one(toml, /^name = "([^"]+)"/m, 'top-level name'), 'zotune-live', 'a deploy without --env cannot overwrite live');
});

test('the service worker never answers the API from its cache', () => {
  assert.match(read('app/sw.js'), /url\.pathname\.startsWith\('\/api\/'\)\) return;/);
});

test('writes come only from the site\'s own pages, and wait while the site is read-only', async () => {
  const raw = sqlite(MIGRATION);
  const e = env({ APP: d1(raw) });
  const post = (origin) => get('/api/anything', e, { method: 'POST', headers: origin ? { origin } : {} });
  assert.equal((await post(null)).status, 403);
  assert.equal((await post('https://evil.test')).status, 403);
  assert.equal((await post('https://beta.zotune.com')).status, 501, 'allowed in, and no such route yet');
  raw.prepare("INSERT INTO settings (key, value) VALUES ('site.readonly', '\"on\"')").run();
  const waiting = await post('https://beta.zotune.com');
  assert.equal(waiting.status, 403);
  assert.match((await waiting.json()).error.message, /read-only/);
  raw.prepare("UPDATE settings SET value = '\"sometimes\"' WHERE key = 'site.readonly'").run();
  const { mock } = await import('node:test');
  const quiet = mock.method(console, 'error', () => {});
  assert.equal((await post('https://beta.zotune.com')).status, 500, 'a stored value the setting does not take is an error, not the default');
  quiet.mock.restore();
});

test('the site names the sign-in providers that are configured', async () => {
  const e = env({ APP: d1(sqlite(MIGRATION)), GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 's', GOOGLE_CLIENT_ID: 'id' });
  const res = await get('/api/site', e);
  assert.deepEqual(await res.json(), { signin: ['github'], usage: { counting: 'on', live: 'on', pulse: 60 }, app: { min: 0 } });
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
  assert.deepEqual(await (await get('/api/me', e)).json(), { member: null });
});

test('beta and live name the same sign-in ids, and no secret is in wrangler.toml', () => {
  const toml = read('wrangler.toml');
  for (const id of ['GITHUB_CLIENT_ID', 'GOOGLE_CLIENT_ID', 'APPLE_SIGNIN_SERVICE_ID', 'APPLE_SIGNIN_KEY_ID', 'APPLE_TEAM_ID']) {
    const values = [...toml.matchAll(new RegExp(`${id} = "([^"]+)"`, 'g'))].map((m) => m[1]);
    assert.equal(values.length, 2, `${id} is set for beta and live`);
    assert.equal(values[0], values[1], `${id} is the same on both`);
  }
  assert.doesNotMatch(toml, /^[^#\n]*(CLIENT_SECRET|APPLE_SIGNIN_KEY)\s*=/m);
});

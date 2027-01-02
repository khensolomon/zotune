import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import worker from '../worker/index.js';
import { guard, limitFor } from '../worker/lib/guard.js';
import { fill } from '../worker/routes/page.js';
import { headwordsSql } from '../scripts/headwords.mjs';
import { pageText, summaryOf } from '../shared/summary.js';
import { MIGRATION, d1, sqlite } from './helpers/d1.mjs';

const SHELL = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');

function site({ rows = [['itna', 'itna', '(noun): love, affection'], ['pa', 'pa', '(noun): father'], ['pa', 'Pa', '(proper name): the Father']], more = {} } = {}) {
  const raw = sqlite(MIGRATION);
  for (const r of rows) raw.prepare('INSERT INTO headwords (key, word, summary) VALUES (?1, ?2, ?3)').run(...r);
  const env = { APP: d1(raw), ASSETS: { fetch: async () => new Response(SHELL, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"x"' } }) }, ENV_NAME: 'live', ...more };
  return { raw, env, get: (path) => worker.fetch(new Request(`https://zotune.com${path}`), env) };
}

test('a meaning in one line: the kinds once, two wordings a meaning, none twice', () => {
  assert.equal(summaryOf([{ type: 'noun', terms: ['love', 'affection', 'charity'] }, { type: 'verb', terms: ['to love', 'love'] }]), '(noun, verb): love, affection, to love');
  assert.equal(summaryOf([{ type: '', terms: [] }]), '');
  assert.equal(summaryOf(Array.from({ length: 20 }, (_, i) => ({ type: 'noun', terms: [`w${i}`] }))).split(', ').length, 12);
  assert.deepEqual(pageText('itna', '(noun): love'), { title: 'itna in English — Zotune', description: '“itna” in English (noun): love. Zotune, the Zolai–English dictionary.' });
});

test("a headword's page carries its title, description, sentence and one address", async () => {
  const s = site();
  const res = await s.get('/definition/Itna');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-robots-tag'), null);
  assert.match(html, /<title>itna in English — Zotune<\/title>\n<link rel="canonical" href="https:\/\/zotune\.com\/definition\/itna">/);
  assert.match(html, /<meta name="description" content="“itna” in English \(noun\): love, affection\./);
  assert.match(html, /<meta property="og:title" content="itna in English — Zotune">/);
  assert.match(html, /<h1 lang="ctd">itna<\/h1>\n<p><strong lang="ctd">itna<\/strong> \(noun\): love, affection<\/p>/);
  assert.doesNotMatch(html, /free Zolai–English dictionary\. Search a word/, "the home page's words give way");
  assert.match(html, /<script type="module" src="\/js\/main\.js">/, 'the app still starts');
  // Spellings that differ only in capitals share the page; the one asked for is named first.
  const pa = await (await s.get('/definition/Pa')).text();
  assert.match(pa, /<h1 lang="ctd">Pa<\/h1>[\s\S]*the Father[\s\S]*\(noun\): father/);
});

test('a word the table lacks is the app\'s page, not for indexing; a fault never refuses the page', async () => {
  const s = site();
  const miss = await s.get('/definition/love');
  assert.equal(miss.status, 200);
  assert.equal(miss.headers.get('x-robots-tag'), 'noindex');
  assert.match(await miss.text(), /<h1>Zotune<\/h1>/);
  assert.equal((await s.get('/definition/%E0%A4%A')).status, 200, 'an address that does not decode');
  // The table gone (a migration not applied): the page still goes out.
  s.raw.exec('DROP TABLE headwords');
  const logged = [];
  const error = console.error;
  console.error = (line) => logged.push(line);
  try {
    assert.equal((await s.get('/definition/itna')).status, 200);
  } finally {
    console.error = error;
  }
  assert.match(logged[0], /page_not_filled/);
  assert.throws(() => fill('<html></html>', { title: 't', description: 'd', canonical: 'c', body: 'b' }), /lacks the title/);
  const filled = fill(SHELL, { title: 'a<b', description: '"q"', canonical: 'https://x/y', body: '<p>hi</p>' });
  assert.match(filled, /<title>a&lt;b<\/title>/);
  assert.match(filled, /<meta name="description" content="&quot;q&quot;">/);
});

test('the sitemap lists every headword once, and robots.txt opens the site on live only', async () => {
  const s = site();
  const index = await s.get('/sitemap.xml');
  assert.equal(index.headers.get('cache-control'), 'public, max-age=86400');
  assert.match(await index.text(), /<sitemap><loc>https:\/\/zotune\.com\/sitemap\/1\.xml<\/loc><\/sitemap>/);
  const first = await (await s.get('/sitemap/1.xml')).text();
  assert.match(first, /<loc>https:\/\/zotune\.com\/<\/loc>/);
  assert.equal(first.match(/\/definition\//g).length, 2, 'Pa and pa are one page');
  assert.equal((await s.get('/sitemap/2.xml')).status, 404);
  assert.equal((await s.get('/sitemap/x.xml')).status, 404);
  assert.match(await (await s.get('/robots.txt')).text(), /Disallow: \/api\/\n[\s\S]*Sitemap: https:\/\/zotune\.com\/sitemap\.xml/);
  assert.equal(await (await site({ more: { ENV_NAME: 'beta' } }).get('/robots.txt')).text(), 'User-agent: *\nDisallow: /\n');
});

test('the loader replaces the table in one file, and quotes what it writes', () => {
  const sql = headwordsSql([{ key: "ka'", word: "Ka'", summary: "(noun): it's" }], 'abc');
  assert.match(sql, /^DELETE FROM headwords;\nINSERT INTO headwords \(key, word, summary\) VALUES\n\('ka''', 'Ka''', '\(noun\): it''s'\);\n/);
  assert.match(sql, /INSERT INTO headwords_release \(id, ref, words\) VALUES \(1, 'abc', 1\)/);
  const raw = sqlite(MIGRATION);
  raw.exec(sql);
  raw.exec(sql);
  assert.equal(raw.prepare('SELECT count(*) AS n FROM headwords').get().n, 1);
});

test('the API is limited by address where the guard is on: writing more strictly than reading', async () => {
  assert.equal(limitFor(['health'], 'GET'), null);
  assert.equal(limitFor(['auth', 'google'], 'GET'), null);
  assert.equal(limitFor(['comments'], 'GET'), 'RATE_OPEN');
  assert.equal(limitFor(['comments'], 'POST'), 'RATE_WRITE');
  assert.equal(limitFor(['ping'], 'POST'), 'RATE_OPEN');
  const asked = [];
  const limiter = (ok) => ({ limit: async ({ key }) => (asked.push(key), { success: ok }) });
  const request = new Request('https://zotune.com/api/comments', { method: 'POST', headers: { 'cf-connecting-ip': '203.0.113.9' } });
  await guard(request, {}, ['comments']);
  await guard(request, { API_GUARD: '1', RATE_WRITE: limiter(true) }, ['comments']);
  assert.deepEqual(asked, ['203.0.113.9']);
  const warn = console.warn;
  console.warn = () => {};
  try {
    await assert.rejects(guard(request, { API_GUARD: '1', RATE_WRITE: limiter(false) }, ['comments']), (err) => err.code === 'rate_limited');
  } finally {
    console.warn = warn;
  }
  await assert.rejects(guard(request, { API_GUARD: '1' }, ['comments']), /binding RATE_WRITE is missing/);
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  assert.deepEqual([...toml.matchAll(/namespace_id = "(\d+)"/g)].map((m) => m[1]), ['2101', '2102', '2201', '2202']);
  assert.equal([...toml.matchAll(/API_GUARD = "1"/g)].length, 2);
});

test('the word of the day is one headword, the same all day and another the next', async () => {
  const { site } = await import('./helpers/site.mjs');
  const { dayNumber, summaryParts } = await import('../worker/routes/today.js');
  const s = await site();
  assert.deepEqual(await (await s.get(null, 'today?day=2027-01-02')).json(), { day: '2027-01-02', word: null }, 'before the headwords are loaded');
  assert.equal((await s.get(null, 'today?day=tomorrow')).status, 400);
  const add = s.raw.prepare('INSERT INTO headwords (key, word, summary) VALUES (?1, ?2, ?3)');
  for (const [k, w, sum] of [['itna', 'itna', '(noun): love'], ['lungdam', 'lungdam', '(verb): thank'], ['inn', 'inn', '(noun): house'], ['a', 'a', '(pron): he'], ['itnahi', 'itna hi', '(phrase): it is love']]) add.run(k, w, sum);
  const a = await (await s.get(null, 'today?day=2027-01-02')).json();
  assert.ok(['itna', 'lungdam', 'inn'].includes(a.word), 'a single word with a meaning, 3 letters or more');
  assert.deepEqual(a, await (await s.get(null, 'today?day=2027-01-02')).json());
  assert.ok(a.type && a.gloss);
  const days = new Set();
  for (let d = 1; d <= 28; d++) days.add((await (await s.get(null, `today?day=2027-02-${String(d).padStart(2, '0')}`)).json()).word);
  assert.equal(days.size, 3, 'over a month every eligible word has its day');
  assert.notEqual(dayNumber('2027-01-02'), dayNumber('2027-01-03'));
  assert.deepEqual(summaryParts('(noun, verb): love, affection'), { type: 'noun, verb', gloss: 'love, affection' });
  assert.deepEqual(summaryParts('love'), { type: '', gloss: 'love' });
});

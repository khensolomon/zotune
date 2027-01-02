import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index.js';
import { sha256hex } from '../worker/lib/session.js';
import { MIGRATION, d1, sqlite } from './helpers/d1.mjs';
import { ago, day, num } from '../app/js/workspace/format.js';

const SITE = 'https://beta.zotune.test';

/** A database with members, each signed in, and requests made as one of them. */
async function site(members) {
  const raw = sqlite(MIGRATION);
  const env = { APP: d1(raw), ASSETS: { fetch: async () => new Response('') } };
  const who = {};
  for (const m of members) {
    const { id } = raw.prepare('INSERT INTO users (name, email, role) VALUES (?1, ?2, ?3) RETURNING id').get(m.name, m.email ?? `${m.name.toLowerCase()}@example.com`, m.role ?? 'member');
    raw.prepare("INSERT INTO identities (provider, provider_user_id, user_id) VALUES ('github', ?1, ?2)").run(`gh-${id}`, id);
    const token = `token-for-member-${id}-padded-to-length`;
    raw.prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?1, ?2, unixepoch() + 3600)').run(await sha256hex(token), id);
    who[m.name] = { id, cookie: `__Host-zo_session=${token}` };
  }
  const get = (as, path) => worker.fetch(new Request(`${SITE}/api/workspace/${path}`, { headers: as ? { cookie: who[as].cookie } : {} }), env);
  const post = (as, path, data) =>
    worker.fetch(new Request(`${SITE}/api/workspace/${path}`, { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', cookie: who[as].cookie }, body: JSON.stringify(data) }), env);
  return { raw, env, who, get, post };
}

const TEAM = [{ name: 'Olga', role: 'owner' }, { name: 'Adam', role: 'admin' }, { name: 'Edith', role: 'editor' }, { name: 'Mya' }];
const failure = async (res) => (await res.json()).error.message;

test('the overview shows a member their own account, and the site only to those who may see it', async () => {
  const s = await site(TEAM);
  assert.equal((await s.get(null, 'overview')).status, 401);
  const mya = await (await s.get('Mya', 'overview')).json();
  assert.equal(mya.role, 'member');
  assert.equal(mya.own.sessions, 1);
  assert.equal(mya.members, undefined);
  assert.equal(mya.site, undefined);
  const edith = await (await s.get('Edith', 'overview')).json();
  assert.deepEqual(edith.members.roles, { owner: 1, admin: 1, editor: 1, member: 1 });
  assert.equal(edith.site, undefined, 'the site block is for admins');
  const adam = await (await s.get('Adam', 'overview')).json();
  assert.equal(adam.site.sessions, 4);
  assert.match(adam.site.version, /^\d\d\.\d\d\.\d\d\+\d+$/);
  // A member an admin lets see the statistics gets the figures, nothing to manage.
  s.raw.prepare('UPDATE users SET insights = 1 WHERE id = ?1').run(s.who.Mya.id);
  const shown = await (await s.get('Mya', 'overview')).json();
  assert.equal(shown.members.roles.owner, 1);
  assert.equal(shown.site, undefined);
});

test('the members list is for admins: found by name or email, by level, as CSV', async () => {
  const s = await site(TEAM);
  assert.equal((await s.get('Edith', 'members')).status, 403);
  const all = await (await s.get('Adam', 'members')).json();
  assert.equal(all.members.length, 4, 'the Former member row is never listed');
  assert.equal(all.more, false);
  assert.equal(all.members.find((m) => m.name === 'Adam').self, true);
  const found = await (await s.get('Adam', 'members?q=mya@')).json();
  assert.deepEqual(found.members.map((m) => m.name), ['Mya']);
  const editors = await (await s.get('Adam', 'members?role=editor')).json();
  assert.deepEqual(editors.members.map((m) => m.name), ['Edith']);
  assert.equal((await s.get('Adam', 'members?role=king')).status, 400);
  const csv = await s.get('Adam', 'members?format=csv');
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  assert.equal((await csv.text()).trim().split('\n').length, 5);
});

test('an admin moves members and editors, and nobody above; an owner moves everyone but themselves', async () => {
  const s = await site(TEAM);
  const { Olga, Adam, Edith, Mya } = s.who;
  const made = await s.post('Adam', `members/${Mya.id}`, { role: 'editor' });
  assert.equal(made.status, 200);
  assert.equal((await made.json()).member.role, 'editor');
  assert.deepEqual({ ...s.raw.prepare('SELECT role, granted_by FROM role_grants WHERE user_id = ?1').get(Mya.id) }, { role: 'editor', granted_by: Adam.id });
  assert.equal((await s.post('Adam', `members/${Mya.id}`, { role: 'admin' })).status, 403);
  assert.equal((await s.post('Adam', `members/${Olga.id}`, { role: 'member' })).status, 403);
  assert.equal((await s.post('Adam', `members/${Adam.id}`, { role: 'owner' })).status, 403);
  assert.equal((await s.post('Olga', `members/${Edith.id}`, { role: 'admin' })).status, 200);
  assert.match(await failure(await s.post('Olga', `members/${Olga.id}`, { role: 'member' })), /by an owner, not by yourself/);
  assert.equal((await s.post('Olga', 'members/999', { role: 'editor' })).status, 404);
  assert.equal((await s.post('Olga', 'members/0', { role: 'editor' })).status, 404, 'the Former member row is nobody');
  assert.equal((await s.post('Mya', `members/${Edith.id}`, { role: 'member' })).status, 403);
});

test('suspending signs the member out everywhere, and can be undone', async () => {
  const s = await site(TEAM);
  const { Mya } = s.who;
  const res = await s.post('Adam', `members/${Mya.id}`, { status: 'suspended' });
  assert.equal(res.status, 200);
  assert.equal(s.raw.prepare('SELECT count(*) AS n FROM sessions WHERE user_id = ?1').get(Mya.id).n, 0);
  assert.equal((await s.get('Mya', 'overview')).status, 401);
  const one = await (await s.get('Adam', `members/${Mya.id}`)).json();
  assert.equal(one.member.status, 'suspended');
  assert.equal((await (await s.post('Adam', `members/${Mya.id}`, { status: 'active' })).json()).member.status, 'active');
  assert.equal((await s.post('Adam', `members/${Mya.id}`, { status: 'gone' })).status, 400);
});

test('settings are read and changed by admins only, checked, and take effect at once', async () => {
  const s = await site(TEAM);
  assert.equal((await s.get('Edith', 'settings')).status, 403);
  const { settings } = await (await s.get('Adam', 'settings')).json();
  assert.deepEqual(settings.map((x) => x.key).sort(), ['app.min', 'comments.open', 'signin.apple', 'signup.open', 'site.readonly', 'usage.city', 'usage.counting', 'usage.keep', 'usage.live', 'usage.pulse', 'usage.staff']);
  assert.equal((await s.post('Edith', 'settings', { key: 'signup.open', value: 'off' })).status, 403);
  assert.equal((await s.post('Adam', 'settings', { key: 'no.such', value: 'on' })).status, 400);
  assert.equal((await s.post('Adam', 'settings', { key: 'signup.open', value: 'maybe' })).status, 400);
  assert.equal((await s.post('Adam', 'settings', { key: 'app.min', value: -1 })).status, 400);
  assert.equal((await s.post('Adam', 'settings', { key: 'app.min', value: 30 })).status, 200);
  assert.equal((await s.post('Adam', 'settings', { key: 'app.min', value: 0 })).status, 200);
  const on = await s.post('Adam', 'settings', { key: 'site.readonly', value: 'on' });
  assert.equal(on.status, 200);
  assert.equal((await on.json()).settings.find((x) => x.key === 'site.readonly').value, 'on');
  // Read-only pauses every change but the setting that ends it.
  assert.equal((await s.post('Adam', `members/${s.who.Mya.id}`, { role: 'editor' })).status, 403);
  assert.equal((await s.post('Adam', 'settings', { key: 'site.readonly', value: 'off' })).status, 200);
  assert.equal((await s.post('Adam', `members/${s.who.Mya.id}`, { role: 'editor' })).status, 200);
  await s.post('Adam', 'settings', { key: 'signup.open', value: 'off' });
  assert.deepEqual((await (await s.get('Adam', 'overview')).json()).site.changed, [{ key: 'signup.open', value: 'off' }], 'back at its default is not a change');
});

test('figures, days and "ago" read the same everywhere in the workspace', () => {
  assert.equal(num(12345), '12,345');
  assert.equal(ago(null), 'never');
  assert.equal(ago(1000, 1030e3), 'just now');
  assert.equal(ago(1000, 8200e3), '2 hours ago');
  assert.equal(ago(1000, (1000 + 86400 * 9) * 1000), '9 days ago');
  assert.equal(day(Date.UTC(2026, 10, 1) / 1000), '1 Nov 2026');
});

test('the sections each level has, and the small parts the panes share', async () => {
  const { sectionsFor, sectionFor } = await import('../app/js/workspace/sections.js');
  assert.deepEqual(sectionsFor('member').map((s) => s.id), ['overview', 'contributions', 'ratings', 'offline', 'inbox']);
  assert.deepEqual(sectionsFor('editor').map((s) => s.id).slice(1, 4), ['suggestions', 'comments', 'searches']);
  assert.equal(sectionsFor('owner').length, 12);
  assert.equal(sectionFor('suggestions', 'member'), 'overview');
  assert.equal(sectionFor('tools', 'editor'), 'overview');
  assert.equal(sectionFor('tools', 'admin'), 'tools');
  const path = /^\/(?!\/)[^\\]*$/;
  assert.ok(path.test('/definition/itna') && !path.test('//evil.example') && !path.test('https://evil.example'), 'a return address is a path of this site');
  const { stateOf, toInput, fromInput } = await import('../app/js/workspace/notices.js');
  const n = { announce_at: 50, starts_at: 100, ends_at: 200 };
  assert.deepEqual([10, 60, 150, 200].map((now) => stateOf(n, now)), ['Scheduled', 'Announced', 'Showing', 'Over']);
  assert.equal(fromInput(toInput(1798761600)), 1798761600);
  assert.equal(fromInput(''), null);
});

test('Tools learns which data release the headwords came from', async () => {
  const { site } = await import('./helpers/site.mjs');
  const s = await site();
  assert.equal((await s.get('Edith', 'workspace/headwords')).status, 403);
  assert.deepEqual(await (await s.get('Adam', 'workspace/headwords')).json(), { release: null });
  s.raw.prepare("INSERT INTO headwords_release (id, ref, words, loaded_at) VALUES (1, 'abc', 7, 100)").run();
  assert.deepEqual(await (await s.get('Adam', 'workspace/headwords')).json(), { release: { ref: 'abc', words: 7, loaded_at: 100 } });
});

test('the Overview carries a member\'s own figures and the searches; editors the queue; admins the site', async () => {
  const { site } = await import('./helpers/site.mjs');
  const s = await site();
  await s.post(null, 'searches', { term: 'zzyx', found: false });
  const mine = await (await s.get('Mya', 'workspace/overview')).json();
  assert.deepEqual(Object.keys(mine.own).sort(), ['joined', 'rated', 'sessions', 'suggestions']);
  assert.equal(mine.searches.today, 1);
  assert.deepEqual(mine.searches.wanted, [{ term: 'zzyx', hits: 1 }]);
  assert.equal(mine.searches.daily.length, 1);
  assert.ok(!('suggestions' in mine) && !('site' in mine) && !('unread' in mine));
  const editor = await (await s.get('Edith', 'workspace/overview')).json();
  assert.ok('suggestions' in editor && Array.isArray(editor.disliked) && !('site' in editor));
  const admin = await (await s.get('Adam', 'workspace/overview')).json();
  assert.equal(typeof admin.unread, 'number');
  assert.ok(admin.site.version);
});

test('the app knows its build and its system, and every setting has a form', async () => {
  const { buildOf, systemOf } = await import('../app/js/app-shell.js');
  assert.equal(buildOf('27.01.02.25'), 25);
  assert.equal(buildOf(''), null);
  assert.equal(buildOf('27.1.2'), null);
  assert.deepEqual(['android', 'ios', 'darwin', 'win32', 'linux'].map(systemOf), ['android', 'ios', 'desktop', 'desktop', 'desktop']);
  const { GROUPS } = await import('../app/js/workspace/settings.js');
  const s = await site(TEAM);
  const { settings } = await (await s.get('Adam', 'settings')).json();
  const forms = new Set(GROUPS.flatMap(([, g]) => Object.keys(g)));
  assert.deepEqual(settings.map((x) => x.key).filter((k) => !forms.has(k)), [], 'a setting the workspace has no form for would stop the Settings page');
  assert.deepEqual([...forms].filter((k) => !settings.some((x) => x.key === k)), []);
});

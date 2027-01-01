import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index.js';
import { sha256hex } from '../worker/lib/session.js';
import { MIGRATION, d1, sqlite } from './helpers/d1.mjs';

const SITE = 'https://beta.zotune.test';

/** A database with members, and a signed-in request for one of them. */
async function site(members) {
  const raw = sqlite(MIGRATION);
  const env = { APP: d1(raw), ASSETS: { fetch: async () => new Response('') } };
  const cookies = {};
  for (const m of members) {
    const { id } = raw.prepare('INSERT INTO users (name, email, role) VALUES (?1, ?2, ?3) RETURNING id').get(m.name, m.email ?? null, m.role ?? 'member');
    raw.prepare("INSERT INTO identities (provider, provider_user_id, user_id) VALUES ('github', ?1, ?2)").run(`gh-${id}`, id);
    const token = `token-for-member-${id}-padded-to-length`;
    raw.prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?1, ?2, unixepoch() + 3600)').run(await sha256hex(token), id);
    cookies[m.name] = { id, cookie: `__Host-zo_session=${token}` };
  }
  const remove = (who, confirm, origin = SITE) =>
    worker.fetch(new Request(`${SITE}/api/workspace/account/delete`, { method: 'POST', headers: { origin, 'content-type': 'application/json', ...(who ? { cookie: cookies[who].cookie } : {}) }, body: JSON.stringify({ confirm }) }), env);
  const count = (table, where = '1') => raw.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get().n;
  return { raw, env, cookies, remove, count };
}

test('deleting the account needs a sign-in, this site, and the typed confirmation', async () => {
  const s = await site([{ name: 'Mya', email: 'mya@example.com' }, { name: 'Nameless' }]);
  assert.equal((await s.remove(null, 'mya@example.com')).status, 401);
  assert.equal((await s.remove('Mya', 'mya@example.com', 'https://evil.test')).status, 403);
  const wrong = await s.remove('Mya', 'DELETE');
  assert.equal(wrong.status, 400);
  assert.match((await wrong.json()).error.message, /Type the email address/);
  assert.match((await (await s.remove('Nameless', 'nope')).json()).error.message, /Type DELETE/);
  assert.equal(s.count('users', 'id > 0'), 2, 'nobody was deleted');
});

test('a deleted account leaves nothing that names the member; what they did for others stays as Former member', async () => {
  const s = await site([{ name: 'Admin', email: 'admin@example.com', role: 'admin' }, { name: 'Mya', email: 'mya@example.com' }]);
  const admin = s.cookies.Admin.id;
  const mya = s.cookies.Mya.id;
  s.raw.prepare("INSERT INTO role_grants (user_id, role, granted_by) VALUES (?1, 'editor', ?2), (?2, 'admin', NULL)").run(mya, admin);
  s.raw.prepare("INSERT INTO settings (key, value, updated_by) VALUES ('signup.open', '\"on\"', ?1)").run(admin);

  const res = await s.remove('Admin', ' Admin@Example.com ');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /^__Host-zo_session=; .*Max-Age=0$/);
  assert.equal(s.count('users', `id = ${admin}`), 0);
  assert.equal(s.count('identities', `user_id = ${admin}`), 0);
  assert.equal(s.count('sessions', `user_id = ${admin}`), 0);
  assert.equal(s.count('role_grants', `user_id = ${admin}`), 0);
  assert.equal(s.raw.prepare('SELECT granted_by FROM role_grants WHERE user_id = ?1').get(mya).granted_by, 0, 'the level they gave stays, unsigned');
  assert.equal(s.raw.prepare("SELECT updated_by FROM settings WHERE key = 'signup.open'").get().updated_by, 0);
  assert.equal(s.count('users', `id = ${mya}`), 1, 'the other member is untouched');

  const me = await worker.fetch(new Request(`${SITE}/api/me`, { headers: { cookie: s.cookies.Admin.cookie } }), s.env);
  assert.deepEqual(await me.json(), { member: null }, 'the old session no longer signs anyone in');
});

test('the only owner cannot be deleted; one of two can', async () => {
  const one = await site([{ name: 'Owner', email: 'owner@example.com', role: 'owner' }]);
  const refused = await one.remove('Owner', 'owner@example.com');
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).error.message, /only owner/);

  const two = await site([{ name: 'Owner', email: 'owner@example.com', role: 'owner' }, { name: 'Second', email: 'second@example.com', role: 'owner' }]);
  assert.equal((await two.remove('Owner', 'owner@example.com')).status, 200);
  assert.equal((await two.remove('Second', 'second@example.com')).status, 409, 'now the only one');
});

test('the panel comes back to the page in view after a sign-in', async () => {
  const { returnPath } = await import('../app/js/components/you-menu.js');
  assert.equal(returnPath({ pathname: '/definition/itna', search: '?x=1' }), '/definition/itna?x=1');
});

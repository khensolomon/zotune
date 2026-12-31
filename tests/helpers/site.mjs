// A database with members, each signed in, and requests made as one of them.
import worker from '../../worker/index.js';
import { sha256hex } from '../../worker/lib/session.js';
import { MIGRATION, d1, sqlite } from './d1.mjs';

export const SITE = 'https://beta.zotune.test';
export const TEAM = [{ name: 'Olga', role: 'owner' }, { name: 'Adam', role: 'admin' }, { name: 'Edith', role: 'editor' }, { name: 'Mya' }, { name: 'Nu' }];

/** @param {{ name: string, role?: string }[]} members @param {Record<string, unknown>} [more]  bindings and variables */
export async function site(members = TEAM, more = {}) {
  const raw = sqlite(MIGRATION);
  const points = [];
  const env = { APP: d1(raw), ASSETS: { fetch: async () => new Response('') }, USAGE: { writeDataPoint: (p) => points.push(p) }, USAGE_DATASET: 'zotune_test', ENV_NAME: 'local', ...more };
  const who = {};
  for (const m of members) {
    const { id } = raw.prepare('INSERT INTO users (name, email, role) VALUES (?1, ?2, ?3) RETURNING id').get(m.name, `${m.name.toLowerCase()}@example.com`, m.role ?? 'member');
    raw.prepare("INSERT INTO identities (provider, provider_user_id, user_id) VALUES ('github', ?1, ?2)").run(`gh-${id}`, id);
    const token = `token-for-member-${id}-padded-to-length`;
    raw.prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?1, ?2, unixepoch() + 3600)').run(await sha256hex(token), id);
    who[m.name] = { id, cookie: `__Host-zo_session=${token}` };
  }
  const cookie = (as) => (as ? { cookie: who[as].cookie } : {});
  const get = (as, path, headers = {}) => worker.fetch(new Request(`${SITE}/api/${path}`, { headers: { ...cookie(as), ...headers } }), env);
  const post = (as, path, data, headers = {}) => worker.fetch(new Request(`${SITE}/api/${path}`, { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', ...cookie(as), ...headers }, body: JSON.stringify(data) }), env);
  const count = (table, where = '1') => raw.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get().n;
  return { raw, env, who, get, post, count, points };
}

export const failure = async (res) => (await res.json()).error.message;

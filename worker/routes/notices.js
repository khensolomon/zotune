/**
 * Site notices (table notices): a bar on every page, for maintenance or
 * information, scheduled by admins. A notice shows from announce_at (or
 * starts_at without one) until ends_at; times are seconds since 1970, UTC.
 *
 *   GET  /api/notices                    the notices in effect for everyone; kept
 *                                        for five minutes
 *   GET  /api/notices?for=me             the same plus those for members or editors,
 *                                        by the session's level; never cached
 *   GET  /api/workspace/notices          every notice, for admins
 *   POST /api/workspace/notices          a new notice, for admins
 *   POST /api/workspace/notices/{id}     a notice changed, for admins
 *   POST /api/workspace/notices/{id}/delete
 */
import { AppError } from '../../shared/errors.js';
import { atLeast } from '../../shared/roles.js';
import { json } from '../lib/http.js';
import { currentMember } from '../lib/session.js';

const KINDS = ['maintenance', 'info'];
const AUDIENCES = ['everyone', 'member', 'editor'];
const COLUMNS = 'id, kind, text, link, audience, announce_at, starts_at, ends_at, updated_at';

/** @typedef {{ APP: D1Database }} Env */

/** @param {Record<string, unknown>} r */
const notice = (r) => ({ id: Number(r.id), kind: String(r.kind), text: String(r.text), link: r.link ?? null, audience: String(r.audience), announce_at: r.announce_at ?? null, starts_at: Number(r.starts_at), ends_at: Number(r.ends_at), updated_at: Number(r.updated_at) });

/**
 * GET /api/notices
 * @param {Request} request @param {Env} env
 */
export async function notices(request, env) {
  const mine = new URL(request.url).searchParams.get('for') === 'me';
  const member = mine ? await currentMember(request, /** @type {any} */ (env)) : null;
  const audiences = ['everyone'];
  if (member) audiences.push('member');
  if (member && atLeast(member.role, 'editor')) audiences.push('editor');
  const { results } = await env.APP.prepare(
    `SELECT ${COLUMNS} FROM notices WHERE coalesce(announce_at, starts_at) <= unixepoch() AND ends_at > unixepoch() AND audience IN (${audiences.map((_, i) => `?${i + 1}`).join(', ')}) ORDER BY kind = 'maintenance' DESC, starts_at LIMIT 5`
  )
    .bind(...audiences)
    .all();
  return json({ notices: results.map(notice) }, mine ? {} : { cache: 300 });
}

/** @param {Record<string, unknown>} data */
function checked(data) {
  if (!KINDS.includes(/** @type {string} */ (data.kind))) throw new AppError('bad_request', `kind is one of ${KINDS.join(', ')}`);
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text || text.length > 280) throw new AppError('bad_request', 'text is 1 to 280 letters');
  const link = data.link === undefined || data.link === null || data.link === '' ? null : data.link;
  if (link !== null && (typeof link !== 'string' || link.length > 300 || !(/^\/(?!\/)/.test(link) || link.startsWith('https://')))) throw new AppError('bad_request', 'link is a path of this site or an https address');
  const audience = data.audience ?? 'everyone';
  if (!AUDIENCES.includes(/** @type {string} */ (audience))) throw new AppError('bad_request', `audience is one of ${AUDIENCES.join(', ')}`);
  const time = (/** @type {unknown} */ v, /** @type {string} */ name) => {
    if (!Number.isInteger(v) || /** @type {number} */ (v) < 0) throw new AppError('bad_request', `${name} is a time in seconds since 1970`);
    return /** @type {number} */ (v);
  };
  const starts = time(data.starts_at, 'starts_at');
  const ends = time(data.ends_at, 'ends_at');
  if (ends <= starts) throw new AppError('bad_request', 'A notice ends after it starts');
  const announce = data.announce_at === undefined || data.announce_at === null ? null : time(data.announce_at, 'announce_at');
  if (announce !== null && announce > starts) throw new AppError('bad_request', 'A notice is announced before it starts, or as it starts');
  return [data.kind, text, link, audience, announce, starts, ends];
}

/**
 * /api/workspace/notices…
 * @param {Request} request @param {Env} env @param {import('../lib/session.js').Member} actor @param {string[]} parts  after "notices"
 */
export async function manageNotices(request, env, actor, parts) {
  if (!atLeast(actor.role, 'admin')) throw new AppError('forbidden', 'Notices are for admins and owners.');
  const db = env.APP;
  if (request.method === 'GET' && parts.length === 0) {
    const { results } = await db.prepare(`SELECT ${COLUMNS} FROM notices ORDER BY ends_at DESC LIMIT 200`).all();
    return json({ notices: results.map(notice), now: Math.floor(Date.now() / 1000) });
  }
  if (request.method !== 'POST') throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
  const read = async () => {
    const data = await request.json().catch(() => null);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('bad_request', 'Send the notice as an object');
    return checked(data);
  };
  if (parts.length === 0) {
    const row = await db.prepare(`INSERT INTO notices (kind, text, link, audience, announce_at, starts_at, ends_at, updated_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) RETURNING ${COLUMNS}`).bind(...(await read()), actor.id).first();
    return json({ notice: notice(/** @type {any} */ (row)) });
  }
  const [id, what] = parts;
  if (!/^\d+$/.test(id)) throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
  if (what === 'delete' && parts.length === 2) {
    const out = await db.prepare('DELETE FROM notices WHERE id = ?1').bind(Number(id)).run();
    if (!out.meta.changes) throw new AppError('not_found', `No notice ${id}`);
    return json({ ok: true });
  }
  if (parts.length !== 1) throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
  const row = await db
    .prepare(`UPDATE notices SET kind = ?1, text = ?2, link = ?3, audience = ?4, announce_at = ?5, starts_at = ?6, ends_at = ?7, updated_by = ?8, updated_at = unixepoch() WHERE id = ?9 RETURNING ${COLUMNS}`)
    .bind(...(await read()), actor.id, Number(id))
    .first();
  if (!row) throw new AppError('not_found', `No notice ${id}`);
  return json({ notice: notice(/** @type {any} */ (row)) });
}

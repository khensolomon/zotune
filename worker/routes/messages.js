/**
 * The contact form, and the Inbox where admins read what it sends.
 *
 *   POST /api/messages                 { kind, body, reply_to?, page?, website? }
 *   GET  /api/messages                 a member's own messages, with the answers
 *   POST /api/messages/seen            the member has seen the answers
 *   GET  /api/workspace/messages?status=new|read|replied|done|all&kind=&from=member|visitor
 *        &answer=yes|no&q=&before=     admins; q matches the text, the member or the address
 *   POST /api/workspace/messages/bulk  { ids, action: read|done|new|thank|delete, answer? }   admins
 *   POST /api/workspace/messages/{id}  { status?, note?, answer? }   admins
 *   POST /api/workspace/messages/{id}/delete                         admins
 *
 * States: new (unread) → read (opened) → replied → done; any can be set
 * again. The note is the admins' own, never sent anywhere.
 *
 * An answer is a text the sender reads in their own Inbox: only a message
 * sent while signed in can have one; a visitor leaves an address (reply_to)
 * and is answered by mail, by hand.
 *
 * Spam: the form has a field people never see (website); a message that
 * fills it is answered as sent and not kept. A member sends at most 10 a
 * day, and the site takes at most 200 a day from visitors.
 */
import { AppError } from '../../shared/errors.js';
import { atLeast } from '../../shared/roles.js';
import { json } from '../lib/http.js';
import { currentMember } from '../lib/session.js';

export const KINDS = Object.freeze(['question', 'problem', 'idea', 'thanks', 'other']);
const STATES = ['new', 'read', 'replied', 'done'];
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,120}\.[a-z]{2,}$/i;
const PAGE = 30;
/** Most messages one action takes. */
const BULK_MAX = 200;

/** @typedef {{ APP: D1Database }} Env */

/** @param {Request} request */
async function bodyOf(request) {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('bad_request', 'Send the request as an object');
  return /** @type {Record<string, unknown>} */ (data);
}

/**
 * /api/messages…
 * @param {Request} request @param {Env} env @param {string[]} parts  after "messages"
 */
export async function messages(request, env, parts) {
  const db = env.APP;
  const member = await currentMember(request, /** @type {any} */ (env));
  if (request.method === 'GET' && parts.length === 0) {
    if (!member) throw new AppError('unauthorized', 'Sign in to read your messages.');
    const { results } = await db.prepare('SELECT id, kind, body, status, answer, answered_at, seen_at, created_at FROM messages WHERE user_id = ?1 ORDER BY id DESC LIMIT 100').bind(member.id).all();
    return json({ messages: results.map((r) => ({ id: Number(r.id), kind: String(r.kind), body: String(r.body), status: String(r.status), answer: r.answer ?? null, answered_at: r.answered_at ?? null, unseen: r.answer !== null && r.seen_at === null, at: Number(r.created_at) })) });
  }
  if (request.method !== 'POST') throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
  if (parts.length === 1 && parts[0] === 'seen') {
    if (!member) throw new AppError('unauthorized', 'Sign in to read your messages.');
    await db.prepare('UPDATE messages SET seen_at = unixepoch() WHERE user_id = ?1 AND answer IS NOT NULL AND seen_at IS NULL').bind(member.id).run();
    return json({ ok: true });
  }
  if (parts.length !== 0) throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
  const data = await bodyOf(request);
  if (!KINDS.includes(/** @type {string} */ (data.kind))) throw new AppError('bad_request', `kind is one of ${KINDS.join(', ')}`);
  const body = typeof data.body === 'string' ? data.body.replace(/\r\n?/g, '\n').trim() : '';
  if (body.length < 3 || body.length > 4000) throw new AppError('bad_request', 'A message is 3 to 4000 letters');
  const reply = typeof data.reply_to === 'string' && data.reply_to.trim() ? data.reply_to.trim() : null;
  if (reply !== null && !EMAIL.test(reply)) throw new AppError('bad_request', 'reply_to is an email address');
  const page = typeof data.page === 'string' && /^\/(?!\/)/.test(data.page) ? data.page.slice(0, 300) : null;
  // The field people never see: answered as sent, and not kept.
  if (typeof data.website === 'string' && data.website) return json({ ok: true });
  if (member) {
    const n = Number((await db.prepare('SELECT count(*) AS n FROM messages WHERE user_id = ?1 AND created_at > unixepoch() - 86400').bind(member.id).first())?.n ?? 0);
    if (n >= 10) throw new AppError('rate_limited', 'That is many messages for one day. Please write again tomorrow.');
  } else {
    const n = Number((await db.prepare('SELECT count(*) AS n FROM messages WHERE user_id IS NULL AND created_at > unixepoch() - 86400').first())?.n ?? 0);
    if (n >= 200) throw new AppError('rate_limited', 'The site has taken many messages today. Sign in to send yours, or try again tomorrow.');
  }
  await db.prepare('INSERT INTO messages (user_id, kind, body, reply_to, page) VALUES (?1, ?2, ?3, ?4, ?5)').bind(member?.id ?? null, data.kind, body, reply, page).run();
  return json({ ok: true, answered: member ? 'inbox' : reply ? 'mail' : 'none' });
}

/**
 * /api/workspace/messages…
 * @param {Request} request @param {Env} env @param {import('../lib/session.js').Member} actor @param {string[]} parts  after "messages"
 */
export async function inbox(request, env, actor, parts) {
  if (!atLeast(actor.role, 'admin')) throw new AppError('forbidden', 'The Inbox is for admins and owners.');
  const db = env.APP;
  if (request.method === 'GET' && parts.length === 0) {
    const q = new URL(request.url).searchParams;
    const status = q.get('status') ?? 'new';
    if (status !== 'all' && !STATES.includes(status)) throw new AppError('bad_request', `status is all, ${STATES.join(', ')}`);
    const kind = q.get('kind') ?? '';
    if (kind && !KINDS.includes(kind)) throw new AppError('bad_request', `kind is one of ${KINDS.join(', ')}`);
    const before = q.get('before');
    if (before !== null && !/^\d+$/.test(before)) throw new AppError('bad_request', 'before is a message id');
    const contains = (q.get('q') ?? '').trim().slice(0, 100);
    const from = q.get('from') ?? '';
    if (from && from !== 'member' && from !== 'visitor') throw new AppError('bad_request', 'from is member or visitor');
    const answered = q.get('answer') ?? '';
    if (answered && answered !== 'yes' && answered !== 'no') throw new AppError('bad_request', 'answer is yes or no');
    const [{ results }, counts] = await Promise.all([
      db
        .prepare(
          `SELECT m.*, u.name FROM messages m LEFT JOIN users u ON u.id = m.user_id
           WHERE (?1 = 'all' OR m.status = ?1) AND (?2 = '' OR m.kind = ?2)
             AND (?3 = '' OR instr(lower(m.body), lower(?3)) > 0 OR instr(lower(coalesce(u.name, '')), lower(?3)) > 0 OR instr(lower(coalesce(u.email, m.reply_to, '')), lower(?3)) > 0)
             AND (?4 IS NULL OR m.id < ?4)
             ${from === 'member' ? 'AND m.user_id IS NOT NULL' : from === 'visitor' ? 'AND m.user_id IS NULL' : ''}
             ${answered === 'yes' ? 'AND m.answer IS NOT NULL' : answered === 'no' ? 'AND m.answer IS NULL' : ''}
           ORDER BY m.id DESC LIMIT ${PAGE + 1}`
        )
        .bind(status, kind, contains, before === null ? null : Number(before))
        .all(),
      db.prepare('SELECT status, count(*) AS n FROM messages GROUP BY status').all()
    ]);
    return json({
      messages: results.slice(0, PAGE).map((r) => ({
        id: Number(r.id),
        kind: String(r.kind),
        body: String(r.body),
        status: String(r.status),
        from: r.user_id === null ? null : { id: Number(r.user_id), name: String(r.name ?? 'Former member') },
        reply_to: r.reply_to ?? null,
        page: r.page ?? null,
        note: r.note ?? null,
        answer: r.answer ?? null,
        answered_at: r.answered_at ?? null,
        seen: r.seen_at !== null,
        at: Number(r.created_at)
      })),
      more: results.length > PAGE,
      counts: { new: 0, read: 0, replied: 0, done: 0, ...Object.fromEntries(counts.results.map((c) => [String(c.status), Number(c.n)])) },
      unread: Number(counts.results.find((c) => c.status === 'new')?.n ?? 0)
    });
  }
  const [id, what] = parts;
  if (request.method === 'POST' && id === 'bulk' && parts.length === 1) {
    // One action on many: { ids, action: read|done|new|thank|delete, answer? }. A thank-you
    // reaches members only; a visitor has no Inbox and is counted as skipped.
    const data = await bodyOf(request);
    if (!Array.isArray(data.ids) || data.ids.length < 1 || data.ids.length > BULK_MAX || !data.ids.every((n) => Number.isInteger(n) && n > 0)) throw new AppError('bad_request', `ids lists 1 to ${BULK_MAX} message ids`);
    const ids = [...new Set(/** @type {number[]} */ (data.ids))];
    const marks = ids.map((_, i) => `?${i + 1}`).join(', ');
    const action = data.action;
    if (action === 'delete') {
      const out = await db.prepare(`DELETE FROM messages WHERE id IN (${marks})`).bind(...ids).run();
      return json({ ok: true, changed: out.meta.changes, skipped: 0 });
    }
    if (action === 'thank') {
      const answer = typeof data.answer === 'string' ? data.answer.replace(/\r\n?/g, '\n').trim() : '';
      if (!answer || answer.length > 4000) throw new AppError('bad_request', 'An answer is 1 to 4000 letters');
      const out = await db.prepare(`UPDATE messages SET answer = ?${ids.length + 1}, answered_by = ?${ids.length + 2}, answered_at = unixepoch(), seen_at = NULL, status = 'done' WHERE id IN (${marks}) AND user_id IS NOT NULL`).bind(...ids, answer, actor.id).run();
      const all = await db.prepare(`UPDATE messages SET status = 'done' WHERE id IN (${marks}) AND user_id IS NULL`).bind(...ids).run();
      return json({ ok: true, changed: out.meta.changes, skipped: all.meta.changes });
    }
    if (!STATES.includes(/** @type {string} */ (action)) || action === 'replied') throw new AppError('bad_request', 'action is read, done, new, thank or delete');
    const out = await db.prepare(`UPDATE messages SET status = ?${ids.length + 1} WHERE id IN (${marks})`).bind(...ids, action).run();
    return json({ ok: true, changed: out.meta.changes, skipped: 0 });
  }
  if (request.method !== 'POST' || !/^\d+$/.test(id ?? '')) throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
  const row = /** @type {{ id: number, user_id: number | null, status: string } | null} */ (await db.prepare('SELECT id, user_id, status FROM messages WHERE id = ?1').bind(Number(id)).first());
  if (!row) throw new AppError('not_found', `No message ${id}`);
  if (what === 'delete' && parts.length === 2) {
    await db.prepare('DELETE FROM messages WHERE id = ?1').bind(row.id).run();
    return json({ ok: true });
  }
  if (parts.length !== 1) throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
  const data = await bodyOf(request);
  const sets = [];
  const binds = [row.id];
  const set = (/** @type {string} */ col, /** @type {unknown} */ v) => sets.push(`${col} = ?${binds.push(/** @type {any} */ (v))}`);
  if (data.answer !== undefined) {
    if (row.user_id === null) throw new AppError('conflict', 'A visitor has no Inbox; answer by mail to the address left, and set the state.');
    const answer = typeof data.answer === 'string' ? data.answer.replace(/\r\n?/g, '\n').trim() : '';
    if (!answer || answer.length > 4000) throw new AppError('bad_request', 'An answer is 1 to 4000 letters');
    set('answer', answer);
    set('answered_by', actor.id);
    sets.push('answered_at = unixepoch()', 'seen_at = NULL');
    if (data.status === undefined) set('status', 'replied');
  }
  if (data.status !== undefined) {
    if (!STATES.includes(/** @type {string} */ (data.status))) throw new AppError('bad_request', `status is one of ${STATES.join(', ')}`);
    set('status', data.status);
  }
  if (data.note !== undefined) {
    const note = data.note === null || data.note === '' ? null : data.note;
    if (note !== null && (typeof note !== 'string' || note.length > 1000)) throw new AppError('bad_request', 'note is text of at most 1000 letters');
    set('note', note);
  }
  if (!sets.length) throw new AppError('bad_request', 'Send a status, a note or an answer');
  await db.prepare(`UPDATE messages SET ${sets.join(', ')} WHERE id = ?1`).bind(...binds).run();
  const now = await db.prepare('SELECT status, note, answer, answered_at FROM messages WHERE id = ?1').bind(row.id).first();
  return json({ ok: true, status: String(now?.status), note: now?.note ?? null, answer: now?.answer ?? null, answered_at: now?.answered_at ?? null });
}

/**
 * Comments on an entry (table comments): plain text from signed-in members,
 * shown under the entry with the member's name. They show at once; editors
 * hide one in the workspace, and its author deletes it. The site setting
 * comments.open closes new comments.
 *
 * Any reader reports a comment: the report arrives in the admins' Inbox as
 * a problem message pointing at the entry, with the comment's text.
 *
 *   GET  /api/comments?entry=                 the entry's comments, newest first
 *   POST /api/comments                        { entryId, word, body }: a member's comment
 *   POST /api/comments/{id}/delete            the author deletes their own
 *   POST /api/comments/{id}/report            { reason, note? }: anyone reports one
 *   GET  /api/workspace/comments?show=visible|hidden&q=&offset=   editors: all of them
 *   POST /api/workspace/comments/{id}         { status: visible | hidden }, editors
 */
import { AppError } from '../../shared/errors.js';
import { atLeast } from '../../shared/roles.js';
import { json } from '../lib/http.js';
import { currentMember } from '../lib/session.js';
import { getSetting } from '../lib/settings.js';

const ID = /^[\w:.\-]{1,80}$/;
const REASONS = ['abusive', 'spam', 'wrong', 'other'];
const PAGE = 50;

/** @typedef {{ APP: D1Database }} Env */

/** @param {Request} request */
async function bodyOf(request) {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('bad_request', 'Send the request as an object');
  return /** @type {Record<string, unknown>} */ (data);
}

/**
 * /api/comments…
 * @param {Request} request @param {Env} env @param {string[]} parts  after "comments"
 */
export async function comments(request, env, parts) {
  const db = env.APP;
  const member = await currentMember(request, /** @type {any} */ (env));
  if (request.method === 'GET' && parts.length === 0) {
    const entry = new URL(request.url).searchParams.get('entry') ?? '';
    if (!ID.test(entry)) throw new AppError('bad_request', 'entry is an id of the dictionary');
    const { results } = await db
      .prepare("SELECT c.id, c.body, c.created_at, c.user_id, u.name, u.avatar_url, u.role FROM comments c JOIN users u ON u.id = c.user_id WHERE c.entry_id = ?1 AND c.status = 'visible' ORDER BY c.id DESC LIMIT 200")
      .bind(entry)
      .all();
    return json({
      open: (await getSetting(env, 'comments.open')) === 'on',
      comments: results.map((r) => ({ id: Number(r.id), body: String(r.body), at: Number(r.created_at), by: Number(r.user_id), name: String(r.name), avatar_url: r.avatar_url ?? null, editor: atLeast(String(r.role), 'editor'), mine: member !== null && Number(r.user_id) === member.id })),
      me: member ? { name: member.name, avatar_url: member.avatar_url ?? null } : null
    });
  }
  if (request.method !== 'POST') throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
  if (parts.length === 0) {
    if (!member) throw new AppError('unauthorized', 'Sign in to comment.');
    if ((await getSetting(env, 'comments.open')) !== 'on') throw new AppError('forbidden', 'New comments are closed for now.');
    const data = await bodyOf(request);
    if (typeof data.entryId !== 'string' || !ID.test(data.entryId)) throw new AppError('bad_request', 'entryId is an id of the dictionary');
    const word = typeof data.word === 'string' ? data.word.trim() : '';
    if (!word || word.length > 120) throw new AppError('bad_request', 'word is the headword');
    const body = typeof data.body === 'string' ? data.body.replace(/\r\n?/g, '\n').trim() : '';
    if (!body || body.length > 2000) throw new AppError('bad_request', 'A comment is 1 to 2000 letters of plain text');
    const recent = Number((await db.prepare('SELECT count(*) AS n FROM comments WHERE user_id = ?1 AND created_at > unixepoch() - 600').bind(member.id).first())?.n ?? 0);
    if (recent >= 10) throw new AppError('rate_limited', 'That is many comments in a short while. Try again in a few minutes.');
    const row = await db.prepare('INSERT INTO comments (user_id, entry_id, word, body) VALUES (?1, ?2, ?3, ?4) RETURNING id, created_at').bind(member.id, data.entryId, word, body).first();
    return json({ comment: { id: Number(row?.id), body, at: Number(row?.created_at), by: member.id, name: member.name, avatar_url: member.avatar_url ?? null, editor: atLeast(member.role, 'editor'), mine: true } });
  }
  const [id, what] = parts;
  if (!/^\d+$/.test(id) || parts.length !== 2) throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
  const row = /** @type {{ id: number, user_id: number, entry_id: string, word: string, body: string } | null} */ (await db.prepare('SELECT id, user_id, entry_id, word, body FROM comments WHERE id = ?1').bind(Number(id)).first());
  if (!row) throw new AppError('not_found', `No comment ${id}`);
  if (what === 'delete') {
    if (!member) throw new AppError('unauthorized', 'Sign in to delete your comment.');
    if (Number(row.user_id) !== member.id) throw new AppError('forbidden', 'Only its author deletes a comment; editors hide one in the workspace.');
    await db.prepare('DELETE FROM comments WHERE id = ?1').bind(row.id).run();
    return json({ ok: true });
  }
  if (what === 'report') {
    const data = await bodyOf(request);
    if (!REASONS.includes(/** @type {string} */ (data.reason))) throw new AppError('bad_request', `reason is one of ${REASONS.join(', ')}`);
    const note = typeof data.note === 'string' ? data.note.trim().slice(0, 500) : '';
    const text = `Comment #${row.id} on “${row.word}” reported as ${data.reason}.${note ? `\n\n${note}` : ''}\n\nThe comment:\n${String(row.body).slice(0, 1500)}`;
    await db.prepare("INSERT INTO messages (user_id, kind, body, page) VALUES (?1, 'problem', ?2, ?3)").bind(member?.id ?? null, text, `/definition/${encodeURIComponent(row.word)}`).run();
    return json({ ok: true });
  }
  throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
}

/**
 * /api/workspace/comments…
 * @param {Request} request @param {Env} env @param {import('../lib/session.js').Member} actor @param {string | undefined} id
 */
export async function moderate(request, env, actor, id) {
  if (!atLeast(actor.role, 'editor')) throw new AppError('forbidden', 'Comments are moderated by editors, admins and owners.');
  const db = env.APP;
  if (request.method === 'GET' && id === undefined) {
    const q = new URL(request.url).searchParams;
    const show = q.get('show') ?? 'visible';
    if (show !== 'visible' && show !== 'hidden') throw new AppError('bad_request', 'show is visible or hidden');
    const offset = Number(q.get('offset') ?? 0);
    if (!Number.isInteger(offset) || offset < 0) throw new AppError('bad_request', 'offset is a whole number, 0 or more');
    const contains = (q.get('q') ?? '').trim().slice(0, 100);
    const [{ results }, counts] = await Promise.all([
      db
        .prepare(
          `SELECT c.id, c.body, c.word, c.entry_id, c.status, c.created_at, c.user_id, u.name FROM comments c JOIN users u ON u.id = c.user_id
           WHERE c.status = ?1 AND (?2 = '' OR instr(lower(c.body), lower(?2)) > 0 OR instr(lower(c.word), lower(?2)) > 0 OR instr(lower(u.name), lower(?2)) > 0)
           ORDER BY c.id DESC LIMIT ${PAGE + 1} OFFSET ${offset}`
        )
        .bind(show, contains)
        .all(),
      db.prepare('SELECT status, count(*) AS n FROM comments GROUP BY status').all()
    ]);
    return json({
      comments: results.slice(0, PAGE).map((r) => ({ id: Number(r.id), body: String(r.body), word: String(r.word), entry_id: String(r.entry_id), status: String(r.status), at: Number(r.created_at), by: Number(r.user_id), name: String(r.name) })),
      more: results.length > PAGE,
      counts: { visible: 0, hidden: 0, ...Object.fromEntries(counts.results.map((c) => [String(c.status), Number(c.n)])), week: Number((await db.prepare('SELECT count(*) AS n FROM comments WHERE created_at >= unixepoch() - 7 * 86400').first())?.n ?? 0) }
    });
  }
  if (request.method === 'POST' && /^\d+$/.test(id ?? '')) {
    const data = await bodyOf(request);
    if (data.status !== 'visible' && data.status !== 'hidden') throw new AppError('bad_request', 'status is visible or hidden');
    const out = await db.prepare('UPDATE comments SET status = ?2 WHERE id = ?1').bind(Number(id), data.status).run();
    if (!out.meta.changes) throw new AppError('not_found', `No comment ${id}`);
    return json({ ok: true, status: data.status });
  }
  throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
}

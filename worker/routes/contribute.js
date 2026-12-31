/**
 * What members give: likes of entries, answers on meanings (helpful,
 * correct), and suggested changes. The page applies each on the device
 * first and keeps it in its outbox (app/js/actions.js); signed in, the
 * outbox is sent here, a batch at a time.
 *
 *   POST /api/contribute   { items: [{ type, payload }] }, at most 100; signed in.
 *                          Answers { results: [{ ok, id?, error? }] } in the same
 *                          order: one item's fault never stops the others.
 *     like      { entryId, word?, on }
 *     vote      { kind: helpful | correct, senseId, value: yes | no | null, entryId?, word? }
 *     proposal  { entryId, fields }   entryId "new:…" for a new word; fields as the
 *                                     editor page has them (word and gloss needed)
 *     bookmark  taken and not kept: bookmarks stay on the device
 *
 *   GET  /api/workspace/suggestions?status=&mine=1&before=   30 a page, newest first;
 *                          a member sees their own, editors all. ?format=json with
 *                          status=approved: the approved ones as a file (admins)
 *   POST /api/workspace/suggestions/{id}/review     { decision: approve | reject, note? }  editors
 *   POST /api/workspace/suggestions/{id}/withdraw   the author, while it waits
 *   POST /api/workspace/suggestions/exported        { apply? }: admins mark every approved
 *                          suggestion as exported; counted only unless apply is true
 *   GET  /api/workspace/ratings?scope=mine|site     the member's own likes and answers;
 *                          editors also the site's: most liked, most often "not correct"
 *                          and "not helpful"
 *
 * Nothing here writes to the dictionary, which is built elsewhere: an
 * approved suggestion waits to be exported to its data. An editor's own
 * suggestion is approved as it arrives.
 */
import { AppError } from '../../shared/errors.js';
import { atLeast } from '../../shared/roles.js';
import { json } from '../lib/http.js';
import { currentMember } from '../lib/session.js';

const ID = /^[\w:.\-]{1,80}$/;
const FIELDS = { word: 120, pos: 60, gloss: 300, definition: 2000, exampleZo: 1000, exampleEn: 1000, note: 1000, sense: 80 };
const STATUSES = ['pending', 'approved', 'rejected', 'withdrawn', 'exported'];
const PAGE = 30;

/** @typedef {{ APP: D1Database }} Env */
/** @typedef {import('../lib/session.js').Member} Member */

/** @param {Request} request */
async function bodyOf(request) {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('bad_request', 'Send the request as an object');
  return /** @type {Record<string, unknown>} */ (data);
}

/** @param {unknown} v @param {string} name */
const idOf = (v, name) => {
  if (typeof v !== 'string' || !ID.test(v)) throw new AppError('bad_request', `${name} is an id of the dictionary`);
  return v;
};
/** @param {unknown} v */
const wordOf = (v) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');

/**
 * One item of the outbox, applied.
 * @param {D1Database} db @param {Member} member @param {unknown} item
 * @returns {Promise<{ ok: true, id?: number, kept?: boolean }>}
 */
async function apply(db, member, item) {
  const { type, payload: p } = /** @type {{ type?: unknown, payload?: any }} */ (item ?? {});
  if (!p || typeof p !== 'object') throw new AppError('bad_request', 'An item is { type, payload }');
  if (type === 'bookmark') return { ok: true, kept: false };
  if (type === 'like') {
    const entry = idOf(p.entryId, 'entryId');
    if (typeof p.on !== 'boolean') throw new AppError('bad_request', 'on is true or false');
    if (p.on) await db.prepare('INSERT INTO likes (user_id, entry_id, word) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, entry_id) DO NOTHING').bind(member.id, entry, wordOf(p.word)).run();
    else await db.prepare('DELETE FROM likes WHERE user_id = ?1 AND entry_id = ?2').bind(member.id, entry).run();
    return { ok: true };
  }
  if (type === 'vote') {
    const sense = idOf(p.senseId, 'senseId');
    if (p.kind !== 'helpful' && p.kind !== 'correct') throw new AppError('bad_request', 'kind is helpful or correct');
    if (p.value !== 'yes' && p.value !== 'no' && p.value !== null) throw new AppError('bad_request', 'value is yes, no or null');
    if (p.value === null) await db.prepare('DELETE FROM sense_votes WHERE user_id = ?1 AND sense_id = ?2 AND kind = ?3').bind(member.id, sense, p.kind).run();
    else
      await db
        .prepare('INSERT INTO sense_votes (user_id, sense_id, kind, value, entry_id, word) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (user_id, sense_id, kind) DO UPDATE SET value = excluded.value, created_at = unixepoch()')
        .bind(member.id, sense, p.kind, p.value, p.entryId === undefined ? '' : idOf(p.entryId, 'entryId'), wordOf(p.word))
        .run();
    return { ok: true };
  }
  if (type === 'proposal') {
    if (typeof p.entryId !== 'string' || !p.entryId) throw new AppError('bad_request', 'entryId names the entry, or "new:word"');
    const entry = p.entryId.startsWith('new:') ? null : idOf(p.entryId, 'entryId');
    if (!p.fields || typeof p.fields !== 'object' || Array.isArray(p.fields)) throw new AppError('bad_request', 'fields holds the suggestion');
    /** @type {Record<string, string>} */
    const fields = {};
    for (const [k, v] of Object.entries(p.fields)) {
      if (!Object.hasOwn(FIELDS, k)) throw new AppError('bad_request', `fields holds ${JSON.stringify(k)}, which a suggestion does not have`);
      if (v === null || v === '') continue;
      if (typeof v !== 'string') throw new AppError('bad_request', `fields.${k} is text`);
      const max = FIELDS[/** @type {keyof typeof FIELDS} */ (k)];
      if (v.length > max) throw new AppError('bad_request', `fields.${k} is at most ${max} letters`);
      fields[k] = v.trim();
    }
    if (!fields.word || !fields.gloss) throw new AppError('bad_request', 'A suggestion needs the word and its meaning in English');
    const own = atLeast(member.role, 'editor');
    const row = await db
      .prepare(`INSERT INTO suggestions (user_id, entry_id, word, fields, status, reviewed_by, reviewed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ${own ? 'unixepoch()' : 'NULL'}) RETURNING id`)
      .bind(member.id, entry, fields.word, JSON.stringify(fields), own ? 'approved' : 'pending', own ? member.id : null)
      .first();
    return { ok: true, id: Number(row?.id) };
  }
  throw new AppError('bad_request', `type ${JSON.stringify(type)} is not something a member gives`);
}

/**
 * POST /api/contribute
 * @param {Request} request @param {Env} env
 */
export async function contribute(request, env) {
  const member = await currentMember(request, /** @type {any} */ (env));
  if (!member) throw new AppError('unauthorized', 'Sign in to send likes, answers and suggestions.');
  const data = await bodyOf(request);
  if (!Array.isArray(data.items) || data.items.length < 1 || data.items.length > 100) throw new AppError('bad_request', 'items lists 1 to 100 things');
  const results = [];
  for (const item of data.items) {
    try {
      results.push(await apply(env.APP, member, item));
    } catch (err) {
      // A fault of the item is said for that item; anything else stops the batch.
      if (!(err instanceof AppError) || err.code !== 'bad_request') throw err;
      results.push({ ok: false, error: err.message });
    }
  }
  return json({ results });
}

/** @param {Record<string, unknown>} r */
const suggestion = (r) => ({
  id: Number(r.id),
  entry_id: r.entry_id ?? null,
  word: String(r.word),
  fields: JSON.parse(String(r.fields)),
  status: String(r.status),
  by: r.user_id === null ? null : { id: Number(r.user_id), name: String(r.author ?? 'Former member') },
  review: r.reviewed_at === null ? null : { by: r.reviewer ?? null, note: r.review_note ?? null, at: Number(r.reviewed_at) },
  created_at: Number(r.created_at)
});

/**
 * /api/workspace/suggestions…
 * @param {Request} request @param {Env} env @param {Member} actor @param {string[]} parts  after "suggestions"
 */
export async function suggestions(request, env, actor, parts) {
  const db = env.APP;
  const editor = atLeast(actor.role, 'editor');
  const [a, b] = parts;
  if (request.method === 'GET' && parts.length === 0) {
    const q = new URL(request.url).searchParams;
    const status = q.get('status') ?? 'pending';
    if (status !== 'all' && !STATUSES.includes(status)) throw new AppError('bad_request', `status is all, ${STATUSES.join(', ')}`);
    const mine = !editor || q.get('mine') === '1';
    const before = q.get('before');
    if (before !== null && !/^\d+$/.test(before)) throw new AppError('bad_request', 'before is a suggestion id');
    const where = ['1 = 1'];
    const binds = [];
    if (status !== 'all') where.push(`s.status = ?${binds.push(status)}`);
    if (mine) where.push(`s.user_id = ?${binds.push(actor.id)}`);
    const select = `SELECT s.*, u.name AS author, r.name AS reviewer FROM suggestions s LEFT JOIN users u ON u.id = s.user_id LEFT JOIN users r ON r.id = s.reviewed_by WHERE ${where.join(' AND ')}`;
    if (q.get('format') === 'json') {
      if (!atLeast(actor.role, 'admin')) throw new AppError('forbidden', 'Only admins and owners export suggestions.');
      const { results } = await db.prepare(`${select} ORDER BY s.id`).bind(...binds).all();
      return new Response(`${JSON.stringify({ exported_at: new Date().toISOString(), status, suggestions: results.map(suggestion) }, null, 2)}\n`, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="zotune-suggestions-${status}-${new Date().toISOString().slice(0, 10)}.json"`, 'cache-control': 'no-store' }
      });
    }
    const page = before === null ? '' : ` AND s.id < ?${binds.push(Number(before))}`;
    const [{ results }, counts] = await Promise.all([
      db.prepare(`${select}${page} ORDER BY s.id DESC LIMIT ${PAGE + 1}`).bind(...binds).all(),
      mine ? db.prepare('SELECT status, count(*) AS n FROM suggestions WHERE user_id = ?1 GROUP BY status').bind(actor.id).all() : db.prepare('SELECT status, count(*) AS n FROM suggestions GROUP BY status').all()
    ]);
    return json({ suggestions: results.slice(0, PAGE).map(suggestion), more: results.length > PAGE, counts: Object.fromEntries(counts.results.map((c) => [String(c.status), Number(c.n)])), reviews: editor });
  }
  if (request.method !== 'POST') throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
  if (a === 'exported' && parts.length === 1) {
    if (!atLeast(actor.role, 'admin')) throw new AppError('forbidden', 'Only admins and owners mark suggestions as exported.');
    const data = await bodyOf(request);
    const waiting = Number((await db.prepare("SELECT count(*) AS n FROM suggestions WHERE status = 'approved'").first())?.n ?? 0);
    if (data.apply !== true) return json({ ok: true, applied: false, approved: waiting });
    const out = await db.prepare("UPDATE suggestions SET status = 'exported' WHERE status = 'approved'").run();
    return json({ ok: true, applied: true, exported: out.meta.changes });
  }
  if (!/^\d+$/.test(a ?? '') || parts.length !== 2) throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
  const row = /** @type {{ id: number, user_id: number, status: string } | null} */ (await db.prepare('SELECT id, user_id, status FROM suggestions WHERE id = ?1').bind(Number(a)).first());
  if (!row) throw new AppError('not_found', `No suggestion ${a}`);
  if (b === 'withdraw') {
    if (Number(row.user_id) !== actor.id) throw new AppError('forbidden', 'Only its author withdraws a suggestion.');
    if (row.status !== 'pending') throw new AppError('conflict', `This suggestion is ${row.status}; only one that waits can be withdrawn.`);
    await db.prepare("UPDATE suggestions SET status = 'withdrawn' WHERE id = ?1 AND status = 'pending'").bind(row.id).run();
    return json({ ok: true, status: 'withdrawn' });
  }
  if (b === 'review') {
    if (!editor) throw new AppError('forbidden', 'Suggestions are reviewed by editors, admins and owners.');
    const data = await bodyOf(request);
    if (data.decision !== 'approve' && data.decision !== 'reject') throw new AppError('bad_request', 'decision is approve or reject');
    const note = data.note === undefined || data.note === null || data.note === '' ? null : data.note;
    if (note !== null && (typeof note !== 'string' || note.length > 500)) throw new AppError('bad_request', 'note is text of at most 500 letters');
    if (row.status !== 'pending') throw new AppError('conflict', `This suggestion is already ${row.status}.`);
    const status = data.decision === 'approve' ? 'approved' : 'rejected';
    await db.prepare("UPDATE suggestions SET status = ?2, reviewed_by = ?3, review_note = ?4, reviewed_at = unixepoch() WHERE id = ?1 AND status = 'pending'").bind(row.id, status, actor.id, note).run();
    return json({ ok: true, status });
  }
  throw new AppError('not_found', `No API route for POST ${new URL(request.url).pathname}`);
}

/**
 * GET /api/workspace/ratings?scope=mine|site
 * @param {Request} request @param {Env} env @param {Member} actor
 */
export async function ratings(request, env, actor) {
  const db = env.APP;
  const scope = new URL(request.url).searchParams.get('scope') ?? 'mine';
  if (scope === 'mine') {
    const [likes, votes] = await Promise.all([
      db.prepare('SELECT entry_id, word, created_at FROM likes WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 200').bind(actor.id).all(),
      db.prepare('SELECT sense_id, kind, value, entry_id, word, created_at FROM sense_votes WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 200').bind(actor.id).all()
    ]);
    return json({ scope, likes: likes.results, votes: votes.results });
  }
  if (scope !== 'site') throw new AppError('bad_request', 'scope is mine or site');
  if (!atLeast(actor.role, 'editor')) throw new AppError('forbidden', "The site's ratings are for editors, admins and owners.");
  const against = (/** @type {string} */ kind) =>
    db
      .prepare(
        `SELECT sense_id, max(entry_id) AS entry_id, max(word) AS word, sum(value = 'no') AS no, sum(value = 'yes') AS yes FROM sense_votes WHERE kind = ?1
         GROUP BY sense_id HAVING no > 0 ORDER BY no DESC, yes, sense_id LIMIT 50`
      )
      .bind(kind)
      .all();
  const [liked, wrong, unhelpful, totals] = await Promise.all([
    db.prepare('SELECT entry_id, max(word) AS word, count(*) AS n FROM likes GROUP BY entry_id ORDER BY n DESC, entry_id LIMIT 50').all(),
    against('correct'),
    against('helpful'),
    db.prepare('SELECT (SELECT count(*) FROM likes) AS likes, (SELECT count(*) FROM sense_votes) AS votes, (SELECT count(DISTINCT user_id) FROM (SELECT user_id FROM likes UNION SELECT user_id FROM sense_votes)) AS members').first()
  ]);
  return json({ scope, totals, liked: liked.results, wrong: wrong.results, unhelpful: unhelpful.results });
}

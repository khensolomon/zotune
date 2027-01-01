/**
 * Words looked up (search_counts), to find what the dictionary lacks. The
 * dictionary is on the reader's device, so the page says what was asked and
 * whether an entry answered (app/js/searched.js): a word or short phrase,
 * and nothing about who asked.
 *
 *   POST /api/searches                      { term, found }: counted for today (UTC)
 *   GET  /api/searches/popular              the 12 words found most in the last 7 days, for
 *                                           the home page; kept for ten minutes. Only words the
 *                                           table headwords has (a page's own word that a word
 *                                           was found is not taken for it), looked up on at
 *                                           least two days or three times, so one reader's
 *                                           lookups never show
 *   GET  /api/searches/meant?term=          the right spelling editors gave a misspelling, or
 *                                           null; kept for ten minutes
 *   GET  /api/workspace/searches            editors: ?show=missed|found|all (missed: never
 *                                           found in the period), ?days=1|7|30|90|0 (0: all
 *                                           kept), ?q= (contains), ?order=hits|recent|az,
 *                                           ?label=open|none|add|misspelling|noise|all (open:
 *                                           to sort or to add), ?offset=; 50 a page;
 *                                           ?format=csv: every matching word
 *   POST /api/workspace/searches/mark       { terms: [..], label?, note?, means? }: editors label up
 *                                           to 200 words at once (label null takes it off);
 *                                           a note goes on one word
 *   POST /api/workspace/searches/prune      { days }: admins delete the counts of days older
 *                                           than that many days (at least 30)
 *
 * Labels say what a word never found is: to add, a misspelling, or noise. A
 * word without one is still to be sorted.
 */
import { AppError } from '../../shared/errors.js';
import { atLeast } from '../../shared/roles.js';
import { json } from '../lib/http.js';
import { getSetting } from '../lib/settings.js';
import { csvCell } from './members.js';
import { matchKey } from '../../app/js/text.js';

const PAGE = 50;
const DAYS = [1, 7, 30, 90, 0];
const LABELS = ['add', 'misspelling', 'noise'];
const TERM = /^[\p{L}\p{N}][\p{L}\p{N}' -]{0,59}$/u;

const today = () => new Date().toISOString().slice(0, 10);

/** @param {Request} request */
async function bodyOf(request) {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AppError('bad_request', 'Send the request as an object');
  return /** @type {Record<string, unknown>} */ (data);
}

/** @param {unknown} term */
function termOf(term) {
  const t = typeof term === 'string' ? term.trim().toLowerCase() : '';
  if (!TERM.test(t)) throw new AppError('bad_request', 'term is a word or short phrase of at most 60 letters');
  return t;
}

/**
 * POST /api/searches
 * @param {Request} request
 * @param {{ APP: D1Database }} env
 */
export async function searched(request, env) {
  const data = await bodyOf(request);
  const term = termOf(data.term);
  if (typeof data.found !== 'boolean') throw new AppError('bad_request', 'found is true or false');
  // Counting turned off by an owner: taken, and not kept.
  if ((await getSetting(env, 'usage.counting')) === 'off') return json({ ok: true, counted: false });
  await env.APP.prepare('INSERT INTO search_counts (day, term, found, hits) VALUES (?1, ?2, ?3, 1) ON CONFLICT (day, term) DO UPDATE SET hits = hits + 1, found = excluded.found')
    .bind(today(), term, data.found ? 1 : 0)
    .run();
  return json({ ok: true });
}

/**
 * GET /api/searches/popular
 * @param {{ APP: D1Database }} env
 */
export async function popular(env) {
  const since = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const { results } = await env.APP.prepare(
    `SELECT c.term AS term, sum(c.hits) AS hits FROM search_counts c LEFT JOIN search_marks m ON m.term = c.term
     WHERE c.day >= ?1 AND c.found = 1 AND m.label IS NULL
       AND EXISTS (SELECT 1 FROM headwords h WHERE h.key = replace(replace(replace(c.term, ' ', ''), '-', ''), '.', ''))
     GROUP BY c.term HAVING count(*) >= 2 OR sum(c.hits) >= 3 ORDER BY hits DESC, c.term LIMIT 12`
  )
    .bind(since)
    .all();
  return json({ words: results.map((r) => ({ term: String(r.term) })) }, { cache: 600 });
}

/**
 * GET /api/searches/meant?term=
 * @param {Request} request
 * @param {{ APP: D1Database }} env
 */
export async function meant(request, env) {
  const term = termOf(new URL(request.url).searchParams.get('term'));
  const row = await env.APP.prepare("SELECT means FROM search_marks WHERE term = ?1 AND label = 'misspelling' AND means IS NOT NULL").bind(term).first();
  return json({ means: row ? String(row.means) : null }, { cache: 600 });
}

/**
 * /api/workspace/searches…
 * @param {Request} request
 * @param {{ APP: D1Database }} env
 * @param {import('../lib/session.js').Member} actor
 * @param {string | undefined} what
 */
export async function searches(request, env, actor, what) {
  if (!atLeast(actor.role, 'editor')) throw new AppError('forbidden', 'Searches are for editors, admins and owners.');
  if (request.method === 'GET' && what === undefined) return list(request, env);
  if (request.method === 'POST' && what === 'mark') return mark(request, env, actor);
  if (request.method === 'POST' && what === 'prune') return prune(request, env, actor);
  throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
}

/** @param {Request} request @param {{ APP: D1Database }} env */
async function list(request, env) {
  const q = new URL(request.url).searchParams;
  const show = q.get('show') ?? 'missed';
  if (!['missed', 'found', 'all'].includes(show)) throw new AppError('bad_request', 'show is missed, found or all');
  const days = Number(q.get('days') ?? 30);
  if (!DAYS.includes(days)) throw new AppError('bad_request', `days is one of ${DAYS.join(', ')}`);
  const label = q.get('label') ?? (show === 'missed' ? 'open' : 'all');
  if (!['open', 'none', 'all', ...LABELS].includes(label)) throw new AppError('bad_request', `label is open, none, all, ${LABELS.join(' or ')}`);
  const order = q.get('order') ?? 'hits';
  const orders = { hits: 'hits DESC, c.term', recent: 'last DESC, c.term', az: 'c.term' };
  if (!Object.hasOwn(orders, order)) throw new AppError('bad_request', 'order is hits, recent or az');
  const offset = Number(q.get('offset') ?? 0);
  if (!Number.isInteger(offset) || offset < 0) throw new AppError('bad_request', 'offset is a whole number, 0 or more');
  const contains = (q.get('q') ?? '').trim().toLowerCase().slice(0, 60);

  const where = [];
  const binds = [];
  const bind = (/** @type {unknown} */ v) => `?${binds.push(v)}`;
  if (days > 0) where.push(`c.day >= ${bind(new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10))}`);
  if (contains) where.push(`instr(c.term, ${bind(contains)}) > 0`);
  const having = [];
  if (show === 'missed') having.push('max(c.found) = 0');
  if (show === 'found') having.push('max(c.found) = 1');
  if (label === 'open') having.push("(m.label IS NULL OR m.label = 'add')");
  else if (label === 'none') having.push('m.label IS NULL');
  else if (label !== 'all') having.push(`m.label = ${bind(label)}`);
  const sql = `SELECT c.term AS term, sum(c.hits) AS hits, count(*) AS days, max(c.day) AS last, min(c.day) AS first, max(c.found) AS found, m.label, m.note, m.means
    FROM search_counts c LEFT JOIN search_marks m ON m.term = c.term
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    GROUP BY c.term ${having.length ? `HAVING ${having.join(' AND ')}` : ''}`;
  const row = (/** @type {Record<string, unknown>} */ r) => ({ term: String(r.term), hits: Number(r.hits), days: Number(r.days), first: String(r.first), last: String(r.last), found: Number(r.found) === 1, label: r.label ?? null, note: r.note ?? null, means: r.means ?? null });

  if (q.get('format') === 'csv') {
    const { results } = await env.APP.prepare(`${sql} ORDER BY ${orders[/** @type {keyof typeof orders} */ (order)]} LIMIT 20000`).bind(...binds).all();
    const lines = [['word', 'searches', 'days', 'first', 'last', 'found', 'label', 'note'].join(',')];
    for (const r of results.map(row)) lines.push([r.term, r.hits, r.days, r.first, r.last, r.found ? 'yes' : 'no', r.label ?? '', r.note ?? ''].map((c) => csvCell(String(c))).join(','));
    return new Response(`${lines.join('\n')}\n`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="zotune-searches-${today()}.csv"`, 'cache-control': 'no-store' } });
  }
  const [{ results }, total] = await Promise.all([
    env.APP.prepare(`${sql} ORDER BY ${orders[/** @type {keyof typeof orders} */ (order)]} LIMIT ${PAGE + 1} OFFSET ${offset}`).bind(...binds).all(),
    env.APP.prepare(`SELECT count(*) AS words, coalesce(sum(hits), 0) AS hits FROM (${sql})`).bind(...binds).first()
  ]);
  return json({ words: results.slice(0, PAGE).map(row), more: results.length > PAGE, total: { words: Number(total?.words ?? 0), hits: Number(total?.hits ?? 0) } });
}

/** @param {Request} request @param {{ APP: D1Database }} env @param {import('../lib/session.js').Member} actor */
async function mark(request, env, actor) {
  const data = await bodyOf(request);
  if (!Array.isArray(data.terms) || data.terms.length < 1 || data.terms.length > 200) throw new AppError('bad_request', 'terms lists 1 to 200 words');
  const terms = [...new Set(data.terms.map(termOf))];
  const hasLabel = Object.hasOwn(data, 'label');
  const hasNote = Object.hasOwn(data, 'note');
  const hasMeans = Object.hasOwn(data, 'means');
  if (!hasLabel && !hasNote && !hasMeans) throw new AppError('bad_request', 'Send a label, a note, or the right spelling');
  if (hasLabel && data.label !== null && !LABELS.includes(/** @type {string} */ (data.label))) throw new AppError('bad_request', `label is ${LABELS.join(', ')} or null`);
  if (hasNote && terms.length !== 1) throw new AppError('bad_request', 'A note goes on one word');
  const note = hasNote ? (typeof data.note === 'string' ? data.note.trim() : data.note) : undefined;
  if (hasNote && note !== null && (typeof note !== 'string' || note.length > 500)) throw new AppError('bad_request', 'note is text of at most 500 letters, or null');
  const db = env.APP;
  // The right spelling: on one word, a headword, and it makes the word a misspelling.
  let means;
  if (hasMeans) {
    if (terms.length !== 1) throw new AppError('bad_request', 'The right spelling goes on one word');
    if (data.means === null || data.means === '') means = null;
    else {
      if (typeof data.means !== 'string') throw new AppError('bad_request', 'means is the right spelling, or null');
      const found = await db.prepare('SELECT word FROM headwords WHERE key = ?1 ORDER BY word = ?2 DESC, word LIMIT 1').bind(matchKey(data.means), data.means.trim()).first();
      if (!found) throw new AppError('bad_request', `“${data.means.trim()}” is not a headword of the dictionary.`);
      means = String(found.word);
    }
  }
  const steps = [];
  for (const term of terms) {
    const had = /** @type {{ label: string | null, note: string | null, means: string | null } | null} */ (await db.prepare('SELECT label, note, means FROM search_marks WHERE term = ?1').bind(term).first());
    const next = { label: hasLabel ? data.label : (had?.label ?? null), note: hasNote ? note || null : (had?.note ?? null), means: hasMeans ? means : (had?.means ?? null) };
    if (hasMeans && means) next.label = 'misspelling';
    // The right spelling belongs to a misspelling only.
    if (next.label !== 'misspelling') next.means = null;
    if (next.label === null && next.note === null) steps.push(db.prepare('DELETE FROM search_marks WHERE term = ?1').bind(term));
    else
      steps.push(
        db
          .prepare('INSERT INTO search_marks (term, label, note, means, marked_by, marked_at) VALUES (?1, ?2, ?3, ?4, ?5, unixepoch()) ON CONFLICT (term) DO UPDATE SET label = excluded.label, note = excluded.note, means = excluded.means, marked_by = excluded.marked_by, marked_at = excluded.marked_at')
          .bind(term, next.label, next.note, next.means, actor.id)
      );
  }
  await db.batch(steps);
  return json({ ok: true, marked: terms.length });
}

/** @param {Request} request @param {{ APP: D1Database }} env @param {import('../lib/session.js').Member} actor */
async function prune(request, env, actor) {
  if (!atLeast(actor.role, 'admin')) throw new AppError('forbidden', 'Only admins and owners delete counts.');
  const data = await bodyOf(request);
  if (!Number.isInteger(data.days) || /** @type {number} */ (data.days) < 30) throw new AppError('bad_request', 'days is a whole number, 30 or more');
  const before = new Date(Date.now() - /** @type {number} */ (data.days) * 86400000).toISOString().slice(0, 10);
  const out = await env.APP.prepare('DELETE FROM search_counts WHERE day < ?1').bind(before).run();
  return json({ ok: true, deleted: out.meta.changes, before });
}

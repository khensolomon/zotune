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
 *                                           found in the period), ?days=1|3|5|7|30|90|0 (0:
 *                                           all kept), ?q= (contains), ?order=hits|recent|
 *                                           days|az, ?label=open|none|add|misspelling|noise|
 *                                           all (open: to sort or to add), ?min= searches at
 *                                           least, ?spread= days at least, ?shape=word|
 *                                           phrase|digits, ?fresh=1 first searched in the
 *                                           period, ?noted=1 with a note, ?offset=; 50 a
 *                                           page, with the counts of the period. ?format=csv
 *                                           (&columns=all|word): every matching word
 *   GET  /api/workspace/searches/word?term= one word day by day, its label and note, and
 *                                           the headwords spelled nearly the same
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
const DAYS = [1, 3, 5, 7, 30, 90, 0];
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
  if (request.method === 'GET' && what === 'word') return word(request, env);
  if (request.method === 'POST' && what === 'mark') return mark(request, env, actor);
  if (request.method === 'POST' && what === 'prune') return prune(request, env, actor);
  throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
}

const SHOWS = ['missed', 'found', 'all'];
const MINS = [1, 2, 5, 10, 25];
const SPREADS = [1, 2, 5];
const CSV_COLUMNS = ['all', 'word'];
/** A word's shape: one word, several, or holding a digit. */
const SHAPES = { '': '', word: "term NOT LIKE '% %' AND term NOT GLOB '*[0-9]*'", phrase: "term LIKE '% %'", digits: "term GLOB '*[0-9]*'" };
/** What the list shows by label; "open" is what is left to do. */
const LABEL_VIEWS = { open: "(label IS NULL OR label = 'add')", none: 'label IS NULL', add: "label = 'add'", misspelling: "label = 'misspelling'", noise: "label = 'noise'", all: '' };
const ORDERS = { hits: 'hits DESC, term', recent: 'last DESC, hits DESC, term', days: 'days DESC, hits DESC, term', az: 'term' };

/** The list's filter, from the address; anything unknown is refused. @param {URLSearchParams} q */
function filterOf(q) {
  const one = (/** @type {string} */ name, /** @type {readonly (string | number)[]} */ allowed, /** @type {string | number} */ fallback) => {
    const raw = q.get(name);
    if (raw === null) return fallback;
    const hit = allowed.find((v) => String(v) === raw);
    if (hit === undefined) throw new AppError('bad_request', `${name} is one of ${allowed.join(', ')}`);
    return hit;
  };
  const show = /** @type {string} */ (one('show', SHOWS, 'missed'));
  const offset = Number(q.get('offset') ?? 0);
  if (!Number.isInteger(offset) || offset < 0) throw new AppError('bad_request', 'offset is a whole number, 0 or more');
  return {
    show,
    days: /** @type {number} */ (one('days', DAYS, 30)),
    label: /** @type {keyof typeof LABEL_VIEWS} */ (one('label', Object.keys(LABEL_VIEWS), show === 'missed' ? 'open' : 'all')),
    order: /** @type {keyof typeof ORDERS} */ (one('order', Object.keys(ORDERS), 'hits')),
    min: /** @type {number} */ (one('min', MINS, 1)),
    spread: /** @type {number} */ (one('spread', SPREADS, 1)),
    shape: /** @type {keyof typeof SHAPES} */ (one('shape', Object.keys(SHAPES), '')),
    fresh: q.get('fresh') === '1',
    noted: q.get('noted') === '1',
    contains: (q.get('q') ?? '').trim().toLowerCase().slice(0, 60),
    offset
  };
}

/**
 * The words of the period with their figures and labels, as a table `w`
 * the list, its counts and the CSV all read: every filter but show, label
 * and note, which the counts are taken across.
 * @param {ReturnType<typeof filterOf>} f
 */
function grouped(f) {
  const binds = [];
  const bind = (/** @type {unknown} */ v) => `?${binds.push(v)}`;
  const where = [];
  if (f.days > 0) {
    const since = bind(new Date(Date.now() - (f.days - 1) * 86400000).toISOString().slice(0, 10));
    where.push(`day >= ${since}`);
    if (f.fresh) where.push(`NOT EXISTS (SELECT 1 FROM search_counts o WHERE o.term = search_counts.term AND o.day < ${since})`);
  }
  if (f.contains) where.push(`instr(term, ${bind(f.contains)}) > 0`);
  if (f.shape) where.push(SHAPES[f.shape]);
  const having = [f.min > 1 ? `sum(hits) >= ${f.min}` : '', f.spread > 1 ? `count(*) >= ${f.spread}` : ''].filter(Boolean);
  const sql = `WITH w AS (
    SELECT c.term, c.hits, c.days, c.first, c.last, c.found, m.label, m.note, m.means FROM (
      SELECT term, sum(hits) AS hits, count(*) AS days, min(day) AS first, max(day) AS last, max(found) AS found
      FROM search_counts ${where.length ? `WHERE ${where.join(' AND ')}` : ''} GROUP BY term ${having.length ? `HAVING ${having.join(' AND ')}` : ''}
    ) c LEFT JOIN search_marks m ON m.term = c.term)`;
  return { sql, binds };
}

/** What of `w` the list shows. @param {ReturnType<typeof filterOf>} f */
function shown(f) {
  const where = [f.show === 'missed' ? 'found = 0' : f.show === 'found' ? 'found = 1' : '', f.show === 'missed' ? LABEL_VIEWS[f.label] : '', f.noted ? 'note IS NOT NULL' : ''].filter(Boolean);
  return where.length ? `WHERE ${where.join(' AND ')}` : '';
}

/** Which of `terms` are headwords now. @param {D1Database} db @param {string[]} terms */
async function headwordsNow(db, terms) {
  const now = new Set();
  for (let i = 0; i < terms.length; i += 50) {
    const part = terms.slice(i, i + 50);
    const keys = part.map((t) => matchKey(t));
    const { results } = await db.prepare(`SELECT key FROM headwords WHERE key IN (${keys.map((_, k) => `?${k + 1}`).join(', ')})`).bind(...keys).all();
    const have = new Set(results.map((r) => String(r.key)));
    part.forEach((t, k) => have.has(keys[k]) && now.add(t));
  }
  return now;
}

/** @param {Request} request @param {{ APP: D1Database }} env */
async function list(request, env) {
  const q = new URL(request.url).searchParams;
  const f = filterOf(q);
  const { sql, binds } = grouped(f);
  const db = env.APP;

  if (q.get('format') === 'csv') {
    const columns = q.get('columns') ?? 'all';
    if (!CSV_COLUMNS.includes(columns)) throw new AppError('bad_request', `columns is ${CSV_COLUMNS.join(' or ')}`);
    const { results } = await db.prepare(`${sql} SELECT * FROM w ${shown(f)} ORDER BY ${ORDERS[f.order]} LIMIT 20000`).bind(...binds).all();
    const lines = columns === 'word' ? ['word'] : [['word', 'searches', 'days', 'first', 'last', 'found', 'label', 'right spelling', 'note'].join(',')];
    for (const r of results) lines.push((columns === 'word' ? [r.term] : [r.term, r.hits, r.days, r.first, r.last, Number(r.found) === 1 ? 'yes' : 'no', r.label ?? '', r.means ?? '', r.note ?? '']).map((c) => csvCell(String(c))).join(','));
    return new Response(`${lines.join('\n')}\n`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="zotune-searches-${today()}.csv"`, 'cache-control': 'no-store' } });
  }

  const [{ results }, listed, all] = await Promise.all([
    db.prepare(`${sql} SELECT * FROM w ${shown(f)} ORDER BY ${ORDERS[f.order]} LIMIT ${PAGE + 1} OFFSET ${f.offset}`).bind(...binds).all(),
    db.prepare(`${sql} SELECT count(*) AS n, coalesce(sum(hits), 0) AS hits FROM w ${shown(f)}`).bind(...binds).first(),
    db
      .prepare(
        `${sql} SELECT count(*) AS words, coalesce(sum(hits), 0) AS hits, coalesce(sum(found = 0), 0) AS missed, coalesce(sum(found = 1), 0) AS found,
           coalesce(sum(found = 0 AND label IS NULL), 0) AS l_none, coalesce(sum(found = 0 AND label = 'add'), 0) AS l_add,
           coalesce(sum(found = 0 AND label = 'misspelling'), 0) AS l_misspelling, coalesce(sum(found = 0 AND label = 'noise'), 0) AS l_noise FROM w`
      )
      .bind(...binds)
      .first()
  ]);
  const page = results.slice(0, PAGE);
  // A word never found that has since become a headword says so.
  const now = await headwordsNow(db, page.filter((r) => Number(r.found) === 0).map((r) => String(r.term)));
  const n = (/** @type {unknown} */ v) => Number(v ?? 0);
  const counts = { listed: n(listed?.n), words: n(all?.words), hits: n(all?.hits), missed: n(all?.missed), found: n(all?.found), labels: { none: n(all?.l_none), add: n(all?.l_add), misspelling: n(all?.l_misspelling), noise: n(all?.l_noise) } };
  return json({
    words: page.map((r) => ({ term: String(r.term), hits: Number(r.hits), days: Number(r.days), first: String(r.first), last: String(r.last), found: Number(r.found) === 1, now: now.has(String(r.term)), label: r.label ?? null, note: r.note ?? null, means: r.means ?? null })),
    more: results.length > PAGE,
    counts,
    total: { words: counts.listed, hits: n(listed?.hits) }
  });
}

/** How many single-letter changes turn `a` into `b`, up to `most` (more: most + 1). */
export function editDistance(a, b, most = 2) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      least = Math.min(least, row[j]);
    }
    if (least > most) return most + 1;
    prev = row;
  }
  return prev[b.length];
}

/**
 * GET /api/workspace/searches/word?term=: one searched word, day by day,
 * with its label and, for a word never found, the headwords spelled nearly
 * the same (to tell a misspelling from a missing word).
 * @param {Request} request @param {{ APP: D1Database }} env
 */
async function word(request, env) {
  const term = termOf(new URL(request.url).searchParams.get('term'));
  const db = env.APP;
  const { results } = await db.prepare('SELECT day, hits, found FROM search_counts WHERE term = ?1 ORDER BY day').bind(term).all();
  if (!results.length) throw new AppError('not_found', `“${term}” was not searched.`);
  const daily = results.map((r) => ({ day: String(r.day), hits: Number(r.hits), found: Number(r.found) === 1 }));
  const found = daily.some((d) => d.found);
  const key = matchKey(term);
  const now = found ? false : (await headwordsNow(db, [term])).size > 0;
  const mark = await db.prepare('SELECT m.label, m.note, m.means, m.marked_at, u.name AS marked_by FROM search_marks m LEFT JOIN users u ON u.id = m.marked_by WHERE m.term = ?1').bind(term).first();
  /** @type {string[]} */
  let near = [];
  if (!found && !now && key.length >= 3) {
    // Headwords that start alike and are about as long, nearest first.
    const like = await db.prepare('SELECT key, word FROM headwords WHERE key LIKE ?1 AND length(key) BETWEEN ?2 AND ?3 LIMIT 4000').bind(`${key.slice(0, 2).replace(/[%_]/g, '')}%`, key.length - 2, key.length + 2).all();
    near = like.results
      .map((r) => ({ word: String(r.word), d: editDistance(key, String(r.key)) }))
      .filter((x) => x.d <= 2)
      .sort((a, b) => a.d - b.d || a.word.localeCompare(b.word))
      .slice(0, 6)
      .map((x) => x.word);
  }
  return json({ term, hits: daily.reduce((a, d) => a + d.hits, 0), found, now, daily, label: mark?.label ?? null, note: mark?.note ?? null, means: mark?.means ?? null, marked_by: mark?.marked_by ?? null, marked_at: mark?.marked_at ?? null, near });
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
  const after = terms.length === 1 ? await db.prepare('SELECT label, note, means FROM search_marks WHERE term = ?1').bind(terms[0]).first() : null;
  return json({ ok: true, marked: terms.length, ...(terms.length === 1 ? { label: after?.label ?? null, note: after?.note ?? null, means: after?.means ?? null } : {}) });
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

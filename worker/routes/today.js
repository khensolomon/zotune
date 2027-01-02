/**
 * The word of the day, as MyOrdbok's: the same for everyone on a day, and
 * another the next.
 *
 *   GET /api/today?day=YYYY-MM-DD   { day, word, type, gloss }; word null while
 *                                   the headwords are not loaded. The day is the
 *                                   reader's own, so the word changes at their
 *                                   midnight. Kept for a day.
 *
 * It is one of the dictionary's headwords as search engines read them (table
 * headwords, scripts/headwords.mjs, each with a line of its meanings): a
 * single word of 3 to 14 letters. The day's letters are hashed to a number, and the
 * word at that place in the list is the day's: no table of days is kept.
 */
import { AppError } from '../../shared/errors.js';
import { json } from '../lib/http.js';

const WHERE = "FROM headwords WHERE length(word) BETWEEN 3 AND 14 AND word NOT LIKE '% %' AND word NOT GLOB '*[0-9]*'";

/** A day as a number that differs widely from the next day's (FNV-1a). */
export function dayNumber(day) {
  let h = 2166136261;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** "(noun, verb): love, affection" → { type: "noun, verb", gloss: "love, affection" } */
export function summaryParts(summary) {
  const m = /^\(([^)]{1,80})\): (.+)$/s.exec(summary);
  return m ? { type: m[1], gloss: m[2] } : { type: '', gloss: summary };
}

/**
 * @param {Request} request
 * @param {{ APP: D1Database }} env
 */
export async function today(request, env) {
  const day = new URL(request.url).searchParams.get('day') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new AppError('bad_request', 'day is a date as YYYY-MM-DD');
  const count = Number((await env.APP.prepare(`SELECT count(*) AS n ${WHERE}`).first())?.n ?? 0);
  if (!count) return json({ day, word: null }, { cache: 3600 });
  const row = await env.APP.prepare(`SELECT word, summary ${WHERE} ORDER BY key, word LIMIT 1 OFFSET ?1`).bind(dayNumber(day) % count).first();
  if (!row) return json({ day, word: null }, { cache: 3600 });
  return json({ day, word: String(row.word), ...summaryParts(String(row.summary)) }, { cache: 86400 });
}

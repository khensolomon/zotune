/**
 * What a signed-in member does with their own account and, in later steps,
 * the workspace's panes.
 *
 *   GET  /api/workspace/summary          the member's level, for the rail and the person panel
 *   GET  /api/workspace/overview         figures for the home board: the member's own
 *                                        for members; members by level and the site's
 *                                        state for editors and admins
 *   GET  /api/workspace/members[?q=&role=&status=], GET|POST /api/workspace/members/{id}
 *                                        admins and owners (routes/members.js)
 *   GET  /api/workspace/settings, POST /api/workspace/settings  { key, value }   admins
 *   POST /api/workspace/account/delete   { confirm }   deletes the member's account
 *
 * Levels are read from the database on every request (worker/lib/session.js).
 */
import { AppError } from '../../shared/errors.js';
import { json } from '../lib/http.js';
import { currentMember, endSession } from '../lib/session.js';
import { allSettings, setSetting } from '../lib/settings.js';
import { atLeast, seesStatistics } from '../../shared/roles.js';
import { members } from './members.js';
import { moderate } from './comments.js';
import { ratings, suggestions } from './contribute.js';
import { inbox } from './messages.js';
import { manageNotices } from './notices.js';
import { searches } from './searches.js';
import pkg from '../../package.json' with { type: 'json' };

/**
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {string[]} parts  Path parts after /api/.
 */
export async function workspace(request, env, parts) {
  const member = await currentMember(request, env);
  if (!member) throw new AppError('unauthorized', 'Sign in to open the workspace.');
  const [, what, id] = parts;
  if (request.method === 'GET' && what === 'summary' && parts.length === 2) return summary(env, member);
  if (what === 'suggestions') return suggestions(request, env, member, parts.slice(2));
  if (request.method === 'GET' && what === 'ratings' && parts.length === 2) return ratings(request, env, member);
  if (what === 'searches' && parts.length <= 3) return searches(request, env, member, id);
  if (what === 'comments' && parts.length <= 3) return moderate(request, env, member, id);
  if (what === 'messages') return inbox(request, env, member, parts.slice(2));
  if (what === 'notices') return manageNotices(request, env, member, parts.slice(2));
  if (request.method === 'GET' && what === 'headwords' && parts.length === 2) return headwords(env, member);
  if (request.method === 'GET' && what === 'overview' && parts.length === 2) return overview(env, member);
  if (what === 'settings' && parts.length === 2) return settings(request, env, member);
  if (what === 'members' && parts.length <= 3) return members(request, env, member, id);
  if (request.method === 'POST' && what === 'account' && id === 'delete' && parts.length === 3) return deleteAccount(request, env, member);
  throw new AppError('not_found', `No API route for ${request.method} ${new URL(request.url).pathname}`);
}

/**
 * What the rail's badges show: the member's own answers not yet seen and
 * suggestions waiting; for editors every suggestion waiting; for admins the
 * Inbox's unread.
 * @param {import('./auth.js').AuthEnv} env
 * @param {import('../lib/session.js').Member} member
 */
async function summary(env, member) {
  const db = env.APP;
  const editor = atLeast(member.role, 'editor');
  const admin = atLeast(member.role, 'admin');
  const n = async (/** @type {string} */ sql, /** @type {unknown[]} */ ...binds) => Number((await db.prepare(sql).bind(...binds).first())?.n ?? 0);
  const [answers, waiting, unread] = await Promise.all([
    n('SELECT count(*) AS n FROM messages WHERE user_id = ?1 AND answer IS NOT NULL AND seen_at IS NULL', member.id),
    editor ? n("SELECT count(*) AS n FROM suggestions WHERE status = 'pending'") : n("SELECT count(*) AS n FROM suggestions WHERE status = 'pending' AND user_id = ?1", member.id),
    admin ? n("SELECT count(*) AS n FROM messages WHERE status = 'new'") : 0
  ]);
  return json({ role: member.role, insights: seesStatistics(member), answers, waiting, unread });
}

/**
 * GET /api/workspace/headwords: the data release the headwords were last
 * loaded from (scripts/headwords.mjs), for Tools; null before the first load.
 * @param {import('./auth.js').AuthEnv} env
 * @param {import('../lib/session.js').Member} member
 */
async function headwords(env, member) {
  if (!atLeast(member.role, 'admin')) throw new AppError('forbidden', 'The headwords are for admins and owners.');
  const row = await env.APP.prepare('SELECT ref, words, loaded_at FROM headwords_release WHERE id = 1').first();
  return json({ release: row ? { ref: String(row.ref), words: Number(row.words), loaded_at: Number(row.loaded_at) } : null });
}

/**
 * The home board's figures. Everyone: their own account. Editors and above,
 * and members shown the statistics: members by level and those who joined
 * this week. Admins: sign-ins open now, and the site as deployed.
 * @param {import('./auth.js').AuthEnv & { ENV_NAME?: string }} env
 * @param {import('../lib/session.js').Member} member
 */
async function overview(env, member) {
  const db = env.APP;
  const editor = atLeast(member.role, 'editor');
  const admin = atLeast(member.role, 'admin');
  const n = async (/** @type {string} */ sql, /** @type {unknown[]} */ ...binds) => Number((await db.prepare(sql).bind(...binds).first())?.n ?? 0);
  const byStatus = async (/** @type {string} */ where, /** @type {unknown[]} */ ...binds) => Object.fromEntries((await db.prepare(`SELECT status, count(*) AS n FROM suggestions ${where} GROUP BY status`).bind(...binds).all()).results.map((r) => [String(r.status), Number(r.n)]));
  const day = (/** @type {number} */ back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
  const DAYS = 30;
  const [mine, ownSuggestions, ownVotes, ownLikes, answers, daily, top, wanted, release, members, accepted, ratings] = await Promise.all([
    db.prepare('SELECT u.created_at, (SELECT count(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > unixepoch()) AS sessions FROM users u WHERE u.id = ?1').bind(member.id).first(),
    byStatus('WHERE user_id = ?1', member.id),
    n('SELECT count(*) AS n FROM sense_votes WHERE user_id = ?1', member.id),
    n('SELECT count(*) AS n FROM likes WHERE user_id = ?1', member.id),
    n('SELECT count(*) AS n FROM messages WHERE user_id = ?1 AND answer IS NOT NULL AND seen_at IS NULL', member.id),
    db.prepare('SELECT day, sum(hits) AS hits, sum(CASE WHEN found = 0 THEN hits ELSE 0 END) AS missed FROM search_counts WHERE day >= ?1 GROUP BY day ORDER BY day').bind(day(DAYS - 1)).all(),
    db.prepare("SELECT c.term, sum(c.hits) AS hits FROM search_counts c LEFT JOIN search_marks m ON m.term = c.term WHERE c.day >= ?1 AND c.found = 1 AND m.label IS NULL GROUP BY c.term ORDER BY hits DESC, c.term LIMIT 8").bind(day(DAYS - 1)).all(),
    db.prepare("SELECT c.term, sum(c.hits) AS hits FROM search_counts c LEFT JOIN search_marks m ON m.term = c.term WHERE c.day >= ?1 AND (m.label IS NULL OR m.label = 'add') GROUP BY c.term HAVING max(c.found) = 0 ORDER BY hits DESC, c.term LIMIT 8").bind(day(DAYS - 1)).all(),
    db.prepare('SELECT ref, words, loaded_at FROM headwords_release WHERE id = 1').first(),
    n("SELECT count(*) AS n FROM users WHERE id > 0 AND status = 'active'"),
    n("SELECT count(*) AS n FROM suggestions WHERE status IN ('approved', 'exported')"),
    n('SELECT (SELECT count(*) FROM likes) + (SELECT count(*) FROM sense_votes) AS n')
  ]);
  const days = daily.results.map((r) => ({ day: String(r.day), hits: Number(r.hits), missed: Number(r.missed) }));
  const since = (/** @type {number} */ back) => days.filter((d) => d.day >= day(back)).reduce((a, d) => a + d.hits, 0);
  const words = (/** @type {{ results: Record<string, unknown>[] }} */ rows) => rows.results.map((r) => ({ term: String(r.term), hits: Number(r.hits) }));
  const base = {
    role: member.role,
    insights: seesStatistics(member),
    days: DAYS,
    own: { joined: Number(mine?.created_at ?? 0), sessions: Number(mine?.sessions ?? 0), suggestions: ownSuggestions, rated: { senses: ownVotes, entries: ownLikes } },
    answers,
    searches: { today: since(0), week: since(6), month: since(DAYS - 1), daily: days, top: words(top), wanted: words(wanted) },
    dictionary: release ? { ref: String(release.ref), words: Number(release.words), loaded_at: Number(release.loaded_at) } : null,
    community: { members, accepted, ratings }
  };
  if (!seesStatistics(member)) return json(base);
  const [roles, joined, seen, suggestions, disliked] = await Promise.all([
    db.prepare("SELECT role, count(*) AS n FROM users WHERE id > 0 AND status = 'active' GROUP BY role").all(),
    n('SELECT count(*) AS n FROM users WHERE id > 0 AND created_at >= unixepoch() - 7 * 86400'),
    n('SELECT count(*) AS n FROM users WHERE id > 0 AND seen_at >= unixepoch() - 7 * 86400'),
    editor ? byStatus('') : null,
    editor ? db.prepare("SELECT sense_id, max(word) AS word, sum(value = 'no') AS down, sum(value = 'yes') AS up FROM sense_votes WHERE kind = 'correct' GROUP BY sense_id HAVING down > 0 ORDER BY down DESC, up, sense_id LIMIT 6").all() : null
  ]);
  const figures = {
    ...base,
    members: { roles: Object.fromEntries(roles.results.map((r) => [String(r.role), Number(r.n)])), joinedWeek: joined, seenWeek: seen },
    ...(editor ? { suggestions, disliked: /** @type {{ results: Record<string, unknown>[] }} */ (disliked).results.map((r) => ({ word: String(r.word), down: Number(r.down), up: Number(r.up) })) } : {})
  };
  if (!admin) return json(figures);
  const [open, suspended, unread, switches] = await Promise.all([
    n('SELECT count(*) AS n FROM sessions WHERE expires_at > unixepoch()'),
    n("SELECT count(*) AS n FROM users WHERE id > 0 AND status = 'suspended'"),
    n("SELECT count(*) AS n FROM messages WHERE status = 'new'"),
    allSettings(env)
  ]);
  return json({
    ...figures,
    unread,
    site: {
      version: pkg.version,
      env: env.ENV_NAME ?? null,
      sessions: open,
      suspended,
      changed: switches.filter((s) => JSON.stringify(s.value) !== JSON.stringify(s.fallback)).map((s) => ({ key: s.key, value: s.value }))
    }
  });
}

/**
 * Site settings, for admins (worker/lib/settings.js).
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {import('../lib/session.js').Member} member
 */
async function settings(request, env, member) {
  if (!atLeast(member.role, 'admin')) throw new AppError('forbidden', 'Only admins change site settings.');
  if (request.method === 'POST') {
    const data = /** @type {{ key?: unknown, value?: unknown } | null} */ (await request.json().catch(() => null));
    if (!data || typeof data.key !== 'string') throw new AppError('bad_request', 'Send { key, value }');
    await setSetting(env, data.key, data.value, member.id);
  } else if (request.method !== 'GET') {
    throw new AppError('bad_request', 'Settings are read with GET and changed with POST');
  }
  return json({ settings: await allSettings(env) });
}

/**
 * Deletes the signed-in member's account: their sign-ins, sessions and the
 * record of their own levels go. What they did for others stays under
 * "Former member" (user 0): levels they gave, settings they changed.
 * The only active owner cannot be deleted.
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {import('../lib/session.js').Member} member
 */
async function deleteAccount(request, env, member) {
  const data = /** @type {Record<string, unknown> | null} */ (await request.json().catch(() => null));
  const expected = member.email ?? 'DELETE';
  if (typeof data?.confirm !== 'string' || data.confirm.trim().toLowerCase() !== expected.toLowerCase()) {
    throw new AppError('bad_request', member.email ? 'Type the email address of the account to confirm.' : 'Type DELETE to confirm.');
  }
  const db = env.APP;
  if (member.role === 'owner') {
    const owners = /** @type {{ n: number }} */ (await db.prepare("SELECT count(*) AS n FROM users WHERE role = 'owner' AND status = 'active' AND id > 0").first());
    if (Number(owners.n) <= 1) throw new AppError('conflict', 'The only owner cannot be deleted. Make another member owner first.');
  }
  const former = await db.prepare('SELECT 1 FROM users WHERE id = 0').first();
  if (!former) throw new AppError('internal', 'The database has no "Former member" row (migration 0002 is not applied).');
  const id = member.id;
  await db.batch([
    db.prepare('UPDATE role_grants SET granted_by = 0 WHERE granted_by = ?1').bind(id),
    db.prepare('DELETE FROM role_grants WHERE user_id = ?1').bind(id),
    db.prepare('UPDATE settings SET updated_by = 0 WHERE updated_by = ?1').bind(id),
    // What they gave goes with them; what was reviewed stays for the dictionary's history, as Former member's.
    db.prepare('DELETE FROM likes WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM sense_votes WHERE user_id = ?1').bind(id),
    db.prepare("DELETE FROM suggestions WHERE user_id = ?1 AND status IN ('pending', 'withdrawn', 'rejected')").bind(id),
    db.prepare('UPDATE suggestions SET user_id = 0 WHERE user_id = ?1').bind(id),
    db.prepare('UPDATE suggestions SET reviewed_by = 0 WHERE reviewed_by = ?1').bind(id),
    db.prepare('DELETE FROM comments WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM messages WHERE user_id = ?1').bind(id),
    db.prepare('UPDATE messages SET answered_by = 0 WHERE answered_by = ?1').bind(id),
    db.prepare('UPDATE search_marks SET marked_by = 0 WHERE marked_by = ?1').bind(id),
    db.prepare('UPDATE notices SET updated_by = 0 WHERE updated_by = ?1').bind(id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM identities WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM users WHERE id = ?1').bind(id)
  ]);
  const cookie = await endSession(request, env);
  return json({ ok: true }, { headers: { 'set-cookie': cookie } });
}

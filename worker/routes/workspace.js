/**
 * What a signed-in member does with their own account and, in later steps,
 * the workspace's panes.
 *
 *   POST /api/workspace/account/delete   { confirm }   deletes the member's account
 */
import { AppError } from '../../shared/errors.js';
import { json } from '../lib/http.js';
import { currentMember, endSession } from '../lib/session.js';

/**
 * @param {Request} request
 * @param {import('./auth.js').AuthEnv} env
 * @param {string[]} parts  Path parts after /api/.
 */
export async function workspace(request, env, parts) {
  const member = await currentMember(request, env);
  if (!member) throw new AppError('unauthorized', 'Sign in first.');
  const [, what, id] = parts;
  if (request.method === 'POST' && what === 'account' && id === 'delete' && parts.length === 3) return deleteAccount(request, env, member);
  throw new AppError('not_found', `No API route for ${new URL(request.url).pathname}`);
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
    db.prepare('DELETE FROM sessions WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM identities WHERE user_id = ?1').bind(id),
    db.prepare('DELETE FROM users WHERE id = ?1').bind(id)
  ]);
  const cookie = await endSession(request, env);
  return json({ ok: true }, { headers: { 'set-cookie': cookie } });
}

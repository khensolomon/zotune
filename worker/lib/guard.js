/**
 * Rate limits for the API, as MyOrdbok's (its worker/lib/guard.js), on
 * Cloudflare's rate limiting bindings (wrangler.toml, [[ratelimits]]):
 *
 *   RATE_OPEN    reading and counting: 120 a minute from one address
 *   RATE_WRITE   what a person writes (comments, messages, contributions,
 *                reports, the workspace's changes): 60 a minute from one address
 *
 * On where API_GUARD is "1" (beta and live); off locally and in tests. The
 * health check and the sign-in are never limited: a provider's redirect
 * must always land. A missing binding is an error, not a way around.
 */
import { AppError } from '../../shared/errors.js';

const APP = /^(android|ios|desktop)\/\d\d\.\d\d\.\d\d[+.]\d+$/;

/**
 * The Zotune app's own name for itself, "android/27.01.02+18", or null for a
 * browser. A page of another site cannot send this header (no CORS is
 * answered), so a request that carries it was not made by a page the reader
 * happened to open: the Worker takes its writes without the Origin check,
 * and its session from the bearer token alone.
 * @param {Request} request
 */
export function appOf(request) {
  const named = request.headers.get('x-zotune-app') ?? '';
  return APP.test(named) ? named : null;
}

const FREE = new Set(['health', 'auth']);
const WRITTEN = new Set(['comments', 'messages', 'contribute', 'workspace', 'link', 'devices']);

/** @param {string[]} parts  the path after /api @param {string} method */
export function limitFor(parts, method) {
  if (FREE.has(parts[0])) return null;
  return method === 'POST' && WRITTEN.has(parts[0]) ? 'RATE_WRITE' : 'RATE_OPEN';
}

/**
 * Refuses with rate_limited (429) when the address is over its limit.
 * @param {Request} request
 * @param {Record<string, any>} env
 * @param {string[]} parts
 */
export async function guard(request, env, parts) {
  if (env.API_GUARD !== '1') return;
  const name = limitFor(parts, request.method);
  if (name === null) return;
  const limiter = env[name];
  if (!limiter) throw new AppError('internal', `Rate limit binding ${name} is missing; it is declared in wrangler.toml for each environment.`);
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const { success } = await limiter.limit({ key: ip });
  if (success) return;
  console.warn(JSON.stringify({ event: 'rate_limited', limit: name, route: parts.slice(0, 2).join('/'), country: request.headers.get('cf-ipcountry') }));
  throw new AppError('rate_limited', 'Too many requests in a short time. Wait a minute, then try again.');
}

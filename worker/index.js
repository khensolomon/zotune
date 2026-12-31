/**
 * Worker entry: `/api/*` is handled here, everything else is a file of the
 * build (dist/web). A path the build lacks comes here too (wrangler.toml,
 * `not_found_handling` "none"): an app page gets index.html, which makes
 * links such as /definition/itna open directly, and a missing file a 404.
 *
 * Bindings (wrangler.toml), the same on beta and live:
 *   ASSETS  the build
 *   APP     the D1 database with what the app writes; one database for both
 *           sites, so beta shows what live will
 * Variables: ENV_NAME ("local", "beta" or "live"); NOINDEX "1" on beta.
 */
import pkg from '../package.json' with { type: 'json' };
import { AppError } from '../shared/errors.js';
import { errorResponse, json } from './lib/http.js';

/**
 * @typedef {{
 *   ASSETS: { fetch(request: Request): Promise<Response> },
 *   APP?: { prepare(sql: string): { first(): Promise<unknown> } },
 *   ENV_NAME?: string,
 *   NOINDEX?: string,
 * }} Env
 */

/**
 * GET /api/health: the version deployed, which site it is, and whether the
 * database answers. 503 with the reason when it does not; never a guess.
 * @param {Env} env
 */
async function health(env) {
  const base = { version: pkg.version, env: env.ENV_NAME ?? null };
  try {
    if (!env.APP) throw new Error('no APP database is bound (wrangler.toml, d1_databases)');
    await env.APP.prepare('SELECT 1 AS ok').first();
    return json({ ok: true, ...base, database: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ ok: false, ...base, database: false, error: message }, { status: 503 });
  }
}

/**
 * @param {Request} request
 * @param {Env} env
 * @param {URL} url
 */
async function api(request, env, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
  if (request.method !== 'GET') throw new AppError('not_implemented', `${request.method} ${url.pathname} is not available yet`);
  if (parts.length === 1 && parts[0] === 'health') return health(env);
  throw new AppError('not_found', `No API route for ${url.pathname}`);
}

/**
 * A file of the build; for a path it lacks, the app page or a 404. A path
 * with an extension other than .html names a file, and a missing file is a
 * 404: a page open across a release asks for scripts the release no longer
 * has, and the app page in their place would break the import, and the
 * service worker's copy. Any other path is an app page (/definition/itna,
 * /settings): index.html, whose router shows the page or "Page not found".
 * @param {Request} request
 * @param {Pick<Env, 'ASSETS'>} env
 */
export async function asset(request, env) {
  const res = await env.ASSETS.fetch(request);
  if (res.status !== 404) return res;
  const url = new URL(request.url);
  if (/\.[A-Za-z0-9]+$/.test(url.pathname) && !url.pathname.endsWith('.html')) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }
  return env.ASSETS.fetch(new Request(new URL('/', url), { headers: { accept: 'text/html' } }));
}

export default {
  /**
   * @param {Request} request
   * @param {Env} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    // Sign-in will keep its session cookie on https only; a request over
    // plain http is sent there first. Local development stays on http.
    if (url.protocol === 'http:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 308);
    }
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return asset(request, env);
    let res;
    try {
      res = await api(request, env, url);
    } catch (err) {
      res = errorResponse(err);
    }
    if (env.NOINDEX === '1') res.headers.set('x-robots-tag', 'noindex');
    return res;
  }
};

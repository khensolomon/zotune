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
 * Variables: ENV_NAME ("local", "beta" or "live"); NOINDEX "1" on beta; the
 * sign-in providers' public ids, and their secrets (routes/auth.js).
 *
 *   GET  /api/health          the version, the site, the database
 *   GET  /api/site            what the pages follow: the sign-in providers offered
 *   GET  /api/me              the member signed in, or null
 *   POST /api/searches        a word looked up, and whether it was found (routes/searches.js)
 *   POST /api/contribute      likes, answers on meanings, suggestions (routes/contribute.js)
 *   …    /api/comments…       comments on an entry (routes/comments.js)
 *   …    /api/messages…       the contact form and a member's own messages (routes/messages.js)
 *   GET  /api/notices         the notices in effect (routes/notices.js)
 *   …    /api/link…, /api/devices…   linking the app to an account (routes/link.js)
 *   POST /api/ping, /api/pulse; GET /api/counts[/live]; POST /api/counts/rollup
 *                             the site's count of its own use (routes/counting.js)
 *   …    /api/auth/…          signing in and out (routes/auth.js)
 *   …    /api/workspace/…     the workspace, and the member's own account (routes/workspace.js)
 */
import pkg from '../package.json' with { type: 'json' };
import { AppError } from '../shared/errors.js';
import { errorResponse, json } from './lib/http.js';
import { getSetting, getSettings } from './lib/settings.js';
import { auth, me, providersOffered } from './routes/auth.js';
import { live, ping, pulse, rollupNow, stats } from './routes/counting.js';
import { rollup } from './lib/usage-rollup.js';
import { comments } from './routes/comments.js';
import { contribute } from './routes/contribute.js';
import { messages } from './routes/messages.js';
import { notices } from './routes/notices.js';
import { meant, popular, searched } from './routes/searches.js';
import { today } from './routes/today.js';
import { workspace } from './routes/workspace.js';
import { appOf, guard } from './lib/guard.js';
import { devices, link } from './routes/link.js';
import { definitionPage, robots, sitemap } from './routes/page.js';

/**
 * @typedef {import('./routes/auth.js').AuthEnv & {
 *   ASSETS: { fetch(request: Request): Promise<Response> },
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

/** The version as the pages show it: 26.12.31.8. */
const VERSION = pkg.version.replace('+', '.');

/**
 * GET /api/site: what the pages follow. The sign-in providers offered, and
 * whether and how the site counts its use (routes/counting.js).
 * @param {Env} env
 */
async function site(env) {
  const [signin, set] = await Promise.all([providersOffered(env), getSettings(env, /** @type {const} */ (['usage.counting', 'usage.live', 'usage.pulse', 'app.min']))]);
  return json({ signin, usage: { counting: set['usage.counting'], live: set['usage.live'], pulse: set['usage.pulse'] }, app: { min: set['app.min'] } }, { cache: 60 });
}

/**
 * @param {Request} request
 * @param {Env} env
 * @param {URL} url
 */
async function api(request, env, url) {
  const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
  await guard(request, env, parts);
  if (parts[0] === 'auth') return auth(request, env, parts);
  if (request.method === 'POST') {
    // Writes come only from this site's own pages (sign-out checks the same itself).
    // A write comes from this site's own pages, or from the app (lib/guard.js, appOf).
    if (request.headers.get('origin') !== url.origin && !appOf(request)) throw new AppError('forbidden', 'Access denied.');
    // Read-only (setting site.readonly): every write waits, but changing that setting.
    // The counts are not the database's: a ping or pulse goes to Analytics Engine.
    if (parts.length === 1 && parts[0] === 'ping') return ping(request, env, VERSION);
    if (parts.length === 1 && parts[0] === 'pulse') return pulse(request, env, VERSION);
    const settingsWrite = parts[0] === 'workspace' && parts[1] === 'settings';
    if (!settingsWrite && (await getSetting(env, 'site.readonly')) === 'on') {
      throw new AppError('forbidden', 'zotune is read-only for a while. Reading and searching work; try again later.');
    }
    if (parts[0] === 'workspace') return workspace(request, env, parts);
    if (parts[0] === 'counts' && parts[1] === 'rollup' && parts.length === 2) return rollupNow(request, env);
    if (parts[0] === 'searches' && parts.length === 1) return searched(request, env);
    if (parts[0] === 'contribute' && parts.length === 1) return contribute(request, env);
    if (parts[0] === 'link') return link(request, env, parts);
    if (parts[0] === 'devices') return devices(request, env, parts);
    if (parts[0] === 'comments') return comments(request, env, parts.slice(1));
    if (parts[0] === 'messages') return messages(request, env, parts.slice(1));
  }
  if (request.method !== 'GET') throw new AppError('not_implemented', `${request.method} ${url.pathname} is not available yet`);
  if (parts.length === 1) {
    if (parts[0] === 'health') return health(env);
    if (parts[0] === 'site') return site(env);
    if (parts[0] === 'counts') return stats(request, env);
    if (parts[0] === 'comments') return comments(request, env, []);
    if (parts[0] === 'messages') return messages(request, env, []);
    if (parts[0] === 'notices') return notices(request, env);
    if (parts[0] === 'me') return me(request, env);
  }
  if (parts[0] === 'counts' && parts[1] === 'live' && parts.length === 2) return live(request, env);
  if (parts[0] === 'link') return link(request, env, parts);
  if (parts[0] === 'devices') return devices(request, env, parts);
  if (parts[0] === 'today' && parts.length === 1) return today(request, env);
  if (parts[0] === 'searches' && parts[1] === 'popular' && parts.length === 2) return popular(env);
  if (parts[0] === 'searches' && parts[1] === 'meant' && parts.length === 2) return meant(request, env);
  if (parts[0] === 'workspace') return workspace(request, env, parts);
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
   * The hourly rollup of the day's usage totals (wrangler.toml, triggers); a
   * failure is logged and kept in usage_rollups for the Overview.
   * @param {{ cron: string }} event
   * @param {Env} env
   * @param {{ waitUntil(p: Promise<unknown>): void }} ctx
   */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(rollup(env).catch((err) => console.error(JSON.stringify({ event: 'rollup_failed', cron: event.cron, error: String(err) }))));
  },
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
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
      // What search engines read (routes/page.js); everything else is a file or the app's page.
      if (request.method === 'GET' || request.method === 'HEAD') {
        if (url.pathname.startsWith('/definition/') && url.pathname.length > '/definition/'.length) return definitionPage(request, env, url);
        if (url.pathname === '/robots.txt') return robots(env, url);
        if (url.pathname === '/sitemap.xml' || url.pathname.startsWith('/sitemap/')) return sitemap(env, url);
      }
      return asset(request, env);
    }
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

/**
 * What search engines and link previews read. The app builds its pages in
 * the browser and keeps the dictionary on the device, so without this every
 * word's page is the same empty shell to a reader that runs no scripts.
 *
 *   GET /definition/{word}   the app's page with, for a headword the table
 *                            has: its title, description and one sentence,
 *                            and one address per headword (rel="canonical").
 *                            Any other word is sent as the app's page and
 *                            marked noindex: the app may still answer it
 *                            (an English word, a phrase), a crawler may not
 *                            keep it.
 *   GET /sitemap.xml         lists /sitemap/1.xml, /sitemap/2.xml …
 *   GET /sitemap/{n}.xml     25,000 headwords to a file; the first also the
 *                            site's own pages. Kept for a day.
 *   GET /robots.txt          live: everything but /api/, /workspace and
 *                            /settings, and the sitemap; beta and locally:
 *                            nothing.
 *
 * The headwords are a copy (table headwords, filled by scripts/headwords.mjs
 * at each data release). A page is never refused for their sake: when the
 * table cannot be read, or the shell has changed shape, the app's page goes
 * out as it is and the fault is logged.
 */
import { matchKey } from '../../app/js/text.js';
import { pageText } from '../../shared/summary.js';

const PER_FILE = 25000;
const PAGES = ['/', '/about', '/privacy', '/terms', '/cookies', '/credits', '/contact'];
const TITLE = '<title>Zotune: Zolai–English dictionary</title>';
const DESCRIPTION = /<meta name="description" content="[^"]*">/;
const OG_TITLE = /<meta property="og:title" content="[^"]*">/;
const OG_DESCRIPTION = /<meta property="og:description" content="[^"]*">/;

const esc = (/** @type {string} */ text) => text.replace(/[&<>"]/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const definitionPath = (/** @type {string} */ word) => `/definition/${encodeURIComponent(word)}`;

/**
 * The shell with a page's own words in it. Throws when the shell lacks a
 * part this fills: the caller then sends the shell as it is.
 * @param {string} html
 * @param {{ title: string, description: string, canonical: string, body: string }} page
 */
export function fill(html, page) {
  const start = html.indexOf('<!--static-->');
  const end = html.indexOf('<!--/static-->');
  if (start < 0 || end < start || !html.includes(TITLE) || !DESCRIPTION.test(html)) throw new Error('index.html lacks the title, the description or <!--static-->; worker/routes/page.js fills those.');
  const d = esc(page.description);
  return (html.slice(0, start) + `<!--static-->\n${page.body}\n` + html.slice(end))
    .replace(TITLE, `<title>${esc(page.title)}</title>\n<link rel="canonical" href="${esc(page.canonical)}">`)
    .replace(DESCRIPTION, `<meta name="description" content="${d}">`)
    .replace(OG_TITLE, `<meta property="og:title" content="${esc(page.title)}">`)
    .replace(OG_DESCRIPTION, `<meta property="og:description" content="${d}">`);
}

/**
 * GET /definition/{word}
 * @param {Request} request
 * @param {{ APP: D1Database, ASSETS: { fetch(r: Request): Promise<Response> } }} env
 * @param {URL} url
 */
export async function definitionPage(request, env, url) {
  const shell = await env.ASSETS.fetch(new Request(new URL('/', url), { headers: { accept: 'text/html' } }));
  let asked;
  try {
    asked = decodeURIComponent(url.pathname.slice('/definition/'.length)).trim();
  } catch {
    return shell; // not an address the app made; it will say so itself
  }
  const key = matchKey(asked);
  if (!shell.ok || !key || key.length > 120) return shell;
  try {
    const { results } = await env.APP.prepare('SELECT word, summary FROM headwords WHERE key = ?1 ORDER BY word = ?2 DESC, word LIMIT 4').bind(key, asked).all();
    const headers = new Headers(shell.headers);
    headers.delete('content-length');
    headers.delete('etag');
    if (!results.length) {
      headers.set('x-robots-tag', 'noindex');
      return new Response(shell.body, { status: 200, headers });
    }
    const [first] = results;
    const text = pageText(String(first.word), String(first.summary));
    const body = `<div class="page"><div class="doc">\n<h1 lang="ctd">${esc(String(first.word))}</h1>\n${results.map((r) => `<p><strong lang="ctd">${esc(String(r.word))}</strong> ${esc(String(r.summary))}</p>`).join('\n')}\n<p><a href="/">Zotune</a>, the Zolai–English dictionary.</p>\n</div></div>`;
    const html = fill(await shell.text(), { ...text, canonical: `${url.origin}${definitionPath(String(first.word))}`, body });
    return new Response(html, { status: 200, headers });
  } catch (err) {
    console.error(JSON.stringify({ event: 'page_not_filled', path: url.pathname, error: String(err) }));
    return env.ASSETS.fetch(new Request(new URL('/', url), { headers: { accept: 'text/html' } }));
  }
}

const xml = (/** @type {string} */ body, /** @type {number} */ status = 200) => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${body}\n`, { status, headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': status === 200 ? 'public, max-age=86400' : 'no-store' } });

/**
 * GET /sitemap.xml and /sitemap/{n}.xml
 * @param {{ APP: D1Database }} env
 * @param {URL} url
 */
export async function sitemap(env, url) {
  const ns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  if (url.pathname === '/sitemap.xml') {
    const row = await env.APP.prepare('SELECT count(DISTINCT key) AS n FROM headwords').first();
    const files = Math.max(1, Math.ceil(Number(row?.n ?? 0) / PER_FILE));
    return xml(`<sitemapindex ${ns}>\n${Array.from({ length: files }, (_, i) => `<sitemap><loc>${url.origin}/sitemap/${i + 1}.xml</loc></sitemap>`).join('\n')}\n</sitemapindex>`);
  }
  const m = /^\/sitemap\/([1-9]\d{0,3})\.xml$/.exec(url.pathname);
  if (!m) return xml('<error>No such sitemap</error>', 404);
  const n = Number(m[1]);
  // One address per key: the spelling the page itself names first.
  const { results } = await env.APP.prepare('SELECT min(word) AS word FROM headwords GROUP BY key ORDER BY key LIMIT ?1 OFFSET ?2').bind(PER_FILE, (n - 1) * PER_FILE).all();
  if (!results.length && n > 1) return xml('<error>No such sitemap</error>', 404);
  const locs = [...(n === 1 ? PAGES : []), ...results.map((r) => definitionPath(String(r.word)))];
  return xml(`<urlset ${ns}>\n${locs.map((p) => `<url><loc>${esc(url.origin + p)}</loc></url>`).join('\n')}\n</urlset>`);
}

/**
 * GET /robots.txt
 * @param {{ ENV_NAME?: string }} env
 * @param {URL} url
 */
export function robots(env, url) {
  const text = env.ENV_NAME === 'live' ? `User-agent: *\nDisallow: /api/\nDisallow: /workspace\nDisallow: /settings\n\nSitemap: ${url.origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n';
  return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

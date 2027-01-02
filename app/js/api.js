// Requests to the site's API (worker/). Every failure is an Error with the
// server's own message; nothing is swallowed.
//
// A page of the website asks its own origin, with the session cookie. The
// apps (window.zotune, src-tauri/) are not served by the site: they ask
// zotune.com through the shell's HTTP plugin, name themselves in
// X-Zotune-App ("android/27.01.02+18"), and carry the session the website
// gave them when the member linked the app (components/app-link.js), as a
// bearer token kept on the device. The app sends no cookie.

/** The site the apps talk to: the live one only. */
export const SITE = 'https://zotune.com';
const TOKEN_KEY = 'zo:app-token';
const shell = () => globalThis.window?.zotune ?? null;

/** "android/27.01.02+18" for the shell and version given; null when the version is not a release's. */
export function appName(platform, version) {
  const kind = platform === 'android' || platform === 'ios' ? platform : 'desktop';
  return /^\d\d\.\d\d\.\d\d[+.]\d+$/.test(version ?? '') ? `${kind}/${version}` : null;
}

export function appToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Keeps the app's session, or forgets it with null. Throws when the device cannot keep it. */
export function setAppToken(token) {
  if (token === null) localStorage.removeItem(TOKEN_KEY);
  else localStorage.setItem(TOKEN_KEY, token);
}

/** The address a link to the site has: the site's own in the app, the path itself on the website. */
export const siteUrl = (path) => (shell() ? `${SITE}${path}` : path);

function native() {
  const send = window.__TAURI__?.http?.fetch;
  if (!send) throw new Error('The app was built without its HTTP plugin (tauri-plugin-http, src-tauri/capabilities/app.json).');
  const name = appName(shell().platform, document.querySelector('meta[name="application-name"]')?.dataset.version);
  if (!name) throw new Error('The app was built without its version (scripts/build.mjs stamps it into index.html).');
  return { send, name };
}

async function request(path, init) {
  let res;
  if (shell()) {
    const { send, name } = native();
    const token = appToken();
    try {
      res = await send(`${SITE}${path}`, { ...init, headers: { accept: 'application/json', 'x-zotune-app': name, ...(token ? { authorization: `Bearer ${token}` } : {}), ...init?.headers } });
    } catch (err) {
      throw new Error(`zotune.com could not be reached: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else {
    res = await fetch(path, { ...init, headers: { accept: 'application/json', ...init?.headers }, credentials: 'same-origin' });
  }
  const type = res.headers.get('content-type') ?? '';
  // `npm run serve` has no API and answers /api/… with the app page.
  if (!type.startsWith('application/json')) throw new Error(`${path} did not answer as the API does (status ${res.status}). This server has no API; use npm run dev:api.`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `${path}: ${res.status}`);
  return body;
}

/** GET a path of the API; `query` values that are null or '' are left out. */
export function get(path, query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== null && v !== undefined && v !== '') params.set(k, String(v));
  const qs = params.toString();
  return request(qs ? `${path}?${qs}` : path);
}

/** POST JSON to a path of the API. */
export function post(path, data) {
  return request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data ?? {}) });
}

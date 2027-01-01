// Requests to the site's own API (worker/). Every failure is an Error with
// the server's own message; nothing is swallowed.

async function request(path, init) {
  const res = await fetch(path, { ...init, headers: { accept: 'application/json', ...init?.headers }, credentials: 'same-origin' });
  const type = res.headers.get('content-type') ?? '';
  // `npm run serve` has no API and answers /api/… with the app page.
  if (!type.startsWith('application/json')) throw new Error(`${path} did not answer as the API does (status ${res.status}). This server has no API; use npm run dev:api.`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `${path}: ${res.status}`);
  return body;
}

/** GET `path`, with `query` (empty values left out) as its search. */
export function get(path, query = null) {
  const q = new URLSearchParams(Object.entries(query ?? {}).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  return request(q.size ? `${path}?${q}` : path);
}

export function post(path, data) {
  return request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data ?? {}) });
}

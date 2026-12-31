// The member signed in on this site, and signing in and out.
//
// The site's own API answers (worker/routes/auth.js): GET /api/site names the
// providers offered, GET /api/me the member or null. Signing in is a page
// navigation to /api/auth/{provider}/start, which comes back to ?return or,
// on a failure, to /settings?error=… .
//
// The apps (window.zotune) are not served by the site and have no /api of
// their own; linking an app to an account is a later step. `available()`
// says so, and nothing is asked of the network there.

export const PROVIDER_NAMES = { google: 'Google', github: 'GitHub', apple: 'Apple' };

export const ROLE_NAMES = { member: 'Member', editor: 'Editor', admin: 'Admin', owner: 'Owner' };

/** What the page says for each ?error= a failed sign-in comes back with. */
export const SIGN_IN_ERRORS = {
  cancelled: 'Sign-in was cancelled.',
  expired: 'The sign-in took too long or was started in another tab. Please try again.',
  provider: 'The sign-in provider did not answer as expected. Please try again.',
  not_configured: 'Signing in with this provider is not available on this site yet.',
  suspended: 'This account is suspended.',
  linked_elsewhere: 'That account is already linked to another zotune account.',
  signups_closed: 'New accounts are paused for now. Members who already have an account can sign in.',
  apple_closed: 'Sign in with Apple now takes only accounts that already use it. Sign in with Google or GitHub instead.'
};

/** The message for an ?error= code, with the missing setting's name if one came with it. */
export function signInError(code, missing = null) {
  if (!code) return null;
  const text = SIGN_IN_ERRORS[code] ?? `Sign-in failed (${code}).`;
  return code === 'not_configured' && missing && /^[A-Za-z_.]{1,40}$/.test(missing) ? `${text} (${missing} is not set.)` : text;
}

/** Where a sign-in with `provider` starts, coming back to `back` (a path of this site). */
export function startPath(provider, back) {
  if (!Object.hasOwn(PROVIDER_NAMES, provider)) throw new Error(`Unknown sign-in provider: ${provider}`);
  return `/api/auth/${provider}/start?return=${encodeURIComponent(back)}`;
}

/** Whether this copy of the app has the site's API behind it. */
export function available() {
  return !window.zotune;
}

async function get(path) {
  const res = await fetch(path, { headers: { accept: 'application/json' }, credentials: 'same-origin' });
  const type = res.headers.get('content-type') ?? '';
  // `npm run serve` has no API and answers /api/… with the app page.
  if (!type.startsWith('application/json')) throw new Error(`${path} did not answer as the API does (status ${res.status}). This server has no API; use npm run dev:api.`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error?.message ?? `${path}: ${res.status}`);
  return body;
}

/** `{ member, signin }`: the member signed in (or null) and the providers offered. */
export async function load() {
  const [me, site] = await Promise.all([get('/api/me'), get('/api/site')]);
  if (!Array.isArray(site.signin)) throw new Error('/api/site did not list the sign-in providers.');
  return { member: me.member ?? null, signin: site.signin };
}

export async function signOut() {
  const res = await fetch('/api/auth/signout', { method: 'POST', credentials: 'same-origin' });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error?.message ?? `Sign-out failed (${res.status}).`);
  }
}

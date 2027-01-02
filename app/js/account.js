// The member signed in on this site, and signing in, out and away for good.
//
// The site's own API answers (worker/routes/auth.js): GET /api/site names the
// providers offered, GET /api/me the member or null. Signing in is a page
// navigation to /api/auth/{provider}/start, which comes back to ?return or,
// on a failure, to /settings?error=… .
//
// The member is asked once per page load (and again after signing out); the
// header and open views listen for `zo:member` on the document to follow
// changes.
//
// The apps (window.zotune) are not served by the site: they ask zotune.com
// with a session of their own, given when the member links the app
// (components/app-link.js). `inApp()` says which this is; what only the
// website does (the providers' sign-in, the workspace, deleting the account)
// the app leaves to it.

import { appToken, get, post, setAppToken } from './api.js';

export const PROVIDER_NAMES = Object.freeze({ google: 'Google', github: 'GitHub', apple: 'Apple' });

/** @param {string} role */
export function roleName(role) {
  return role === 'owner' ? 'Owner' : role === 'admin' ? 'Administrator' : role === 'editor' ? 'Editor' : 'Member';
}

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
  const text = SIGN_IN_ERRORS[code] ?? 'The sign-in could not be completed.';
  return code === 'not_configured' && missing && /^[A-Za-z_.]{1,40}$/.test(missing) ? `${text} (${missing} is not set.)` : text;
}

/**
 * Where a sign-in with `provider` starts; back to `back` (a path of this
 * site) afterwards. Each address is new (`n`, which the server ignores): a
 * browser that once kept a redirect for a sign-in address never finds it
 * again.
 */
export function signInHref(provider, back = '/settings', nonce = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`) {
  if (!Object.hasOwn(PROVIDER_NAMES, provider)) throw new Error(`Unknown sign-in provider: ${provider}`);
  return `/api/auth/${provider}/start?return=${encodeURIComponent(back)}&n=${nonce}`;
}

/**
 * The sign-ins in the order of the device: the maker's own first (Apple on
 * an iPhone, iPad or Mac; Google on Android), the rest as the server lists
 * them. Elsewhere, the server's order.
 */
export function providerOrder(list, agent = globalThis.navigator?.userAgent ?? '') {
  const own = /iPhone|iPad|iPod|Macintosh/.test(agent) ? 'apple' : /Android/.test(agent) ? 'google' : null;
  if (!own || !list.includes(own)) return list;
  return [own, ...list.filter((p) => p !== own)];
}

/** Whether this is the app (src-tauri/), not a page of the website. */
export function inApp() {
  return Boolean(globalThis.window?.zotune);
}

/** Whether the site's API can be asked: always, since the apps ask zotune.com. */
export function available() {
  return true;
}

let current = null;

/**
 * The member signed in, or null. `fresh`: ask the server again.
 * @returns {Promise<object | null>}
 */
export function member({ fresh = false } = {}) {
  // An app that was never linked has nobody to ask about.
  if (inApp() && !appToken()) {
    if (fresh || !current) {
      current = Promise.resolve(null);
      document.dispatchEvent(new CustomEvent('zo:member', { detail: null }));
    }
    return current;
  }
  if (!current || fresh) {
    const asked = get('/api/me').then((body) => {
      // The session was ended elsewhere (the account card on the website): the app forgets it.
      if (inApp() && !body.member) setAppToken(null);
      return body.member ?? null;
    });
    current = asked;
    // A failed check is not kept: the next one asks again.
    asked.catch(() => {
      if (current === asked) current = null;
    });
    asked.then((m) => document.dispatchEvent(new CustomEvent('zo:member', { detail: m })), () => {});
  }
  return current;
}

let offered = null;

/** The sign-in providers this site offers now, in this device's order. */
export function providers() {
  offered ??= get('/api/site').then((site) => {
    if (!Array.isArray(site.signin)) throw new Error('/api/site did not list the sign-in providers.');
    return site.signin;
  });
  offered.catch(() => {
    offered = null;
  });
  return offered.then((list) => providerOrder(list));
}

export async function signOut() {
  await post('/api/auth/signout');
  if (inApp()) setAppToken(null);
  await member({ fresh: true });
}

/** Deletes the account; `confirm` is what the member typed (their email, or DELETE). */
export async function deleteAccount(confirm) {
  await post('/api/workspace/account/delete', { confirm });
  await member({ fresh: true }).catch(() => null);
}

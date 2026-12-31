/**
 * Site settings admins change (table settings). Each known key has a default
 * and a check; a key not listed here is refused, and a stored value that no
 * longer passes its check is an error, not a quiet return to the default.
 * Read when they are used, so a change takes effect at once, without a
 * release.
 */
import { AppError } from '../../shared/errors.js';

const onOff = (/** @type {unknown} */ v) => v === 'on' || v === 'off';

/** @type {Record<string, { fallback: unknown, valid: (v: unknown) => boolean, about: string }>} */
export const SETTINGS = {
  'site.readonly': {
    fallback: 'off',
    valid: onOff,
    about: 'Read-only: every write but signing in and out is refused; reading and searching go on.'
  },
  'signup.open': { fallback: 'on', valid: onOff, about: 'Whether a sign-in may create a new account. Members who have one still sign in.' },
  'signin.apple': {
    fallback: 'on',
    valid: (v) => v === 'on' || v === 'existing' || v === 'off',
    about: 'Sign in with Apple: on; existing (members who already sign in with Apple still do; no new Apple accounts or links); off (not offered).'
  }
};

/**
 * @param {{ APP: D1Database }} env
 * @param {string} key
 */
export async function getSetting(env, key) {
  const known = SETTINGS[key];
  if (!known) throw new AppError('internal', `Unknown setting: ${key}`);
  const row = /** @type {{ value: string } | null} */ (await env.APP.prepare('SELECT value FROM settings WHERE key = ?1').bind(key).first());
  if (!row) return known.fallback;
  let value;
  try {
    value = JSON.parse(row.value);
  } catch {
    throw new AppError('internal', `Setting ${key} is stored as something that is not JSON`);
  }
  if (!known.valid(value)) throw new AppError('internal', `Setting ${key} is stored with a value it does not take: ${row.value}`);
  return value;
}

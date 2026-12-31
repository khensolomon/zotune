// How the workspace writes numbers and times.

export const num = (n) => Number(n).toLocaleString('en');

/** A day, as "3 Jan 2027". `at` is seconds since 1970, as the database keeps them. */
export function day(at) {
  if (at === null || at === undefined) return '—';
  return new Date(Number(at) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** How long ago, in words: "just now", "5 minutes ago", "3 days ago"; a date past a month. */
export function ago(at, now = Date.now()) {
  if (at === null || at === undefined) return 'never';
  const seconds = Math.max(0, Math.floor(now / 1000) - Number(at));
  const say = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return say(Math.round(seconds / 60), 'minute');
  if (seconds < 86400) return say(Math.round(seconds / 3600), 'hour');
  if (seconds < 31 * 86400) return say(Math.round(seconds / 86400), 'day');
  return day(at);
}

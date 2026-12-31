// What an earlier version left in the browser and this one no longer uses.
//
// Until December 2026 the site could send usage statistics to Google
// Analytics, with consent. That is gone: nothing is sent to Google and no
// consent is asked. A browser that allowed it still holds the choice and
// Google's cookies; both are removed here, once, on the next visit.

/** The names of Google Analytics' cookies among `names`. */
export function analyticsCookies(names) {
  return names.filter((n) => n === '_ga' || n.startsWith('_ga_'));
}

/** Every domain a cookie of `hostname` may have been set on, with and without the leading dot. */
export function cookieDomains(hostname) {
  const parts = hostname.split('.');
  return parts.flatMap((_, i) => {
    const domain = parts.slice(i).join('.');
    return [domain, `.${domain}`];
  });
}

export function removeLeftovers() {
  try {
    localStorage.removeItem('zotune.analytics');
  } catch (err) {
    // Storage switched off in the browser: then nothing was kept either.
    console.warn(`zotune: could not clear the earlier statistics choice: ${err.message}`);
  }
  const names = document.cookie.split(';').map((c) => c.split('=')[0].trim());
  for (const name of analyticsCookies(names)) {
    for (const domain of cookieDomains(location.hostname)) document.cookie = `${name}=; Max-Age=0; path=/; domain=${domain}`;
    document.cookie = `${name}=; Max-Age=0; path=/`;
  }
}

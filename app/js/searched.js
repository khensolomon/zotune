// A word looked up: counted as a feature (used.js), and, for the workspace's
// Searches, told to the site with whether the dictionary had it, so editors
// see what the dictionary lacks (worker/routes/searches.js).
//
// Only a word or a short phrase is sent, never a sentence, an address or a
// number, and nothing about who asked. Nothing is sent from the apps, nor
// while Send usage counts is off (Settings).

import { post } from './api.js';
import { counting, used } from './used.js';

let warned = false;

/** `q` is the query as query.js classified it; `found` whether an entry answered it. */
export function looked(q, found) {
  used(found ? 'look' : 'miss');
  if (window.zotune || !counting() || navigator.webdriver) return;
  if (q.kind !== 'word' && q.kind !== 'phrase') return;
  const term = q.clean.toLowerCase();
  if (!term || term.length > 60) return;
  post('/api/searches', { term, found }).catch((err) => {
    // Said once a visit: offline, every lookup would say it again.
    if (!warned) console.warn('zotune: the search was not counted:', err.message);
    warned = true;
  });
}

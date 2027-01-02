// Today, on the home page, as MyOrdbok's: the word of the day (the same for
// everyone that day, worker/routes/today.js), with a way to share it. It
// fills in when the word arrives, and stays away offline or before the
// headwords are loaded.

import { h, icon } from './dom.js';
import { get, siteUrl } from './api.js';

const COPY = ['M8.5 8.5h11v11h-11z', 'M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5'];
const definitionHref = (word) => `/definition/${encodeURIComponent(word)}`;

/** The reader's date, YYYY-MM-DD, in their own time zone. */
export function localDay(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function wordCard(word, type, gloss) {
  const share = h('button', { type: 'button', class: 'today-btn' }, icon(COPY), 'Share');
  const said = h('span', { class: 'today-said', role: 'status' });
  share.addEventListener('click', async () => {
    const url = new URL(siteUrl(definitionHref(word)), location.origin).href;
    const text = `${word}: ${gloss}`;
    try {
      if (navigator.share) await navigator.share({ title: `Word of the day: ${word}`, text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        said.textContent = 'Link copied.';
      }
    } catch (err) {
      // Closing the share sheet is not a failure.
      if (!(err instanceof DOMException && err.name === 'AbortError')) said.textContent = 'Could not share it from here.';
    }
  });
  return h(
    'article',
    { class: 'home-today-word' },
    h('p', { class: 'home-today-eyebrow' }, 'Word of the day'),
    h('p', { class: 'home-today-head' }, h('a', { href: definitionHref(word), lang: 'ctd' }, word), type ? h('em', null, ` ${type}`) : null),
    gloss ? h('p', { class: 'home-today-gloss', lang: 'en' }, gloss) : null,
    h('div', { class: 'today-actions' }, h('a', { class: 'today-btn today-primary', href: definitionHref(word) }, 'Read the entry'), share),
    said
  );
}

/** The Today section of the home page. */
export function todaySection() {
  const box = h('section', { class: 'home-today', 'aria-label': 'Today' });
  get('/api/today', { day: localDay() }).then(
    (w) => w.word && box.replaceChildren(wordCard(w.word, w.type ?? '', w.gloss ?? '')),
    (err) => console.warn('zotune: no word of the day:', err.message)
  );
  return box;
}

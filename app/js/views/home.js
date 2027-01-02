import { h, icon, mount } from '../dom.js';
import { searchField } from '../components/search-field.js';
import { definitionPath } from '../router.js';
import { loadingNote } from '../components/loading.js';
import { logo } from '../logo.js';
import { data, onStatus } from '../search-client.js';
import { get } from '../api.js';
import { clearRecent, recentWords, removeRecent } from '../recent.js';
import { todaySection } from '../today.js';

// Shown until the dictionary is ready; then replaced by words of the day.
const FIRST = [
  { word: 'itna', gloss: 'love, affection' },
  { word: 'lungdamna', gloss: 'joy, gladness' },
  { word: 'love', gloss: 'English works too' }
];

function chips(list) {
  return [h('span', null, 'Try'), list.map((w) => h('a', { class: 'chip', href: definitionPath(w.word), title: w.gloss }, w.word))];
}

const GLYPH = {
  clock: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 8v4.5l3 1.8'],
  chart: ['M5 19V10', 'M12 19V5', 'M19 19v-6'],
  close: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11']
};

/** A titled row of words as pills; `mine`: this device's, each removable, with Clear. */
function group(title, words, mine) {
  const chip = (w) => {
    const link = h('a', { href: definitionPath(w), lang: 'ctd' }, w);
    if (!mine) return h('li', { class: 'home-chip' }, link);
    const remove = h('button', { type: 'button', class: 'home-remove', 'aria-label': `Remove “${w}”`, title: `Remove “${w}”` }, icon(GLYPH.close));
    const item = h('li', { class: 'home-chip' }, link, remove);
    remove.addEventListener('click', () => (removeRecent(w).length ? item.remove() : box.remove()));
    return item;
  };
  const clear = mine ? h('button', { type: 'button', class: 'home-clear' }, 'Clear') : null;
  const box = h('div', { class: mine ? 'home-group home-recent' : 'home-group' }, h('div', { class: 'home-group-head' }, h('h2', null, icon(mine ? GLYPH.clock : GLYPH.chart), title), clear), h('ul', { class: 'home-chips' }, words.map(chip)));
  clear?.addEventListener('click', () => {
    clearRecent();
    box.remove();
  });
  return box;
}

export default {
  nav: 'home',
  layout: 'home',
  title: '',
  render(root, _params, ctx) {
    const field = searchField({ size: 'lg' });
    ctx.registerField(field);
    const tryRow = h('div', { class: 'try' }, chips(FIRST));
    // Under the search box, as MyOrdbok: the word of the day, this device's
    // recent words, and the words found most this week (the site's).
    const recent = recentWords();
    const most = h('div', { class: 'home-group', hidden: true });
    get('/api/searches/popular').then(
        (p) => p.words.length && most.replaceWith(group('Searched most this week', p.words.map((w) => w.term), false)),
        (err) => console.warn('zotune: the most searched words were not read:', err.message)
      );
    mount(
      root,
      h(
        'div',
        { class: 'home' },
        h('div', { class: 'home-brand' }, h('h1', { class: 'visually-hidden' }, 'Zotune'), h('a', { class: 'logo home-logo', href: '/definition', 'aria-label': 'Zotune, how to use the dictionary' }, logo(48)), h('p', { class: 'tagline' }, h('strong', null, 'Zotune'), ' · ', 'Zo kammal — every Zolai word, in English')),
        h('div', { class: 'home-search' }, field.el, tryRow, loadingNote()),
        h('section', { class: 'home-lists', 'aria-label': 'Words' }, todaySection(), recent.length ? group('Recent', recent.map((r) => r.word), true) : null, most)
      )
    );
    if (matchMedia('(pointer: fine)').matches) field.focus();

    const stop = onStatus(async (s) => {
      if (s.state !== 'ready') return;
      queueMicrotask(() => stop());
      try {
        const st = await data.starters();
        const list = [st.today, st.more[0], st.english].filter(Boolean);
        if (list.length && tryRow.isConnected) tryRow.replaceChildren(...chips(list).flat());
      } catch (err) {
        console.error('zotune: starters failed:', err.message);
      }
    });
    return () => stop();
  }
};

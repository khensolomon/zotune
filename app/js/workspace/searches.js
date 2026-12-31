// Searches (?s=searches), for editors: the words looked up, to find what
// the dictionary lacks. A word never found is labelled: to add, a
// misspelling, or noise; the default list holds what is still to be sorted
// and what is to add. Nothing says who searched.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { num } from './format.js';
import { act, chips, head, loader, wordLink } from './ui.js';

const SHOW = [
  ['missed', 'Not found'],
  ['found', 'Found'],
  ['all', 'All']
];
const DAYS = [
  [1, 'Today'],
  [7, '7 days'],
  [30, '30 days'],
  [90, '90 days'],
  [0, 'All kept']
];
const LABELS = [
  ['open', 'To sort or add'],
  ['none', 'Not sorted'],
  ['add', 'To add'],
  ['misspelling', 'Misspellings'],
  ['noise', 'Noise'],
  ['all', 'Every label']
];
const LABEL_NAMES = { add: 'To add', misspelling: 'Misspelling', noise: 'Noise' };

export async function searchesPane() {
  const q = { show: 'missed', days: 30, label: 'open', q: '', order: 'hits' };
  const list = loader(async (redraw) => {
    const data = await get('/api/workspace/searches', q);
    const row = (w) => {
      const mark = (label) => act(label === null ? 'Clear' : LABEL_NAMES[label], async () => {
        await post('/api/workspace/searches/mark', { terms: [w.term], label });
        redraw();
      }, w.label === label ? 'btn is-on' : 'btn');
      return h(
        'li',
        { class: 'ws-card ws-search-row' },
        h('header', null, w.found ? wordLink(w.term) : h('span', { class: 'ws-word', lang: 'ctd' }, w.term), h('span', { class: 'ws-quiet' }, `${num(w.hits)} ${w.hits === 1 ? 'search' : 'searches'} on ${num(w.days)} ${w.days === 1 ? 'day' : 'days'}, last ${w.last}`)),
        w.note ? h('p', { class: 'ws-quiet' }, `Note: ${w.note}`) : null,
        w.found
          ? null
          : h('div', { class: 'ws-actions' }, mark('add'), mark('misspelling'), mark('noise'), w.label ? mark(null) : null, h('a', { class: 'btn', href: `/workspace/entry/new?word=${encodeURIComponent(w.term)}` }, 'Suggest this word'))
      );
    };
    let offset = data.words.length;
    const rows = h('ul', { class: 'ws-rows-plain' }, data.words.map(row));
    const more = h('button', { type: 'button', class: 'btn', hidden: !data.more }, 'Show more');
    more.addEventListener('click', async () => {
      const next = await get('/api/workspace/searches', { ...q, offset });
      rows.append(...next.words.map(row));
      offset += next.words.length;
      more.hidden = !next.more;
    });
    return [
      h('p', { class: 'ws-quiet' }, `${num(data.total.words)} ${data.total.words === 1 ? 'word' : 'words'}, ${num(data.total.hits)} searches. `, h('a', { href: `/api/workspace/searches?${new URLSearchParams({ ...q, format: 'csv' })}`, download: '' }, 'Download as CSV')),
      data.words.length ? rows : h('p', { class: 'empty' }, 'No word matches. Lookups are counted from the website, while Send usage counts is on.'),
      more
    ];
  });
  const set = (key) => (v) => {
    q[key] = v;
    if (key === 'show') q.label = v === 'missed' ? 'open' : 'all';
    list.draw();
  };
  const find = h('input', { type: 'search', placeholder: 'Contains…', 'aria-label': 'Words that contain', autocomplete: 'off' });
  const form = h('form', { class: 'ws-search', role: 'search' }, find, h('button', { type: 'submit', class: 'btn' }, 'Find'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    set('q')(find.value.trim());
  });
  return h(
    'div',
    { class: 'ws-work' },
    head('Searches', 'What readers look up'),
    chips('Show', SHOW, q.show, set('show')),
    chips('Period', DAYS, q.days, set('days')),
    chips('Label', LABELS, q.label, set('label')),
    chips('Order', [['hits', 'Most searched'], ['recent', 'Latest'], ['az', 'A to Z']], q.order, set('order')),
    form,
    list.el
  );
}

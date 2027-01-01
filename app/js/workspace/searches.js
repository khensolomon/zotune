// Searches (?s=searches), for editors: the words looked up, to find what
// the dictionary lacks, as a list. A word never found is labelled: to add,
// a misspelling, or noise; the list opens on what is still to be sorted and
// what is to add. Nothing says who searched.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { num } from './format.js';
import { box, listPanes, pair, segments } from './frame.js';
import { act, definitionHref } from './ui.js';

const LABELS = [
  ['add', 'To add'],
  ['misspelling', 'Misspelling'],
  ['noise', 'Noise']
];
const LABEL_NAMES = Object.fromEntries(LABELS);

export async function searchesPanes(root) {
  const q = { show: 'missed', days: 30, label: 'open', order: 'hits' };
  const select = (name, options) => {
    const s = h('select', { class: 'ws-pick', 'aria-label': name }, options.map(([v, text]) => h('option', { value: v, selected: String(q[name]) === String(v) }, text)));
    s.addEventListener('change', () => {
      q[name] = s.value;
      list.reload();
    });
    return s;
  };
  const label = select('label', [['open', 'To sort, or to add'], ['none', 'Not sorted yet'], ['add', 'To add'], ['misspelling', 'Misspellings'], ['noise', 'Noise'], ['all', 'Every label']]);
  const csv = h('a', { download: '' }, 'Download as CSV');
  const list = listPanes(root, {
    title: 'Searches',
    search: 'Words that contain…',
    empty: 'No word matches. Lookups are counted from the website, while Send usage counts is on.',
    controls: [
      segments('Show', [['missed', 'Not found'], ['found', 'Found'], ['all', 'All']], q.show, (v) => {
        q.show = v;
        q.label = v === 'missed' ? 'open' : 'all';
        label.value = q.label;
        label.hidden = v === 'found';
        list.reload();
      }),
      segments('Period', [[1, 'Today'], [7, '7 days'], [30, '30 days'], [0, 'All']], q.days, (v) => {
        q.days = v;
        list.reload();
      }),
      label,
      select('order', [['hits', 'Most searched first'], ['recent', 'Latest first'], ['az', 'A to Z']])
    ],
    load: async ({ q: contains, offset }) => {
      const ask = { ...q, q: contains };
      csv.href = `/api/workspace/searches?${new URLSearchParams({ ...ask, format: 'csv' })}`;
      const data = await get('/api/workspace/searches', { ...ask, offset });
      return { items: data.words, more: data.more, note: `${num(data.total.words)} words` };
    },
    row: (w) => ({ word: w.term, time: num(w.hits), sub: `${w.found ? 'found' : 'not found'} · ${num(w.days)} ${w.days === 1 ? 'day' : 'days'} · last ${w.last}${w.label ? ` · ${LABEL_NAMES[w.label].toLowerCase()}` : ''}${w.means ? ` → ${w.means}` : ''}` }),
    show: (w, api) => {
      const means = h('input', { type: 'text', maxlength: 120, lang: 'ctd', autocapitalize: 'off', spellcheck: 'false' });
      means.value = w.means ?? '';
      const note = h('textarea', { rows: 3, maxlength: 500 });
      note.value = w.note ?? '';
      const mark = (data) => async () => {
        await post('/api/workspace/searches/mark', { terms: [w.term], ...data });
        await api.reload();
      };
      return {
        crumb: w.term,
        out: w.found ? ['Open the entry', definitionHref(w.term)] : ['Suggest this word', `/workspace/entry/new?word=${encodeURIComponent(w.term)}`],
        work: h(
          'div',
          { class: 'ws-item' },
          h('h2', { lang: 'ctd' }, w.term),
          h('dl', { class: 'ws-facts' }, h('dt', null, 'Searches'), h('dd', null, num(w.hits)), h('dt', null, 'On'), h('dd', null, `${num(w.days)} ${w.days === 1 ? 'day' : 'days'}`), h('dt', null, 'First'), h('dd', null, w.first), h('dt', null, 'Latest'), h('dd', null, w.last), h('dt', null, 'In the dictionary'), h('dd', null, w.found ? 'Yes' : 'No: never found in this period')),
          w.note ? h('blockquote', { class: 'ws-answer' }, h('b', null, 'Note'), h('p', { class: 'ws-message' }, w.note)) : null
        ),
        inspector: w.found
          ? [box('Found', h('p', { class: 'ws-quiet' }, 'The dictionary has this word; nothing to sort.'))]
          : [
              box('What is it?', h('div', { class: 'ws-states' }, LABELS.map(([v, text]) => act(text, mark({ label: w.label === v ? null : v }), 'ws-state')).map((b, i) => (b.setAttribute('aria-pressed', String(w.label === LABELS[i][0])), b))), h('p', { class: 'ws-quiet' }, 'To add stays in the list; a misspelling or noise leaves it.')),
              box('The right spelling', h('label', { class: 'ws-field' }, 'If it is a misspelling: the headword meant', means), h('div', { class: 'ws-buttons' }, act('Keep', () => mark({ means: means.value.trim() || null })())), h('p', { class: 'ws-quiet' }, 'Readers who look this up are then shown the way to that word.')),
              box('Note', h('label', { class: 'ws-field' }, 'For the other editors', note), h('div', { class: 'ws-buttons' }, act('Keep the note', () => mark({ note: note.value.trim() || null })())))
            ]
      };
    },
    foot: h('p', { class: 'ws-list-foot' }, csv)
  });
  return list.panes;
}

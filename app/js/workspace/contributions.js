// Contributions (?s=contributions): suggested changes to the dictionary, as
// a list. A member sees their own and may withdraw one that waits; editors
// see everyone's and approve or decline, with a note the author reads.
// Nothing here changes the dictionary: an approved suggestion waits for its
// data (Tools, Export).

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago } from './format.js';
import { box, listPanes, pair, segments, who } from './frame.js';
import { act, definitionHref, twice } from './ui.js';

const FILTERS = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Declined'],
  ['all', 'All']
];
const STATUS = { pending: 'waiting', approved: 'approved', rejected: 'declined', withdrawn: 'withdrawn', exported: 'in the data' };
const FIELD_NAMES = { word: 'Zolai word', pos: 'Kind of word', gloss: 'Meaning in English', definition: 'Explanation', exampleZo: 'Example in Zolai', exampleEn: 'The example in English', note: 'For the reviewer', sense: 'Meaning changed' };

export async function contributionsPanes(root, me, changed) {
  const q = { status: 'pending', mine: false };
  const first = await get('/api/workspace/suggestions', { status: q.status });
  const reviews = first.reviews;
  const list = listPanes(root, {
    title: reviews ? 'Suggestions' : 'Contributions',
    search: null,
    empty: 'Nothing here. Open a word and choose “Improve this entry” to suggest a change.',
    controls: [
      segments('Show', FILTERS, q.status, (v) => {
        q.status = v;
        list.reload();
      }),
      reviews
        ? segments('Whose', [[false, 'Everyone’s'], [true, 'Mine']], q.mine, (v) => {
            q.mine = v;
            list.reload();
          })
        : null
    ],
    load: async ({ after }) => {
      const data = await get('/api/workspace/suggestions', { status: q.status, mine: q.mine ? 1 : '', before: after?.id ?? '' });
      const total = q.status === 'all' ? Object.values(data.counts).reduce((a, n) => a + n, 0) : (data.counts[q.status] ?? 0);
      return { items: data.suggestions, more: data.more, note: String(total) };
    },
    row: (s) => ({ word: s.word, time: ago(s.created_at), sub: `${s.entry_id ? 'A change' : 'A new word'} · ${STATUS[s.status] ?? s.status}${reviews ? ` · ${s.by?.name ?? 'Former member'}` : ''}` }),
    show: (s, api) => {
      const mine = s.by?.id === me.id;
      const done = async () => {
        await api.reload();
        changed();
      };
      const note = h('textarea', { rows: 3, maxlength: 500 });
      const review = (decision, label, cls) => act(label, async () => {
        await post(`/api/workspace/suggestions/${s.id}/review`, { decision, note: note.value.trim() });
        await done();
      }, cls);
      return {
        crumb: s.word,
        out: s.entry_id ? ['Open the entry', definitionHref(s.word)] : null,
        work: h(
          'div',
          { class: 'ws-item' },
          h('h2', { lang: 'ctd' }, s.word),
          h('div', { class: 'ws-entry' }, h('div', { class: 'ws-type' }, s.entry_id ? 'A change to this entry' : 'A new word'), Object.entries(s.fields).map(([k, v]) => h('div', { class: 'ws-line' }, h('span', null, FIELD_NAMES[k] ?? k), h('span', null, v)))),
          s.review?.note ? h('blockquote', { class: 'ws-answer' }, h('b', null, `The reviewer${s.review.by ? `, ${s.review.by}` : ''}`), h('p', { class: 'ws-message' }, s.review.note)) : null
        ),
        inspector: [
          box('Suggested by', who(s.by ?? { name: 'Former member' }), h('p', { class: 'ws-quiet' }, ago(s.created_at))),
          box(
            'Progress',
            h('ul', { class: 'ws-track' }, h('li', { 'data-done': '' }, 'Sent'), h('li', { 'data-done': s.review ? '' : null }, s.status === 'rejected' ? 'Declined' : s.status === 'withdrawn' ? 'Withdrawn' : 'Approved by an editor'), h('li', { 'data-done': s.status === 'exported' ? '' : null }, 'In the dictionary’s data')),
            s.review ? pair('Reviewed', ago(s.review.at)) : null
          ),
          s.status === 'pending' && reviews && !mine ? box('Review', h('label', { class: 'ws-field' }, 'A note for the author (optional)', note), h('div', { class: 'ws-buttons' }, review('approve', 'Approve', 'ws-primary'), review('reject', 'Decline', 'ws-secondary'))) : null,
          s.status === 'pending' && mine
            ? box('Yours', h('p', { class: 'ws-quiet' }, 'It waits for an editor. Until then it can be taken back.'), h('div', { class: 'ws-buttons' }, twice('Withdraw', 'Withdraw it?', async () => {
                await post(`/api/workspace/suggestions/${s.id}/withdraw`);
                await done();
              })))
            : null
        ]
      };
    },
    foot: h('p', { class: 'ws-list-foot' }, h('a', { href: '/workspace/entry/new' }, 'Suggest a new word'))
  });
  return list.panes;
}

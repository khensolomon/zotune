// Contributions (?s=contributions): suggested changes to the dictionary.
// A member sees their own and may withdraw one that waits; editors see
// everyone's and approve or reject, with a note the author reads.
// Nothing here changes the dictionary: an approved suggestion waits for
// its data (Tools, Export).

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago } from './format.js';
import { act, chips, head, loader, wordLink } from './ui.js';

const STATUS = [
  ['pending', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
  ['withdrawn', 'Withdrawn'],
  ['exported', 'Exported'],
  ['all', 'All']
];
const FIELD_NAMES = { word: 'Zolai word', pos: 'Kind of word', gloss: 'Meaning in English', definition: 'Explanation', exampleZo: 'Example in Zolai', exampleEn: 'The example in English', note: 'For the reviewer', sense: 'Meaning changed' };
const STATUS_NAMES = Object.fromEntries(STATUS);

function card(s, me, reviews, redraw) {
  const mine = s.by?.id === me.id;
  const note = h('input', { type: 'text', class: 'ws-input', placeholder: 'A note for the author (optional)', maxlength: 500, 'aria-label': 'A note for the author' });
  const review = (decision) => act(decision === 'approve' ? 'Approve' : 'Reject', async () => {
    await post(`/api/workspace/suggestions/${s.id}/review`, { decision, note: note.value.trim() });
    redraw();
  }, decision === 'approve' ? 'btn primary' : 'btn');
  return h(
    'article',
    { class: 'ws-card' },
    h('header', null, wordLink(s.word), h('span', { class: s.status === 'rejected' ? 'ws-pill is-bad' : 'ws-pill' }, STATUS_NAMES[s.status] ?? s.status)),
    h('p', { class: 'ws-quiet' }, s.entry_id ? 'A change to this entry' : 'A new word', ' · ', mine ? 'you' : (s.by?.name ?? 'Former member'), ' · ', ago(s.created_at)),
    h('dl', { class: 'ws-facts' }, Object.entries(s.fields).filter(([k]) => k !== 'word').flatMap(([k, v]) => [h('dt', null, FIELD_NAMES[k] ?? k), h('dd', null, v)])),
    s.review ? h('p', { class: 'ws-quiet' }, `${STATUS_NAMES[s.status] ?? s.status} ${ago(s.review.at)}${s.review.by ? ` by ${s.review.by}` : ''}`, s.review.note ? `: “${s.review.note}”` : '') : null,
    s.status === 'pending' && reviews && !mine ? h('div', { class: 'ws-actions' }, note, review('approve'), review('reject')) : null,
    s.status === 'pending' && mine
      ? h('div', { class: 'ws-actions' }, act('Withdraw', async () => {
          await post(`/api/workspace/suggestions/${s.id}/withdraw`);
          redraw();
        }))
      : null
  );
}

export async function contributionsPane(me) {
  let status = 'pending';
  let onlyMine = false;
  const first = await get('/api/workspace/suggestions', { status });
  const reviews = first.reviews;
  const list = loader(async (redraw) => {
    const data = await get('/api/workspace/suggestions', { status, mine: onlyMine ? 1 : '' });
    const nodes = data.suggestions.map((s) => card(s, me, reviews, redraw));
    let last = data.suggestions.at(-1)?.id;
    const more = h('button', { type: 'button', class: 'btn', hidden: !data.more }, 'Show more');
    more.addEventListener('click', async () => {
      const next = await get('/api/workspace/suggestions', { status, mine: onlyMine ? 1 : '', before: last });
      more.before(...next.suggestions.map((s) => card(s, me, reviews, redraw)));
      last = next.suggestions.at(-1)?.id;
      more.hidden = !next.more;
    });
    const total = Object.values(data.counts).reduce((a, n) => a + n, 0);
    return [
      chips('Show', STATUS.map(([id, label]) => [id, label, id === 'all' ? total : (data.counts[id] ?? 0)]), status, (v) => {
        status = v;
        redraw();
      }),
      nodes.length ? nodes : h('p', { class: 'empty' }, status === 'pending' ? 'Nothing waiting.' : 'Nothing here.'),
      more
    ];
  });
  const whose = reviews
    ? chips('Whose', [[false, 'Everyone’s'], [true, 'Mine']], onlyMine, (v) => {
        onlyMine = v;
        list.draw();
      })
    : null;
  return h(
    'div',
    { class: 'ws-work' },
    head('Contributions', reviews ? 'Suggestions to review, and your own' : 'Your suggestions'),
    h('p', { class: 'ws-quiet' }, 'Open any word and choose “Improve this entry”, or ', h('a', { href: '/workspace/entry/new' }, 'suggest a new word'), '. Each is checked by an editor before it reaches the dictionary.'),
    whose,
    list.el
  );
}

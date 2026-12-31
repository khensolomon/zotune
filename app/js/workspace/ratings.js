// Ratings (?s=ratings): likes of entries and answers on meanings (is it
// helpful, is it correct). A member sees their own; editors also the
// site's: what is liked most, and the meanings readers say are not correct
// or not helpful, which is where to look first.

import { h } from '../dom.js';
import { get } from '../api.js';
import { ago, num } from './format.js';
import { chips, head, loader, wordLink } from './ui.js';

const table = (title, columns, rows, empty) =>
  h(
    'section',
    { class: 'ws-block' },
    h('h2', { class: 'ws-block-title' }, title),
    rows.length ? h('table', { class: 'ws-table' }, h('thead', null, h('tr', null, columns.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', null, rows.map((cells) => h('tr', null, cells.map((c) => h('td', null, c)))))) : h('p', { class: 'empty' }, empty)
  );

const sense = (r) => (r.entry_id ? h('a', { class: 'ws-word', href: `/definition/${encodeURIComponent(r.word)}#${encodeURIComponent(r.sense_id)}`, lang: 'ctd' }, r.word || r.sense_id) : h('code', null, r.sense_id));

export async function ratingsPane(me, role) {
  const editor = role !== 'member';
  let scope = 'mine';
  const list = loader(async () => {
    const d = await get('/api/workspace/ratings', { scope });
    if (scope === 'mine') {
      return [
        table('Entries you like', ['Word', 'When'], d.likes.map((l) => [wordLink(l.word), ago(l.created_at)]), 'Nothing liked from an account yet. Likes given signed out stay on the device.'),
        table('Your answers on meanings', ['Word', 'Question', 'Answer', 'When'], d.votes.map((v) => [sense(v), v.kind === 'correct' ? 'Correct?' : 'Helpful?', v.value === 'yes' ? 'Yes' : 'No', ago(v.created_at)]), 'No answers yet. Under each meaning: “Was this helpful?” and “Is this correct?”')
      ];
    }
    return [
      h('div', { class: 'ws-tiles' }, ...[[d.totals.likes, 'Likes'], [d.totals.votes, 'Answers on meanings'], [d.totals.members, 'Members who gave them']].map(([n, label]) => h('div', { class: 'ws-tile' }, h('b', null, num(n)), h('span', null, label)))),
      table('Said to be not correct', ['Word', 'No', 'Yes'], d.wrong.map((r) => [sense(r), num(r.no), num(r.yes)]), 'No meaning has been marked as not correct.'),
      table('Said to be not helpful', ['Word', 'No', 'Yes'], d.unhelpful.map((r) => [sense(r), num(r.no), num(r.yes)]), 'No meaning has been marked as not helpful.'),
      table('Liked most', ['Word', 'Likes'], d.liked.map((r) => [wordLink(r.word), num(r.n)]), 'No likes yet.')
    ];
  });
  return h(
    'div',
    { class: 'ws-work' },
    head('Ratings'),
    editor
      ? chips('Whose', [['mine', 'Mine'], ['site', 'The site’s']], scope, (v) => {
          scope = v;
          list.draw();
        })
      : null,
    list.el
  );
}

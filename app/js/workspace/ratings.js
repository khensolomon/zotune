// Ratings (?s=ratings): likes of entries and answers on meanings (is it
// helpful, is it correct), as a list. A member sees their own; editors also
// the whole site's: what is liked most, and the meanings readers say are not
// correct or not helpful, which is where to look first.

import { h } from '../dom.js';
import { get } from '../api.js';
import { ago, num } from './format.js';
import { box, listPanes, pair, segments } from './frame.js';
import { definitionHref } from './ui.js';

const KIND = { like: 'Liked', correct: 'Is it correct?', helpful: 'Was it helpful?' };

export async function ratingsPanes(root, me) {
  const editor = me.role !== 'member';
  const q = { scope: 'mine', what: 'wrong' };
  const what = segments('What', [['wrong', 'Not correct'], ['unhelpful', 'Not helpful'], ['liked', 'Liked']], q.what, (v) => {
    q.what = v;
    list.reload();
  });
  what.hidden = true;
  const list = listPanes(root, {
    title: 'Ratings',
    empty: 'Nothing yet. Likes and answers given while signed in show here.',
    controls: [
      editor
        ? segments('Whose', [['mine', 'Mine'], ['site', 'Whole site']], q.scope, (v) => {
            q.scope = v;
            what.hidden = v !== 'site';
            list.reload();
          })
        : null,
      what
    ],
    load: async () => {
      const d = await get('/api/workspace/ratings', { scope: q.scope });
      if (q.scope === 'mine') {
        const items = [...d.likes.map((l) => ({ ...l, id: `like:${l.entry_id}`, kind: 'like' })), ...d.votes.map((v) => ({ ...v, id: `${v.kind}:${v.sense_id}` }))].sort((a, b) => b.created_at - a.created_at);
        return { items, more: false, note: String(items.length) };
      }
      const items = d[q.what].map((r) => ({ ...r, id: `${q.what}:${r.sense_id ?? r.entry_id}`, site: q.what, totals: d.totals }));
      return { items, more: false, note: `${num(d.totals.likes)} likes, ${num(d.totals.votes)} answers` };
    },
    row: (r) =>
      r.site
        ? { word: r.word || r.sense_id || r.entry_id, time: r.site === 'liked' ? num(r.n) : `${num(r.no)} no`, sub: r.site === 'liked' ? 'likes' : `${num(r.yes)} yes · ${r.site === 'wrong' ? 'is it correct?' : 'was it helpful?'}` }
        : { word: r.word || r.sense_id || r.entry_id, time: ago(r.created_at), sub: r.kind === 'like' ? 'Liked' : `${KIND[r.kind]} ${r.value === 'yes' ? 'Yes' : 'No'}` },
    show: (r) => ({
      crumb: r.word || r.sense_id || r.entry_id,
      out: r.word ? ['Open the entry', `${definitionHref(r.word)}${r.sense_id ? `#${encodeURIComponent(r.sense_id)}` : ''}`] : null,
      work: h(
        'div',
        { class: 'ws-item' },
        h('h2', { lang: 'ctd' }, r.word || '—'),
        h('p', { class: 'ws-quiet' }, r.site ? (r.site === 'liked' ? `${num(r.n)} ${r.n === 1 ? 'member likes' : 'members like'} this entry.` : `${num(r.no)} said no and ${num(r.yes)} said yes to “${r.site === 'wrong' ? 'Is this correct?' : 'Was this helpful?'}” on one of its meanings.`) : r.kind === 'like' ? 'You like this entry.' : `You answered ${r.value === 'yes' ? 'Yes' : 'No'} to “${KIND[r.kind]}” on one of its meanings.`),
        r.word ? null : h('p', { class: 'ws-quiet' }, 'Given before the entry’s word was sent along; only its id is known.')
      ),
      inspector: [box('The entry', r.entry_id ? pair('Entry', r.entry_id) : null, r.sense_id ? pair('Meaning', r.sense_id) : null), r.site ? box('The site', pair('Likes', num(r.totals.likes)), pair('Answers', num(r.totals.votes)), pair('Members who gave them', num(r.totals.members))) : box('When', h('p', null, ago(r.created_at)), h('p', { class: 'ws-quiet' }, 'Change it on the entry’s page.'))]
    })
  });
  return list.panes;
}

// Comments (?s=comments), for editors: every comment as a list, newest
// first, to hide one that should not show, or show it again. Its author
// deletes their own on the entry's page.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago, num } from './format.js';
import { box, listPanes, pair, segments, who } from './frame.js';
import { act, definitionHref } from './ui.js';

export async function commentsPanes(root) {
  const q = { show: 'visible' };
  const list = listPanes(root, {
    title: 'Comments',
    search: 'Text, word or name',
    empty: 'No comments here.',
    controls: [
      segments('Show', [['visible', 'Showing'], ['hidden', 'Hidden']], q.show, (v) => {
        q.show = v;
        list.reload();
      })
    ],
    load: async ({ q: contains, offset }) => {
      const data = await get('/api/workspace/comments', { show: q.show, q: contains, offset });
      return { items: data.comments, more: data.more, note: num(data.counts[q.show] ?? 0) };
    },
    row: (c) => ({ word: c.word, time: ago(c.at), sub: `${c.name}: ${c.body.replace(/\s+/g, ' ')}` }),
    show: (c, api) => ({
      crumb: c.word,
      out: ['Open the entry', `${definitionHref(c.word)}#comments`],
      work: h('div', { class: 'ws-item' }, h('h2', { lang: 'ctd' }, c.word), h('p', { class: 'ws-message', dir: 'auto' }, c.body)),
      inspector: [
        box('Written by', who({ name: c.name }), h('p', { class: 'ws-quiet' }, ago(c.at))),
        box(
          c.status === 'visible' ? 'Showing' : 'Hidden',
          h('p', { class: 'ws-quiet' }, c.status === 'visible' ? 'Everyone sees it under the entry.' : 'Nobody sees it under the entry; it is kept.'),
          h('div', { class: 'ws-buttons' }, act(c.status === 'visible' ? 'Hide' : 'Show again', async () => {
            await post(`/api/workspace/comments/${c.id}`, { status: c.status === 'visible' ? 'hidden' : 'visible' });
            await api.reload();
          }, c.status === 'visible' ? 'ws-secondary' : 'ws-primary'))
        ),
        box('Comment', pair('Number', `#${c.id}`))
      ]
    })
  });
  return list.panes;
}

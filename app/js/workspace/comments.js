// Comments (?s=comments), for editors: every comment, newest first, to hide
// one that should not show, or show it again. Its author deletes their own
// on the entry's page.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago, num } from './format.js';
import { act, chips, head, loader, wordLink } from './ui.js';

export async function commentsPane() {
  const q = { show: 'visible', q: '' };
  const list = loader(async (redraw) => {
    const data = await get('/api/workspace/comments', q);
    const row = (c) =>
      h(
        'li',
        { class: 'ws-card' },
        h('header', null, wordLink(c.word), h('span', { class: 'ws-quiet' }, `${c.name} · ${ago(c.at)}`)),
        h('p', { class: 'ws-body' }, c.body),
        h('div', { class: 'ws-actions' }, act(c.status === 'visible' ? 'Hide' : 'Show again', async () => {
          await post(`/api/workspace/comments/${c.id}`, { status: c.status === 'visible' ? 'hidden' : 'visible' });
          redraw();
        }))
      );
    let offset = data.comments.length;
    const rows = h('ul', { class: 'ws-rows-plain' }, data.comments.map(row));
    const more = h('button', { type: 'button', class: 'btn', hidden: !data.more }, 'Show more');
    more.addEventListener('click', async () => {
      const next = await get('/api/workspace/comments', { ...q, offset });
      rows.append(...next.comments.map(row));
      offset += next.comments.length;
      more.hidden = !next.more;
    });
    return [h('p', { class: 'ws-quiet' }, `${num(data.counts.visible ?? 0)} showing, ${num(data.counts.hidden ?? 0)} hidden.`), data.comments.length ? rows : h('p', { class: 'empty' }, q.show === 'visible' ? 'No comments yet.' : 'Nothing hidden.'), more];
  });
  const find = h('input', { type: 'search', placeholder: 'Text, word or name', 'aria-label': 'Find a comment', autocomplete: 'off' });
  const form = h('form', { class: 'ws-search', role: 'search' }, find, h('button', { type: 'submit', class: 'btn' }, 'Find'));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    q.q = find.value.trim();
    list.draw();
  });
  return h(
    'div',
    { class: 'ws-work' },
    head('Comments'),
    chips('Show', [['visible', 'Showing'], ['hidden', 'Hidden']], q.show, (v) => {
      q.show = v;
      list.draw();
    }),
    form,
    list.el
  );
}

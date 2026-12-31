// Comments under an entry (worker/routes/comments.js): plain text from
// signed-in members, newest first. The author deletes their own; anyone
// reports one, which reaches the admins' Inbox. Loaded after the entry, so
// the entry never waits for the network; offline, the block says so.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import * as account from '../account.js';
import { used } from '../used.js';

const REASONS = [
  ['abusive', 'Abusive'],
  ['spam', 'Spam'],
  ['wrong', 'Wrong or misleading'],
  ['other', 'Something else']
];

const when = (at) => new Date(at * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function commentsBlock(entry) {
  const list = h('ul', { class: 'comments-list' });
  const status = h('p', { class: 'meta-line', role: 'status' }, 'Loading comments…');
  const foot = h('div', { class: 'comments-foot' });
  const box = h('section', { class: 'comments', id: 'comments', 'aria-label': 'Comments' }, h('h2', null, 'Comments'), status, list, foot);

  const item = (c) => {
    const li = h('li', { class: 'comment' });
    const say = h('small', { class: 'meta-line', role: 'status' });
    const remove = h('button', { type: 'button', class: 'link-btn' }, 'Delete');
    remove.addEventListener('click', async () => {
      try {
        await post(`/api/comments/${c.id}/delete`);
        li.remove();
      } catch (err) {
        say.textContent = err.message;
      }
    });
    const reason = h('select', { 'aria-label': 'Why' }, REASONS.map(([v, label]) => h('option', { value: v }, label)));
    const send = h('button', { type: 'button', class: 'link-btn' }, 'Send report');
    send.addEventListener('click', async () => {
      try {
        await post(`/api/comments/${c.id}/report`, { reason: reason.value });
        report.replaceChildren('Reported. Thank you.');
      } catch (err) {
        say.textContent = err.message;
      }
    });
    const report = h('details', { class: 'comment-report' }, h('summary', null, 'Report'), reason, ' ', send);
    li.append(h('p', { class: 'comment-by' }, h('b', null, c.name), h('span', null, when(c.at))), h('p', { class: 'comment-body' }, c.body), h('p', { class: 'comment-tools' }, c.mine ? remove : report, say));
    return li;
  };

  (async () => {
    const [data, me] = await Promise.all([get('/api/comments', { entry: entry.id }), account.member()]);
    list.replaceChildren(...data.comments.map(item));
    status.textContent = data.comments.length ? '' : 'No comments yet.';
    if (!data.open) {
      foot.replaceChildren(h('p', { class: 'meta-line' }, 'New comments are closed for now.'));
      return;
    }
    if (!me) {
      foot.replaceChildren(h('p', { class: 'meta-line' }, h('a', { href: `/settings#account` }, 'Sign in'), ' to add a comment.'));
      return;
    }
    const body = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'How the word is used, where, another spelling…', 'aria-label': 'Your comment' });
    const say = h('small', { class: 'meta-line', role: 'status' });
    const button = h('button', { type: 'submit', class: 'btn' }, 'Add comment');
    const form = h('form', { class: 'comment-form' }, body, h('div', { class: 'row' }, button, say));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!body.value.trim()) return body.focus();
      button.disabled = true;
      try {
        const { comment } = await post('/api/comments', { entryId: entry.id, word: entry.word, body: body.value });
        list.prepend(item(comment));
        body.value = '';
        status.textContent = '';
        say.textContent = '';
        used('comment');
      } catch (err) {
        say.textContent = err.message;
      } finally {
        button.disabled = false;
      }
      return undefined;
    });
    foot.replaceChildren(form);
  })().catch((err) => {
    status.textContent = navigator.onLine === false ? 'Comments need a connection.' : `Comments could not be read: ${err.message}`;
  });
  return box;
}

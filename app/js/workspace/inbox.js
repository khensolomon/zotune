// Inbox (?s=inbox). Every member: what they wrote to the team, the answers,
// and a form to write. Admins and owners: everything the contact form sent,
// to read, note, answer and close. A visitor's message has an address
// instead of an Inbox; it is answered by mail, by hand.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago } from './format.js';
import { act, chips, head, loader, twice } from './ui.js';

export const KINDS = [
  ['question', 'A question'],
  ['problem', 'Something is wrong'],
  ['idea', 'An idea'],
  ['thanks', 'Thanks'],
  ['other', 'Something else']
];
const KIND_NAMES = Object.fromEntries(KINDS);
const STATES = [
  ['new', 'New'],
  ['read', 'Read'],
  ['replied', 'Answered'],
  ['done', 'Done'],
  ['all', 'All']
];
const STATE_NAMES = { new: 'Sent', read: 'Read', replied: 'Answered', done: 'Closed' };

/** The form that writes to the team; `signedIn` decides whether an address is asked. */
export function messageForm({ signedIn, sent = () => {} }) {
  const kind = h('select', { name: 'kind', 'aria-label': 'What it is about' }, KINDS.map(([v, label]) => h('option', { value: v }, label)));
  const body = h('textarea', { name: 'body', rows: 5, required: true, maxlength: 4000, placeholder: 'Your message', 'aria-label': 'Your message' });
  const reply = h('input', { type: 'email', name: 'reply_to', placeholder: 'Your email address, for the answer (optional)', autocomplete: 'email', 'aria-label': 'Your email address' });
  const trap = h('div', { class: 'trap', 'aria-hidden': 'true' }, h('label', { for: 'm-website' }, 'Website'), h('input', { id: 'm-website', name: 'website', tabindex: '-1', autocomplete: 'off' }));
  const status = h('p', { class: 'ws-result', role: 'status' });
  const button = h('button', { type: 'submit', class: 'btn primary' }, 'Send');
  const form = h('form', { class: 'form ws-message-form' }, kind, body, signedIn ? null : reply, trap, h('div', { class: 'row' }, button), status);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (body.value.trim().length < 3) {
      status.textContent = 'Write a few words first.';
      body.focus();
      return;
    }
    button.disabled = true;
    status.textContent = 'Sending…';
    try {
      const out = await post('/api/messages', { kind: kind.value, body: body.value, reply_to: signedIn ? undefined : reply.value.trim(), page: location.pathname, website: form.elements.website.value });
      body.value = '';
      status.textContent = out.answered === 'inbox' ? 'Sent. The answer will show here, in your Inbox.' : out.answered === 'mail' ? 'Sent. The answer will come by mail.' : 'Sent. Thank you.';
      sent();
    } catch (err) {
      status.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  });
  return form;
}

function adminBox() {
  const q = { status: 'new', kind: '', q: '' };
  const list = loader(async (redraw) => {
    const data = await get('/api/workspace/messages', q);
    const card = (m) => {
      const change = (data, after = redraw) => async () => {
        await post(`/api/workspace/messages/${m.id}`, typeof data === 'function' ? data() : data);
        after();
      };
      const note = h('input', { type: 'text', class: 'ws-input', value: m.note ?? '', maxlength: 1000, placeholder: 'A note for the admins (never sent)', 'aria-label': 'A note for the admins' });
      const answer = h('textarea', { rows: 3, maxlength: 4000, placeholder: 'The answer they will read in their Inbox', 'aria-label': 'The answer' });
      answer.value = m.answer ?? '';
      return h(
        'li',
        { class: 'ws-card' },
        h('header', null, h('b', null, KIND_NAMES[m.kind] ?? m.kind), h('span', { class: 'ws-pill' }, STATES.find(([s]) => s === m.status)?.[1] ?? m.status)),
        h('p', { class: 'ws-quiet' }, m.from ? m.from.name : 'A visitor', m.reply_to ? [' · ', h('a', { href: `mailto:${m.reply_to}` }, m.reply_to)] : null, ' · ', ago(m.at), m.page ? [' · from ', h('a', { href: m.page }, m.page)] : null),
        h('p', { class: 'ws-body' }, m.body),
        m.from
          ? [answer, h('div', { class: 'ws-actions' }, act(m.answer ? 'Change the answer' : 'Answer', change(() => ({ answer: answer.value })), 'btn primary'), m.answer ? h('span', { class: 'ws-quiet' }, m.seen ? 'They have seen it.' : 'Not seen yet.') : null)]
          : h('p', { class: 'ws-quiet' }, m.reply_to ? 'A visitor: answer by mail, then set it to Answered.' : 'A visitor who left no address.'),
        h('div', { class: 'ws-actions' }, note, act('Keep the note', change(() => ({ note: note.value.trim() })))),
        h(
          'div',
          { class: 'ws-actions' },
          STATES.filter(([s]) => s !== 'all' && s !== m.status).map(([s, label]) => act(`Mark ${label.toLowerCase()}`, change({ status: s }))),
          twice('Delete', 'Delete for good?', async () => {
            await post(`/api/workspace/messages/${m.id}/delete`);
            redraw();
          })
        )
      );
    };
    const rows = h('ul', { class: 'ws-rows-plain' }, data.messages.map(card));
    let last = data.messages.at(-1)?.id;
    const more = h('button', { type: 'button', class: 'btn', hidden: !data.more }, 'Show more');
    more.addEventListener('click', async () => {
      const next = await get('/api/workspace/messages', { ...q, before: last });
      rows.append(...next.messages.map(card));
      last = next.messages.at(-1)?.id;
      more.hidden = !next.more;
    });
    const total = Object.values(data.counts).reduce((a, n) => a + n, 0);
    return [
      chips('State', STATES.map(([s, label]) => [s, label, s === 'all' ? total : (data.counts[s] ?? 0)]), q.status, (v) => {
        q.status = v;
        redraw();
      }),
      data.messages.length ? rows : h('p', { class: 'empty' }, q.status === 'new' ? 'Nothing new.' : 'Nothing here.'),
      more
    ];
  });
  return h('section', { class: 'ws-block' }, h('h2', { class: 'ws-block-title' }, 'From readers'), list.el);
}

function ownBox() {
  const list = loader(async () => {
    const { messages } = await get('/api/messages');
    if (messages.some((m) => m.unseen)) post('/api/messages/seen').catch((err) => console.warn('zotune: answers not marked as seen:', err.message));
    return messages.length
      ? h(
          'ul',
          { class: 'ws-rows-plain' },
          messages.map((m) =>
            h(
              'li',
              { class: m.unseen ? 'ws-card is-new' : 'ws-card' },
              h('header', null, h('b', null, KIND_NAMES[m.kind] ?? m.kind), h('span', { class: 'ws-pill' }, STATE_NAMES[m.status] ?? m.status)),
              h('p', { class: 'ws-quiet' }, ago(m.at)),
              h('p', { class: 'ws-body' }, m.body),
              m.answer ? h('blockquote', { class: 'ws-answer' }, h('b', null, 'zotune answered'), h('p', { class: 'ws-body' }, m.answer)) : null
            )
          )
        )
      : h('p', { class: 'empty' }, 'You have not written yet.');
  });
  return h(
    'section',
    { class: 'ws-block' },
    h('h2', { class: 'ws-block-title' }, 'Your messages'),
    list.el,
    h('h2', { class: 'ws-block-title' }, 'Write to the team'),
    messageForm({ signedIn: true, sent: list.draw })
  );
}

export async function inboxPane(me, role) {
  const admin = role === 'admin' || role === 'owner';
  return h('div', { class: 'ws-work' }, head('Inbox'), admin ? adminBox() : null, ownBox());
}

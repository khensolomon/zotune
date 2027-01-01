// Inbox (?s=inbox). Admins and owners: everything the contact form sent, as
// a list, to read, note, answer and close (&mine=1: their own messages).
// Every other member: what they wrote to the team, the answers, and a form
// to write. A visitor's message has an address instead of an Inbox; it is
// answered by mail, by hand.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago, num } from './format.js';
import { box, listPanes, pair, pane, segments, who } from './frame.js';
import { act, block, hero, loader, twice } from './ui.js';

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
  const button = h('button', { type: 'submit', class: 'ws-primary' }, 'Send');
  const form = h('form', { class: 'ws-form' }, kind, body, signedIn ? null : reply, trap, h('div', { class: 'ws-buttons' }, button), status);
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

/** Admins: the Inbox as a list. `changed()` after a state changes, for the rail's badge. */
export async function inboxPanes(root, changed) {
  const q = { status: 'new', kind: '' };
  const kind = h('select', { class: 'ws-pick', 'aria-label': 'About' }, [['', 'About anything'], ...KINDS].map(([v, label]) => h('option', { value: v }, label)));
  kind.addEventListener('change', () => {
    q.kind = kind.value;
    list.reload();
  });
  const list = listPanes(root, {
    title: 'Inbox',
    search: 'Text of a message',
    empty: 'Nothing here.',
    controls: [
      segments('State', STATES, q.status, (v) => {
        q.status = v;
        list.reload();
      }),
      kind
    ],
    load: async ({ q: contains, after }) => {
      const data = await get('/api/workspace/messages', { ...q, q: contains, before: after?.id ?? '' });
      return { items: data.messages, more: data.more, note: `${num(data.counts.new ?? 0)} new` };
    },
    row: (m) => ({ word: KIND_NAMES[m.kind] ?? m.kind, time: ago(m.at), sub: `${m.from ? m.from.name : 'A visitor'}: ${m.body.replace(/\s+/g, ' ')}`, unread: m.status === 'new' }),
    show: (m, api) => {
      const change = (data) => async () => {
        await post(`/api/workspace/messages/${m.id}`, typeof data === 'function' ? data() : data);
        await api.reload();
        changed();
      };
      // Opened is read: said to the server once, without closing what is open.
      if (m.status === 'new') {
        m.status = 'read';
        setTimeout(api.redraw, 0);
        post(`/api/workspace/messages/${m.id}`, { status: 'read' }).then(changed, (err) => console.warn('zotune: not marked as read:', err.message));
      }
      const note = h('textarea', { rows: 3, maxlength: 1000 });
      note.value = m.note ?? '';
      const answer = h('textarea', { rows: 5, maxlength: 4000, 'aria-label': 'The answer' });
      answer.value = m.answer ?? '';
      return {
        crumb: KIND_NAMES[m.kind] ?? m.kind,
        out: m.page ? ['The page it was sent from', m.page] : null,
        work: h(
          'div',
          { class: 'ws-item' },
          h('p', { class: 'ws-message', dir: 'auto' }, m.body),
          m.from
            ? [h('label', { class: 'ws-field' }, 'The answer, read in their Inbox', answer), h('div', { class: 'ws-buttons' }, act(m.answer ? 'Change the answer' : 'Answer', change(() => ({ answer: answer.value })), 'ws-primary'), m.answer ? h('span', { class: 'ws-quiet' }, m.seen ? 'They have seen it.' : 'Not seen yet.') : null)]
            : h('p', { class: 'ws-quiet' }, m.reply_to ? 'A visitor has no Inbox: answer by mail, then set it to Answered.' : 'A visitor who left no address: there is nowhere to answer.')
        ),
        inspector: [
          box('From', who(m.from), m.reply_to ? h('p', null, h('a', { href: `mailto:${m.reply_to}` }, m.reply_to)) : null, h('p', { class: 'ws-quiet' }, ago(m.at))),
          box('State', h('div', { class: 'ws-states' }, STATES.filter(([s]) => s !== 'all').map(([s, label]) => {
            const b = act(label, change({ status: s }), 'ws-state');
            b.setAttribute('aria-pressed', String(s === m.status));
            return b;
          }))),
          box('Note', h('label', { class: 'ws-field' }, 'For the admins; never sent', note), h('div', { class: 'ws-buttons' }, act('Keep the note', change(() => ({ note: note.value.trim() }))))),
          box('Message', pair('Number', `#${m.id}`), h('div', { class: 'ws-buttons' }, twice('Delete', 'Delete for good?', async () => {
            await post(`/api/workspace/messages/${m.id}/delete`);
            await api.reload();
            changed();
          })))
        ]
      };
    },
    foot: h('p', { class: 'ws-list-foot' }, h('a', { href: '/workspace?s=inbox&mine=1' }, 'Your own messages'))
  });
  return list.panes;
}

/** A member's own Inbox: what they sent, each with its state and its answer, and the form. */
export async function messagesPane(admin, changed) {
  const list = loader(async () => {
    const { messages } = await get('/api/messages');
    if (messages.some((m) => m.unseen)) post('/api/messages/seen').then(changed, (err) => console.warn('zotune: answers not marked as seen:', err.message));
    return messages.length
      ? messages.map((m) =>
          h(
            'article',
            { class: m.unseen ? 'ws-card is-new' : 'ws-card' },
            h('header', null, h('h2', null, KIND_NAMES[m.kind] ?? m.kind), h('span', { class: m.answer ? 'ws-pill is-on' : 'ws-pill' }, STATE_NAMES[m.status] ?? m.status)),
            h('p', { class: 'ws-message', dir: 'auto' }, m.body),
            m.answer ? h('blockquote', { class: 'ws-answer' }, h('b', null, 'Zotune answered'), h('p', { class: 'ws-message' }, m.answer)) : null,
            h('p', { class: 'ws-quiet' }, ago(m.at))
          )
        )
      : h('p', { class: 'ws-quiet' }, 'You have not written yet.');
  });
  return pane(
    'ws-messages',
    [
      hero('Inbox', 'Your messages', 'What you wrote to the team, and the answers.'),
      admin ? h('p', { class: 'ws-quiet' }, h('a', { href: '/workspace?s=inbox' }, '← What readers sent')) : null,
      block('Sent', list.el),
      block('Write to the team', h('div', { class: 'ws-card' }, messageForm({ signedIn: true, sent: list.draw })))
    ],
    { narrow: true }
  );
}

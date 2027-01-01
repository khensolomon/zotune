// Notices (?s=notices), for admins: a bar on every page, for maintenance or
// information. A notice shows from when it is announced (or starts) until
// it ends; times are entered in this device's own time zone.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { pane } from './frame.js';
import { act, block, hero, loader, twice } from './ui.js';

const KINDS = [
  ['info', 'Information'],
  ['maintenance', 'Maintenance']
];
const AUDIENCES = [
  ['everyone', 'Everyone'],
  ['member', 'Signed-in members'],
  ['editor', 'Editors and above']
];

/** Seconds since 1970 ↔ the value of a datetime-local input, in local time. */
export function toInput(at) {
  if (at === null || at === undefined) return '';
  const d = new Date(at * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fromInput(value) {
  if (!value) return null;
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) throw new Error(`Not a date and time: ${value}`);
  return Math.floor(ms / 1000);
}

/** scheduled, announced, showing or over, at `now`. */
export function stateOf(n, now) {
  if (n.ends_at <= now) return 'Over';
  if (n.starts_at <= now) return 'Showing';
  if ((n.announce_at ?? n.starts_at) <= now) return 'Announced';
  return 'Scheduled';
}

function form(n, done) {
  const now = Math.floor(Date.now() / 1000);
  const select = (name, options, value) => h('select', { name }, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  const input = (name, type, value, more = {}) => h('input', { name, type, value: value ?? '', ...more });
  const labelled = (label, control, help = null) => h('label', { class: 'field' }, h('span', null, label), control, help ? h('small', null, help) : null);
  const f = h(
    'form',
    { class: 'ws-form' },
    labelled('Kind', select('kind', KINDS, n?.kind ?? 'info')),
    labelled('Text', h('textarea', { name: 'text', rows: 2, maxlength: 280, required: true }, n?.text ?? ''), 'At most 280 letters.'),
    labelled('Link', input('link', 'text', n?.link, { placeholder: '/about or https://…' }), 'Optional: a page of this site, or an https address.'),
    labelled('For', select('audience', AUDIENCES, n?.audience ?? 'everyone')),
    labelled('Starts', input('starts_at', 'datetime-local', toInput(n?.starts_at ?? now), { required: true })),
    labelled('Ends', input('ends_at', 'datetime-local', toInput(n?.ends_at ?? now + 86400), { required: true })),
    labelled('Announced from', input('announce_at', 'datetime-local', toInput(n?.announce_at)), 'Optional: show it before it starts, as for maintenance to come.'),
    h('div', { class: 'ws-buttons' }, act(n ? 'Save' : 'Add the notice', async () => {
      const v = Object.fromEntries(new FormData(f));
      await post(n ? `/api/workspace/notices/${n.id}` : '/api/workspace/notices', { kind: v.kind, text: v.text, link: v.link.trim() || null, audience: v.audience, starts_at: fromInput(v.starts_at), ends_at: fromInput(v.ends_at), announce_at: fromInput(v.announce_at) });
      done();
    }, 'ws-primary'))
  );
  f.addEventListener('submit', (e) => e.preventDefault());
  return f;
}

export async function noticesPane() {
  const list = loader(async (redraw) => {
    const { notices, now } = await get('/api/workspace/notices');
    const when = (at) => new Date(at * 1000).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    return [
      notices.length
        ? block(
            'Notices',
            notices.map((n) => {
              const edit = h('details', null, h('summary', null, 'Change'), form(n, redraw));
              return h(
                'article',
                { class: 'ws-card' },
                h('header', null, h('h2', null, KINDS.find(([k]) => k === n.kind)[1]), h('span', { class: stateOf(n, now) === 'Showing' ? 'ws-pill is-on' : 'ws-pill' }, stateOf(n, now))),
                h('p', { class: 'ws-message' }, n.text, n.link ? [' ', h('a', { href: n.link }, n.link)] : null),
                h('p', { class: 'ws-quiet' }, `${when(n.starts_at)} to ${when(n.ends_at)}`, n.announce_at ? `, announced from ${when(n.announce_at)}` : '', ` · ${AUDIENCES.find(([a]) => a === n.audience)[1]}`),
                edit,
                h('div', { class: 'ws-buttons' }, twice('Delete', 'Delete this notice?', async () => {
                  await post(`/api/workspace/notices/${n.id}/delete`);
                  redraw();
                }))
              );
            })
          )
        : h('p', { class: 'ws-quiet' }, 'No notices.'),
      block('A new notice', h('div', { class: 'ws-card' }, form(null, redraw)))
    ];
  });
  list.el.className = 'ws-block';
  return pane('ws-notices', [hero('Notices', 'Notices', 'A bar on every page, for maintenance or information.'), list.el], { narrow: true });
}

// Members (?s=members), for admins and owners: everyone signed up, as a
// list, found by name or email, by level or as suspended. A member opens
// with their sign-ins and the history of their level; the level and
// suspending are changed in the inspector, as far as the one asking may
// (shared/roles.js): an owner every level, an admin member and editor.
// Suspending signs them out everywhere and asks twice.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { PROVIDER_NAMES, roleName } from '../account.js';
import { ago, day, num } from './format.js';
import { box, listPanes, pair } from './frame.js';
import { act, twice } from './ui.js';

const ROLE_ABOUT = { owner: 'Everything, and gives or takes every level.', admin: 'Settings and members; makes members editors.', editor: 'Reviews suggestions; sees searches and comments.', member: 'Likes, answers, suggests and comments.' };

/** The list's filters: what each asks of the API. */
export const FILTERS = Object.freeze([
  ['', 'Everyone', {}],
  ['owner', 'Owners', { role: 'owner' }],
  ['admin', 'Admins', { role: 'admin' }],
  ['editor', 'Editors', { role: 'editor' }],
  ['member', 'Members', { role: 'member' }],
  ['suspended', 'Suspended', { status: 'suspended' }]
]);

const KEPT = ['role', 'status', 'joined', 'seen', 'provider', 'insights', 'order'];

/** What the list asks for, from the page's own query: only the known names. */
export function listQuery(query) {
  return Object.fromEntries(KEPT.map((k) => [k, query.get(k) ?? '']).filter(([, v]) => v !== ''));
}

export async function membersPanes(root, query) {
  let asked = listQuery(query);
  const current = asked.status === 'suspended' ? 'suspended' : (asked.role ?? '');
  const filter = h('select', { class: 'ws-pick', 'aria-label': 'Show' }, FILTERS.map(([id, label]) => h('option', { value: id, selected: id === current }, label)));
  filter.addEventListener('change', () => {
    asked = { ...FILTERS.find(([id]) => id === filter.value)[2] };
    list.reload();
  });
  const csv = h('a', { download: '' }, 'Download this list as CSV');
  const list = listPanes(root, {
    title: 'Members',
    search: 'Name or email',
    empty: 'No member matches.',
    controls: [filter],
    load: async ({ q, offset }) => {
      const ask = { ...asked, q };
      csv.href = `/api/workspace/members?${new URLSearchParams({ ...ask, format: 'csv' })}`;
      const data = await get('/api/workspace/members', { ...ask, offset });
      return { items: data.members, more: data.more, note: num(data.listed) };
    },
    row: (m) => ({ word: m.self ? `${m.name} (you)` : m.name, time: m.seen_at ? ago(m.seen_at) : 'never', sub: `${m.status === 'suspended' ? 'Suspended' : roleName(m.role)} · ${m.email ?? 'no email'}` }),
    show: (m, api) => {
      const work = h('div', { class: 'ws-item' }, h('h2', null, m.name), h('p', { class: 'ws-quiet' }, 'Loading…'));
      const inspector = h('div', null);
      const draw = (d) => {
        const change = (data) => async () => {
          const body = await post(`/api/workspace/members/${d.id}`, data);
          draw(body.member);
          api.refresh({ ...m, ...body.member });
        };
        work.replaceChildren(
          h('h2', null, d.name),
          h('dl', { class: 'ws-facts' }, h('dt', null, 'Email'), h('dd', null, d.email ?? '—'), h('dt', null, 'Level'), h('dd', null, roleName(d.role), d.status === 'suspended' ? ' · suspended' : ''), h('dt', null, 'Signs in with'), h('dd', null, d.providers.map((p) => PROVIDER_NAMES[p] ?? p).join(', ') || '—'), h('dt', null, 'Joined'), h('dd', null, day(d.created_at)), h('dt', null, 'Last signed in'), h('dd', null, ago(d.seen_at)), h('dt', null, 'Sign-ins open'), h('dd', null, num(d.devices))),
          h('div', { class: 'ws-entry' }, h('div', { class: 'ws-type' }, 'History of the level'), d.history.length ? d.history.map((g) => h('div', { class: 'ws-line' }, h('span', null, day(g.at)), h('span', null, `${roleName(g.role)}, ${g.by === null ? 'from the command line' : `by ${g.by}`}`))) : h('div', { class: 'ws-line' }, h('span', null, '—'), h('span', null, 'Member since joining; no level was ever given or taken.')))
        );
        const sw = h('button', { type: 'button', role: 'switch', class: 'ws-switch', 'aria-checked': String(d.insights), 'aria-label': 'Shown the site’s statistics' });
        sw.addEventListener('click', () => change({ insights: !d.insights })().catch((err) => sw.after(h('small', { class: 'ws-fault' }, err.message))));
        inspector.replaceChildren(
          ...[
            box(
              'Level',
              d.may.roles.length
                ? h('div', { class: 'ws-states' }, d.may.roles.map((r) => {
                    const b = act(roleName(r), change({ role: r }), 'ws-state');
                    b.setAttribute('aria-pressed', String(r === d.role));
                    b.title = ROLE_ABOUT[r];
                    return b;
                  }))
                : h('p', { class: 'ws-quiet' }, d.self ? 'Your own level is changed by another owner, not by yourself.' : `Only an owner changes a member who is ${roleName(d.role).toLowerCase()}.`),
              h('p', { class: 'ws-quiet' }, ROLE_ABOUT[d.role])
            ),
            d.may.roles.length && d.role === 'member' ? box('Statistics', h('div', { class: 'ws-pair' }, h('span', null, 'Sees the Overview’s figures'), sw), h('p', { class: 'ws-quiet' }, 'Read only. Editors and above see them anyway.')) : null,
            d.may.suspend
              ? box(
                  d.status === 'suspended' ? 'Suspended' : 'Suspend',
                  h('p', { class: 'ws-quiet' }, d.status === 'suspended' ? 'They cannot sign in.' : 'Signs them out everywhere and keeps them out; the account and what they gave stay.'),
                  h('div', { class: 'ws-buttons' }, d.status === 'suspended' ? act('Let them sign in again', change({ status: 'active' }), 'ws-primary') : twice('Suspend', 'Suspend and sign them out?', change({ status: 'suspended' })))
                )
              : null,
            box('Account', pair('Number', `#${d.id}`), pair('Joined', day(d.created_at)))
          ].filter(Boolean)
        );
      };
      get(`/api/workspace/members/${m.id}`).then(
        (body) => draw(body.member),
        (err) => work.replaceChildren(h('p', { class: 'ws-fault', role: 'alert' }, err.message))
      );
      return { crumb: m.name, work, inspector };
    },
    foot: h('p', { class: 'ws-list-foot' }, csv)
  });
  return list.panes;
}

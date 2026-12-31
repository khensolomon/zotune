// Members (?s=members), for admins and owners: everyone signed up, found by
// name or email, by level or as suspended. A member opens (&id=) with their
// sign-ins and the history of their level; the level and suspending are
// changed beside it, as far as the one asking may (shared/roles.js): an
// owner every level, an admin member and editor. Suspending signs them out
// everywhere and asks twice. As MyOrdbok's Members.

import { h } from '../dom.js';
import { navigate } from '../router.js';
import { get, post } from '../api.js';
import { PROVIDER_NAMES, roleName } from '../account.js';
import { ago, day, num } from './format.js';

const ROLE_ABOUT = {
  owner: 'Everything, and gives or takes every level.',
  admin: 'Settings and members; makes members editors.',
  editor: 'Reviews suggestions.',
  member: 'Votes, likes and suggests.'
};

/** The list's filters: the label, and what each asks of the API. */
export const FILTERS = Object.freeze([
  ['', 'All', {}],
  ['owner', 'Owners', { role: 'owner' }],
  ['admin', 'Admins', { role: 'admin' }],
  ['editor', 'Editors', { role: 'editor' }],
  ['member', 'Members', { role: 'member' }],
  ['suspended', 'Suspended', { status: 'suspended' }]
]);

const KEPT = ['q', 'role', 'status', 'joined', 'seen', 'provider', 'insights', 'order'];

/** What the list asks for, from the page's own query: only the known names. */
export function listQuery(query) {
  return Object.fromEntries(KEPT.map((k) => [k, query.get(k) ?? '']).filter(([, v]) => v !== ''));
}

/** The page's address for a list query, a member opened or not. */
export function membersHref(q, id = null) {
  const params = new URLSearchParams({ s: 'members', ...q });
  if (id !== null) params.set('id', String(id));
  return `/workspace?${params}`;
}

const message = (err) => (err instanceof Error ? err.message : String(err));
const face = (m) => (m.avatar_url ? h('img', { class: 'ws-face', src: m.avatar_url, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'ws-face' }, String(m.name).slice(0, 1).toUpperCase()));

function row(m, q, openId) {
  return h(
    'li',
    { 'data-member': String(m.id) },
    h(
      'a',
      { class: 'ws-row', href: membersHref(q, m.id), 'aria-current': m.id === openId ? 'true' : null },
      face(m),
      h('span', { class: 'ws-row-main' }, h('b', null, m.name, m.self ? h('small', null, ' (you)') : null), h('small', null, m.email ?? 'No email')),
      h('span', { class: 'ws-row-side' }, h('span', { class: m.status === 'suspended' ? 'ws-pill is-bad' : 'ws-pill' }, m.status === 'suspended' ? 'Suspended' : roleName(m.role)), h('small', null, `seen ${ago(m.seen_at)}`))
    )
  );
}

/** One member, with what the one asking may change. */
async function detail(id, q, changed) {
  const box = h('aside', { class: 'ws-detail', 'aria-label': 'Member' });
  const draw = (m, note = null) => {
    const result = h('p', { class: 'ws-result', role: 'status' }, note);
    const change = async (data) => {
      result.textContent = 'Saving…';
      try {
        const body = await post(`/api/workspace/members/${m.id}`, data);
        draw(body.member, 'Saved.');
        changed(body.member);
      } catch (err) {
        result.textContent = message(err);
      }
    };
    const levels = m.may.roles.length
      ? h(
          'div',
          { class: 'ws-levels', role: 'group', 'aria-label': 'Level' },
          m.may.roles.map((r) => {
            const b = h('button', { type: 'button', class: 'ws-level', 'aria-pressed': String(r === m.role) }, h('b', null, roleName(r)), h('small', null, ROLE_ABOUT[r]));
            b.addEventListener('click', () => r !== m.role && change({ role: r }));
            return b;
          })
        )
      : h('p', { class: 'ws-quiet' }, m.self ? 'Your own level is changed by another owner, not by yourself.' : `Only an owner changes a member who is ${roleName(m.role).toLowerCase()}.`);

    let suspend = null;
    if (m.may.suspend) {
      const suspended = m.status === 'suspended';
      const b = h('button', { type: 'button', class: suspended ? 'btn' : 'btn ws-danger' }, suspended ? 'Let them sign in again' : 'Suspend');
      let armed = false;
      b.addEventListener('click', () => {
        if (suspended) return change({ status: 'active' });
        if (!armed) {
          armed = true;
          b.textContent = 'Suspend and sign them out everywhere?';
          return undefined;
        }
        return change({ status: 'suspended' });
      });
      suspend = b;
    }
    let insights = null;
    if (m.may.roles.length && m.role === 'member') {
      const sw = h('button', { type: 'button', role: 'switch', class: 'ws-switch', 'aria-checked': String(m.insights), 'aria-label': 'Shown the site’s statistics' });
      sw.addEventListener('click', () => change({ insights: !m.insights }));
      insights = h('div', { class: 'ws-line' }, h('span', null, 'Shown the site’s statistics', h('small', null, 'The Overview’s figures, read only. Editors and above see them anyway.')), sw);
    }
    const parts = [
      h('a', { class: 'ws-back', href: membersHref(q) }, '← All members'),
      h('header', { class: 'ws-detail-head' }, face(m), h('div', null, h('h2', null, m.name), h('p', { class: 'ws-quiet' }, m.email ?? 'No email'))),
      h(
        'dl',
        { class: 'ws-facts' },
        h('dt', null, 'Level'),
        h('dd', null, roleName(m.role), m.status === 'suspended' ? ' · suspended' : ''),
        h('dt', null, 'Signs in with'),
        h('dd', null, m.providers.map((p) => PROVIDER_NAMES[p] ?? p).join(', ') || '—'),
        h('dt', null, 'Joined'),
        h('dd', null, day(m.created_at)),
        h('dt', null, 'Last signed in'),
        h('dd', null, ago(m.seen_at)),
        h('dt', null, 'Sign-ins open'),
        h('dd', null, num(m.devices))
      ),
      h('h3', null, 'Level'),
      levels,
      insights,
      suspend,
      result,
      h('h3', null, 'History of the level'),
      m.history.length
        ? h('ul', { class: 'ws-history' }, m.history.map((g) => h('li', null, h('b', null, roleName(g.role)), ` · ${day(g.at)} · `, g.by === null ? 'from the command line' : `by ${g.by}`)))
        : h('p', { class: 'ws-quiet' }, 'Member since joining; no level was ever given or taken.')
    ];
    // replaceChildren writes null as text; h() leaves it out.
    box.replaceChildren(...parts.filter(Boolean));
  };
  try {
    draw((await get(`/api/workspace/members/${id}`)).member);
  } catch (err) {
    box.replaceChildren(h('a', { class: 'ws-back', href: membersHref(q) }, '← All members'), h('p', { class: 'loading-note is-error', role: 'alert' }, message(err)));
  }
  return box;
}

export async function membersPane(me, query) {
  const q = listQuery(query);
  const openId = /^\d+$/.test(query.get('id') ?? '') ? Number(query.get('id')) : null;
  const data = await get('/api/workspace/members', q);
  const count = (pick) => data.counts.filter(pick).reduce((n, c) => n + c.n, 0);
  const total = { '': count(() => true), suspended: count((c) => c.status === 'suspended') };
  for (const r of ['owner', 'admin', 'editor', 'member']) total[r] = count((c) => c.role === r);
  const current = q.status === 'suspended' ? 'suspended' : (q.role ?? '');

  const search = h('input', { type: 'search', name: 'q', value: q.q ?? '', placeholder: 'Name or email', 'aria-label': 'Find a member', autocomplete: 'off' });
  const form = h('form', { class: 'ws-search', role: 'search' }, search, h('button', { type: 'submit', class: 'btn' }, 'Find'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const next = { ...q, q: search.value.trim() };
    if (!next.q) delete next.q;
    navigate(membersHref(next));
  });

  const list = h('ul', { class: 'ws-rows' }, data.members.map((m) => row(m, q, openId)));
  let offset = data.members.length;
  const more = h('button', { type: 'button', class: 'btn', hidden: !data.more }, 'Show more');
  more.addEventListener('click', async () => {
    more.disabled = true;
    try {
      const next = await get('/api/workspace/members', { ...q, offset });
      list.append(...next.members.map((m) => row(m, q, openId)));
      offset += next.members.length;
      more.hidden = !next.more;
    } catch (err) {
      more.after(h('p', { class: 'loading-note is-error', role: 'alert' }, message(err)));
    } finally {
      more.disabled = false;
    }
  });

  // A change beside the list shows in the list's own row at once.
  const changed = (m) => list.querySelector(`[data-member="${m.id}"]`)?.replaceWith(row(m, q, openId));

  const csv = `/api/workspace/members?${new URLSearchParams({ ...q, format: 'csv' })}`;
  const listing = h(
    'div',
    { class: 'ws-listing' },
    h('header', { class: 'ws-head' }, h('h1', null, 'Members'), h('p', { class: 'ws-quiet' }, data.listed === total[''] ? `${num(data.listed)} in all` : `${num(data.listed)} of ${num(total[''])}`)),
    h(
      'nav',
      { class: 'ws-filters', 'aria-label': 'Show' },
      FILTERS.map(([id, label, ask]) => h('a', { href: membersHref({ ...(q.q ? { q: q.q } : {}), ...ask }), 'aria-current': id === current ? 'true' : null }, label, h('small', null, num(total[id]))))
    ),
    form,
    data.members.length ? list : h('p', { class: 'empty' }, 'No member matches.'),
    more,
    h('p', { class: 'ws-quiet' }, h('a', { href: csv, download: '' }, 'Download this list as CSV'))
  );
  return h('div', { class: openId === null ? 'ws-work ws-members' : 'ws-work ws-members has-detail' }, listing, openId === null ? null : await detail(openId, q, changed));
}

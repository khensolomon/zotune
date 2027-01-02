// Members (?s=members), for admins and owners, as MyOrdbok's: everyone
// signed up, found by name or email, by level or as suspended. A member opens
// with their sign-ins, contributions and the history of their level; the
// level and suspending are changed beside it, as far as the one asking may
// (shared/roles.js): an owner every level, an admin member and editor.
// Suspending signs them out everywhere and asks twice.

import { ICONS, ago, getJSON, h, icon, mark, num, postJSON, request, t } from './mo.js';
import { PROVIDER_NAMES } from '../account.js';
import { listBar, listResizer } from './list-bar.js';

/** The list's filter as the address and the API carry it. */
function membersQuery(f) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== '' && v !== 0 && v !== undefined && v !== null) p.set(k, String(v));
  return p;
}

/** What the list asks for, from the page's own query: only the known names (for a link to a filtered list). */
export function listQuery(query) {
  return Object.fromEntries(['role', 'status', 'joined', 'seen', 'provider', 'insights', 'order'].map((k) => [k, query.get(k) ?? '']).filter(([, v]) => v !== ''));
}

const ROLE_NAME = { owner: mark('Owner'), admin: mark('Administrator'), editor: mark('Editor'), member: mark('Member') };
const ROLE_ABOUT = {
  owner: mark('Everything, and gives or takes every level.'),
  admin: mark('Inbox, settings, members; makes members editors.'),
  editor: mark('Reviews suggestions, sorts searches, hides comments.'),
  member: mark('Likes, answers, suggests and comments.'),
};
const FILTERS = ([
  ['', mark('All')],
  ['owner', mark('Owners')],
  ['admin', mark('Admins')],
  ['editor', mark('Editors')],
  ['member', mark('Members')],
  ['suspended', mark('Suspended')],
]);

/** Further filters; the first of each is "any" and leaves the address alone. */
const ORDERS = ([['', mark('Newest')], ['seen', mark('Last seen')], ['name', mark('Name')], ['gave', mark('Most contributions')], ['devices', mark('Most devices')]]);
const SEEN = ([['', mark('Any')], ['1', mark('In the last 24 hours')], ['3', mark('In the last 3 days')], ['7', mark('In the last week')], ['30', mark('In the last 30 days')], ['quiet', mark('Not for 90 days')]]);
const JOINED = ([['', mark('Any')], ['7', mark('7 days')], ['30', mark('30 days')], ['90', mark('90 days')]]);
const GAVE = ([['', mark('Any')], ['yes', mark('Has contributed')], ['no', mark('Nothing yet')]]);
const PROVIDERS = ([['', mark('Any')], ['google', mark('Google')], ['github', mark('GitHub')], ['apple', mark('Apple')], ['apple-only', mark('Apple only')]]);
const YES = ([['', mark('Any')], ['1', mark('Yes')]]);

export async function membersPanes(root) {
  const query = new URLSearchParams(location.search);
  // Links from elsewhere name the level or the state itself (&role=, &status=suspended).
  const asked = query.get('show') ?? (query.get('status') === 'suspended' ? 'suspended' : (query.get('role') ?? ''));
  const filter = FILTERS.some(([f]) => f === asked) ? asked : '';
  // The other filters, each in the address under its own name.
  const one = (options, name) => (options.some(([v]) => v === query.get(name)) ? query.get(name) : '');
  const more = { provider: one(PROVIDERS, 'provider'), joined: one(JOINED, 'joined'), seen: one(SEEN, 'seen'), gave: one(GAVE, 'gave'), insights: one(YES, 'insights'), order: one(ORDERS, 'order') };
  /** The address with one filter changed. */
  const memberHref = (change) => {
    const p = membersQuery({ show: filter, ...more, ...change });
    p.set('s', 'members');
    return `/workspace?${p}`;
  };
  /** What the server is asked: the list as filtered and searched. */
  const asking = () => ({ q: search.value.trim(), role: filter === 'suspended' ? '' : filter, status: filter === 'suspended' ? 'suspended' : '', ...more });
  const listPane = h('section', { class: 'ws-list', 'aria-label': t('Members') });
  const work = h('main', { class: 'ws-main', 'aria-label': t('Work area') }, h('p', { class: 'ws-empty' }, t('Choose a member from the list.')));
  const inspector = h('aside', { class: 'ws-inspector', 'aria-label': t('Details') });
  const search = (h('input', { type: 'search', placeholder: t('Name or email'), 'aria-label': t('Find a member'), value: query.get('q') ?? '' }));
  const ol = h('ol', { class: 'ws-rows' });
  const head = h('span');
  let items = [];
  let rows = [];

  const next = (h('button', { type: 'button', class: 'ws-more', hidden: true }, t('Show more')));
  
  const load = async (again = false) => {
    const page = await getJSON(`/api/workspace/members?${membersQuery({ ...asking(), offset: again ? items.length : 0 })}`);
    if (!again) {
      items = [];
      rows = [];
      ol.replaceChildren();
    }
    const from = items.length;
    items.push(...page.members);
    const added = page.members.map((m, n) => row(m, ago, () => open(from + n), more.order));
    rows.push(...added);
    ol.append(...added.map((b) => h('li', null, b)));
    if (!items.length) ol.replaceChildren(h('li', { class: 'ws-none' }, t('Nobody here.')));
    next.hidden = !page.more;
    const total = page.counts.reduce((a, c) => a + c.n, 0);
    head.textContent = page.listed === total ? t('{n} in all', { n: total }) : t('{n} of {total}', { n: num(page.listed), total: num(total) });
  };
  next.addEventListener('click', () => {
    next.disabled = true;
    load(true)
      .catch((err) => ol.append(h('li', { class: 'ws-none' }, err instanceof Error ? err.message : String(err))))
      .finally(() => (next.disabled = false));
  });
  // The list as filtered, for a spreadsheet.
  const csvOut = h('span', { class: 'ws-result', role: 'status' });
  const csv = (h('button', { type: 'button', class: 'ws-secondary' }, icon(ICONS.download, 15), t('Download as CSV')));
  csv.addEventListener('click', async () => {
    csv.disabled = true;
    csvOut.textContent = t('Preparing…');
    try {
      const p = membersQuery(asking());
      p.set('format', 'csv');
      const res = await request(`/api/workspace/members?${p}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? `Download failed with status ${res.status}`);
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'members.csv';
      const url = URL.createObjectURL(await res.blob());
      h('a', { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      csvOut.textContent = '';
    } catch (err) {
      csvOut.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      csv.disabled = false;
    }
  });

  
  const open = async (i) => {
    rows.forEach((r, n) => r.setAttribute('aria-current', String(n === i)));
    root.toggleAttribute('data-open', true);
    const { member } = await getJSON(`/api/workspace/members/${items[i].id}`);
    show(member, i);
  };

    const show = (m, i) => {
    const back = h('button', { type: 'button', class: 'ws-back', 'aria-label': t('Back to the list') }, icon(ICONS.back, 20));
    back.addEventListener('click', () => root.removeAttribute('data-open'));
    const e = m.edits;
    work.replaceChildren(
      h('header', { class: 'ws-crumbs' }, back, h('span', null, t('Members')), h('span', { 'aria-hidden': 'true' }, '›'), h('span', null, m.name)),
      h(
        'div',
        { class: 'ws-work ws-person' },
        h(
          'header',
          { class: 'ws-account-head' },
          m.avatar_url ? h('img', { src: m.avatar_url, alt: '', width: 56, height: 56, referrerpolicy: 'no-referrer' }) : h('span', { class: 'ws-avatar ws-face-big' }, m.name.slice(0, 1).toUpperCase()),
          h('div', null, h('h1', null, m.name, m.self ? h('span', { class: 'ws-you' }, t('you')) : ''), h('p', { class: 'ws-quiet' }, m.email ?? t('No email'))),
        ),
        h(
          'dl',
          { class: 'ws-facts' },
          h('dt', null, t('Level')),
          h('dd', null, t(ROLE_NAME[m.role]), m.status === 'suspended' ? h('span', { class: 'ws-flag ws-suspended' }, ` · ${t('suspended')}`) : ''),
          h('dt', null, t('Signs in with')),
          h('dd', null, m.providers.map((p) => PROVIDER_NAMES[p] ?? p).join(', ') || '—'),
          h('dt', null, t('Joined')),
          h('dd', null, ago(m.created_at)),
          h('dt', null, t('Last seen')),
          h('dd', null, m.seen_at ? ago(m.seen_at) : '—'),
          h('dt', null, t('Signed in on')),
          h('dd', null, t('{n} devices', { n: m.sessions })),
        ),
        h(
          'div',
          { class: 'ws-tiles' },
          tile(t('Suggestions'), Object.values(e).reduce((a, b) => a + b, 0)),
          tile(t('Waiting'), e.pending ?? 0),
          tile(t('Approved'), (e.approved ?? 0) + (e.exported ?? 0)),
          tile(t('Likes and answers'), m.ratings),
        ),
      ),
    );

    const out = h('p', { class: 'ws-result', role: 'status' });
    const apply = async (change) => {
      out.textContent = t('Saving…');
      try {
        const { member } = await postJSON(`/api/workspace/members/${m.id}`, change);
        items[i] = member;
        rows[i].replaceWith((rows[i] = row(member, ago, () => open(i), more.order)));
        rows[i].setAttribute('aria-current', 'true');
        show(member, i);
      } catch (err) {
        out.textContent = err instanceof Error ? err.message : String(err);
      }
    };
    const levels = ((['owner', 'admin', 'editor', 'member'])).map((r) => {
      const allowed = m.may.roles.includes(r);
      const b = (
        h('button', { type: 'button', class: 'ws-level', 'aria-pressed': String(m.role === r), disabled: !allowed && m.role !== r }, h('strong', null, t(ROLE_NAME[r])), h('span', null, t(ROLE_ABOUT[r])))
      );
      if (allowed && m.role !== r) b.addEventListener('click', () => apply({ role: r }));
      return b;
    });
    /** Shown the site's statistics: a member only; editors and above see them anyway. */
    const statistics = (who) => {
      const box = (h('input', { type: 'checkbox', checked: who.insights ? true : null }));
      box.addEventListener('change', () => apply({ insights: box.checked }));
      return h(
        'section',
        { class: 'ws-box' },
        h('h2', null, t('Statistics')),
        h('label', { class: 'ws-choice' }, box, t('Can see the site’s statistics')),
        h('p', { class: 'ws-quiet' }, t('The Overview’s figures of use and members, read only. Nothing else changes.')),
      );
    };
    const suspended = m.status === 'suspended';
    const toggle = (h('button', { type: 'button', class: suspended ? 'ws-secondary' : 'ws-danger', hidden: !m.may.suspend }, suspended ? t('Restore the account') : t('Suspend the account')));
    let sure = false;
    toggle.addEventListener('click', () => {
      if (!suspended && !sure) {
        sure = true;
        toggle.textContent = t('Choose again to suspend');
        setTimeout(() => {
          sure = false;
          if (toggle.isConnected) toggle.textContent = t('Suspend the account');
        }, 4000);
        return;
      }
      apply({ status: suspended ? 'active' : 'suspended' });
    });
    inspector.replaceChildren(
      h(
        'section',
        { class: 'ws-box' },
        h('h2', null, t('Level')),
        h('div', { class: 'ws-levels', role: 'group', 'aria-label': t('Level') }, levels),
        m.may.roles.length ? '' : h('p', { class: 'ws-quiet' }, m.self ? t('Your own level is changed by an owner.') : t('Only an owner changes this member’s level.')),
        out,
      ),
      m.may.suspend && m.role === 'member' ? statistics(m) : '',
      m.may.suspend ? h('section', { class: 'ws-box' }, h('h2', null, t('Account')), h('p', { class: 'ws-quiet' }, suspended ? t('Suspended: cannot sign in.') : t('Suspending signs them out everywhere; reading stays open to them.')), toggle) : '',
      h(
        'section',
        { class: 'ws-box' },
        h('h2', null, t('History of the level')),
        m.history.length
          ? h('ul', { class: 'ws-history' }, m.history.map((x) => h('li', null, h('strong', null, t(ROLE_NAME[(x.role)] ?? x.role)), ' ', h('span', null, x.by ? t('by {who}, {when}', { who: x.by, when: ago(x.at) }) : t('from the command line, {when}', { when: ago(x.at) })))))
          : h('p', { class: 'ws-quiet' }, t('Member since joining.')),
      ),
    );
  };

  let timer = 0;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => load().catch((err) => ol.replaceChildren(h('li', { class: 'ws-none' }, err instanceof Error ? err.message : String(err)))), 250);
  });
  listPane.append(
    ...listBar({
      title: t('Members'),
      count: head,
      // Most important first: the ones that do not fit the column go under ⋯.
      groups: [
        { title: t('Show'), current: filter, fallback: '', href: (v) => memberHref({ show: v }), choices: FILTERS.map(([f, label]) => ({ value: f, label: t(label) })) },
        ...(([
          [mark('Sort'), 'order', ORDERS],
          [mark('Last seen'), 'seen', SEEN],
          [mark('Joined'), 'joined', JOINED],
          [mark('Contributions'), 'gave', GAVE],
          [mark('Sign-in'), 'provider', PROVIDERS],
          [mark('Statistics'), 'insights', YES],
        ])).map(([title, name, options]) => ({ title: t(title), current: more[name], fallback: '', href: (v) => memberHref({ [name]: v }), choices: options.map(([v, label]) => ({ value: v, label: t(label) })) })),
      ],
      search,
      reset: memberHref({ show: '', provider: '', joined: '', seen: '', gave: '', insights: '', order: '' }),
    }),
    ol,
    next,
    h('div', { class: 'ws-list-foot' }, csv, csvOut),
  );
  await load();
  if (items.length && matchMedia('(min-width: 761px)').matches) await open(0);
  listResizer(root, listPane);
  return [listPane, work, inspector];
}

function row(m, ago, onOpen, order = '') {
  const state =
    m.status === 'suspended'
      ? t('suspended')
      : order === 'gave'
        ? (m.gave === 1 ? t('1 suggestion') : t('{n} suggestions', { n: m.gave }))
        : order === 'devices'
          ? (m.devices === 1 ? t('signed in on 1 device') : t('signed in on {n} devices', { n: m.devices }))
          : order === 'seen'
            ? m.seen_at ? t('seen {when}', { when: ago(m.seen_at) }) : t('never seen')
            : t('joined {when}', { when: ago(m.created_at) });
  const b = (
    h(
      'button',
      { type: 'button', class: `ws-row${m.status === 'suspended' ? ' ws-row-off' : ''}`, 'aria-current': 'false' },
      h('span', { class: 'ws-row-top' }, h('span', { class: 'ws-row-word' }, m.name), h('span', { class: `ws-role ws-role-${m.role}` }, t(ROLE_NAME[m.role]))),
      h('span', { class: 'ws-row-sub' }, m.email ?? '—'),
      h('span', { class: 'ws-row-state' }, state),
    )
  );
  b.addEventListener('click', onOpen);
  return b;
}


function tile(label, value) {
  return h('div', { class: 'ws-tile' }, h('span', { class: 'ws-tile-label' }, label), h('strong', { class: 'ws-tile-value' }, num(value)), h('span', { class: 'ws-tile-sub' }, ''));
}

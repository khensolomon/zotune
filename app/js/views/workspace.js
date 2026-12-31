// /workspace: where members, editors and admins work, as MyOrdbok's.
//
//   ?s=overview        everyone: the home board, with the site's use for
//                      those who see the statistics (workspace/overview.js)
//   ?s=contributions   everyone: suggestions; editors review them
//   ?s=ratings         everyone: likes and answers; editors the site's
//   ?s=inbox           everyone: messages to the team and the answers;
//                      admins what readers sent
//   ?s=offline         everyone: the dictionary on this device
//   ?s=searches        editors: what readers look up
//   ?s=comments        editors: comments to hide or show
//   ?s=members         admins and owners
//   ?s=notices         admins and owners
//   ?s=settings        admins and owners
//   ?s=tools           admins and owners
//
// Signed out, the page is the sign-in. A section the member's level does not
// have falls back to the Overview; the Worker checks the level again on
// every request, so the page only decides what to show.

import { h, icon, mount } from '../dom.js';
import * as account from '../account.js';
import { accountCard } from '../components/account-card.js';
import { overviewPane } from '../workspace/overview.js';
import { membersPane } from '../workspace/members.js';
import { settingsPane } from '../workspace/settings.js';
import { contributionsPane } from '../workspace/contributions.js';
import { ratingsPane } from '../workspace/ratings.js';
import { searchesPane } from '../workspace/searches.js';
import { commentsPane } from '../workspace/comments.js';
import { inboxPane } from '../workspace/inbox.js';
import { noticesPane } from '../workspace/notices.js';
import { toolsPane } from '../workspace/tools.js';
import { offlinePane } from '../workspace/offline.js';
import { get } from '../api.js';
import { SECTIONS, sectionFor, sectionsFor } from '../workspace/sections.js';

export { SECTIONS, sectionFor, sectionsFor };

const GLYPHS = {
  overview: ['M4.5 4.5h6v8h-6z', 'M13.5 4.5h6v4h-6z', 'M13.5 11.5h6v8h-6z', 'M4.5 15.5h6v4h-6z'],
  members: ['M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M3.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5', 'M16 6.5a2.5 2.5 0 1 1 0 5', 'M17 14.8c1.8.5 3 1.9 3.5 4.2'],
  settings: ['M5 7h9', 'M18 7h1', 'M5 12h2', 'M11 12h8', 'M5 17h9', 'M18 17h1', 'M16 5v4', 'M9 10v4', 'M16 15v4'],
  contributions: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  ratings: ['M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z'],
  inbox: ['M4 6.5h16v11H4z', 'M4 7l8 6 8-6'],
  offline: ['M12 4v10', 'M8 10.5l4 4 4-4', 'M5 19h14'],
  searches: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-3.5-3.5'],
  comments: ['M5 5.5h14v10H10l-4 3.5v-3.5H5z'],
  notices: ['M5 14V10l11-4.5v13z', 'M5 10H4v4h1', 'M8 14.5V18h2.5v-2.6'],
  tools: ['M14.5 6a3.5 3.5 0 0 0-4.4 4.4L4.5 16l3.5 3.5 5.6-5.6A3.5 3.5 0 0 0 18 9.5l-2.5 2-2-2z']
};

function rail(me, section) {
  const sections = sectionsFor(me.role);
  const face = me.avatar_url ? h('img', { src: me.avatar_url, alt: '', referrerpolicy: 'no-referrer' }) : h('span', null, me.name.slice(0, 1).toUpperCase());
  return h(
    'nav',
    { class: 'ws-rail', 'aria-label': 'Workspace' },
    h('p', { class: 'ws-rail-brand' }, 'Workspace'),
    sections.map((s, i) =>
      h(
        'a',
        { href: `/workspace?s=${s.id}`, class: i > 0 && sections[i - 1].group !== s.group ? 'ws-rail-item ws-rail-group' : 'ws-rail-item', 'aria-current': section === s.id ? 'page' : null },
        icon(GLYPHS[s.id]),
        h('span', null, s.label),
        s.badge ? h('small', { class: 'ws-badge', hidden: true, dataset: { badge: s.badge } }) : null
      )
    ),
    h('span', { class: 'ws-rail-gap' }),
    h('a', { href: '/settings#account', class: 'ws-rail-me', title: `${me.name} · ${account.roleName(me.role)}` }, h('span', { class: 'ws-rail-face' }, face), h('span', { class: 'ws-rail-who' }, h('b', null, me.name), h('small', null, account.roleName(me.role))))
  );
}

function signedOut(error) {
  return h(
    'div',
    { class: 'page' },
    h('div', { class: 'ws-signin' }, h('h1', null, 'Workspace'), h('p', null, 'For members of zotune: sign in to open it.'), accountCard({ back: '/workspace', error }))
  );
}

export default {
  nav: null,
  layout: 'page',
  title: 'Workspace',
  async render(root, _params, ctx) {
    const query = new URLSearchParams(location.search);
    const error = account.signInError(query.get('error'), query.get('missing'));
    if (!account.available()) {
      mount(root, h('div', { class: 'page' }, h('div', { class: 'notice' }, h('h1', null, 'Workspace'), h('p', null, 'The workspace opens on the website for now: zotune.com/workspace.'))));
      return;
    }
    const me = await account.member({ fresh: true });
    if (!me) {
      mount(root, signedOut(error));
      return;
    }
    const section = sectionFor(query.get('s'), me.role);
    const label = SECTIONS.find((s) => s.id === section).label;
    ctx.setTitle(section === 'overview' ? 'Workspace' : `${label} · Workspace`);
    const main = h('main', { class: 'ws-main', 'aria-label': label }, h('p', { class: 'loading-note' }, 'Loading…'));
    mount(root, h('div', { class: 'ws', dataset: { section } }, rail(me, section), main));
    // The rail's badges: suggestions waiting, and unread mail (answers to the member, and for admins what readers sent).
    get('/api/workspace/summary').then(
      (sum) => {
        const counts = { waiting: sum.waiting, mail: sum.answers + sum.unread };
        for (const el of root.querySelectorAll('[data-badge]')) {
          const n = counts[el.dataset.badge] ?? 0;
          el.hidden = n === 0;
          el.textContent = n > 99 ? '99+' : String(n);
        }
      },
      (err) => console.warn('zotune: the workspace summary was not read:', err.message)
    );
    const panes = {
      overview: () => overviewPane(me),
      contributions: () => contributionsPane(me),
      ratings: () => ratingsPane(me, me.role),
      inbox: () => inboxPane(me, me.role),
      offline: () => offlinePane(),
      searches: () => searchesPane(),
      comments: () => commentsPane(),
      members: () => membersPane(me, query),
      notices: () => noticesPane(),
      settings: () => settingsPane(),
      tools: () => toolsPane()
    };
    const pane = (async () => panes[section]())();
    try {
      main.replaceChildren(await pane);
    } catch (err) {
      main.replaceChildren(h('p', { class: 'loading-note is-error', role: 'alert' }, err instanceof Error ? err.message : String(err)));
    }
  }
};

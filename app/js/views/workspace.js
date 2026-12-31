// /workspace: where members, editors and admins work, as MyOrdbok's.
//
//   ?s=overview   everyone: the home board (workspace/overview.js)
//   ?s=members    admins and owners (workspace/members.js)
//   ?s=settings   admins and owners (workspace/settings.js)
//
// Signed out, the page is the sign-in. A section the member's level does not
// have falls back to the Overview; the Worker checks the level again on
// every request, so the page only decides what to show.
//
// More sections arrive with what they show: contributions, ratings,
// searches, comments, the inbox, notices and tools.

import { h, icon, mount } from '../dom.js';
import * as account from '../account.js';
import { accountCard } from '../components/account-card.js';
import { overviewPane } from '../workspace/overview.js';
import { membersPane } from '../workspace/members.js';
import { settingsPane } from '../workspace/settings.js';

const GLYPHS = {
  overview: ['M4.5 4.5h6v8h-6z', 'M13.5 4.5h6v4h-6z', 'M13.5 11.5h6v8h-6z', 'M4.5 15.5h6v4h-6z'],
  members: ['M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M3.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5', 'M16 6.5a2.5 2.5 0 1 1 0 5', 'M17 14.8c1.8.5 3 1.9 3.5 4.2'],
  settings: ['M5 7h9', 'M18 7h1', 'M5 12h2', 'M11 12h8', 'M5 17h9', 'M18 17h1', 'M16 5v4', 'M9 10v4', 'M16 15v4']
};

/** Sections in rail order, and the least level that has each. */
export const SECTIONS = Object.freeze([
  { id: 'overview', label: 'Overview', least: 'member', group: 'home' },
  { id: 'members', label: 'Members', least: 'admin', group: 'site' },
  { id: 'settings', label: 'Settings', least: 'admin', group: 'site' }
]);

const LEVELS = ['member', 'editor', 'admin', 'owner'];
const atLeast = (role, least) => LEVELS.indexOf(role) >= LEVELS.indexOf(least);

/** The sections a member of `role` has. */
export function sectionsFor(role) {
  return SECTIONS.filter((s) => atLeast(role, s.least));
}

/** The section to show for `?s=asked`: the one asked for if the level has it, otherwise the Overview. */
export function sectionFor(asked, role) {
  return sectionsFor(role).find((s) => s.id === asked)?.id ?? 'overview';
}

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
        h('span', null, s.label)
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
    const pane = section === 'members' ? membersPane(me, query) : section === 'settings' ? settingsPane() : overviewPane(me);
    try {
      main.replaceChildren(await pane);
    } catch (err) {
      main.replaceChildren(h('p', { class: 'loading-note is-error', role: 'alert' }, err instanceof Error ? err.message : String(err)));
    }
  }
};

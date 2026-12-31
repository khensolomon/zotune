// The workspace's home (?s=overview), different by level:
//
//   everyone   their own account: the level, since when, sign-ins open
//   editors    (and members shown the statistics) members by level, who
//              joined and who came this week
//   admins     the site as deployed: version, sign-ins open, suspended
//              members, settings changed from their defaults
//
// Figures come from GET /api/workspace/overview; those who see the
// statistics get the site's own counting above them (usage.js).

import { h } from '../dom.js';
import { get } from '../api.js';
import { roleName } from '../account.js';
import { day, num } from './format.js';
import { usageBoard } from './usage.js';

const block = (title, ...body) => h('section', { class: 'ws-block' }, h('h2', { class: 'ws-block-title' }, title), ...body);
const tile = (value, label, href = null) => h(href ? 'a' : 'div', { class: 'ws-tile', href }, h('b', null, value), h('span', null, label));

const ROLE_PLURAL = { owner: 'Owners', admin: 'Administrators', editor: 'Editors', member: 'Members' };

function yours(me, data) {
  return block(
    'You',
    h('div', { class: 'ws-tiles' }, tile(roleName(data.role), 'Your level'), tile(day(data.own.joined), 'Member since'), tile(num(data.own.sessions), data.own.sessions === 1 ? 'Device signed in' : 'Devices signed in')),
    h('p', { class: 'ws-quiet' }, 'Your account, signing out and deleting it are under ', h('a', { href: '/settings#account' }, 'Settings'), '.')
  );
}

function members(data, admin) {
  const roles = data.members.roles;
  const total = Object.values(roles).reduce((a, b) => a + b, 0);
  const link = (role) => (admin ? `/workspace?s=members&role=${role}` : null);
  return block(
    'Members',
    h(
      'div',
      { class: 'ws-tiles' },
      tile(num(total), 'Active members', admin ? '/workspace?s=members' : null),
      tile(num(data.members.joinedWeek), 'Joined this week', admin ? '/workspace?s=members&joined=7' : null),
      tile(num(data.members.seenWeek), 'Signed in this week', admin ? '/workspace?s=members&seen=7' : null)
    ),
    h('div', { class: 'ws-tiles' }, ['owner', 'admin', 'editor', 'member'].map((r) => tile(num(roles[r] ?? 0), ROLE_PLURAL[r], link(r))))
  );
}

function site(data) {
  const s = data.site;
  return block(
    'This site',
    h('div', { class: 'ws-tiles' }, tile(s.version.replace('+', '.'), s.env ? `Version on ${s.env}` : 'Version'), tile(num(s.sessions), 'Sign-ins open now'), tile(num(s.suspended), 'Suspended members', '/workspace?s=members&status=suspended')),
    s.changed.length
      ? h('p', { class: 'ws-quiet' }, 'Settings changed from their defaults: ', s.changed.map((c) => `${c.key} = ${JSON.stringify(c.value)}`).join(', '), '. ', h('a', { href: '/workspace?s=settings' }, 'Settings'))
      : h('p', { class: 'ws-quiet' }, 'Every setting is at its default. ', h('a', { href: '/workspace?s=settings' }, 'Settings'))
  );
}

export async function overviewPane(me) {
  const data = await get('/api/workspace/overview');
  const admin = Boolean(data.site);
  return h(
    'div',
    { class: 'ws-work' },
    h(
      'header',
      { class: 'ws-hero' },
      h('div', null, h('p', { class: 'ws-hero-kicker' }, 'Overview'), h('h1', { class: 'ws-hero-title' }, `Hello, ${me.name}`), h('p', { class: 'ws-hero-sub' }, roleName(data.role))),
      h('p', { class: 'ws-hero-date' }, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
    ),
    ...(data.insights ? usageBoard(admin) : []),
    yours(me, data),
    data.members ? members(data, admin) : null,
    admin ? site(data) : null
  );
}

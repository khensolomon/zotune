// Overview: the workspace's home board, as MyOrdbok's: a greeting, then
// blocks of tiles and cards.
//
//   Reading now, Use   the site's own counting (usage.js), for those who
//                      see the statistics
//   You                the member's own account: level, since when, devices
//   Members            by level, joined and seen this week; for those who
//                      see the statistics. Each tile opens Members, for admins
//   This site          what is deployed, and what admins have changed
//
// Figures come from GET /api/workspace/overview.

import { h } from '../dom.js';
import { get } from '../api.js';
import { roleName } from '../account.js';
import { day, num } from './format.js';
import { pane } from './frame.js';
import { block, hero, tile } from './ui.js';
import { usageBoard } from './usage.js';

const ROLE_PLURAL = { owner: 'Owners', admin: 'Administrators', editor: 'Editors', member: 'Members' };

function yours(data) {
  return block(
    'You',
    h('div', { class: 'ws-tiles' }, tile('Your level', roleName(data.role)), tile('Member since', day(data.own.joined)), tile(data.own.sessions === 1 ? 'Device signed in' : 'Devices signed in', num(data.own.sessions), 'Account and signing out: Settings', '/settings#account'))
  );
}

function members(data, admin) {
  const roles = data.members.roles;
  const total = Object.values(roles).reduce((a, b) => a + b, 0);
  const to = (query) => (admin ? `/workspace?s=members${query}` : null);
  return block(
    'Members',
    h('div', { class: 'ws-tiles' }, tile('Active members', num(total), null, to('')), tile('Joined this week', num(data.members.joinedWeek), null, to('&joined=7')), tile('Signed in this week', num(data.members.seenWeek), null, to('&seen=7'))),
    h('div', { class: 'ws-tiles' }, ['owner', 'admin', 'editor', 'member'].map((r) => tile(ROLE_PLURAL[r], num(roles[r] ?? 0), null, to(`&role=${r}`))))
  );
}

function site(data) {
  const s = data.site;
  return block(
    'This site',
    h('div', { class: 'ws-tiles' }, tile(s.env ? `Version on ${s.env}` : 'Version', s.version.replace('+', '.')), tile('Sign-ins open now', num(s.sessions)), tile('Suspended members', num(s.suspended), null, '/workspace?s=members&status=suspended')),
    s.changed.length
      ? h('p', { class: 'ws-quiet' }, 'Settings changed from their defaults: ', s.changed.map((c) => `${c.key} = ${JSON.stringify(c.value)}`).join(', '), '. ', h('a', { href: '/workspace?s=settings' }, 'Settings'))
      : h('p', { class: 'ws-quiet' }, 'Every setting is at its default. ', h('a', { href: '/workspace?s=settings' }, 'Settings'))
  );
}

export async function overviewPane(me) {
  const data = await get('/api/workspace/overview');
  const admin = Boolean(data.site);
  return pane('ws-overview', [
    hero('Overview', `Hello, ${me.name}`, roleName(data.role), new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })),
    ...(data.insights ? usageBoard(admin) : []),
    yours(data),
    data.members ? members(data, admin) : null,
    admin ? site(data) : null
  ]);
}

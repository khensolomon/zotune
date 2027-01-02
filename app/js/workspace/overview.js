// The workspace's home (?s=overview), as MyOrdbok's, different by level:
//
//   everyone   their own suggestions and ratings; searches of the last days;
//              the dictionary as search engines read it; the community's
//              totals. A member's view of the project.
//   editors    the review queue, members by level, meanings said not to be
//              correct most
//   admins     unread messages; what is deployed and changed; and, with
//              those who see the statistics, the site's use (usage.js)
//
// Figures come from GET /api/workspace/overview.

import { ICONS, definitionHref, h, icon, num, shortDate, t } from './mo.js';
import { get } from '../api.js';
import { chart, everyDay, figure } from './charts.js';
import { usageBoard } from './usage.js';

const atLeast = (role, least) => ['member', 'editor', 'admin', 'owner'].indexOf(role) >= ['member', 'editor', 'admin', 'owner'].indexOf(least);
const roleName = (role) => (role === 'owner' ? t('Owner') : role === 'admin' ? t('Administrator') : role === 'editor' ? t('Editor') : t('Member'));
const block = (title, ...body) => h('section', { class: 'ws-block' }, h('h2', { class: 'ws-block-title' }, title), ...body);

/** A card's heading, with a link to the section holding the whole list when the level may open it. */
const cardHead = (title, more) => h('div', { class: 'ws-card-head' }, h('h2', null, title), more ? h('a', { class: 'ws-card-more', href: more }, t('See all'), h('span', { 'aria-hidden': 'true' }, ' →')) : '');

function tile(label, value, sub = '', href, glyph) {
  const body = [h('span', { class: 'ws-tile-label' }, glyph ? h('span', { class: 'ws-tile-icon', 'aria-hidden': 'true' }, icon(glyph, 15)) : '', label), h('strong', { class: 'ws-tile-value' }, typeof value === 'number' ? num(value) : value), h('span', { class: 'ws-tile-sub' }, sub)];
  return href ? h('a', { class: 'ws-tile', href }, body) : h('div', { class: 'ws-tile' }, body);
}

function pairs(title, more, rows) {
  return h('section', { class: 'ws-card' }, cardHead(title, more), h('dl', { class: 'ws-pairs' }, rows.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, num(v))])));
}

function words(title, list, empty, more) {
  return h('section', { class: 'ws-card' }, cardHead(title, more), list.length ? h('ol', { class: 'ws-words' }, list.map((w) => h('li', null, h('a', { href: definitionHref(w.term), lang: 'ctd' }, w.term), h('span', null, num(w.hits))))) : h('p', { class: 'ws-quiet' }, empty));
}

const percent = (part, whole) => `${num(Math.round((part / whole) * 100))}%`;

/** The last seven days against the seven before. */
function trend(now, before) {
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return t('as many as the week before');
  return h('span', { class: `ws-trend ${pct > 0 ? 'ws-trend-up' : 'ws-trend-down'}` }, h('span', { 'aria-hidden': 'true' }, pct > 0 ? '↑ ' : '↓ '), pct > 0 ? t('{pct} more than the week before', { pct: `${num(pct)}%` }) : t('{pct} fewer than the week before', { pct: `${num(-pct)}%` }));
}

/** The member's own figures, and for editors and admins what waits for them. */
function yours(data, editor) {
  const s = data.own.suggestions;
  const total = Object.values(s).reduce((a, b) => a + b, 0);
  return block(
    t('Yours'),
    h(
      'div',
      { class: 'ws-tiles' },
      editor ? tile(t('Waiting'), data.suggestions?.pending ?? 0, t('suggestions to review'), '/workspace?s=contributions', ICONS.document) : '',
      data.unread === undefined ? tile(t('Inbox'), data.answers, t('new answers'), '/workspace?s=inbox', ICONS.inbox) : tile(t('Inbox'), data.unread, t('new messages'), '/workspace?s=inbox', ICONS.inbox),
      tile(t('Suggestions'), total, (s.pending ?? 0) ? t('{n} waiting', { n: s.pending ?? 0 }) : t('sent'), '/workspace?s=contributions', ICONS.suggest),
      tile(t('Approved'), (s.approved ?? 0) + (s.exported ?? 0), (s.exported ?? 0) ? t('{n} in the dictionary’s data', { n: s.exported }) : t('so far'), undefined, ICONS.check),
      tile(t('Meanings answered'), data.own.rated.senses, data.own.rated.entries ? t('and {n} entries liked', { n: data.own.rated.entries }) : t('correct or helpful'), '/workspace?s=ratings', ICONS.thumbUp)
    ),
    total || data.own.rated.senses || data.own.rated.entries ? '' : h('p', { class: 'ws-quiet ws-ov-tip' }, t('On any entry, “Improve this entry” suggests a correction, and each meaning asks whether it is correct and helpful. Everything you send shows up here and under Contributions.'))
  );
}

/** Searches of the last days: the figures over the daily chart, beside it the words searched most and those the dictionary did not have. */
function searches(data, editor) {
  const s = data.searches;
  const days = data.days ?? 30;
  const all = everyDay(s.daily, days);
  const missed = all.reduce((a, d) => a + d.missed, 0);
  const sum = (list) => list.reduce((a, d) => a + d.hits, 0);
  const last = sum(all.slice(-7));
  const before = sum(all.slice(-14, -7));
  return block(
    t('Searches'),
    h(
      'div',
      { class: 'ws-grid' },
      h('section', { class: 'ws-card ws-wide-col ws-chart-card' }, h('div', { class: 'ws-figures' }, figure(t('Today'), s.today), figure(t('Last {n} days', { n: 7 }), s.week, before ? trend(last, before) : ''), figure(t('Last {n} days', { n: days }), s.month, s.month ? t('{pct} not found', { pct: percent(missed, s.month) }) : '')), chart(all)),
      h('div', { class: 'ws-side-col' }, words(t('Searched most'), s.top, t('Nothing searched yet.'), editor ? '/workspace?s=searches&show=found' : null), words(t('Searched, not found'), s.wanted, t('Every search found something.'), editor ? '/workspace?s=searches&show=missed' : null))
    ),
    h('p', { class: 'ws-quiet ws-foot' }, t('Search counts keep the word, the day and whether it was found; nothing about who searched.'))
  );
}

/** The dictionary as search engines and link previews read it (docs/search-engines.md). */
function dictionary(data, admin) {
  const d = data.dictionary;
  if (!d) return block(t('Dictionary'), h('p', { class: 'ws-quiet' }, t('The headwords are not loaded yet.'), ' ', admin ? h('a', { href: '/workspace?s=tools' }, t('Tools: database headwords')) : ''));
  return block(
    t('Dictionary'),
    h('div', { class: 'ws-tiles ws-tiles-big' }, tile(t('Headwords'), d.words, t('each with a page of its own')), tile(t('Data release'), d.ref.slice(0, 12), t('loaded {when}', { when: shortDate(new Date(d.loaded_at * 1000), { year: true }) })))
  );
}

/** The community's totals. */
function community(data) {
  const c = data.community;
  return block(
    t('Community'),
    h('div', { class: 'ws-tiles' }, tile(t('Members'), c.members, data.members?.joinedWeek ? t('{n} joined this week', { n: data.members.joinedWeek }) : '', atLeast(data.role, 'admin') ? '/workspace?s=members' : undefined), tile(t('Suggestions accepted'), c.accepted), tile(t('Likes and answers'), c.ratings, t('of entries and meanings'), data.insights ? '/workspace?s=ratings' : undefined))
  );
}

/** The review queue and the members, for editors and admins. */
function review(data) {
  const sug = data.suggestions ?? {};
  const roles = data.members?.roles ?? {};
  const down = data.disliked ?? [];
  return block(
    t('For editors'),
    h(
      'div',
      { class: 'ws-grid ws-grid-thirds' },
      pairs(t('Suggestions'), '/workspace?s=contributions', [
        [t('Waiting'), sug.pending ?? 0],
        [t('Approved, not yet exported'), sug.approved ?? 0],
        [t('Exported'), sug.exported ?? 0],
        [t('Declined'), sug.rejected ?? 0],
        [t('Withdrawn'), sug.withdrawn ?? 0]
      ]),
      pairs(t('Members'), atLeast(data.role, 'admin') ? '/workspace?s=members' : null, [
        [t('Owners'), roles.owner ?? 0],
        [t('Administrators'), roles.admin ?? 0],
        [t('Editors'), roles.editor ?? 0],
        [t('Members'), roles.member ?? 0]
      ]),
      h(
        'section',
        { class: 'ws-card' },
        cardHead(t('Meanings said not to be correct'), '/workspace?s=ratings'),
        down.length ? h('ol', { class: 'ws-words ws-disliked' }, down.map((s) => h('li', null, h('span', null, h('a', { href: definitionHref(s.word), lang: 'ctd' }, s.word)), h('span', { title: t('{down} no, {up} yes', { down: s.down, up: s.up }) }, `${num(s.down)} ↓ ${num(s.up)} ↑`)))) : h('p', { class: 'ws-quiet' }, t('No meaning is said not to be correct.'))
      )
    )
  );
}

/** What is deployed, and what admins have changed. */
function site(data) {
  const s = data.site;
  return block(
    t('This site'),
    h('div', { class: 'ws-tiles' }, tile(s.env ? t('Version on {env}', { env: s.env }) : t('Version'), s.version.replace('+', '.')), tile(t('Sign-ins open now'), s.sessions), tile(t('Suspended members'), s.suspended, '', '/workspace?s=members&status=suspended'), tile(t('Settings changed'), s.changed.length, s.changed.length ? s.changed.map((c) => c.key).join(', ') : t('every one at its default'), '/workspace?s=settings', ICONS.settings))
  );
}

export async function overviewPane(me) {
  const main = h('main', { class: 'ws-main ws-overview', 'aria-label': t('Overview') });
  let data;
  try {
    data = await get('/api/workspace/overview');
  } catch (err) {
    main.append(h('div', { class: 'ws-work' }, h('p', { class: 'ws-result', role: 'alert' }, err instanceof Error ? err.message : String(err))));
    return [main];
  }
  const editor = atLeast(data.role, 'editor');
  const admin = atLeast(data.role, 'admin');
  const head = h(
    'header',
    { class: 'ws-hero' },
    h('div', null, h('p', { class: 'ws-hero-kicker' }, t('Overview')), h('h1', { class: 'ws-hero-title' }, t('Hello, {name}', { name: me.name })), h('p', { class: 'ws-hero-sub' }, roleName(data.role), data.dictionary ? ` · ${t('{n} headwords', { n: data.dictionary.words })}` : '')),
    h('p', { class: 'ws-hero-date' }, shortDate(new Date(), { year: true }))
  );
  main.append(h('div', { class: 'ws-work' }, head, h('div', { class: 'ws-ov' }, yours(data, editor), searches(data, editor), dictionary(data, admin), community(data), editor ? review(data) : '', admin ? site(data) : '', data.insights ? h('div', { class: 'ws-ov-use' }, usageBoard(admin)) : '')));
  return [main];
}

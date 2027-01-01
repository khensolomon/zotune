// How zotune is used, on the Overview: the site's own counting
// (worker/routes/counting.js, docs/usage.md). For those who see the
// statistics; admins can also work the totals out at once.
//
//   Now       the last 30 minutes, from the pulses; asked again every 30
//             seconds while the board is open
//   Period    today, 7, 30 or 365 days: totals with the period before, day
//             by day, and by platform, country, feature, version and page
//
// A failure is shown where the figures would be, with the server's words:
// the secrets for reading back may be missing while the counts are written.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago, num } from './format.js';
import { segments } from './frame.js';
import { block, tile } from './ui.js';

const PERIODS = [
  [1, 'Today'],
  [7, '7 days'],
  [30, '30 days'],
  [365, 'Year']
];
const LIVE_EVERY = 30000;
const FEATURE_NAMES = { look: 'Entries opened', miss: 'Words not found', like: 'Likes', bookmark: 'Bookmarks', vote: 'Votes', suggest: 'Suggestions', offline: 'Downloads for offline', comment: 'Comments' };
const PLATFORM_NAMES = { web: 'Web', android: 'Android', ios: 'iPhone and iPad', desktop: 'Desktop' };

/** A size in percent, set as a property: the page's policy takes no style attributes. */
const sized = (el, side, percent) => {
  el.style.setProperty(side, `${percent}%`);
  return el;
};

const message = (err) => (err instanceof Error ? err.message : String(err));

/** "+12%" against the period before; nothing where there was nothing to compare. */
export function change(now, was) {
  if (!was) return null;
  const pct = Math.round(((now - was) / was) * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

function counted(value, label, was = undefined) {
  const delta = was === undefined ? null : change(value, was);
  return tile(label, num(value), delta ? `${delta} on the period before` : null, null, delta ? (delta.startsWith('-') ? 'is-down' : 'is-up') : '');
}

/** A card of horizontal bars, the longest full width; `name` turns a key into words. */
function rank(title, rows, name = (k) => k) {
  if (!rows.length) return null;
  const most = Math.max(...rows.map((r) => r.n));
  return h(
    'div',
    { class: 'ws-card' },
    h('h2', null, title),
    h('ul', { class: 'ws-hbars' }, rows.map((r) => h('li', null, h('span', { class: 'ws-hbar-name' }, name(r.key) || '—'), h('span', { class: 'ws-hbar' }, sized(h('span'), 'width', Math.max(2, Math.round((r.n / most) * 100)))), h('span', { class: 'ws-hbar-n' }, num(r.n)))))
  );
}

/** A card of columns, one per value; the tallest is full height. */
function columns(values, labels, caption) {
  const most = Math.max(1, ...values);
  return h(
    'figure',
    { class: 'ws-card ws-cols' },
    h('div', { class: 'ws-cols-bars', role: 'img', 'aria-label': caption }, values.map((v, i) => sized(h('span', { title: `${labels[i]}: ${num(v)}` }), 'height', Math.round((v / most) * 100)))),
    h('figcaption', null, caption)
  );
}

function nowCard() {
  const box = h('div', { class: 'ws-cards' }, h('p', { class: 'ws-quiet' }, 'Asking…'));
  const draw = async () => {
    try {
      const live = await get('/api/counts/live');
      box.replaceChildren(
        h('div', { class: 'ws-tiles' }, counted(live.now, live.now === 1 ? 'Reader now' : 'Readers now'), counted(live.recent, 'In the last 30 minutes')),
        columns(live.minutes, live.minutes.map((_, i) => `${live.minutes.length - 1 - i} min ago`), 'Readers per minute, the last 30 minutes'),
        h('div', { class: 'ws-charts' }, ...[rank('Pages in front', live.views), rank('Countries', live.countries), rank('Platforms', live.platforms, (k) => PLATFORM_NAMES[k] ?? k)].filter(Boolean))
      );
    } catch (err) {
      box.replaceChildren(h('p', { class: 'ws-fault', role: 'alert' }, message(err)));
    }
  };
  draw();
  const timer = setInterval(() => {
    // The board left the page: stop asking.
    if (!box.isConnected) clearInterval(timer);
    else if (document.visibilityState === 'visible') draw();
  }, LIVE_EVERY);
  return box;
}

export function usageBoard(admin) {
  const body = h('div', { class: 'ws-cards' });
  let days = 7;
  const draw = async () => {
    body.replaceChildren(h('p', { class: 'ws-quiet' }, 'Asking…'));
    try {
      const c = await get('/api/counts', { days });
      const t = c.totals;
      const p = c.previous;
      const devices = c.daily.map((d) => Object.values(d.devices).reduce((a, n) => a + n, 0));
      const result = h('span', { class: 'ws-result', role: 'status' });
      const again = h('button', { type: 'button', class: 'ws-secondary' }, 'Work out totals now');
      again.addEventListener('click', async () => {
        again.disabled = true;
        result.textContent = 'Working…';
        try {
          const out = await post('/api/counts/rollup');
          result.textContent = `${out.written} totals written.`;
          draw();
        } catch (err) {
          result.textContent = message(err);
          again.disabled = false;
        }
      });
      const parts = [
        h('div', { class: 'ws-tiles' }, counted(t.devices, 'Devices, summed by day', p.devices), counted(t.newDevices, 'New devices', p.newDevices), counted(t.lookups, 'Entries opened', p.lookups), counted(t.minutes, 'Minutes in front', p.minutes), counted(t.sittings, 'Sittings'), counted(t.errors, 'Errors met')),
        days > 1 ? columns(devices, c.daily.map((d) => d.day), `Devices a day, ${c.from} to ${c.to}`) : columns(c.hours, c.hours.map((_, i) => `${String(i).padStart(2, '0')}:00 UTC`), 'Sittings by hour today (UTC)'),
        h(
          'div',
          { class: 'ws-charts' },
          ...[
            rank('Features', c.features, (k) => FEATURE_NAMES[k] ?? k),
            rank('Platforms', c.platforms, (k) => PLATFORM_NAMES[k] ?? k),
            rank('Countries', c.countries),
            rank('Cities', c.cities),
            rank('Pages', c.views),
            rank('Versions', c.versions),
            rank('Languages', c.languages),
            rank('Days used of the last seven', c.regular.filter((r) => r.n > 0))
          ].filter(Boolean)
        ),
        t.devices === 0 && t.sittings === 0 ? h('p', { class: 'ws-quiet' }, 'Nothing counted in this period yet. A device says what it did once a day; the totals are worked out every hour.') : null,
        h(
          'p',
          { class: 'ws-quiet ws-buttons' },
          c.rollup ? `Totals last worked out ${ago(Math.floor(Date.parse(c.rollup.at) / 1000))}${c.rollup.ok ? '' : `, and it failed: ${c.rollup.message}`}. ` : 'The totals have not been worked out yet. ',
          admin ? again : null,
          ' ',
          result
        )
      ];
      body.replaceChildren(...parts.filter(Boolean));
    } catch (err) {
      body.replaceChildren(h('p', { class: 'ws-fault', role: 'alert' }, message(err)));
    }
  };
  draw();
  const period = segments('Period', PERIODS, days, (n) => {
    days = n;
    draw();
  }, 'ws-segments is-inline');
  return [block('Reading now', nowCard()), block('Use', h('div', null, period), body)];
}

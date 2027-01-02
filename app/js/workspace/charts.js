// The search chart and its figures, as MyOrdbok's Overview draws them (its
// app/workspace/overview.js): used by the Overview and by one searched word.

import { h, num, shortDate, t } from './mo.js';

/** `daily` as one entry for each of the last `days` days, the days without a search at 0. */
export function everyDay(daily, days) {
  const byDay = new Map(daily.map((d) => [d.day, d]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.now() - (days - 1 - i) * 86400000).toISOString().slice(0, 10);
    return byDay.get(day) ?? { day, hits: 0, missed: 0 };
  });
}

/** One figure: its name, its value, a note under it. */
export function figure(label, value, note = '') {
  return h('div', { class: 'ws-figure' }, h('span', { class: 'ws-figure-label' }, label), h('strong', { class: 'ws-figure-value' }, num(value)), h('span', { class: 'ws-figure-note' }, note));
}

/** A round number at or above `n`, for the chart's top line. */
function niceMax(n) {
  if (n <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= n) return m * step;
  return 10 * step;
}

/** Searches a day as bars, found under not found, with its table. */
export function chart(all) {
  const max = Math.max(1, ...all.map((d) => d.hits));
  const top = niceMax(max);
  const label = (day) => shortDate(new Date(`${day}T00:00:00Z`), { utc: true });
  const bars = all.map((d) => {
    const found = d.hits - d.missed;
    const text = t('{day}: {hits} searches, {missed} not found', { day: label(d.day), hits: d.hits, missed: d.missed });
    return h(
      'div',
      { class: 'ws-bar', role: 'img', 'aria-label': text, title: text, tabindex: 0 },
      h('span', { class: 'ws-bar-miss', style: `height:${(d.missed / top) * 100}%` }),
      h('span', { class: 'ws-bar-found', style: `height:${(found / top) * 100}%` }),
    );
  });
  return h(
    'div',
    { class: 'ws-chart' },
    h('div', { class: 'ws-legend' }, h('span', { class: 'ws-key ws-key-found' }, t('Found')), h('span', { class: 'ws-key ws-key-miss' }, t('Not found'))),
    h(
      'div',
      { class: 'ws-plot' },
      h('div', { class: 'ws-axis', 'aria-hidden': 'true' }, h('span', null, num(top)), h('span', null, num(top / 2)), h('span', null, num(0))),
      h('div', { class: 'ws-bars' }, bars),
    ),
    h('div', { class: 'ws-dates', 'aria-hidden': 'true' }, h('span', null, label(all[0].day)), h('span', null, t('today'))),
    h(
      'details',
      { class: 'ws-table' },
      h('summary', null, t('Show as a table')),
      h(
        'table',
        null,
        h('thead', null, h('tr', null, h('th', null, t('Day')), h('th', null, t('Searches')), h('th', null, t('Not found')))),
        h(
          'tbody',
          null,
          all
            .filter((d) => d.hits)
            .reverse()
            .map((d) => h('tr', null, h('td', null, label(d.day)), h('td', null, num(d.hits)), h('td', null, num(d.missed)))),
        ),
      ),
    ),
  );
}

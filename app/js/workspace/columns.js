// The three columns of a list section (Ratings), as MyOrdbok's columns.js:
// the list on the left (list-bar.js head, rows, Show more), the chosen row in
// the middle, its facts and actions on the right. On a phone the list comes
// first and a row opens over it, with a way back. The section says what a
// page of the list is, how a row reads and what an item shows; this module
// does the rest.
//
//   root     the workspace grid: data-open marks a row open (phones)
//   title    the list's heading;  choose: the middle column with nothing chosen
//   nothing  (filtered) → the list with no rows
//   fetch    (offset) → { items, more }: a page of the list, as filtered
//   bar      (page) → the filters (list-bar.js), made once from the first page
//   count    (page) → the head's count
//   search   the search field
//   row      (item) → { word, lang?, tag?, aside?, sub?, subLang?, state?, off? }
//   show     (item, { update, reload }) → { name, lang?, main: nodes, side: nodes }
//   above, foot, ready   nodes over and under the rows; ready({ reload })

import { ICONS, h, icon, num, t } from './mo.js';
import { listBar, listResizer } from './list-bar.js';

export async function listColumns(o) {
  const listPane = h('section', { class: 'ws-list', 'aria-label': o.title });
  const work = h('main', { class: 'ws-main', 'aria-label': t('Work area') }, h('p', { class: 'ws-empty' }, o.choose));
  const inspector = h('aside', { class: 'ws-inspector', 'aria-label': t('Details') });
  const ol = h('ol', { class: 'ws-rows' });
  const head = h('span');
  const next = (h('button', { type: 'button', class: 'ws-more', hidden: true }, t('Show more')));
  let items = [];
  let rows = [];
  let current = -1;
  let asked = 0; // a later load wins over an earlier one still on its way

  const say = (err) => h('li', { class: 'ws-none' }, err instanceof Error ? err.message : String(err));

  
  const button = (item, i) => {
    const r = o.row(item);
    const b = (
      h(
        'button',
        { type: 'button', class: `ws-row${r.off ? ' ws-row-done' : ''}`, 'aria-current': String(i === current) },
        h(
          'span',
          { class: 'ws-row-top' },
          h('span', { class: 'ws-row-word', lang: r.lang ?? null }, r.word),
          r.aside ? h('span', { class: 'ws-row-count' }, r.aside) : r.tag ? h('span', { class: 'ws-role' }, r.tag) : null,
        ),
        r.sub ? h('span', { class: 'ws-row-sub ws-row-line', lang: r.subLang ?? null }, r.sub) : null,
        r.state ? h('span', { class: 'ws-row-state' }, r.state) : null,
      )
    );
    b.addEventListener('click', () => open(i));
    return b;
  };

  
  const fill = (page, again) => {
    if (!again) {
      items = [];
      rows = [];
      current = -1;
      ol.replaceChildren();
      head.textContent = o.count(page);
    }
    const from = items.length;
    items.push(...page.items);
    const added = page.items.map((item, n) => button(item, from + n));
    rows.push(...added);
    ol.append(...added.map((b) => h('li', null, b)));
    if (!items.length) ol.replaceChildren(h('li', { class: 'ws-none' }, o.nothing(o.search.value.trim() !== '')));
    next.hidden = !page.more;
  };

  
  const load = async (again = false) => {
    const mine = ++asked;
    const page = await o.fetch(again ? items.length : 0);
    if (mine === asked) fill(page, again);
  };

  
  const open = async (i) => {
    if (i < 0 || i >= items.length) return;
    current = i;
    rows.forEach((r, n) => r.setAttribute('aria-current', String(n === i)));
    root().toggleAttribute('data-open', true);
    const then = {
      update: (item) => {
        items[i] = item;
        const b = button(item, i);
        rows[i].replaceWith(b);
        rows[i] = b;
        if (current === i) open(i);
      },
      reload: () => reload(i),
    };
    try {
      const view = await o.show(items[i], then);
      if (current !== i) return;
      const back = h('button', { type: 'button', class: 'ws-back', 'aria-label': t('Back to the list') }, icon(ICONS.back, 20));
      back.addEventListener('click', () => root().removeAttribute('data-open'));
      work.replaceChildren(
        h('header', { class: 'ws-crumbs' }, back, h('span', null, o.title), h('span', { 'aria-hidden': 'true' }, '›'), h('span', { class: 'ws-crumb-word', lang: view.lang ?? null }, view.name)),
        h('div', { class: 'ws-work ws-item' }, ...view.main),
      );
      inspector.replaceChildren(...view.side.filter((n) => n !== null));
    } catch (err) {
      work.replaceChildren(h('p', { class: 'ws-empty' }, err instanceof Error ? err.message : String(err)));
      inspector.replaceChildren();
    }
  };
  const clear = () => {
    work.replaceChildren(h('p', { class: 'ws-empty' }, o.choose));
    inspector.replaceChildren();
  };
  const root = () => o.root;
  /**
   * The list again from its start, after a change that moves rows (a
   * decision); the row at `at`, or the one now in its place, opens.
   */
  const reload = (at = 0) => {
    load()
      .then(() => (matchMedia('(min-width: 761px)').matches && items.length ? open(Math.min(at, items.length - 1)) : clear()))
      .catch((err) => ol.replaceChildren(say(err)));
  };

  next.addEventListener('click', () => {
    next.disabled = true;
    load(true)
      .catch((err) => ol.append(say(err)))
      .finally(() => (next.disabled = false));
  });
  let timer = 0;
  o.search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const url = new URL(location.href);
      if (o.search.value.trim()) url.searchParams.set('q', o.search.value.trim());
      else url.searchParams.delete('q');
      history.replaceState(history.state, '', url);
      load()
        .then(clear)
        .catch((err) => ol.replaceChildren(say(err)));
    }, 250);
  });
  // Arrow keys move through the list once a row has focus.
  ol.addEventListener('keydown', (ev) => {
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
    const i = rows.indexOf((document.activeElement));
    if (i < 0) return;
    ev.preventDefault();
    const to = Math.max(0, Math.min(rows.length - 1, i + (ev.key === 'ArrowDown' ? 1 : -1)));
    rows[to].focus();
    open(to);
  });

  const first = await o.fetch(0);
  listPane.append(...listBar({ title: o.title, count: head, ...o.bar(first) }), ...(o.above ?? []).filter((n) => n !== null), ol, next, ...(o.foot?.some((n) => n !== null) ? [h('div', { class: 'ws-list-foot' }, ...o.foot)] : []));
  fill(first, false);
  o.ready?.({ reload: () => reload() });
  if (items.length && matchMedia('(min-width: 761px)').matches) await open(0);
  listResizer(o.root, listPane);
  return [listPane, work, inspector];
}


/** A figure in the right column. */
export function fact(label, value) {
  return [h('dt', null, label), h('dd', null, typeof value === 'number' ? num(value) : value)];
}

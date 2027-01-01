// The workspace's frame, as MyOrdbok's: the rail of sections, and for a
// section with a list its three panes (list, work area, inspector).
//
//   rail          icons, or icons and names (the toggle; kept per device).
//                 A name shows beside its icon at once while folded. On a
//                 phone the rail is a floating bar: the logo, the section's
//                 name, and the member's face opening a menu of sections.
//   pane()        a section of one column
//   listPanes()   a section with a list: rows on the left; the row opened
//                 fills the work area and the inspector. On a phone the item
//                 opens over the list, with a way back.

import { h, icon } from '../dom.js';
import { roleName } from '../account.js';
import { num } from './format.js';
import { sectionsFor } from './sections.js';

const RAIL_KEY = 'zo:ws-rail';
export const GLYPHS = {
  overview: ['M4 4h7v7H4z', 'M13 4h7v4h-7z', 'M13 10h7v10h-7z', 'M4 13h7v7H4z'],
  members: ['M9 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5z', 'M3.5 19c.8-3 2.8-4.5 5.5-4.5s4.7 1.5 5.5 4.5', 'M16 6.5a2.5 2.5 0 1 1 0 5', 'M17 14.8c1.8.5 3 1.9 3.5 4.2'],
  settings: ['M5 7h9', 'M18 7h1', 'M5 12h2', 'M11 12h8', 'M5 17h9', 'M18 17h1', 'M16 5v4', 'M9 10v4', 'M16 15v4'],
  contributions: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  ratings: ['M12 19.5s-7.5-4.4-7.5-10A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10z'],
  inbox: ['M4 6.5h16v11H4z', 'M4 7l8 6 8-6'],
  offline: ['M12 4v10', 'M8 10.5l4 4 4-4', 'M5 19h14'],
  searches: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-3.5-3.5'],
  comments: ['M5 5.5h14v10H10l-4 3.5v-3.5H5z'],
  notices: ['M5 14V10l11-4.5v13z', 'M5 10H4v4h1', 'M8 14.5V18h2.5v-2.6'],
  tools: ['M14.5 6a3.5 3.5 0 0 0-4.4 4.4L4.5 16l3.5 3.5 5.6-5.6A3.5 3.5 0 0 0 18 9.5l-2.5 2-2-2z'],
  fold: ['M14.5 6.5 9 12l5.5 5.5'],
  back: ['M14.5 5.5 8 12l6.5 6.5'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-3.5-3.5'],
  home: ['M4 11l8-7 8 7', 'M6 9.5V20h12V9.5'],
  person: ['M12 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M5 19.5a7 7 0 0 1 14 0']
};

export function railOpen() {
  try {
    return localStorage.getItem(RAIL_KEY) === 'open';
  } catch {
    return false;
  }
}

/** The section's name beside its icon while the rail is folded. */
function railTip(item, root) {
  let tip = null;
  const hide = () => {
    tip?.remove();
    tip = null;
  };
  const show = () => {
    if (root().dataset.rail === 'open' || matchMedia('(max-width: 760px)').matches) return;
    hide();
    const r = item.getBoundingClientRect();
    tip = h('div', { class: 'ws-tip', role: 'presentation' }, item.dataset.label);
    tip.style.left = `${r.right + 10}px`;
    tip.style.top = `${r.top + r.height / 2}px`;
    document.body.append(tip);
  };
  item.addEventListener('pointerenter', show);
  item.addEventListener('focus', show);
  for (const type of ['pointerleave', 'blur', 'click']) item.addEventListener(type, hide);
}

/**
 * The rail for `me` with `section` current. `summary` (or null) feeds the
 * badges; `setBadges(summary)` on the result updates them later.
 */
export function rail(me, section, getRoot) {
  const sections = sectionsFor(me.role);
  const face = () => (me.avatar_url ? h('img', { src: me.avatar_url, alt: '', referrerpolicy: 'no-referrer' }) : me.name.slice(0, 1).toUpperCase());
  const badge = (s) => (s.badge ? h('span', { class: 'ws-badge', hidden: true, dataset: { badge: s.badge } }) : null);
  const starts = (i) => i > 0 && sections[i - 1].group !== sections[i].group;
  const items = sections.map((s, i) => {
    const item = h('a', { href: `/workspace?s=${s.id}`, class: starts(i) ? 'ws-rail-item ws-rail-group' : 'ws-rail-item', 'aria-current': section === s.id ? 'page' : null, 'aria-label': s.label, dataset: { label: s.label } }, icon(GLYPHS[s.id]), h('span', { class: 'ws-rail-label', 'aria-hidden': 'true' }, s.label), badge(s));
    railTip(item, getRoot);
    return item;
  });
  const current = sections.find((s) => s.id === section)?.label ?? 'Workspace';

  const toggle = h('button', { type: 'button', class: 'ws-rail-item ws-rail-toggle', 'aria-label': 'Show or hide the sections’ names', dataset: { label: 'Show names' } }, icon(GLYPHS.fold), h('span', { class: 'ws-rail-label', 'aria-hidden': 'true' }, 'Hide names'));
  toggle.addEventListener('click', () => {
    const open = getRoot().dataset.rail !== 'open';
    if (open) getRoot().dataset.rail = 'open';
    else delete getRoot().dataset.rail;
    try {
      localStorage.setItem(RAIL_KEY, open ? 'open' : 'folded');
    } catch (err) {
      console.warn('zotune: the rail stays this way for this visit only:', err.message);
    }
  });
  railTip(toggle, getRoot);

  // Phones: the member's face opens the sections as a menu.
  const button = h('button', { type: 'button', class: 'ws-menu-button', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'ws-menu', 'aria-label': 'Workspace sections' }, h('span', { class: 'ws-rail-face' }, face()), h('span', { class: 'ws-menu-dot', hidden: true, 'aria-hidden': 'true' }));
  const link = (href, glyph, label, more = {}) => h('a', { href, ...more }, icon(glyph), h('span', null, label));
  const panel = h(
    'div',
    { class: 'ws-menu', id: 'ws-menu', hidden: true },
    h('div', { class: 'ws-menu-who' }, h('span', { class: 'ws-rail-face ws-menu-face' }, face()), h('div', null, h('strong', null, me.name), h('span', null, roleName(me.role)))),
    h('nav', { class: 'ws-menu-list', 'aria-label': 'Workspace' }, sections.map((s, i) => h('a', { href: `/workspace?s=${s.id}`, class: starts(i) ? 'ws-menu-group' : null, 'aria-current': section === s.id ? 'page' : null }, icon(GLYPHS[s.id]), h('span', null, s.label), badge(s)))),
    h('nav', { class: 'ws-menu-list', 'aria-label': 'More' }, link('/settings#account', GLYPHS.person, 'Account'), link('/', GLYPHS.home, 'The dictionary'))
  );
  const setOpen = (open) => {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => setOpen(panel.hidden));
  panel.addEventListener('click', (e) => e.target.closest('a') && setOpen(false));
  const outside = (e) => {
    if (!button.isConnected) return document.removeEventListener('pointerdown', outside);
    if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) setOpen(false);
    return undefined;
  };
  document.addEventListener('pointerdown', outside);
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    setOpen(false);
    button.focus();
  });

  const el = h(
    'nav',
    { class: 'ws-rail', 'aria-label': 'Workspace' },
    h('span', { class: 'ws-rail-head' }, h('a', { href: '/', class: 'ws-logo', title: 'Zotune', 'aria-label': 'Zotune, the dictionary' }, h('img', { src: '/assets/icon-192.png', alt: '', width: 28, height: 28 })), h('span', { class: 'ws-rail-brand', 'aria-hidden': 'true' }, 'Workspace'), h('span', { class: 'ws-rail-title' }, current)),
    items,
    h('span', { class: 'ws-rail-gap' }),
    toggle,
    h('a', { href: '/settings#account', class: 'ws-rail-face ws-rail-me', title: `${me.name} · ${roleName(me.role)}`, 'aria-label': `Account: ${me.name}` }, h('span', { class: 'ws-rail-face-pic' }, face()), h('span', { class: 'ws-rail-label ws-rail-who', 'aria-hidden': 'true' }, h('b', null, me.name), h('small', null, roleName(me.role)))),
    button,
    panel
  );
  /** Suggestions waiting, and unread mail, on the rail and in the phone's menu. */
  const setBadges = (counts) => {
    let any = 0;
    for (const b of el.querySelectorAll('[data-badge]')) {
      const n = counts[b.dataset.badge] ?? 0;
      any += n;
      b.hidden = n === 0;
      b.textContent = n > 99 ? '99+' : num(n);
    }
    el.querySelector('.ws-menu-dot').hidden = any === 0;
  };
  return { el, setBadges };
}

/** A section of one column: `cls` names it (ws-overview…); `narrow` keeps its blocks to a reading width. */
export function pane(cls, children, { narrow = false } = {}) {
  return [h('main', { class: ['ws-main', 'ws-pane', cls, narrow ? 'is-narrow' : null], 'aria-label': 'Work area' }, h('div', { class: 'ws-work' }, children))];
}

/** One row of choices above a list: [[value, label], …]; `pick(value)` on a click. */
export function segments(label, options, current, pick, cls = 'ws-segments') {
  const box = h('div', { class: cls, role: 'group', 'aria-label': label });
  const draw = (now) =>
    box.replaceChildren(
      ...options.map(([value, text]) => {
        const b = h('button', { type: 'button', 'aria-current': String(value === now) }, text);
        b.addEventListener('click', () => {
          draw(value);
          pick(value);
        });
        return b;
      })
    );
  draw(current);
  return box;
}

export const box = (title, ...children) => h('section', { class: 'ws-box' }, title ? h('h2', null, title) : null, ...children);
export const pair = (name, value) => h('p', { class: 'ws-pair' }, h('span', null, name), h('span', null, value));
export const who = (person) => h('div', { class: 'ws-who' }, h('span', { class: 'ws-avatar' }, person?.avatar_url ? h('img', { src: person.avatar_url, alt: '', referrerpolicy: 'no-referrer' }) : (person?.name ?? '?').slice(0, 1).toUpperCase()), h('span', null, person?.name ?? 'A visitor'));

/**
 * A section with a list.
 *   title      the list's heading
 *   controls   nodes between the heading and the rows (segments, selects)
 *   search     the filter field's placeholder, or null for none
 *   load       ({ q, offset }) → { items, more, note? }; note: the count beside the heading
 *   row        (item) → { word, time?, sub?, unread? }
 *   show       (item, api) → { crumb, out?: [label, href], work: nodes, inspector: nodes }
 *   empty      what the list says with nothing in it
 *   foot       a node under the rows (a download link)
 * `api.reload()` reads the list again and reopens the item; `api.refresh(item)`
 * redraws the open item from a changed copy; `api.redraw()` redraws the rows.
 * Returns { panes, reload } for the view.
 */
export function listPanes(root, { title, controls = [], search = null, load, row, show, empty = 'Nothing here.', foot = null, openFirst = false }) {
  const count = h('span', null);
  const ol = h('ol', { class: 'ws-rows' });
  const more = h('button', { type: 'button', class: 'ws-more', hidden: true }, 'Show more');
  const input = search ? h('input', { type: 'search', placeholder: search, 'aria-label': 'Filter the list' }) : null;
  const listPane = h('section', { class: 'ws-list', 'aria-label': title }, h('div', { class: 'ws-list-head' }, h('h1', null, title), count), controls, input ? h('label', { class: 'ws-search' }, icon(GLYPHS.search), input) : null, ol, more, foot);
  const work = h('main', { class: 'ws-main', 'aria-label': 'Work area' });
  const inspector = h('aside', { class: 'ws-inspector', 'aria-label': 'Details' });

  let items = [];
  let current = null;
  let seq = 0;
  const nothing = () => {
    current = null;
    delete root.dataset.open;
    work.replaceChildren(h('p', { class: 'ws-empty' }, 'Choose an item from the list.'));
    inspector.replaceChildren();
  };
  const api = {
    reload: () => reload(true),
    /** Draws the rows again from the items as they now are, without asking the server. */
    redraw: () => draw(),
    refresh: (item) => {
      const i = items.indexOf(current);
      if (i >= 0) items[i] = item;
      draw();
      open(item);
    }
  };
  const open = (item) => {
    current = item;
    for (const b of ol.querySelectorAll('.ws-row')) b.setAttribute('aria-current', String(items[Number(b.dataset.at)] === item));
    root.dataset.open = '';
    const shown = show(item, api);
    const back = h('button', { type: 'button', class: 'ws-back', 'aria-label': 'Back to the list' }, icon(GLYPHS.back));
    back.addEventListener('click', () => {
      delete root.dataset.open;
      window.scrollTo(0, 0);
    });
    work.replaceChildren(h('div', { class: 'ws-crumbs' }, back, h('span', null, title), h('span', { 'aria-hidden': 'true' }, '/'), h('span', { class: 'ws-crumb-word' }, shown.crumb), shown.out ? h('a', { class: 'ws-out', href: shown.out[1] }, shown.out[0]) : null), h('div', { class: 'ws-work' }, shown.work));
    inspector.replaceChildren(...[shown.inspector].flat(Infinity).filter(Boolean));
    work.scrollTop = 0;
  };
  const draw = () => {
    ol.replaceChildren(
      ...(items.length
        ? items.map((item, at) => {
            const r = row(item);
            const b = h('button', { type: 'button', class: r.unread ? 'ws-row ws-row-unread' : 'ws-row', 'aria-current': String(item === current), dataset: { at: String(at) } }, h('span', { class: 'ws-row-top' }, h('span', { class: 'ws-row-word' }, r.word), r.time ? h('span', { class: 'ws-row-time' }, r.time) : null), r.sub ? h('span', { class: 'ws-row-sub' }, r.sub) : null);
            b.addEventListener('click', () => open(item));
            return h('li', null, b);
          })
        : [h('li', { class: 'ws-none' }, empty)])
    );
  };
  const fail = (err) => ol.replaceChildren(h('li', { class: 'ws-none ws-fault', role: 'alert' }, err instanceof Error ? err.message : String(err)));
  const key = (item) => item.id ?? item.term ?? null;
  async function reload(keep = false) {
    const mine = ++seq;
    const kept = keep && current ? key(current) : null;
    try {
      const data = await load({ q: input?.value.trim() ?? '', offset: 0 });
      if (mine !== seq) return;
      items = data.items;
      more.hidden = !data.more;
      count.textContent = data.note ?? '';
      const again = kept === null ? null : items.find((i) => key(i) === kept);
      current = again ?? null;
      draw();
      if (again) open(again);
      else if (openFirst && items.length && !matchMedia('(max-width: 760px)').matches) open(items[0]);
      else nothing();
    } catch (err) {
      if (mine === seq) fail(err);
    }
  }
  more.addEventListener('click', async () => {
    more.disabled = true;
    try {
      const data = await load({ q: input?.value.trim() ?? '', offset: items.length, after: items.at(-1) });
      items = [...items, ...data.items];
      more.hidden = !data.more;
      draw();
    } catch (err) {
      fail(err);
    } finally {
      more.disabled = false;
    }
  });
  let timer = 0;
  input?.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => reload(), 250);
  });
  nothing();
  reload();
  return { panes: [listPane, work, inspector], reload: () => reload() };
}

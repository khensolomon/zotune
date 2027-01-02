// The workspace's frame, as MyOrdbok's: the rail of sections, and for a
// section with a list its three panes (list, work area, inspector).
//
//   rail          icons, or icons and names (the toggle; kept per device).
//                 A name shows beside its icon at once while folded. On a
//                 phone the rail is a floating bar: the logo, the section's
//                 name, and the member's face opening a menu of sections.
//   pane()        a section of one column, for a fault said in place
//   segments()    one row of choices, as buttons (the Overview's period)
//
// A section with a list builds its own three columns, as MyOrdbok's do
// (list-bar.js, columns.js).

import { h } from '../dom.js';
import { ICONS, icon } from './mo.js';
import { roleName } from '../account.js';
import { num } from './format.js';
import { sectionsFor } from './sections.js';

const RAIL_KEY = 'zo:ws-rail';
/** Each section's icon, as MyOrdbok's rail has it (icons.js). */
export const GLYPHS = {
  overview: ICONS.overview,
  suggestions: ICONS.suggest,
  comments: ICONS.comment,
  searches: ICONS.search,
  contributions: ICONS.history,
  ratings: ICONS.thumbUp,
  offline: ICONS.download,
  inbox: ICONS.inbox,
  members: ICONS.members,
  notices: ICONS.notice,
  settings: ICONS.settings,
  tools: ICONS.tools,
  back: ICONS.back,
  home: ICONS.dictionary,
  info: ICONS.info,
  person: ICONS.account
};

export function railOpen() {
  try {
    return localStorage.getItem(RAIL_KEY) === 'open';
  } catch {
    return false;
  }
}

/** The rail's label beside an icon, shown at once on hover or focus: one for the page. */
let tip = null;

/** The section's name beside its icon while the rail is folded. It lives on the body, as the rail clips what leaves it. */
function railTip(item, root) {
  const show = () => {
    if (root()?.dataset.rail === 'open') return;
    if (!matchMedia('(hover: hover)').matches && !item.matches(':focus-visible')) return;
    if (!tip?.isConnected) tip = document.body.appendChild(h('div', { class: 'ws-tip', role: 'presentation', 'aria-hidden': 'true' }));
    tip.textContent = item.dataset.label ?? '';
    const r = item.getBoundingClientRect();
    tip.style.left = `${Math.round(r.right + 10)}px`;
    tip.style.top = `${Math.round(r.top + r.height / 2)}px`;
    tip.hidden = false;
  };
  const hide = () => {
    if (tip) tip.hidden = true;
  };
  item.addEventListener('pointerenter', show);
  item.addEventListener('focus', show);
  for (const type of ['pointerleave', 'blur', 'click']) item.addEventListener(type, hide);
}

/**
 * The rail on a desktop: the sections keep their height, and the ones that
 * do not fit go under ⋯ at the end, with their number on it; the current
 * section always stays in the rail. ⋯ opens them beside the rail, with
 * their names and waiting counts. A taller window brings them back.
 */
function railMore(sections, items, countOf) {
  const count = h('span', { class: 'ws-more-count' });
  const button = h('button', { type: 'button', class: 'ws-rail-item ws-rail-more', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'ws-rail-more', title: 'More sections' }, h('span', { 'aria-hidden': 'true' }, '⋯'), count);
  const panel = h('div', { class: 'ws-rail-panel', id: 'ws-rail-more', hidden: true });
  const node = h('div', { class: 'ws-rail-more-wrap', hidden: true }, button, panel);
  let away = [];
  const close = () => {
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
  };
  const outside = (e) => {
    if (!node.contains(e.target)) close();
  };
  button.addEventListener('click', () => {
    if (!panel.hidden) return close();
    panel.replaceChildren(
      ...away.map((i) => {
        const n = countOf(sections[i]);
        return h('a', { href: `/workspace?s=${sections[i].id}` }, icon(GLYPHS[sections[i].id], 18), h('span', null, sections[i].label), n ? h('span', { class: 'ws-badge' }, num(n)) : '');
      })
    );
    const r = button.getBoundingClientRect();
    panel.style.left = `${Math.round(r.right + 10)}px`;
    panel.style.top = `${Math.round(Math.max(8, Math.min(r.top - 6, innerHeight - 8 - away.length * 42 - 12)))}px`;
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    panel.querySelector('a')?.focus();
    return undefined;
  });
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    close();
    button.focus();
  });
  panel.addEventListener('click', (e) => e.target.closest('a') && close());
  const fit = (rail) => {
    // Phones show the sections in their own menu, not in the rail.
    if (!rail.clientHeight || getComputedStyle(items[0] ?? rail).display === 'none') return;
    items.forEach((el) => (el.hidden = false));
    node.hidden = true;
    away = [];
    // Open, the rail scrolls instead: every section stays in it.
    if (rail.closest('.ws')?.dataset.rail === 'open' || rail.scrollHeight <= rail.clientHeight) {
      close();
      return;
    }
    node.hidden = false;
    for (let i = items.length - 1; i >= 0 && rail.scrollHeight > rail.clientHeight; i--) {
      if (items[i].getAttribute('aria-current') === 'page') continue;
      items[i].hidden = true;
      away.unshift(i);
    }
    count.textContent = num(away.length);
    const waiting = away.reduce((n, i) => n + countOf(sections[i]), 0);
    button.classList.toggle('ws-rail-more-waiting', waiting > 0);
    button.setAttribute('aria-label', waiting ? `${away.length} more sections, some waiting` : `${away.length} more sections`);
    if (!panel.hidden) close();
  };
  return {
    node,
    refit: () => {},
    watch(rail) {
      let frame = 0;
      const again = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => fit(rail));
      };
      new ResizeObserver(again).observe(rail);
      this.refit = again;
    }
  };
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
    const item = h('a', { href: `/workspace?s=${s.id}`, class: starts(i) ? 'ws-rail-item ws-rail-group' : 'ws-rail-item', 'aria-current': section === s.id ? 'page' : null, 'aria-label': s.label, dataset: { label: s.label } }, icon(GLYPHS[s.id], 20), h('span', { class: 'ws-rail-label', 'aria-hidden': 'true' }, s.label), badge(s));
    railTip(item, getRoot);
    return item;
  });
  const current = section === 'account' ? 'Account' : (sections.find((s) => s.id === section)?.label ?? 'Workspace');

  const arrow = icon('<path class="ws-rail-arrow" d="M14.5 6.5 9 12l5.5 5.5"/><path d="M5.5 5v14"/>', 20);
  const toggleLabel = h('span', { class: 'ws-rail-label', 'aria-hidden': 'true' }, 'Collapse');
  const toggle = h('button', { type: 'button', class: 'ws-rail-item ws-rail-toggle' }, arrow, toggleLabel);
  const showToggle = () => {
    const open = getRoot()?.dataset.rail === 'open';
    const name = open ? 'Collapse' : 'Expand';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', name);
    toggle.dataset.label = name;
  };
  toggle.addEventListener('click', () => {
    const open = getRoot().dataset.rail !== 'open';
    if (open) getRoot().dataset.rail = 'open';
    else delete getRoot().dataset.rail;
    try {
      localStorage.setItem(RAIL_KEY, open ? 'open' : 'folded');
    } catch (err) {
      console.warn('zotune: the rail stays this way for this visit only:', err.message);
    }
    if (tip) tip.hidden = true;
    showToggle();
    more.refit();
  });
  railTip(toggle, getRoot);
  requestAnimationFrame(showToggle);

  // Phones: the member's face opens the sections as a menu.
  const button = h('button', { type: 'button', class: 'ws-menu-button', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'ws-menu', 'aria-label': 'Workspace sections' }, h('span', { class: 'ws-rail-face' }, face()), h('span', { class: 'ws-menu-dot', hidden: true, 'aria-hidden': 'true' }));
  const link = (href, glyph, label, more = {}) => h('a', { href, ...more }, icon(glyph, 18), h('span', null, label));
  const panel = h(
    'div',
    { class: 'ws-menu', id: 'ws-menu', hidden: true },
    h('div', { class: 'ws-menu-who' }, h('span', { class: 'ws-rail-face ws-menu-face' }, face()), h('div', null, h('strong', null, me.name), h('span', null, roleName(me.role)))),
    h('nav', { class: 'ws-menu-list', 'aria-label': 'Workspace' }, sections.map((s, i) => h('a', { href: `/workspace?s=${s.id}`, class: starts(i) ? 'ws-menu-group' : null, 'aria-current': section === s.id ? 'page' : null }, icon(GLYPHS[s.id], 18), h('span', null, s.label), badge(s)))),
    h('nav', { class: 'ws-menu-list', 'aria-label': 'More' }, link('/workspace?s=account', GLYPHS.person, 'Account', { 'aria-current': section === 'account' ? 'page' : null }), link('/about', GLYPHS.info, 'About'), link('/', GLYPHS.home, 'Back to the dictionary'))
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

  const counts = {};
  const more = railMore(sections, items, (sec) => (sec.badge ? (counts[sec.badge] ?? 0) : 0));
  const el = h(
    'nav',
    { class: 'ws-rail', 'aria-label': 'Workspace' },
    h('span', { class: 'ws-rail-head' }, h('a', { href: '/', class: 'ws-logo', title: 'Zotune', 'aria-label': 'Zotune, the dictionary' }, h('img', { src: '/assets/icon-192.png', alt: '', width: 28, height: 28 })), h('span', { class: 'ws-rail-brand', 'aria-hidden': 'true' }, 'Workspace'), h('span', { class: 'ws-rail-title' }, current)),
    items,
    more.node,
    h('span', { class: 'ws-rail-gap' }),
    toggle,
    h('a', { href: '/workspace?s=account', class: 'ws-rail-face ws-rail-me', 'aria-current': section === 'account' ? 'page' : null, title: `${me.name} · ${roleName(me.role)}`, 'aria-label': `Account: ${me.name}` }, h('span', { class: 'ws-rail-face-pic' }, face()), h('span', { class: 'ws-rail-label ws-rail-who', 'aria-hidden': 'true' }, h('b', null, me.name), h('small', null, roleName(me.role)))),
    button,
    panel
  );
  /** Suggestions waiting, and unread mail, on the rail and in the phone's menu. */
  more.watch(el);
  const setBadges = (now) => {
    Object.assign(counts, now);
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

/** One row of choices, as buttons: [[value, label], …]; `pick(value)` on a click. */
export function segments(label, options, current, pick, cls = 'ws-segments') {
  const box = h('div', { class: cls, role: 'group', 'aria-label': label });
  const group = { title: label, options, current, fallback: current };
  const draw = (now) =>
    box.replaceChildren(
      ...options.map(([value, text]) => {
        const b = h('button', { type: 'button', 'aria-current': String(value === now) }, text);
        b.addEventListener('click', () => group.pick(value));
        return b;
      })
    );
  group.pick = (value) => {
    group.current = value;
    draw(value);
    pick(value);
  };
  draw(current);
  box.group = group;
  return box;
}

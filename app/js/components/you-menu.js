// The person button of the header: a click opens a panel under the button
// with the account (account-card.js), the theme, and the pages the header
// does not list. The button stays a link to /settings for when scripts do
// not run. Esc, a click outside or following a link closes the panel; focus
// returns to the button. As MyOrdbok's person menu (its core/menu.js).

import { h } from '../dom.js';
import { accountCard } from './account-card.js';

const THEMES = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark']
];

function themeRow() {
  const control = window.zotuneTheme;
  if (!control) return null;
  const buttons = THEMES.map(([value, label]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(control.get() === value) }, label);
    b.addEventListener('click', () => {
      control.set(value);
      buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(THEMES[i][0] === value)));
    });
    return b;
  });
  return h('div', { class: 'you-row' }, h('span', null, 'Theme'), h('div', { class: 'seg', role: 'group', 'aria-label': 'Theme' }, buttons));
}

/** Where a sign-in started from the panel comes back to: the page in view. */
export function returnPath(loc = location) {
  return loc.pathname + loc.search;
}

function content() {
  return [
    accountCard({ back: returnPath() }),
    h('div', { class: 'you-group' }, themeRow()),
    h(
      'nav',
      { class: 'you-group you-links', 'aria-label': 'zotune' },
      h('a', { href: '/settings' }, 'Settings'),
      h('a', { href: '/about' }, 'About'),
      h('a', { href: '/credits' }, 'Credits'),
      h('a', { href: '/contact' }, 'Contact')
    )
  ];
}

/** Under the button, its right edge in line with the button's; the arrow under the button's middle. */
function place(panel, you) {
  const b = you.getBoundingClientRect();
  const page = document.documentElement.clientWidth;
  const right = Math.max(12, page - b.right);
  panel.style.top = `${b.bottom + 10}px`;
  panel.style.right = `${right}px`;
  panel.style.width = `${Math.min(380, page - 24)}px`;
  panel.style.setProperty('--arrow-right', `${page - right - (b.left + b.width / 2)}px`);
}

/** @param {HTMLAnchorElement} you  The header's person button. */
export function initYouMenu(you) {
  const body = h('div', { class: 'you-menu-body' });
  const panel = h('div', { class: 'you-menu', id: 'you-menu', role: 'dialog', 'aria-label': 'Account and settings', hidden: true }, h('i', { class: 'you-menu-arrow', 'aria-hidden': 'true' }), body);
  you.setAttribute('aria-haspopup', 'dialog');
  you.setAttribute('aria-controls', 'you-menu');
  you.setAttribute('aria-expanded', 'false');
  document.body.append(panel);

  const close = (refocus) => {
    if (panel.hidden) return;
    panel.hidden = true;
    you.setAttribute('aria-expanded', 'false');
    if (refocus) you.focus();
  };
  const open = () => {
    body.replaceChildren(...content());
    panel.hidden = false;
    you.setAttribute('aria-expanded', 'true');
    place(panel, you);
  };

  you.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // Handled here: the router does not take it for a link to follow.
    event.preventDefault();
    if (panel.hidden) open();
    else close(true);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) close(true);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !you.contains(event.target)) close(false);
  });
  panel.addEventListener('click', (event) => {
    if (event.target.closest('a')) close(false);
  });
  window.addEventListener('resize', () => {
    if (!panel.hidden) place(panel, you);
  });
}

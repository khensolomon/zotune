// Small parts the workspace's panes share.

import { h } from '../dom.js';

export const message = (err) => (err instanceof Error ? err.message : String(err));

/** A button that runs `run` and says the failure beside itself. */
export function act(label, run, cls = 'ws-secondary') {
  const b = h('button', { type: 'button', class: cls }, label);
  b.addEventListener('click', async () => {
    b.disabled = true;
    if (b.nextElementSibling?.classList.contains('ws-fault')) b.nextElementSibling.remove();
    try {
      await run();
    } catch (err) {
      b.after(h('small', { class: 'ws-fault', role: 'alert' }, message(err)));
    } finally {
      b.disabled = false;
    }
  });
  return b;
}

/** A button that asks once more before it acts: the second click does it. */
export function twice(label, sure, run, cls = 'ws-danger is-quiet') {
  let armed = false;
  const b = act(label, async () => {
    if (!armed) {
      armed = true;
      b.textContent = sure;
      setTimeout(() => {
        armed = false;
        if (b.isConnected) b.textContent = label;
      }, 4000);
      return;
    }
    armed = false;
    b.textContent = label;
    await run();
  }, cls);
  return b;
}

/** A block that loads itself: `load(redraw)` returns the nodes; failures are shown in place. */
export function loader(load) {
  const box = h('div', { class: 'ws-cards' }, h('p', { class: 'ws-quiet' }, 'Loading…'));
  const draw = async () => {
    try {
      const nodes = await load(draw);
      box.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
    } catch (err) {
      box.replaceChildren(h('p', { class: 'ws-fault', role: 'alert' }, message(err)));
    }
  };
  draw();
  return { el: box, draw };
}

export const block = (title, ...body) => h('section', { class: 'ws-block' }, h('h2', { class: 'ws-block-title' }, title), ...body);
export const hero = (kicker, title, sub = null, side = null) => h('header', { class: 'ws-hero' }, h('div', null, h('p', { class: 'ws-hero-kicker' }, kicker), h('h1', { class: 'ws-hero-title' }, title), sub ? h('p', { class: 'ws-hero-sub' }, sub) : null), side ? h('p', { class: 'ws-hero-date' }, side) : null);
export const tile = (label, value, sub = null, href = null, subClass = '') => h(href ? 'a' : 'div', { class: 'ws-tile', href }, h('span', { class: 'ws-tile-label' }, label), h('span', { class: 'ws-tile-value' }, value), h('span', { class: `ws-tile-sub ${subClass}` }, sub ?? ''));
export const definitionHref = (word) => `/definition/${encodeURIComponent(word)}`;

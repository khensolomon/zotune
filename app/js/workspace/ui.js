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

export const block = (title, ...body) => h('section', { class: 'ws-block' }, h('h2', { class: 'ws-block-title' }, title), ...body);
export const tile = (label, value, sub = null, href = null, subClass = '') => h(href ? 'a' : 'div', { class: 'ws-tile', href }, h('span', { class: 'ws-tile-label' }, label), h('span', { class: 'ws-tile-value' }, value), h('span', { class: `ws-tile-sub ${subClass}` }, sub ?? ''));

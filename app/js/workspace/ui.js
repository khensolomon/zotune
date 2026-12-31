// Small parts the workspace's panes share.

import { h } from '../dom.js';

export const message = (err) => (err instanceof Error ? err.message : String(err));

/** A pane's head: its title, and a quiet line beside it. */
export const head = (title, note = null) => h('header', { class: 'ws-head' }, h('h1', null, title), note ? h('p', { class: 'ws-quiet' }, note) : null);

/**
 * Filter chips: `items` are [value, label, count?]; `pick(value)` is called
 * on a click and the chips redraw themselves.
 */
export function chips(label, items, current, pick) {
  const nav = h('nav', { class: 'ws-filters', 'aria-label': label });
  const draw = (now) =>
    nav.replaceChildren(
      ...items.map(([value, text, count]) => {
        const b = h('button', { type: 'button', 'aria-pressed': String(value === now) }, text, count === undefined ? null : h('small', null, String(count)));
        b.addEventListener('click', () => {
          draw(value);
          pick(value);
        });
        return b;
      })
    );
  draw(current);
  return nav;
}

/** A button that asks once more before it acts: the second click does it. */
export function twice(label, sure, run, cls = 'btn ws-danger') {
  const b = h('button', { type: 'button', class: cls }, label);
  let armed = false;
  b.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      b.textContent = sure;
      return;
    }
    b.disabled = true;
    try {
      await run();
    } finally {
      b.disabled = false;
      armed = false;
      b.textContent = label;
    }
  });
  return b;
}

/** A button that runs `run` and says the failure beside itself. */
export function act(label, run, cls = 'btn') {
  const b = h('button', { type: 'button', class: cls }, label);
  b.addEventListener('click', async () => {
    b.disabled = true;
    b.nextElementSibling?.classList.contains('ws-fault') && b.nextElementSibling.remove();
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

/** A list that loads itself: `load()` returns the nodes; failures are shown in place. */
export function loader(load) {
  const box = h('div', { class: 'ws-list' }, h('p', { class: 'ws-quiet' }, 'Loading…'));
  const draw = async () => {
    try {
      const nodes = await load(draw);
      box.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
    } catch (err) {
      box.replaceChildren(h('p', { class: 'loading-note is-error', role: 'alert' }, message(err)));
    }
  };
  draw();
  return { el: box, draw };
}

export const wordLink = (word) => (word ? h('a', { class: 'ws-word', href: `/definition/${encodeURIComponent(word)}`, lang: 'ctd' }, word) : h('span', { class: 'ws-word' }, '—'));

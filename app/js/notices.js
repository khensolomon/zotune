// The notices in effect (worker/routes/notices.js), as bars above the page.
// Asked once at start and again when the member signs in or out, since some
// are for members or editors. A reader closes one for this visit; a notice
// changed since shows again.

import { h } from './dom.js';
import { get } from './api.js';
import * as account from './account.js';

const KEY = 'zo:notices-closed';

function closed() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

/** A notice's bar; also the workspace's preview. `onClose()` when the reader closes it. */
export function noticeBar(n, onClose) {
  const close = h('button', { type: 'button', class: 'notice-close', 'aria-label': 'Close this notice' }, '×');
  const bar = h('p', { class: `notice-bar notice-${n.kind}`, role: n.kind === 'maintenance' ? 'alert' : 'status' }, h('span', null, n.text, n.link ? [' ', h('a', { href: n.link }, 'More')] : null), close);
  close.addEventListener('click', () => onClose(bar));
  return bar;
}

/** Puts the bars before `view`, and keeps them current. */
export function showNotices(view) {
  const bars = h('div', { class: 'notices', hidden: true });
  view.before(bars);
  const draw = async () => {
    const me = await account.member().catch(() => null);
    const { notices } = await get('/api/notices', me ? { for: 'me' } : null);
    const gone = closed();
    const shown = notices.filter((n) => !gone.has(`${n.id}:${n.updated_at}`));
    bars.hidden = shown.length === 0;
    bars.replaceChildren(
      ...shown.map((n) =>
        noticeBar(n, (bar) => {
          const next = closed().add(`${n.id}:${n.updated_at}`);
          try {
            sessionStorage.setItem(KEY, JSON.stringify([...next]));
          } catch (err) {
            console.warn('zotune: the notice will show again on the next page:', err.message);
          }
          bar.remove();
          bars.hidden = bars.childElementCount === 0;
        })
      )
    );
  };
  const run = () => draw().catch((err) => console.warn('zotune: notices not read:', err.message));
  run();
  document.addEventListener('zo:member', run);
}

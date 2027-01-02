// The desktop app keeping itself current, as Lai Siangtho's: it asks the
// GitHub releases for a newer version (src-tauri/src/update.rs) and, where
// the copy can replace itself (Windows, macOS, an AppImage), installs it and
// starts again. A .deb or .rpm belongs to the system's packages: its reader
// is given the release page. Nothing is shown on the website or on a phone.

import { h } from '../dom.js';

const message = (err) => (err instanceof Error ? err.message : String(err));

/** The updates line for Settings › About, or null where the app has no updater. */
export function appUpdate() {
  const updates = globalThis.window?.zotune?.updates;
  if (!updates) return null;
  const status = h('span', { role: 'status' });
  const check = h('button', { type: 'button', class: 'btn' }, 'Check for updates');
  const line = h('p', { class: 'meta-line app-update' }, check, ' ', status);

  check.addEventListener('click', async () => {
    check.disabled = true;
    status.replaceChildren('Asking…');
    try {
      const found = await updates.check();
      if (!found.newer) {
        status.replaceChildren(`This is the newest version (${found.current}).`);
      } else if (found.install) {
        const install = h('button', { type: 'button', class: 'btn primary' }, `Install ${found.latest} and restart`);
        install.addEventListener('click', async () => {
          install.disabled = true;
          status.replaceChildren(`Downloading ${found.latest}…`);
          try {
            await updates.install();
          } catch (err) {
            status.replaceChildren(h('span', { class: 'is-error' }, message(err)));
          }
        });
        status.replaceChildren(`Version ${found.latest} is out. `, install);
      } else {
        status.replaceChildren(`Version ${found.latest} is out. This copy was installed as a system package: `, h('a', { href: found.url, target: '_blank', rel: 'noopener' }, 'download the new one'), '.');
      }
    } catch (err) {
      status.replaceChildren(h('span', { class: 'is-error' }, message(err)));
    }
    check.disabled = false;
  });
  return line;
}

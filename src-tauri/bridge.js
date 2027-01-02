// window.zotune in the apps (desktop, Android, iOS): the only thing the page
// knows about the shell. The page asks for the window's buttons, the system's
// name and the zotune:// links the app was opened with; nothing else of the
// system is reachable from it. The shell runs this before the page's own
// scripts, with NATIVE filled in (src/lib.rs). The web build has no
// window.zotune at all.
//
//   platform   'darwin', 'win32', 'linux', 'android' or 'ios' (Node's names,
//              which the page's styles use)
//   kind       'desktop' or 'mobile'
//   frame      'inset' (macOS: its own buttons over the bar), 'buttons' (the
//              page draws them: Windows, Linux) or null (phones)
//   version    the shell's yy.mm.dd.build, the same as the page's

(() => {
  const NATIVE = /* NATIVE */ null;
  if (!NATIVE) throw new Error('zotune bridge: the shell did not fill in NATIVE');

  const NAMES = { macos: 'darwin', windows: 'win32' };
  const tauri = () => {
    if (!window.__TAURI__) throw new Error('zotune bridge: window.__TAURI__ is missing (withGlobalTauri is off)');
    return window.__TAURI__;
  };
  const current = () => tauri().window.getCurrentWindow();
  const report = (what) => (err) => console.error(`zotune: ${what}:`, err);

  // What a press on the bar must leave alone: it is a control, not the bar.
  const CONTROL = 'a, button, input, select, textarea, label, summary, [role="button"], [contenteditable]';

  const bridge = {
    platform: NAMES[NATIVE.os] ?? NATIVE.os,
    kind: NATIVE.frame === null ? 'mobile' : 'desktop',
    frame: NATIVE.frame,
    version: NATIVE.version,
    minimise: () => current().minimize().catch(report('minimise')),
    toggleMaximise: () => current().toggleMaximize().catch(report('maximise')),
    close: () => current().close().catch(report('close')),
    onMaximised(fn) {
      if (!NATIVE.frame) return;
      const tell = () => current().isMaximized().then((on) => fn(Boolean(on)), report('maximised state'));
      current().onResized(tell).catch(report('resize listener'));
      tell();
    },
    /** Pressing `element` itself (not a control in it) moves the window; a double press maximises it. */
    dragRegion(element) {
      if (!NATIVE.frame) return;
      element.addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest(CONTROL)) return;
        if (event.detail === 2) current().toggleMaximize().catch(report('maximise'));
        else current().startDragging().catch(report('move window'));
      });
    },
    /**
     * The desktop app's own updates (src/update.rs); null on a phone, which its
     * store keeps current. check() → { current, latest, url, newer, install }:
     * install is whether this copy can replace itself (not a .deb or .rpm).
     */
    updates: NATIVE.frame === null ? null : Object.freeze({ check: () => tauri().core.invoke('check_update'), install: () => tauri().core.invoke('install_update') }),
    /** `fn(path)` for each page of the app a zotune:// link names: the one the app was opened with, and later ones. */
    onDeepLink(fn) {
      const take = () =>
        tauri()
          .core.invoke('take_links')
          .then((paths) => {
            for (const p of paths) if (typeof p === 'string' && p.startsWith('/')) fn(p);
          }, report('links'));
      tauri().event.listen('zotune-links', take).catch(report('links listener'));
      take();
    }
  };

  Object.defineProperty(window, 'zotune', { value: Object.freeze(bridge) });
})();

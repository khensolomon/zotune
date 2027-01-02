// What the page does only inside the app (src-tauri/), as MyOrdbok's app
// does at its start:
//
//   - on a phone or tablet the screen does not zoom (no pinch, no double
//     tap): the text size follows the device's own setting instead
//   - a light tap is felt on the controls that keep a choice (a like, an
//     answer, a switch, a tab), where the device has the motor for it
//   - a build older than the oldest the site still serves (setting app.min,
//     GET /api/site) is asked to update, over everything
//
// Nothing here runs on the website.

import { h } from './dom.js';
import { get } from './api.js';
import { STORES } from '../../shared/stores.js';

/** What a light tap is felt on. */
const FELT = '.nav a, .icon-like, .icon-bookmark, .answer-actions button, .ws-switch, .seg button, .home-chip a, .today-btn';

const shell = () => globalThis.window?.zotune ?? null;
const invoke = () => globalThis.window?.__TAURI__?.core?.invoke;

/** The build number of "27.01.02.25": 25; null when the page carries no version. */
export function buildOf(version) {
  const m = /^\d{2}\.\d{2}\.\d{2}\.(\d+)$/.exec(version ?? '');
  return m ? Number(m[1]) : null;
}

/** 'android', 'ios' or 'desktop', as the stores and the site name the app's systems. */
export function systemOf(platform) {
  return platform === 'android' || platform === 'ios' ? platform : 'desktop';
}

function felt(event) {
  const target = event.target instanceof Element ? event.target.closest(FELT) : null;
  if (!target || target.disabled) return;
  invoke()?.('plugin:haptics|selection_feedback', {}).catch((err) => console.warn('zotune: no haptic tap:', err));
}

/** Asks for an update, over everything, when this build is below the lowest the site still serves. */
async function checkVersion(system) {
  const build = buildOf(document.querySelector('meta[name="application-name"]')?.dataset.version);
  if (build === null) throw new Error('the page carries no version');
  const site = await get('/api/site');
  const min = Number(site?.app?.min ?? 0);
  if (!(build < min)) return;
  const store = STORES[system];
  document.body.append(
    h(
      'div',
      { class: 'app-update', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'app-update-title' },
      h(
        'div',
        { class: 'app-update-box' },
        h('h2', { id: 'app-update-title' }, 'Update Zotune'),
        h('p', null, store ? 'This version of the app is no longer supported. The new version is ready.' : 'This version of the app is no longer supported. The new version is in the App Store.'),
        store ? h('a', { class: 'app-update-go', href: store, target: '_blank', rel: 'noopener' }, 'Update') : null
      )
    )
  );
}

/** Called once at start; does nothing on the website. */
export function startAppShell() {
  const bridge = shell();
  if (!bridge) return;
  const system = systemOf(bridge.platform);
  document.documentElement.dataset.app = system;
  if (system !== 'desktop') {
    document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    document.addEventListener('click', felt, true);
  }
  checkVersion(system).catch((err) => console.warn('zotune: the app could not ask which builds are served:', err.message));
}

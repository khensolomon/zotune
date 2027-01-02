// Signing in from the app, as MyOrdbok's: the app signs in nowhere itself.
// It asks the site for a code (POST /api/link/start), shows it, and opens
// zotune.com/link, where the member signs in and approves this device: in
// the system browser, or on iOS in Apple's sign-in sheet over the app, as
// the App Store asks (src-tauri/plugins/tauri-plugin-web-sheet; the website
// ends the sheet on zotune://linked). The app asks after its code every few seconds
// (POST /api/link/poll) and, once approved, is given a session of its own,
// kept on the device (api.js, setAppToken).
//
// The code lasts ten minutes. Cancelling, a refusal on the website, or the
// time running out all end the asking; nothing is kept then.

import { h } from '../dom.js';
import { post, setAppToken } from '../api.js';
import * as account from '../account.js';

const message = (err) => (err instanceof Error ? err.message : String(err));

const invoke = () => globalThis.window?.__TAURI__?.core?.invoke;
/** Whether the website opens in a sheet over the app: iOS. */
export const inSheet = () => globalThis.window?.zotune?.platform === 'ios' && Boolean(invoke());

/** Closes the sign-in sheet, should one be open. */
function closeSheet() {
  if (inSheet()) invoke()('plugin:web-sheet|close').catch((err) => console.error('The sign-in sheet could not be closed:', err));
}

/** The sign-in part of the account card in the app. `done()` once the app is signed in. */
export function appSignIn(done) {
  const box = h('div', { class: 'you-head app-link' });
  let stopped = true;

  const idle = (note = null) => {
    stopped = true;
    const start = h('button', { type: 'button', class: 'you-provider app-link-start' }, 'Sign in');
    start.addEventListener('click', begin);
    box.replaceChildren(
      h('strong', null, 'Sign in'),
      h('p', null, 'Like words, say whether a meaning is right, suggest changes and write comments. Signing in happens on zotune.com: this app shows a code, and the website asks for it.'),
      ...(note ? [h('p', { class: 'you-alert', role: 'alert' }, note)] : []),
      start
    );
  };

  async function begin() {
    box.replaceChildren(h('strong', null, 'Sign in'), h('p', { class: 'you-quiet', role: 'status' }, 'Asking zotune.com for a code…'));
    let ask;
    try {
      ask = await post('/api/link/start');
    } catch (err) {
      idle(message(err));
      return;
    }
    stopped = false;
    const ends = Date.now() + ask.expires_in * 1000;
    // An address of the website: the shell opens it in the system browser (src-tauri/src/policy.rs).
    const open = h('a', { class: 'you-provider app-link-open', href: ask.url, target: '_blank', rel: 'noopener' }, 'Open zotune.com');
    const sheet = inSheet();
    // The sheet opens at once and again on a tap; when it cannot, the browser does.
    const show = () => {
      status.textContent = 'Waiting for the website…';
      invoke()('plugin:web-sheet|open', { url: `${ask.url}&sheet=1`, callbackScheme: 'zotune' }).then(
        (closed) => {
          if (!stopped && closed?.closed !== 'callback') status.textContent = 'Sign-in was closed. Continue to try again.';
        },
        (err) => {
          console.error('The sign-in sheet did not open; the browser instead:', err);
          open.removeEventListener('click', tapped);
          open.click();
        }
      );
    };
    const tapped = (event) => {
      event.preventDefault();
      show();
    };
    if (sheet) {
      open.textContent = 'Continue';
      open.addEventListener('click', tapped);
    }
    const cancel = h('button', { type: 'button', class: 'link-btn' }, 'Cancel');
    cancel.addEventListener('click', () => {
      closeSheet();
      idle();
    });
    const status = h('p', { class: 'you-quiet', role: 'status' }, 'Waiting for the website…');
    box.replaceChildren(
      h('strong', null, 'Your code'),
      h('p', { class: 'app-link-code', 'aria-label': `Code ${ask.user_code.split('').join(' ')}` }, ask.user_code),
      h('p', null, 'On zotune.com, sign in and approve this code. It lasts ten minutes.'),
      open,
      status,
      cancel
    );
    open.click();

    while (!stopped && box.isConnected && Date.now() < ends) {
      await new Promise((r) => setTimeout(r, ask.interval * 1000));
      if (stopped || !box.isConnected) return;
      let answer;
      try {
        answer = await post('/api/link/poll', { device_code: ask.device_code });
      } catch (err) {
        // Offline for a moment: said, and asked again at the next turn.
        status.textContent = `Not reached: ${message(err)}`;
        continue;
      }
      status.textContent = 'Waiting for the website…';
      if (answer.status === 'pending') continue;
      if (answer.status === 'approved') {
        try {
          setAppToken(answer.token);
        } catch (err) {
          idle(`This device could not keep the sign-in: ${message(err)}`);
          return;
        }
        stopped = true;
        closeSheet();
        await account.member({ fresh: true });
        done();
        return;
      }
      closeSheet();
      idle(answer.status === 'denied' ? 'The website did not approve this device.' : 'The code ran out. Start again.');
      return;
    }
    if (!stopped && box.isConnected) {
      closeSheet();
      idle('The code ran out. Start again.');
    }
  }

  idle();
  return box;
}

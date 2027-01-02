// The account, wherever it is shown: in the panel under the header's person
// button (you-menu.js) and on Settings.
//
//   signed out   sign in with Google, GitHub or Apple (and back to `back`);
//                in the app, by a code approved on the website (app-link.js)
//   signed in    who, the level, signing out, adding another way to sign
//                in, the linked apps, deleting the account behind a typed
//                confirmation. In the app: who, signing out, and the way to
//                the website for the rest
//
// Built as MyOrdbok's is (its reader/more.js and workspace account pane).

import { h } from '../dom.js';
import * as account from '../account.js';
import { get, post, siteUrl } from '../api.js';
import { appSignIn } from './app-link.js';

/** Apple's logo, for its button (Apple's guidelines ask for it beside the words). */
const APPLE_LOGO = 'M16.37 12.58c-.03-2.68 2.19-3.97 2.29-4.03-1.25-1.82-3.19-2.07-3.88-2.1-1.65-.17-3.22.97-4.06.97-.84 0-2.13-.95-3.5-.92-1.8.03-3.46 1.05-4.39 2.66-1.87 3.25-.48 8.06 1.35 10.7.89 1.29 1.95 2.74 3.35 2.69 1.34-.05 1.85-.87 3.47-.87 1.62 0 2.08.87 3.5.84 1.45-.03 2.37-1.31 3.25-2.61 1.02-1.5 1.45-2.95 1.47-3.02-.03-.01-2.82-1.08-2.85-4.31zM13.7 4.71c.74-.9 1.24-2.14 1.1-3.38-1.07.04-2.36.71-3.12 1.61-.69.79-1.29 2.06-1.13 3.27 1.19.09 2.41-.61 3.15-1.5z';

function appleLogo() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ width: '16', height: '16', viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', APPLE_LOGO);
  svg.append(path);
  return svg;
}

const message = (err) => (err instanceof Error ? err.message : String(err));

/**
 * "Continue with …" links for the providers this site offers now, filled in
 * once known; Apple's in its own style. `which`: only these.
 */
function providerLinks(back, which = () => true) {
  const box = h('div', { class: 'you-providers' });
  account.providers().then(
    (all) => {
      const list = all.filter(which);
      box.replaceChildren(
        ...list.map((p) =>
          h('a', { class: p === 'apple' ? 'you-provider is-apple' : 'you-provider', href: account.signInHref(p, back) }, p === 'apple' ? appleLogo() : null, `Continue with ${account.PROVIDER_NAMES[p] ?? p}`)
        )
      );
      box.hidden = !list.length;
      if (!all.length) {
        box.hidden = false;
        box.replaceChildren(h('p', { class: 'you-quiet' }, 'Signing in is not available on this site yet.'));
      }
    },
    (err) => box.replaceChildren(h('p', { class: 'you-quiet', role: 'alert' }, message(err)))
  );
  return box;
}

function signIn(back) {
  return h(
    'div',
    { class: 'you-head' },
    h('strong', null, 'Sign in'),
    h('p', null, 'To take part under your name: answers, likes and suggestions. Reading and searching never need an account.'),
    providerLinks(back),
    h('p', { class: 'you-quiet you-fine' }, 'The same verified email through any of them is the same account. ', h('a', { href: '/privacy#accounts-and-signing-in' }, 'Privacy'), ' · ', h('a', { href: '/terms' }, 'Terms'))
  );
}

function signOutButton() {
  const b = h('button', { type: 'button', class: 'you-signout' }, 'Sign out');
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      await account.signOut();
      // A whole reload: every view starts again signed out.
      location.reload();
    } catch (err) {
      b.disabled = false;
      b.title = message(err);
    }
  });
  return b;
}

/** Deleting the account, behind a typed confirmation. */
function deletion(me) {
  const expected = me.email ?? 'DELETE';
  const field = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': 'you-delete-help' });
  const go = h('button', { type: 'submit', class: 'you-delete-go', disabled: true }, 'Delete the account');
  const result = h('p', { class: 'you-delete-result', role: 'alert' });
  field.addEventListener('input', () => {
    go.disabled = field.value.trim().toLowerCase() !== expected.toLowerCase();
  });
  const form = h(
    'form',
    { class: 'you-delete-form' },
    h('p', { id: 'you-delete-help' }, 'Removes the account and its sign-ins from zotune. Bookmarks, likes and the dictionary kept on this device stay on this device. This cannot be undone.'),
    h('label', null, `Type ${expected} to confirm`, field),
    go,
    result
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    go.disabled = true;
    try {
      await account.deleteAccount(field.value.trim());
      location.assign('/');
    } catch (err) {
      go.disabled = false;
      result.textContent = message(err);
    }
  });
  return h('details', { class: 'you-delete' }, h('summary', null, 'Delete the account'), form);
}

/** Adding another way to sign in: each is linked to this account. Nothing when every provider offered is linked. */
function also(me, back) {
  const appleOnly = me.providers.length === 1 && me.providers[0] === 'apple';
  const note = h(
    'p',
    { class: 'you-quiet' },
    appleOnly
      ? 'This account signs in with Apple only. With Google or GitHub added too, it stays yours should Sign in with Apple ever end here.'
      : 'Also sign in with these: each is linked to this account.'
  );
  const links = providerLinks(back, appleOnly ? (p) => p !== 'apple' : (p) => !me.providers.includes(p));
  const box = h('div', { class: 'you-also' }, note, links);
  // providerLinks hides itself when there is nothing to add; the note goes with it.
  new MutationObserver(() => {
    box.hidden = links.hidden;
  }).observe(links, { attributes: true, attributeFilter: ['hidden'] });
  return box;
}

function signedIn(me, back) {
  return h(
    'div',
    { class: 'you-head you-me' },
    h(
      'div',
      { class: 'you-who' },
      me.avatar_url ? h('img', { src: me.avatar_url, alt: '', width: 52, height: 52, referrerpolicy: 'no-referrer' }) : h('span', { class: 'you-face' }, me.name.slice(0, 1).toUpperCase()),
      h('div', null, h('strong', null, me.name), h('span', null, [me.email, account.roleName(me.role)].filter(Boolean).join(' · '))),
      signOutButton()
    ),
    h('p', { class: 'you-quiet' }, `Signs in with ${me.providers.map((p) => account.PROVIDER_NAMES[p] ?? p).join(', ')}.`),
    ...(account.inApp()
      ? [h('a', { class: 'you-workspace', href: siteUrl('/workspace'), target: '_blank', rel: 'noopener' }, 'Open the workspace on zotune.com'), h('p', { class: 'you-quiet' }, 'Other ways to sign in, the linked apps and deleting the account are on zotune.com, under Settings.')]
      : [h('a', { class: 'you-workspace', href: '/workspace' }, 'Open the workspace'), also(me, back), devices(), deletion(me)])
  );
}

const DEVICE_NAMES = { android: 'An Android phone or tablet', ios: 'An iPhone or iPad', desktop: 'A computer' };

/** The apps linked to the account, each to be signed out from here. Nothing is shown with none. */
function devices() {
  const box = h('div', { class: 'you-devices', hidden: true });
  const draw = async () => {
    const { devices: list } = await get('/api/devices');
    box.hidden = list.length === 0;
    box.replaceChildren(
      h('strong', null, 'Linked apps'),
      h(
        'ul',
        null,
        list.map((d) => {
          const remove = h('button', { type: 'button', class: 'link-btn' }, 'Sign it out');
          const line = h('li', null, h('span', null, DEVICE_NAMES[d.device] ?? d.device, h('small', null, ` linked ${new Date(d.created_at * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`)), remove);
          remove.addEventListener('click', async () => {
            remove.disabled = true;
            try {
              await post(`/api/devices/${d.id}/remove`);
              await draw();
            } catch (err) {
              remove.disabled = false;
              line.append(h('small', { class: 'is-error', role: 'alert' }, ` ${message(err)}`));
            }
          });
          return line;
        })
      )
    );
  };
  draw().catch((err) => console.warn('zotune: the linked apps were not read:', message(err)));
  return box;
}

/**
 * The account card. `back`: the path a sign-in returns to. `error`: a notice
 * for a sign-in that failed (account.signInError), shown above the card.
 */
export function accountCard({ back, error = null }) {
  const box = h('div', { class: 'you-account' });
  const alert = error ? h('p', { class: 'you-alert', role: 'alert' }, error) : null;
  box.append(h('p', { class: 'you-quiet' }, 'Loading…'));
  const draw = () => account.member().then(
    (me) => box.replaceChildren(...[alert, me ? signedIn(me, back) : account.inApp() ? appSignIn(draw) : signIn(back)].filter(Boolean)),
    (err) => box.replaceChildren(...[alert, h('div', { class: 'you-head' }, h('strong', null, 'Account'), h('p', { role: 'alert' }, `The account could not be read: ${message(err)}`))].filter(Boolean))
  );
  draw();
  return box;
}

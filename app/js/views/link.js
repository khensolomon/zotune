// /link?code=ABCD-EFGH: where a member, signed in on the website, approves
// the app that shows that code (worker/routes/link.js). Laid out as
// MyOrdbok's page of the same name.
//
//   signed out   the sign-in, coming back here with the code kept
//   signed in    the code (filled from the address, or typed), which kind of
//                device asks, and Link this device / Not me
//
// The page belongs to the website: in the app it only says so.

import { h, icon, mount } from '../dom.js';
import * as account from '../account.js';
import { get, post } from '../api.js';
import { accountCard } from '../components/account-card.js';

const PHONE = ['M8 3.5h8a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5z', 'M11 17.5h2'];
const COMPUTER = ['M4 5.500h16v10H4z', 'M9 19.500h6', 'M12 15.500v4'].map((d) => d.replace(/\.500/g, '.5'));
const CHECK = ['M5 12.5l4.5 4.5L19 7.5'];
const CROSS = ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'];
const DEVICE_NAMES = { android: 'An Android phone or tablet', ios: 'An iPhone or iPad', desktop: 'A computer' };

const letters = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
/** "ABCDEFGH" → "ABCD-EFGH"; shorter input is left as typed so far. */
export const dashed = (raw) => (raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw);
const message = (err) => (err instanceof Error ? err.message : String(err));

export default {
  nav: null,
  layout: 'page',
  title: 'Link the app',
  async render(root) {
    const query = new URLSearchParams(location.search);
    const given = letters(query.get('code') ?? '');
    const shown = given.length === 8 ? dashed(given) : '';
    // Opened in the iOS app's sign-in sheet: an answer ends the sheet on zotune://linked.
    const sheet = query.get('sheet') === '1';
    const card = h('div', { class: 'link-card' });
    mount(root, h('div', { class: 'page' }, h('section', { class: 'doc link' }, h('h1', null, 'Link the app'), card)));

    if (account.inApp()) {
      card.append(h('div', { class: 'link-mark', 'aria-hidden': 'true' }, icon(PHONE)), h('h2', null, 'On the website'), h('p', { class: 'link-lead' }, 'A code is approved on zotune.com, not in the app: open Settings here and choose Sign in.'), h('p', null, h('a', { href: '/settings#account' }, 'Settings')));
      return;
    }
    const me = await account.member({ fresh: true });
    if (!me) {
      card.append(
        h('div', { class: 'link-mark', 'aria-hidden': 'true' }, icon(PHONE)),
        h('h2', null, 'Link the app'),
        h('p', { class: 'link-lead' }, 'Sign in to link the Zotune app on your phone, tablet or computer to your account.'),
        shown ? h('p', { class: 'link-code-still' }, h('span', null, 'The code the app shows'), h('b', null, shown)) : null,
        accountCard({ back: `/link${shown ? `?code=${shown}${sheet ? '&sheet=1' : ''}` : ''}`, error: account.signInError(query.get('error'), query.get('missing')) })
      );
      return;
    }

    const field = h('input', { type: 'text', class: 'link-code-field', value: shown, maxlength: 9, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD-EFGH', 'aria-label': 'The code the app shows' });
    const asking = h('div', { class: 'link-asking', role: 'status' });
    const result = h('p', { class: 'link-result', role: 'alert' });
    const approve = h('button', { type: 'button', class: 'btn primary link-approve', disabled: true }, 'Link this device');
    const deny = h('button', { type: 'button', class: 'btn link-deny', disabled: true }, 'Not me: cancel');
    let ready = '';

    const check = async () => {
      const code = letters(field.value);
      ready = '';
      approve.disabled = deny.disabled = true;
      result.textContent = '';
      asking.replaceChildren();
      if (code.length !== 8) return;
      asking.replaceChildren(h('p', { class: 'link-quiet' }, 'Checking the code…'));
      try {
        const ask = await get(`/api/link/code/${code}`);
        ready = code;
        asking.replaceChildren(
          h('div', { class: 'link-device' }, h('span', { class: 'link-device-icon', 'aria-hidden': 'true' }, icon(ask.device === 'desktop' ? COMPUTER : PHONE)), h('p', null, h('strong', null, DEVICE_NAMES[ask.device] ?? ask.device), ` asks to use Zotune as ${me.name}.`)),
          h('p', { class: 'link-quiet link-warn' }, 'Link it only if it is yours and in your hand now, showing this code.')
        );
        approve.disabled = deny.disabled = false;
      } catch (err) {
        asking.replaceChildren();
        result.textContent = message(err);
      }
    };
    field.addEventListener('input', () => {
      const raw = letters(field.value);
      field.value = dashed(raw);
      if (raw.length === 8) check();
      else {
        ready = '';
        approve.disabled = deny.disabled = true;
        asking.replaceChildren();
      }
    });

    const answer = async (yes) => {
      if (!ready) return;
      approve.disabled = deny.disabled = field.disabled = true;
      try {
        await post(`/api/link/code/${ready}`, { approve: yes });
        if (sheet) {
          location.assign(`zotune://linked?approved=${yes ? 1 : 0}`);
          return;
        }
        card.replaceChildren(
          h('div', { class: yes ? 'link-mark is-done' : 'link-mark', 'aria-hidden': 'true' }, icon(yes ? CHECK : CROSS)),
          h('h2', null, yes ? 'Linked' : 'Cancelled'),
          h('p', { class: 'link-lead' }, yes ? `Go back to the app: it is signed in as ${me.name}.` : 'The device was not linked.'),
          h('p', { class: 'link-quiet' }, 'Linked apps are listed with your account, where each can be signed out. ', h('a', { href: '/settings#account' }, 'Account'))
        );
      } catch (err) {
        field.disabled = false;
        approve.disabled = deny.disabled = false;
        result.textContent = message(err);
      }
    };
    approve.addEventListener('click', () => answer(true));
    deny.addEventListener('click', () => answer(false));

    card.append(
      h('p', { class: 'link-who' }, me.avatar_url ? h('img', { class: 'link-face', src: me.avatar_url, alt: '', referrerpolicy: 'no-referrer' }) : h('span', { class: 'link-face' }, me.name.slice(0, 1).toUpperCase()), h('span', null, `Signed in as ${me.name}.`)),
      h('h2', null, 'Link the app'),
      h('label', { class: 'link-code' }, h('span', null, 'The code the app shows'), field),
      asking,
      h('div', { class: 'link-actions' }, approve, deny),
      result
    );
    if (shown) check();
  }
};

// The workspace's Account (?s=account), as MyOrdbok's: who is signed in,
// linking another way to sign in, the apps linked to the account, signing
// out, and deleting the account behind a typed confirmation.

import { ago, getJSON, h, list, postJSON, t } from './mo.js';
import * as account from '../account.js';
import { navigate } from '../router.js';

const DEVICE_NAMES = { android: 'An Android phone or tablet', ios: 'An iPhone or iPad', desktop: 'A computer' };
const roleName = (role) => account.roleName(role);

/** The sign-in links, for the providers `which` lets through; back to `back` once signed in. */
function providerLinks(cls, back, which = () => true) {
  const box = h('div', { class: 'ws-providers' });
  account.providers().then(
    (all) => {
      const offered = all.filter(which);
      box.hidden = !offered.length;
      box.replaceChildren(...offered.map((p) => h('a', { class: p === 'apple' ? `${cls} is-apple` : cls, href: account.signInHref(p, back) }, t('Continue with {name}', { name: account.PROVIDER_NAMES[p] ?? p }))));
    },
    (err) => box.replaceChildren(h('p', { class: 'ws-quiet', role: 'alert' }, err instanceof Error ? err.message : String(err)))
  );
  return box;
}

export function accountPane(me, alert) {
  const out = (h('button', { type: 'button', class: 'ws-secondary' }, t('Sign out')));
  const note = h('p', { class: 'ws-result', role: 'status' });
  out.addEventListener('click', async () => {
    out.disabled = true;
    try {
      await account.signOut();
      navigate('/');
    } catch (err) {
      out.disabled = false;
      note.textContent = err instanceof Error ? err.message : String(err);
    }
  });
  const appleOnly = me.providers.length === 1 && me.providers[0] === 'apple';
  return [h(
    'main',
    { class: 'ws-main ws-account', 'aria-label': t('Account') },
    h(
      'div',
      { class: 'ws-work' },
      h('header', { class: 'ws-account-head' }, me.avatar_url ? h('img', { src: me.avatar_url, alt: '', width: 56, height: 56, referrerpolicy: 'no-referrer' }) : null, h('div', null, h('h1', null, me.name), me.email ? h('p', { class: 'ws-quiet' }, me.email) : null)),
      alert,
      h('dl', { class: 'ws-facts' }, h('dt', null, t('Role')), h('dd', null, roleName(me.role)), h('dt', null, t('Signs in with')), h('dd', null, list(me.providers.map((p) => account.PROVIDER_NAMES[p] ?? p)) || '—')),
      appleOnly
        ? h(
            'section',
            { class: 'ws-card ws-another-way', role: 'note' },
            h('h2', null, t('Add another way to sign in')),
            h('p', null, t('This account signs in with Apple only. With Google or GitHub added too, it stays yours should Sign in with Apple ever end here.')),
            providerLinks('ws-provider', '/workspace?s=account', (p) => p !== 'apple'),
          )
        : h(
            'div',
            { class: 'ws-also' },
            h('p', { class: 'ws-quiet' }, t('Also sign in with these: each is linked to this account.')),
            providerLinks('ws-provider', '/workspace?s=account', (p) => !me.providers.includes(p)),
          ),
      linkedDevices(),
      h('p', null, h('a', { href: '/privacy' }, t('What is stored')), ' · ', h('a', { href: '/terms' }, t('Terms of Use')), ' · ', h('a', { href: '/credits' }, t('Credits')), ' · ', h('a', { href: '/contact' }, t('Contact'))),
      out,
      note,
      deletion(me),
    ),
  )];
}

/** The Zotune app on each device linked to this account, each removable; hidden while there is none. */
function linkedDevices() {
  const rows = h('ul', { class: 'ws-devices' });
  const box = h('section', { class: 'ws-card ws-linked', hidden: true }, h('h2', null, t('Linked devices')), h('p', { class: 'ws-quiet' }, t('The Zotune app, signed in as this account. Removing one signs it out.')), rows);
  getJSON('/api/devices')
    .then((body) => {
      rows.replaceChildren(
        ...body.devices.map((d) => {
          const remove = (h('button', { type: 'button', class: 'ws-secondary' }, t('Remove')));
          const row = h('li', null, h('span', null, h('strong', null, DEVICE_NAMES[d.device] ?? d.device), ' ', h('span', { class: 'ws-quiet' }, t('linked {when}', { when: ago(d.created_at) }))), remove);
          remove.addEventListener('click', async () => {
            remove.disabled = true;
            try {
              await postJSON(`/api/devices/${d.id}/remove`, {});
              row.remove();
              box.hidden = !rows.children.length;
            } catch (err) {
              remove.disabled = false;
              row.append(h('span', { class: 'ws-result', role: 'alert' }, err instanceof Error ? err.message : String(err)));
            }
          });
          return row;
        }),
      );
      box.hidden = !body.devices.length;
    })
    .catch((err) => {
      box.hidden = false;
      rows.replaceChildren(h('li', { class: 'ws-quiet' }, err instanceof Error ? err.message : String(err)));
    });
  return box;
}

/** Deleting the account, behind a typed confirmation. */
function deletion(me) {
  const expected = me.email ?? 'DELETE';
  const field = (h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'ws-delete-help' }));
  const go = (h('button', { type: 'submit', class: 'ws-danger', disabled: true }, t('Delete the account')));
  const result = h('p', { class: 'ws-result', role: 'alert' });
  field.addEventListener('input', () => (go.disabled = field.value.trim().toLowerCase() !== expected.toLowerCase()));
  const form = h(
    'form',
    { class: 'ws-delete' },
    h('p', { id: 'ws-delete-help' }, t('Removes the sign-ins, likes, answers, comments, messages and suggestions still waiting. Suggestions already reviewed stay in the dictionary’s history as “Former member”. This cannot be undone.')),
    h('label', { class: 'ws-field' }, t('Type {text} to confirm', { text: expected }), field),
    go,
    result,
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    go.disabled = true;
    try {
      await account.deleteAccount(field.value.trim());
            navigate('/');
    } catch (err) {
      go.disabled = false;
      result.textContent = err instanceof Error ? err.message : String(err);
    }
  });
  return h('details', { class: 'ws-danger-zone' }, h('summary', null, t('Delete the account')), form);
}

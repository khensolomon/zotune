// Site settings (?s=settings), for admins: worker/lib/settings.js holds the
// known keys, their defaults and their checks. Each one takes effect as soon
// as it is saved, without a release. As MyOrdbok's Settings.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { day } from './format.js';

const ON_OFF = [
  ['on', 'On'],
  ['off', 'Off']
];

/** What the page calls each setting, and its choices; grouped as the site is. */
export const GROUPS = Object.freeze([
  [
    'Site',
    {
      'site.readonly': {
        title: 'Read-only',
        about: 'Pauses every change. Reading, searching and signing in go on, and this setting can always be turned back.',
        choices: [
          ['off', 'Off'],
          ['on', 'On: read-only']
        ]
      }
    }
  ],
  [
    'Accounts',
    {
      'signup.open': { title: 'New accounts', about: 'Whether a sign-in may create a new account. Members who have one still sign in.', choices: [['on', 'Open'], ['off', 'Closed']] },
      'signin.apple': {
        title: 'Sign in with Apple',
        about: 'For everyone; for accounts that already use it (no new Apple accounts or links); or not offered.',
        choices: [
          ['on', 'On'],
          ['existing', 'Existing accounts only'],
          ['off', 'Off']
        ]
      }
    }
  ]
]);

const message = (err) => (err instanceof Error ? err.message : String(err));

function settingRow(key, known, stored, redraw) {
  const result = h('small', { class: 'ws-result', role: 'status' }, stored.updated_at ? `Changed ${day(stored.updated_at)}` : 'At its default');
  const choices = known.choices ?? ON_OFF;
  const buttons = choices.map(([value, label]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(stored.value === value) }, label);
    b.addEventListener('click', async () => {
      if (stored.value === value) return;
      result.textContent = 'Saving…';
      try {
        const body = await post('/api/workspace/settings', { key, value });
        redraw(body.settings);
      } catch (err) {
        result.textContent = message(err);
      }
    });
    return b;
  });
  return h('div', { class: 'ws-line' }, h('span', null, known.title, h('small', null, known.about), result), h('div', { class: 'seg', role: 'group', 'aria-label': known.title }, buttons));
}

export async function settingsPane() {
  const box = h('div', { class: 'ws-work ws-settings' });
  const draw = (settings) => {
    const stored = new Map(settings.map((s) => [s.key, s]));
    const named = new Set(GROUPS.flatMap(([, keys]) => Object.keys(keys)));
    const unnamed = settings.filter((s) => !named.has(s.key));
    const parts = [
      h('header', { class: 'ws-head' }, h('h1', null, 'Settings'), h('p', { class: 'ws-quiet' }, 'Each takes effect as soon as it is chosen, on beta and live alike.')),
      ...GROUPS.map(([title, keys]) =>
        h(
          'section',
          { class: 'ws-block' },
          h('h2', { class: 'ws-block-title' }, title),
          h('div', { class: 'ws-lines' }, Object.entries(keys).map(([key, known]) => {
            const s = stored.get(key);
            if (!s) throw new Error(`The site has no setting ${key}; the page and the Worker are of different versions.`);
            return settingRow(key, known, s, draw);
          }))
        )
      ),
      // A setting the Worker knows and this page does not name yet is still shown, never hidden.
      unnamed.length ? h('section', { class: 'ws-block' }, h('h2', { class: 'ws-block-title' }, 'Other'), h('div', { class: 'ws-lines' }, unnamed.map((s) => h('div', { class: 'ws-line' }, h('span', null, s.key, h('small', null, s.about)), h('code', null, JSON.stringify(s.value)))))) : null
    ];
    box.replaceChildren(...parts.filter(Boolean));
  };
  draw((await get('/api/workspace/settings')).settings);
  return box;
}

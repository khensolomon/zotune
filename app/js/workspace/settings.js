// Site settings (?s=settings), for admins, as MyOrdbok's:
// worker/lib/settings.js holds the known keys, their defaults and their
// checks. Each one takes effect as soon as it is saved, without a release:
// switches that start, stop or pause a part of the site, and a few numbers.
// Grouped as the site is.

import { getJSON, h, mark, postJSON, shortDate, t } from './mo.js';
import { fitLinks } from './list-bar.js';

const ON_OFF = [
  ['on', mark('On')],
  ['off', mark('Off')]
];
const OPEN_CLOSED = [
  ['on', mark('Open')],
  ['off', mark('Closed')]
];

/** What the page calls each setting, what it does, and its choices; grouped as the site is. */
export const GROUPS = Object.freeze([
  [
    mark('Site'),
    {
      'site.readonly': {
        title: mark('Read-only'),
        about: mark('Pauses every change: likes, answers, suggestions, comments, messages and reviews. Reading, searching and signing in go on, and this setting can always be turned back. Pair it with a maintenance notice.'),
        choices: [
          ['off', mark('Off')],
          ['on', mark('On: read-only')]
        ]
      }
    }
  ],
  [
    mark('Members'),
    {
      'signup.open': { title: mark('New accounts'), about: mark('Whether signing in may create a new account. Members who have one still sign in. Close it if fake accounts appear.'), choices: OPEN_CLOSED },
      'signin.apple': {
        title: mark('Sign in with Apple'),
        about: mark('Existing accounts only: members who already sign in with Apple still do, and no new account or link uses Apple; the step before switching it off, so nobody is locked out.'),
        choices: [
          ['on', mark('On')],
          ['existing', mark('Existing accounts only')],
          ['off', mark('Off')]
        ]
      }
    }
  ],
  [
    mark('Contributions'),
    {
      'comments.open': { title: mark('Comments'), about: mark('Open: members comment. Closed: comments show, but no new ones.'), choices: OPEN_CLOSED }
    }
  ],
  [
    mark('Apps'),
    {
      'app.min': {
        title: mark('Oldest app build still served'),
        about: mark('An Android, iOS or desktop app below this build number is asked to update, over everything, and cannot be used until it does. The build is the last number of a version: 25 of 27.01.02.25. Raise it only when an old build can no longer work with the site.'),
        number: { min: 1, max: 2100000000, unit: mark('build'), zero: mark('0 serves every build') }
      }
    }
  ],
  [
    mark('Counting use'),
    {
      'usage.counting': { title: mark('Count the app’s use'), about: mark('Whether devices send plain numbers of what they did (the Overview’s Use cards). Off: the site keeps nothing and the pages stop sending. Nothing names a reader or a device either way.'), choices: ON_OFF },
      'usage.live': { title: mark('Reading now'), about: mark('Whether devices pulse while in front, for the Overview’s Reading now card. Off: the daily counts go on without it.'), choices: ON_OFF },
      'usage.pulse': {
        title: mark('Seconds between pulses'),
        about: mark('How often a device in front says so. More often: a sharper Reading now card, more points written.'),
        choices: [
          [30, '30'],
          [60, '60'],
          [120, '120']
        ]
      },
      'usage.staff': {
        title: mark('Admins’ and owners’ devices'),
        about: mark('Whether the devices of signed-in admins and owners count. Skipped keeps testing out of the numbers.'),
        choices: [
          ['skipped', mark('Skipped')],
          ['counted', mark('Counted')]
        ]
      },
      'usage.city': { title: mark('Cities'), about: mark('Whether Cloudflare’s estimate of the city is kept with the country. Off: the country only.'), choices: ON_OFF },
      'usage.keep': {
        title: mark('Keep the daily totals'),
        about: mark('How long the day-by-day totals stay; the hourly rollup removes older ones.'),
        choices: [
          ['forever', mark('Forever')],
          ['2y', mark('Two years')],
          ['1y', mark('One year')]
        ]
      }
    }
  ]
]);

export async function settingsPane() {
  const main = h('main', { class: 'ws-main ws-account ws-settings', 'aria-label': t('Settings') });
  const { settings } = await getJSON('/api/workspace/settings');
  const byKey = new Map(settings.map((s) => [s.key, (s)]));
  const known = new Set(GROUPS.flatMap(([, g]) => Object.keys(g)));
  const missing = settings.filter((s) => !known.has(s.key)).map((s) => s.key);
  if (missing.length) throw new Error(`The workspace has no form for the setting ${missing.join(', ')}`);

  // A warning on top while the site is read-only: easy to forget once set.
  const banner = h('p', { class: 'ws-settings-banner', role: 'status', hidden: byKey.get('site.readonly')?.value !== 'on' }, t('The site is read-only: nobody can like, answer, suggest, comment or send messages until it is turned off below.'));
  const onChange = (key, value) => {
    if (key === 'site.readonly') banner.hidden = value !== 'on';
  };
  const jump = fitLinks(h(
    'nav',
    { class: 'ws-settings-jump', 'aria-label': t('Groups') },
    GROUPS.map(([group]) => h('a', { href: `#set-${group.toLowerCase()}` }, t(group))),
  ));
  const cards = GROUPS.map(([group, items]) =>
    h(
      'section',
      { class: 'ws-settings-card', id: `set-${group.toLowerCase()}`, 'aria-labelledby': `set-${group.toLowerCase()}-h` },
      h('h2', { id: `set-${group.toLowerCase()}-h` }, t(group)),
      Object.entries(items).map(([key, k]) => {
        const s = byKey.get(key);
        if (!s) throw new Error(`The site has no setting ${key}`);
        return row(s, k, onChange);
      }),
    ),
  );
  main.append(
    h(
      'div',
      { class: 'ws-work ws-settings-page' },
      h('header', { class: 'ws-settings-head' }, h('h1', null, t('Settings')), h('p', null, t('Each change takes effect at once, for everyone; no release needed. A dot marks a setting that is not at its default.'))),
      banner,
      jump,
      h('div', { class: 'ws-settings-cards' }, cards),
    ),
  );
  // Jumping to a group scrolls the work area, not the page.
  jump.addEventListener('click', (e) => {
    const a = (e.target).closest('a');
    if (!a || a.closest('.ws-more-panel')) return;
    e.preventDefault();
    main.querySelector((a.getAttribute('href')))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  return [main];
}

/**
 * One setting: what it is and does on the left, its control on the right.
 */
function row(s, k, onChange) {
  const note = h('span', { class: 'ws-set-note', role: 'status' });
  const when = h('span', { class: 'ws-set-when' }, s.updated_at ? t('Changed {date}', { date: shortDate(new Date(s.updated_at * 1000), { year: true }) }) : t('The default'));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const dot = h('span', { class: 'ws-set-dot', title: t('Not the default'), hidden: same(s.value, s.fallback) });
  /** Saves a value; the control shows it once the site has it. */
  const save = async (v, undo) => {
    note.textContent = t('Saving…');
    note.className = 'ws-set-note';
    try {
      await postJSON('/api/workspace/settings', { key: s.key, value: v });
      s.value = v;
      note.textContent = t('Saved');
      note.classList.add('ws-set-ok');
      when.textContent = t('Changed {date}', { date: shortDate(new Date(), { year: true }) });
      dot.hidden = same(v, s.fallback);
      onChange(s.key, v);
      setTimeout(() => note.textContent === t('Saved') && (note.textContent = ''), 2500);
    } catch (err) {
      note.textContent = err instanceof Error ? err.message : String(err);
      note.classList.add('ws-set-error');
      undo();
    }
  };
  const control = k.where ? h('a', { class: 'ws-set-where', href: k.where.href }, `${t(k.where.label)} →`) : k.number ? numberControl(s, k, save) : toggleable(k) ? toggleControl(s, k, save) : choiceControl(s, k, save);
  return h(
    'div',
    { class: 'ws-set' },
    h('div', { class: 'ws-set-text' }, h('h3', null, dot, t(k.title)), h('p', null, t(k.about), k.number?.zero ? ` ${t(k.number.zero)}.` : ''), h('p', { class: 'ws-set-meta' }, when, note)),
    h('div', { class: 'ws-set-control' }, control),
  );
}

/** Two choices, on and off: a switch. */
const toggleable = (k) => k.choices?.length === 2 && k.choices.every(([v]) => v === 'on' || v === 'off');

function toggleControl(s, k, save) {
  const label = (v) => t((k.choices?.find(([c]) => c === v))[1]);
  const state = h('span', { class: 'ws-set-state' }, label(String(s.value)));
  const sw = (h('button', { type: 'button', role: 'switch', class: `ws-switch${s.key === 'site.readonly' ? ' ws-switch-danger' : ''}`, 'aria-checked': String(s.value === 'on'), 'aria-label': t(k.title) }));
  sw.addEventListener('click', async () => {
    const before = String(s.value);
    const next = before === 'on' ? 'off' : 'on';
    sw.setAttribute('aria-checked', String(next === 'on'));
    state.textContent = label(next);
    sw.disabled = true;
    await save(next, () => {
      sw.setAttribute('aria-checked', String(before === 'on'));
      state.textContent = label(before);
    });
    sw.disabled = false;
  });
  return h('div', { class: 'ws-set-toggle' }, state, sw);
}

function choiceControl(s, k, save) {
  const buttons = (k.choices).map(([v, text]) => {
    const b = (h('button', { type: 'button', role: 'radio', 'aria-checked': String(s.value === v) }, t(text)));
    b.addEventListener('click', async () => {
      if (s.value === v) return;
      const before = s.value;
      const pick = (x) => buttons.forEach((o, i) => o.setAttribute('aria-checked', String((k.choices)[i][0] === x)));
      pick(v);
      buttons.forEach((o) => (o.disabled = true));
      await save(v, () => pick(before));
      buttons.forEach((o) => (o.disabled = false));
    });
    return b;
  });
  return h('div', { class: 'ws-set-choices', role: 'radiogroup', 'aria-label': t(k.title) }, buttons);
}

/**
 * A number, saved when it is left or Enter is pressed.
 */
function numberControl(s, k, save) {
  const n = (k.number);
  const input = (h('input', { type: 'number', inputmode: 'numeric', min: n.zero ? 0 : n.min, max: n.max, step: 1, value: String(s.value), 'aria-label': t(k.title) }));
  const commit = () => {
    if (input.value === String(s.value) || input.value === '') {
      input.value = String(s.value);
      return;
    }
    const before = String(s.value);
    save(Number(input.value), () => (input.value = before));
  };
  input.addEventListener('change', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') {
      input.value = String(s.value);
      input.blur();
    }
  });
  return h('label', { class: 'ws-set-number' }, input, h('span', null, t(n.unit)));
}

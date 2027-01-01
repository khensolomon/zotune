import { h, mount } from '../dom.js';
import { data, onStatus } from '../search-client.js';
import { definitionPath } from '../router.js';
import * as actions from '../actions.js';
import { appVersion } from '../version.js';
import { member, signInError } from '../account.js';
import { accountCard } from '../components/account-card.js';
import { counting, setCounting } from '../used.js';
import { offlineBlock } from '../workspace/offline.js';

const bridge = window.zotune;

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const THEMES = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark']
];

const OUTBOX_LABEL = {
  bookmark: (p) => (p.on ? 'Bookmarked' : 'Removed bookmark'),
  like: (p) => (p.on ? 'Liked' : 'Removed like'),
  vote: (p) => (p.value ? `${p.kind === 'helpful' ? 'Helpful' : 'Correct'}: ${p.value}` : `Cleared ${p.kind} answer`),
  proposal: () => 'Suggested a change'
};

function themeChooser() {
  const control = window.zotuneTheme;
  if (!control) return h('p', { class: 'empty' }, 'Theme control is not available.');
  const buttons = THEMES.map(([value, label]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(control.get() === value) }, label);
    b.addEventListener('click', () => {
      control.set(value);
      buttons.forEach((x, i) => x.setAttribute('aria-pressed', String(THEMES[i][0] === value)));
    });
    return b;
  });
  return h('div', { class: 'setting' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Theme' }, buttons), h('p', { class: 'meta-line' }, 'Auto follows the setting of this device.'));
}

function markList(items, emptyText) {
  if (!items.length) return h('p', { class: 'empty' }, emptyText);
  return h('ul', { class: 'list' }, items.map((m) => h('li', null, h('a', { class: 'w', href: definitionPath(m.word), lang: 'ctd' }, m.word), h('span', { class: 'm' }, new Date(m.at).toLocaleDateString()))));
}

/** Send usage counts: on until turned off, kept on this device (used.js). */
function countsSwitch() {
  const sw = h('button', { type: 'button', role: 'switch', class: 'ws-switch', 'aria-checked': String(counting()), 'aria-labelledby': 'counts-label' });
  sw.addEventListener('click', () => {
    setCounting(!counting());
    sw.setAttribute('aria-checked', String(counting()));
  });
  return h(
    'div',
    { class: 'ws-line setting-line' },
    h('span', { id: 'counts-label' }, 'Send usage counts', h('small', null, 'Plain numbers of how zotune is used (entries opened, features used, minutes), and the words looked up with whether they were found. Nothing that names this device or its reader. ', h('a', { href: '/privacy' }, 'Privacy'))),
    sw
  );
}


export default {
  nav: null,
  layout: 'page',
  title: 'Settings',
  async render(root) {
    let stopStatus = null;
    let waitingForDictionary = false;
    const draw = async () => {
      const [info, bookmarks, likes, outbox, version] = await Promise.all([
        // The dictionary may still be downloading (a first visit, or coming
        // back from a sign-in): the page is shown without it, and drawn
        // again when it is there.
        Promise.race([data.info(), new Promise((resolve) => setTimeout(() => resolve(null), 200))]),
        actions.marks('bookmark'),
        actions.marks('like'),
        actions.outbox(),
        (async () => appVersion())().catch((err) => ({ error: err.message }))
      ]);
      const query = new URLSearchParams(location.search);
      const proposals = outbox.filter((o) => o.type === 'proposal');
      const signedIn = Boolean(await member().catch(() => null));
      const stat = (value, label) => h('div', { class: 'stat' }, h('b', null, String(value)), h('span', null, label));
      const has = (tier) => info.tiers.includes(tier);
      if (!info && !waitingForDictionary) {
        waitingForDictionary = true;
        data.info().then(
          () => {
            waitingForDictionary = false;
            if (root.isConnected) draw();
          },
          (err) => console.error(err)
        );
      }
      mount(
        root,
        h(
          'div',
          { class: 'page' },
          h(
            'div',
            { class: 'doc settings' },
            h('h1', null, 'Settings'),
            h('h2', { id: 'account' }, 'Account'),
            accountCard({ back: '/settings', error: signInError(query.get('error'), query.get('missing')) }),

            h('h2', { id: 'appearance' }, 'Appearance'),
            themeChooser(),

            h('h2', { id: 'counts' }, 'Usage counts'),
            bridge ? h('p', { class: 'meta-line' }, 'The app counts nothing and sends nothing.') : countsSwitch(),

            h('h2', { id: 'words' }, 'Your words'),
            h('h3', null, 'Bookmarks'),
            markList(bookmarks, 'Nothing bookmarked yet. Use the bookmark beside a word.'),
            h('h3', null, 'Liked'),
            markList(likes, 'Nothing liked yet.'),

            h('h2', { id: 'data' }, 'Dictionary on this device'),
            offlineBlock(info, draw),

            h('h2', { id: 'suggestions' }, 'Your suggestions'),
            proposals.length
              ? h(
                  'ul',
                  { class: 'list' },
                  [...proposals].reverse().map((p) => h('li', null, h('a', { class: 'w', href: `/workspace/entry/${encodeURIComponent(p.payload.entryId)}` }, p.payload.fields.word || p.payload.entryId), h('span', { class: 'm' }, new Date(p.at).toLocaleString())))
                )
              : h('p', { class: 'empty' }, 'No suggestions yet. Open any word and choose “Improve this entry”.'),
            h('h3', null, 'Waiting to be sent'),
            outbox.length
              ? [
                  h('p', { class: 'meta-line' }, bridge ? 'Sending from the app comes with linking it to an account.' : signedIn ? 'These go as soon as the site answers.' : 'Sign in above to send these.'),
                  h(
                    'ul',
                    { class: 'list' },
                    outbox.slice(-50).reverse().map((o) => {
                      const remove = h('button', { type: 'button', class: 'btn' }, 'Remove');
                      remove.addEventListener('click', () => actions.discard(o.id));
                      return h('li', null, h('span', null, (OUTBOX_LABEL[o.type] ?? (() => o.type))(o.payload), o.error ? h('small', { class: 'is-error' }, ` Not taken: ${o.error}`) : null), o.error ? remove : h('span', { class: 'm' }, new Date(o.at).toLocaleString()));
                    })
                  )
                ]
              : h('p', { class: 'empty' }, 'Nothing waiting.'),

            h('h2', { id: 'about' }, 'About this app'),
            version.error
              ? h('p', { class: 'loading-note is-error' }, `The version could not be read: ${version.error}`)
              : h(
                  'p',
                  { class: 'meta-line' },
                  `zotune v${version.version}, released ${version.date}. `,
                  h('a', { href: 'https://github.com/khensolomon/zotune/blob/master/CHANGELOG.md', target: '_blank', rel: 'noopener' }, 'What changed')
                )
          )
        )
      );
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    };
    await draw();
    const stopChange = actions.onChange(() => draw());
    let first = true;
    stopStatus = onStatus((s) => {
      // The current status arrives at once; only later changes redraw.
      if (first) {
        first = false;
        return;
      }
      if (s.state === 'ready' && root.isConnected) draw();
    });
    return () => {
      stopChange();
      stopStatus?.();
    };
  }
};

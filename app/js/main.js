// Boot: shell, routes, shared search bar, keyboard shortcuts.

import { startAppShell } from './app-shell.js';
import { route, start, match, navigate } from './router.js';
import { h, mount } from './dom.js';
import { logo } from './logo.js';
import { createHeader } from './components/header.js';
import { searchField, clearDim } from './components/search-field.js';
import home from './views/home.js';
import definition from './views/definition.js';
import about from './views/about.js';
import settings from './views/settings.js';
import { markdownPage } from './views/page.js';
import credits from './views/credits.js';
import editor from './views/editor.js';
import notFound from './views/not-found.js';
import workspace from './views/workspace.js';
import { removeLeftovers } from './leftovers.js';
import { startCounting } from './counting.js';
import { send } from './actions.js';
import { showNotices } from './notices.js';
import contact from './views/contact.js';
import link from './views/link.js';

const bridge = window.zotune;
// The apps (src-tauri/bridge.js): is-desktop or is-mobile, and the system's name.
if (bridge) document.documentElement.classList.add(`is-${bridge.kind}`, `platform-${bridge.platform}`);

const view = document.getElementById('view');
const footer = document.getElementById('footer');
const bar = document.getElementById('searchbar');
const header = createHeader(document.getElementById('topbar'));

route('/', home);
route('/definition', definition);
route('/definition/:word', definition);
route('/about', about);
route('/settings', settings);
route('/privacy', markdownPage('privacy', 'Privacy'));
route('/terms', markdownPage('terms', 'Terms'));
route('/cookies', markdownPage('cookies', 'Cookies'));
route('/credits', credits);
route('/contact', contact);
route('/link', link);
// Earlier addresses of the parts that Settings now holds.
const moved = (to) => ({ nav: null, layout: 'page', title: 'Settings', render: () => navigate(to, { replace: true }) });
route('/me', moved('/settings#words'));
route('/workspace', workspace);
route('/workspace/entry/:id', editor);

// Pinned logo + search bar for definition pages.
let barField = null;
function showBar(value, { hint = false, cycle = false } = {}) {
  barField = searchField({ size: 'md', value, hint, cycle });
  mount(
    bar,
    h(
      'div',
      { class: 'searchbar-row' },
      h('a', { class: 'logo', href: '/definition', 'aria-label': 'Zotune, how to use the dictionary' }, logo(30)),
      barField.el
    )
  );
  bar.hidden = false;
}

const raise = () => bar.classList.toggle('raised', window.scrollY > bar.offsetTop - 1 && window.scrollY > 0);
window.addEventListener('scroll', raise, { passive: true });

let cleanup = null;
let homeField = null;
let renderSeq = 0;

async function render({ path }) {
  const found = match(path);
  const v = found?.view ?? notFound;
  const params = found?.params ?? {};

  clearDim();
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  homeField = null;

  header.setActive(v.nav ?? null);
  // The workspace fills the window: the site's header and footer give way (app.css).
  document.body.dataset.layout = v.layout ?? 'page';
  if (v.layout === 'definition') showBar(params.word ?? '', { hint: !params.word, cycle: !params.word });
  else {
    bar.hidden = true;
    barField = null;
  }

  view.replaceChildren();
  const ctx = {
    setTitle: (t) => {
      document.title = t ? `${t} — Zotune` : 'Zotune: Zolai–English dictionary';
    },
    registerField: (f) => {
      homeField = f;
    },
    barField
  };
  ctx.setTitle(typeof v.title === 'function' ? v.title(params) : v.title);
  const mine = ++renderSeq;
  try {
    const done = await v.render(view, params, ctx);
    if (mine !== renderSeq) {
      if (typeof done === 'function') done();
      return;
    }
    cleanup = done;
  } catch (err) {
    if (mine !== renderSeq) return;
    console.error(err);
    mount(view, h('div', { class: 'page' }, h('div', { class: 'notice' }, h('h1', null, 'Something went wrong'), h('p', null, err.message))));
  }

  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  else window.scrollTo(0, 0);
  raise();
  if (v.layout === 'definition' && !params.word) barField?.focus();
}

removeLeftovers();
start(render);
// The site counts its own use (docs/usage.md), from the website and the apps alike.
startCounting();

// What waits in the outbox goes when a member is signed in (actions.js).
const sendOutbox = () => send().catch((err) => console.warn('zotune: not sent yet:', err.message));
sendOutbox();
window.addEventListener('online', sendOutbox);
document.addEventListener('zo:member', sendOutbox);

// Notices the site's admins scheduled (notices.js).
showNotices(view);

// "/" focuses search from anywhere outside a text field.
document.addEventListener('keydown', (e) => {
  // "/" outside a text field, or Ctrl K / ⌘ K from anywhere, as MyOrdbok.
  const combo = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
  const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
  if (!combo && !slash) return;
  const t = e.target;
  if (slash && t.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const f = barField ?? homeField;
  if (!f) return;
  e.preventDefault();
  f.focus({ chosen: true });
});

// Inside the app only: no zoom and a tap felt on a phone, and the update screen for an old build.
startAppShell();

// Deep links from the operating system (desktop shell only).
bridge?.onDeepLink?.((path) => navigate(path));

// Offline support on the web. The desktop shell serves files locally.
if (!bridge && 'serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('zotune: service worker not registered:', err.message));
}

// Notices (?s=notices), for admins, as MyOrdbok's: the site notices,
// scheduled ahead (worker/routes/notices.js). The list groups them by state:
// showing now, scheduled, ended. Choosing one, or New notice, opens the form
// beside it with a preview drawn by the same code the site uses.
//
// Times are entered and shown in this device's time zone and kept as Unix
// seconds; every visitor sees them in their own.

import { getJSON, h, mark, postJSON, shortDate, t } from './mo.js';
import { noticeBar } from '../notices.js';

/** "3 Jan 14:00–15:00", or both days when it ends on another. */
function windowText(starts, ends) {
  const a = new Date(starts * 1000);
  const b = new Date(ends * 1000);
  const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return a.toDateString() === b.toDateString() ? `${shortDate(a)} ${clock(a)}–${clock(b)}` : `${shortDate(a)} ${clock(a)} – ${shortDate(b)} ${clock(b)}`;
}

const KINDS = [
  ['maintenance', mark('Maintenance'), mark('A bar on every page, for work on the site that readers will notice.')],
  ['info', mark('Information'), mark('A bar on every page.')],
];
const TEXT_MAX = 280;
const LINK_MAX = 300;

const AUDIENCES = [
  ['everyone', mark('Everyone')],
  ['member', mark('Signed-in members')],
  ['editor', mark('Editors and admins')],
];

export async function noticesPane() {
  const main = h('main', { class: 'ws-main ws-overview ws-notices', 'aria-label': t('Notices') });
  const list = h('div', { class: 'ws-notice-list' });
  const editor = h('section', { class: 'ws-card ws-notice-editor', 'aria-label': t('Notice') });
  const fresh = (h('button', { type: 'button', class: 'ws-primary ws-new' }, t('New notice')));
  main.append(
    h(
      'div',
      { class: 'ws-work' },
      h('header', { class: 'ws-ov-head ws-notices-head' }, h('h1', null, t('Notices')), h('span', null, t('Maintenance and news, scheduled ahead.')), fresh),
      h('div', { class: 'ws-notices-grid' }, list, editor),
    ),
  );

  let notices = [];
  let now = 0;

  const load = async () => {
    ({ notices, now } = await getJSON('/api/workspace/notices'));
    // When each shows next: from its announcement (or start) until it ends.
    for (const n of notices) n.next = n.ends_at > now ? { shows: n.announce_at ?? n.starts_at, starts: n.starts_at, ends: n.ends_at } : null;
    drawList();
  };

    const choose = (id, reveal = false) => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('id', String(id));
    else url.searchParams.delete('id');
    history.replaceState(history.state, '', url);
    for (const b of list.querySelectorAll('[data-id]')) b.setAttribute('aria-current', String(Number((b).dataset.id) === id));
    editor.replaceChildren(...form(notices.find((n) => n.id === id) ?? null, async (saved) => {
      await load();
      choose(saved);
    }));
    if (reveal && editor.getBoundingClientRect().top > list.getBoundingClientRect().top + 40) editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const drawList = () => {
    const groups = [
      [t('Showing now'), notices.filter((n) => n.next && n.next.shows <= now)],
      [t('Scheduled'), notices.filter((n) => n.next && n.next.shows > now)],
      [t('Ended'), notices.filter((n) => !n.next)],
    ];
    const shown = groups.filter(([, g]) => g.length);
    list.replaceChildren(
      ...(shown.length
        ? shown.map(([title, g]) => h('section', { class: 'ws-card ws-notice-group' }, h('h2', null, title), h('ul', { class: 'ws-notice-rows' }, g.map((n) => h('li', null, row(n, now, () => choose(n.id, true)))))))
        : [h('div', { class: 'ws-card ws-notice-empty' }, h('p', null, t('No notices yet.')), h('p', { class: 'ws-quiet' }, t('A notice tells readers about maintenance or news. Schedule it once; it shows and goes by itself.')))]),
    );
  };

  fresh.addEventListener('click', () => choose(null, true));
  await load();
  const asked = Number(new URLSearchParams(location.search).get('id'));
  choose(notices.some((n) => n.id === asked) ? asked : null);
  return [main];
}

function row(n, now, onOpen) {
  const text = n.text;
  const when = n.next ?? { starts: n.starts_at, ends: n.ends_at };
  const live = n.next && n.next.shows <= now;
  const b = h(
    'button',
    { type: 'button', class: 'ws-notice-row', 'data-id': String(n.id), 'aria-current': 'false' },
    h('span', { class: `ws-notice-dot ws-notice-dot-${n.kind}`, 'aria-hidden': 'true' }),
    h('span', { class: 'ws-notice-main' }, h('span', { class: 'ws-notice-text' }, text), h('span', { class: 'ws-notice-meta' }, t(kindName(n.kind)), ' · ', windowText(when.starts, when.ends), n.audience !== 'everyone' ? ` · ${t(audienceName(n.audience))}` : '')),
    live ? h('span', { class: 'ws-notice-live' }, t('Live')) : '',
  );
  b.addEventListener('click', onOpen);
  return b;
}


const kindName = (kind) => (KINDS.find(([k]) => k === kind))[1];

const audienceName = (a) => (AUDIENCES.find(([k]) => k === a))[1];

/** A Date as a datetime-local input wants it, in this device's time. */
export function toInput(at) {
  if (!at) return '';
  const d = new Date(at * 1000);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}


export function fromInput(value) {
  return value ? Math.floor(new Date(value).getTime() / 1000) : null;
}

/**
 * The form for one notice, a new one when null.
 */
function form(n, done) {
  const hour = 3600;
  const start = n?.starts_at ?? Math.ceil(Date.now() / 1000 / hour) * hour + hour;
  let kind = n?.kind ?? 'maintenance';

  const kindButtons = KINDS.map(([k, label]) => {
    const b = (h('button', { type: 'button', class: 'ws-kind', 'aria-pressed': String(k === kind) }, h('span', { class: `ws-notice-dot ws-notice-dot-${k}`, 'aria-hidden': 'true' }), t(label)));
    b.addEventListener('click', () => {
      kind = k;
      kindButtons.forEach((x, i) => x.setAttribute('aria-pressed', String(KINDS[i][0] === k)));
      about.textContent = t(KINDS.find(([x]) => x === k)?.[2] ?? '');
      update();
    });
    return b;
  });
  const about = h('p', { class: 'ws-quiet ws-kind-about' }, t(KINDS.find(([x]) => x === kind)?.[2] ?? ''));

  const text = h('textarea', { rows: 2, maxlength: TEXT_MAX, placeholder: t('What readers are told, in at most {n} letters', { n: TEXT_MAX }) }, n?.text ?? '');
  const link = (h('input', { type: 'text', inputmode: 'url', maxlength: LINK_MAX, placeholder: t('https://… or a page here, such as /about'), value: n?.link ?? '' }));
  const starts = (h('input', { type: 'datetime-local', value: toInput(start), required: true }));
  const ends = (h('input', { type: 'datetime-local', value: toInput(n?.ends_at ?? start + hour), required: true }));
  const announce = (h('input', { type: 'datetime-local', value: toInput(n?.announce_at ?? null) }));
  const audience = (h('select', null, AUDIENCES.map(([a, label]) => h('option', { value: a, selected: (n?.audience ?? 'everyone') === a ? true : null }, t(label)))));
  const preview = h('div', { class: 'ws-preview', 'aria-hidden': 'true' });
  const out = h('p', { class: 'ws-result', role: 'status' });
  const save = (h('button', { type: 'submit', class: 'ws-primary' }, n ? t('Save changes') : t('Schedule notice')));
  const remove = n ? (h('button', { type: 'button', class: 'ws-link-button ws-delete-notice' }, t('Delete'))) : '';

  const draft = () => ({
    kind,
    text: text.value.trim(),
    link: link.value.trim() || null,
    audience: (audience.value),
    announce_at: fromInput(announce.value),
    starts_at: (fromInput(starts.value)),
    ends_at: (fromInput(ends.value)),
  });

  const update = () => {
    const d = draft();
    const sample = { id: 0, kind, text: d.text || t('Your notice'), link: d.link };
    preview.replaceChildren(
      h('span', { class: 'ws-preview-label' }, t('Preview, above the page')),
      noticeBar(sample, () => {}),
    );
  };
  for (const input of [text, link, starts, ends, announce, audience]) input.addEventListener('input', update);

  const field = (label, control, hint = '') => h('label', { class: 'ws-notice-field' }, h('span', null, label), control, hint ? h('small', null, hint) : '');

  const node = h(
    'form',
    { class: 'ws-notice-form', novalidate: true },
    h('h2', null, n ? t('Edit notice') : t('New notice')),
    h('div', { class: 'ws-kinds', role: 'group', 'aria-label': t('Kind') }, kindButtons),
    about,
    field(t('Text'), text),
    field(t('Link (optional)'), link),
    h('div', { class: 'ws-notice-pair' }, field(t('Starts'), starts), field(t('Ends'), ends)),
    h('div', { class: 'ws-notice-pair' }, field(t('Show from (optional)'), announce, t('To announce it ahead; otherwise it shows from the start.')), field(t('Who sees it'), audience)),
    preview,
    h('div', { class: 'ws-notice-actions' }, save, remove, out),
    n ? h('p', { class: 'ws-quiet' }, t('Last changed {when}', { when: shortDate(new Date(n.updated_at * 1000), { year: true }) })) : '',
  );

  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = draft();
    if (!d.text) {
      out.textContent = t('Write what the notice says.');
      return;
    }
    if (!d.starts_at || !d.ends_at) {
      out.textContent = t('Choose when it starts and ends.');
      return;
    }
    save.disabled = true;
    out.textContent = t('Saving…');
    try {
      const saved = await postJSON(n ? `/api/workspace/notices/${n.id}` : '/api/workspace/notices', d);
      const id = saved.notice.id;
      out.textContent = t('Saved.');
      await done(id);
    } catch (err) {
      out.textContent = err instanceof Error ? err.message : String(err);
    } finally {
      save.disabled = false;
    }
  });
  if (remove && n) {
    remove.addEventListener('click', async () => {
      if (remove.dataset.sure !== '1') {
        remove.dataset.sure = '1';
        remove.textContent = t('Delete for good?');
        return;
      }
      remove.disabled = true;
      try {
        await postJSON(`/api/workspace/notices/${n.id}/delete`, {});
        await done(null);
      } catch (err) {
        remove.disabled = false;
        out.textContent = err instanceof Error ? err.message : String(err);
      }
    });
  }
  update();
  return [node];
}


export function stateOf(n, now) {
  if (n.ends_at <= now) return 'Over';
  if (n.starts_at <= now) return 'Showing';
  if ((n.announce_at ?? n.starts_at) <= now) return 'Announced';
  return 'Scheduled';
}

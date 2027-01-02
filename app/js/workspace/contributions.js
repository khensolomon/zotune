// Suggestions and Contributions, as MyOrdbok's (its app/workspace/index.js):
//
//   ?s=suggestions     editors and admins: every suggestion, by status;
//                      Waiting first. A suggestion opens as the lines it
//                      would add; beside it who sent it and the decision
//                      (A approves, D declines; the next one then opens).
//   ?s=contributions   everyone: the member's own suggestions, grouped by
//                      where each stands, with its progress; one still
//                      waiting can be withdrawn.
//   &status=…  the list's filter;  &id=…  the item open in the work area
//
// Choosing an item updates the work area and the address in place; the
// list is not fetched again. J and K move through the list. Roles are
// enforced by the Worker: the page only follows them.

import { ICONS, ago, definitionHref, getJSON, h, icon, mark, num, postJSON, t } from './mo.js';
import { listBar, listResizer } from './list-bar.js';

const FILTERS = [
  ['pending', mark('Waiting')],
  ['approved', mark('Approved')],
  ['rejected', mark('Declined')],
  ['all', mark('All')]
];
const STATUS = { pending: mark('waiting'), approved: mark('approved'), exported: mark('in the dictionary’s data'), rejected: mark('declined'), withdrawn: mark('withdrawn') };
/** Contributions, grouped in this order. */
const GROUPS = [
  [mark('Waiting'), ['pending']],
  [mark('Approved'), ['approved']],
  [mark('In the dictionary’s data'), ['exported']],
  [mark('Declined'), ['rejected']],
  [mark('Withdrawn'), ['withdrawn']]
];
const FIELD_NAMES = { word: mark('Zolai word'), pos: mark('Kind of word'), gloss: mark('Meaning in English'), definition: mark('Explanation'), exampleZo: mark('Example in Zolai'), exampleEn: mark('The example in English'), note: mark('For the reviewer'), sense: mark('Meaning changed') };
const ZOLAI = new Set(['word', 'exampleZo']);

const errorNote = (err) => h('p', { class: 'ws-result', role: 'alert' }, err instanceof Error ? err.message : String(err));

/** @param {'suggestions' | 'contributions'} section */
export async function contributionsPanes(root, me, changed, section = 'contributions') {
  const query = new URLSearchParams(location.search);
  const editor = me.role !== 'member';
  const reviews = section === 'suggestions' && editor;
  const fallback = reviews ? 'pending' : 'all';
  const filter = FILTERS.some(([s]) => s === query.get('status')) ? query.get('status') : fallback;
  const title = reviews ? t('Suggestions') : t('Contributions');
  const work = h('main', { class: 'ws-main', 'aria-label': t('Work area') }, h('p', { class: 'ws-empty' }, t('Choose an item from the list.')));
  const inspector = h('aside', { class: 'ws-inspector', 'aria-label': t('Details') });
  const listPane = h('section', { class: 'ws-list', 'aria-label': title });

  let items = [];
  let rows = [];
  let current = -1;
  let counts = {};
  const ol = h('ol', { class: 'ws-rows' });
  const more = h('button', { type: 'button', class: 'ws-more', hidden: true }, t('Show more'));
  const search = h('input', { type: 'search', placeholder: reviews ? t('Filter by word or member') : t('Filter by word'), 'aria-label': t('Filter the list') });
  const count = h('span');
  const showCount = () => (count.textContent = reviews ? t('{n} waiting', { n: counts.pending ?? 0 }) : num(Object.values(counts).reduce((a, b) => a + b, 0)));

  const open = (i) => {
    if (i < 0 || i >= items.length) return;
    current = i;
    rows.forEach((r, n) => r.setAttribute('aria-current', String(n === i)));
    rows[i].scrollIntoView({ block: 'nearest' });
    const url = new URL(location.href);
    url.searchParams.set('id', String(items[i].id));
    history.replaceState(history.state, '', url);
    root.toggleAttribute('data-open', true);
    renderItem(items[i], { work, inspector, reviews, me, back: () => root.removeAttribute('data-open'), done: afterDecision });
  };
  /** After a decision: the row shows its new status; in the Waiting list it leaves, and the next one opens. */
  const afterDecision = (was, now) => {
    const i = items.findIndex((x) => x.id === now.id);
    if (i < 0) return;
    items[i] = now;
    counts[was.status] = Math.max(0, (counts[was.status] ?? 0) - 1);
    counts[now.status] = (counts[now.status] ?? 0) + 1;
    showCount();
    changed();
    if (filter === 'pending' && now.status !== 'pending') {
      items.splice(i, 1);
      rows[i].closest('li')?.remove();
      rows.splice(i, 1);
      if (items.length) open(Math.min(i, items.length - 1));
      else {
        work.replaceChildren(h('p', { class: 'ws-empty' }, t('Nothing is waiting. Well done.')));
        inspector.replaceChildren();
      }
    } else {
      const b = rowButton(now, reviews, me, () => open(i));
      rows[i].replaceWith(b);
      rows[i] = b;
      open(i);
    }
  };

  const load = async () => {
    more.disabled = true;
    const ask = new URLSearchParams({ status: filter });
    if (!reviews) ask.set('mine', '1');
    if (items.length) ask.set('before', String(items.at(-1).id));
    const page = await getJSON(`/api/workspace/suggestions?${ask}`);
    const start = items.length;
    items = items.concat(page.suggestions);
    counts = page.counts;
    more.hidden = !page.more;
    more.disabled = false;
    renderRows(start);
    showCount();
  };
  const renderRows = (from) => {
    if (!reviews && from === 0) {
      // Grouped by where each suggestion stands.
      ol.replaceChildren();
      rows = [];
      const order = GROUPS.flatMap(([label, statuses]) => {
        const group = items.filter((e) => statuses.includes(e.status));
        return group.length ? [{ label, group }] : [];
      });
      items = order.flatMap((g) => g.group);
      for (const g of order) {
        ol.append(h('li', { class: 'ws-group' }, `${t(g.label)} · ${num(g.group.length)}`));
        for (const e of g.group) {
          const i = rows.length;
          const b = rowButton(e, reviews, me, () => open(i));
          rows.push(b);
          ol.append(h('li', null, b));
        }
      }
    } else {
      for (let i = from; i < items.length; i++) {
        const b = rowButton(items[i], reviews, me, () => open(i));
        rows.push(b);
        ol.append(h('li', null, b));
      }
    }
    if (!items.length) ol.replaceChildren(h('li', { class: 'ws-none' }, reviews ? t('Nothing here.') : t('No suggestions yet. Open a word and choose “Improve this entry” to suggest a change.')));
  };
  more.addEventListener('click', () => load().catch((err) => more.replaceWith(errorNote(err))));
  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    rows.forEach((r, i) => {
      r.closest('li').hidden = !!q && !`${items[i].word} ${items[i].by?.name ?? ''}`.toLowerCase().includes(q);
    });
  });

  await load();
  const statusHref = (s) => `/workspace?s=${section}${s === fallback ? '' : `&status=${s}`}`;
  listPane.replaceChildren(
    ...listBar({
      title,
      count,
      groups: [{ title: t('Status'), current: filter, fallback, href: statusHref, choices: FILTERS.map(([s, label]) => ({ value: s, label: t(label), count: s === 'all' ? undefined : counts[s] })) }],
      search,
      reset: statusHref(fallback)
    }),
    ol,
    more,
    h('div', { class: 'ws-list-foot' }, h('a', { class: 'ws-secondary', href: '/workspace/entry/new' }, icon(ICONS.suggest, 15), t('Suggest a new word')))
  );
  // After the list's content is in place: replacing it would drop the handle.
  listResizer(root, listPane);

  // The item named in the address, else the first; on a phone, the list first.
  const wanted = Number(query.get('id'));
  const at = items.findIndex((e) => e.id === wanted);
  if (at >= 0) open(at);
  else if (items.length && matchMedia('(min-width: 761px)').matches) open(0);

  const keys = (ev) => {
    if (!root.isConnected) return document.removeEventListener('keydown', keys);
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest('input, textarea, select, [contenteditable]')) return undefined;
    const k = ev.key.toLowerCase();
    if (k === 'j') open(current + 1);
    else if (k === 'k') open(current - 1);
    else if (k === 'a' || k === 'd') inspector.querySelector(k === 'a' ? '[data-key="a"]' : '[data-key="d"]')?.click();
    else return undefined;
    ev.preventDefault();
    return undefined;
  };
  document.addEventListener('keydown', keys);
  return [listPane, work, inspector];
}

const nameOf = (s, me) => (s.by?.id === me.id ? t('you') : (s.by?.name ?? t('Former member')));

function rowButton(e, reviews, me, onOpen) {
  const what = e.entry_id ? t('A change') : t('A new word');
  const by = reviews ? nameOf(e, me) : STATUS[e.status] ? t(STATUS[e.status]) : e.status;
  const b = h('button', { type: 'button', class: 'ws-row', 'aria-current': 'false' }, h('span', { class: 'ws-row-top' }, h('span', { class: 'ws-row-word', lang: 'ctd' }, e.word), h('span', { class: 'ws-row-time' }, ago(e.created_at, true))), h('span', { class: 'ws-row-sub' }, `${what} · ${by}`));
  b.addEventListener('click', onOpen);
  return b;
}

/** The work area and inspector for one suggestion. */
function renderItem(e, o) {
  const own = e.by?.id === o.me.id;
  const author = e.by?.name ?? t('Former member');
  const what = e.entry_id ? t('A change to this entry') : t('A new word');
  const backButton = h('button', { type: 'button', class: 'ws-back', 'aria-label': t('Back to the list') }, icon(ICONS.back, 20));
  backButton.addEventListener('click', o.back);
  // What it would add, as lines of a change; the note to the reviewer is said beside it.
  const lines = Object.entries(e.fields)
    .filter(([k]) => k !== 'note')
    .map(([k, v]) => h('div', { class: 'ws-line ws-add' }, h('span', { class: 'ws-sign', 'aria-label': t('added') }, '+'), h('span', null, h('small', { class: 'ws-line-name' }, t(FIELD_NAMES[k] ?? k)), h('span', { lang: ZOLAI.has(k) ? 'ctd' : 'en' }, String(v)))));
  o.work.replaceChildren(
    h('header', { class: 'ws-crumbs' }, backButton, h('span', { class: 'ws-crumb-word', lang: 'ctd' }, e.word), h('span', { 'aria-hidden': 'true' }, '›'), h('span', null, what), e.entry_id ? h('a', { href: definitionHref(e.word), class: 'ws-out' }, t('Open on the site ↗')) : null),
    h('div', { class: 'ws-work' }, h('p', { class: 'ws-quiet' }, e.entry_id ? t('What the member would change in the entry, as sent.') : t('The word as the member sent it. It is not in the dictionary.')), h('div', { class: 'ws-entry' }, h('div', { class: 'ws-line ws-type' }, what), ...lines))
  );

  const parts = [
    h('section', { class: 'ws-box' }, h('h2', null, t('Suggested by')), h('p', { class: 'ws-who' }, h('span', { class: 'ws-avatar' }, (own ? t('You') : author).slice(0, 1).toUpperCase()), h('strong', null, own ? t('You') : author)), e.fields.note ? h('p', null, `“${e.fields.note}”`) : null, h('p', { class: 'ws-quiet' }, ago(e.created_at)))
  ];
  if (e.review) parts.push(h('section', { class: 'ws-box' }, h('h2', null, e.status === 'rejected' ? t('Declined') : t('Approved')), h('p', null, e.review.by ? t('by {who}, {when}', { who: e.review.by, when: ago(e.review.at) }) : ago(e.review.at)), e.review.note ? h('p', null, `“${e.review.note}”`) : null));
  if (!o.reviews) parts.push(progress(e.status));

  const out = h('p', { class: 'ws-result', role: 'status' });
  if (e.status === 'pending' && o.reviews && !own) {
    const note = h('textarea', { rows: 2, maxlength: 500, placeholder: t('Shown to {who} with the decision', { who: author }) });
    const approve = h('button', { type: 'button', class: 'ws-primary', 'data-key': 'a' }, t('Approve'));
    const decline = h('button', { type: 'button', class: 'ws-secondary', 'data-key': 'd' }, t('Decline'));
    const decide = async (decision) => {
      approve.disabled = decline.disabled = true;
      try {
        await postJSON(`/api/workspace/suggestions/${e.id}/review`, { decision, note: note.value.trim() });
        o.done(e, { ...e, status: decision === 'approve' ? 'approved' : 'rejected', review: { by: t('you'), at: Math.floor(Date.now() / 1000), note: note.value.trim() || null } });
      } catch (err) {
        approve.disabled = decline.disabled = false;
        out.textContent = err instanceof Error ? err.message : String(err);
      }
    };
    approve.addEventListener('click', () => decide('approve'));
    decline.addEventListener('click', () => decide('reject'));
    parts.push(
      h('section', { class: 'ws-box' }, h('h2', null, t('Decision')), h('label', { class: 'ws-field' }, t('Note for {who} (optional)', { who: author }), note), h('div', { class: 'ws-buttons' }, approve, decline), h('p', { class: 'ws-quiet' }, t('Approved, it waits to be exported to the dictionary’s data (Tools).')), out, h('p', { class: 'ws-quiet ws-keys' }, t('A approve · D decline · J K next, previous')))
    );
  } else if (e.status === 'pending' && own) {
    const withdraw = h('button', { type: 'button', class: 'ws-secondary' }, t('Withdraw'));
    withdraw.addEventListener('click', async () => {
      withdraw.disabled = true;
      try {
        await postJSON(`/api/workspace/suggestions/${e.id}/withdraw`, {});
        o.done(e, { ...e, status: 'withdrawn' });
      } catch (err) {
        withdraw.disabled = false;
        out.textContent = err instanceof Error ? err.message : String(err);
      }
    });
    parts.push(h('section', { class: 'ws-box' }, withdraw, h('p', { class: 'ws-quiet' }, o.reviews ? t('Your own: another editor decides on it.') : t('Possible while it waits for review.')), out));
  }
  o.inspector.replaceChildren(...parts);
}

/** Where a contribution stands, as a short track. */
function progress(status) {
  const steps = [t('Suggested'), t('Reviewed'), t('In the dictionary’s data')];
  const reached = status === 'exported' ? 3 : status === 'approved' || status === 'rejected' ? 2 : 1;
  return h('section', { class: 'ws-box' }, h('h2', null, t('Progress')), h('ol', { class: 'ws-track' }, steps.map((s, i) => h('li', { 'data-done': i < reached ? 'true' : null }, i === 1 && status === 'rejected' ? t('Declined') : i === 1 && status === 'withdrawn' ? t('Withdrawn') : s))));
}

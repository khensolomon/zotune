// Ratings (?s=ratings), in three columns (columns.js), as MyOrdbok's: the
// entries a member liked and the answers they gave on meanings, newest
// first; for editors and members shown the statistics also the whole
// site's (&view=site): the meanings most often said not to be correct or
// not helpful, and the entries liked most. One list at a time (meanings or
// whole entries), filtered, searched by the word's start. A rating opens
// beside a way to take one's own back.
//
//   &view=site  &kind=senses|entries  &value=yes|no (yours)  &about=correct|helpful  &q=…

import { ICONS, ago, definitionHref, getJSON, h, icon, mark, num, postJSON, t } from './mo.js';
import { fact, listColumns } from './columns.js';

const WHOSE = [
  ['mine', mark('Yours')],
  ['site', mark('Whole site')]
];
const KINDS = [
  ['senses', mark('Meanings')],
  ['entries', mark('Whole entries')]
];
const VALUES = [
  ['all', mark('All')],
  ['yes', mark('Yes')],
  ['no', mark('No')]
];
const ABOUTS = [
  ['correct', mark('Is it correct?')],
  ['helpful', mark('Was it helpful?')]
];
const QUESTION = { correct: mark('Is it correct?'), helpful: mark('Was it helpful?') };

export async function ratingsPanes(root, editor) {
  const q = new URLSearchParams(location.search);
  const f = {
    scope: editor && q.get('view') === 'site' ? 'site' : 'mine',
    kind: q.get('kind') === 'entries' ? 'entries' : 'senses',
    value: VALUES.some(([v]) => v === q.get('value')) ? q.get('value') : 'all',
    about: q.get('about') === 'helpful' ? 'helpful' : 'correct',
    q: (q.get('q') ?? '').trim()
  };
  const site = f.scope === 'site';
  const href = (change) => {
    const n = { ...f, ...change };
    const p = new URLSearchParams({ s: 'ratings' });
    if (n.scope === 'site') p.set('view', 'site');
    if (n.kind !== 'senses') p.set('kind', n.kind);
    if (n.scope === 'mine' && n.kind === 'senses' && n.value !== 'all') p.set('value', n.value);
    if (n.scope === 'site' && n.kind === 'senses' && n.about !== 'correct') p.set('about', n.about);
    if (n.q) p.set('q', n.q);
    return `/workspace?${p}`;
  };
  const search = h('input', { type: 'search', placeholder: t('Word starts with…'), 'aria-label': t('Find a word'), value: f.q });
  /** Ratings taken back here, by row key, so the row stays and reads so. */
  const taken = new Set();
  const key = (r) => `${r.kind ?? ''}|${r.sense_id ?? ''}|${r.entry_id ?? ''}`;
  /** Read once: the server gives each list whole. */
  let data = null;
  const rowsOf = (d) => {
    if (site) return f.kind === 'entries' ? d.liked.map((r) => ({ ...r, site: 'liked' })) : (f.about === 'correct' ? d.wrong : d.unhelpful).map((r) => ({ ...r, site: f.about, up: Number(r.yes), down: Number(r.no) }));
    if (f.kind === 'entries') return d.likes.map((l) => ({ ...l, kind: 'like' }));
    return d.votes.filter((v) => f.value === 'all' || v.value === f.value);
  };
  const name = (r) => r.word || r.sense_id || r.entry_id;

  return listColumns({
    root,
    title: t('Ratings'),
    choose: t('Choose a rating from the list.'),
    nothing: (filtered) => (filtered || f.value !== 'all' ? t('Nothing matches.') : site ? t('None yet.') : t('Nothing yet. On any entry, the heart likes it, and each meaning asks whether it is correct and helpful; what you give shows up here.')),
    search,
    fetch: async () => {
      data ??= await getJSON(`/api/workspace/ratings?scope=${f.scope}`);
      const starts = search.value.trim().toLowerCase();
      const all = rowsOf(data);
      return { items: starts ? all.filter((r) => String(name(r)).toLowerCase().startsWith(starts)) : all, more: false, all: all.length };
    },
    count: (page) => t('{n} in all', { n: page.all }),
    bar: () => ({
      groups: [
        ...(editor ? [{ title: t('Whose'), current: f.scope, fallback: 'mine', href: (v) => href({ scope: v, q: '' }), choices: WHOSE.map(([v, l]) => ({ value: v, label: t(l) })) }] : []),
        { title: t('Kind'), current: f.kind, fallback: 'senses', href: (v) => href({ kind: v }), choices: KINDS.map(([v, l]) => ({ value: v, label: t(l) })) },
        ...(f.kind !== 'senses'
          ? []
          : site
            ? [{ title: t('Question'), current: f.about, fallback: 'correct', href: (v) => href({ about: v }), choices: ABOUTS.map(([v, l]) => ({ value: v, label: t(l) })) }]
            : [{ title: t('Answer'), current: f.value, fallback: 'all', href: (v) => href({ value: v }), choices: VALUES.map(([v, l]) => ({ value: v, label: t(l) })) }])
      ],
      search,
      reset: href({ kind: 'senses', value: 'all', about: 'correct', q: '' })
    }),
    row: (r) => {
      if (r.site === 'liked') return { word: name(r), lang: 'ctd', aside: `${num(r.n)} ♥`, sub: t('The whole entry') };
      if (r.site) return { word: name(r), lang: 'ctd', aside: `${num(r.down)} ↓  ${num(r.up)} ↑`, sub: t(QUESTION[r.site]), state: r.sense_id };
      const gone = taken.has(key(r));
      return {
        word: name(r),
        lang: 'ctd',
        tag: r.kind === 'like' ? t('Liked') : r.value === 'yes' ? t('Yes') : t('No'),
        sub: r.kind === 'like' ? t('The whole entry') : t(QUESTION[r.kind]),
        state: gone ? t('Taken back') : ago(r.created_at, true),
        off: gone
      };
    },
    show: (r, then) => {
      const head = h('header', { class: 'ws-item-head' }, h('h1', { lang: 'ctd' }, name(r)));
      const what = r.site === 'liked' || r.kind === 'like' ? h('p', { class: 'ws-quiet' }, t('The whole entry')) : h('p', { class: 'ws-item-sense' }, t(QUESTION[r.site ?? r.kind]));
      const side = [];
      if (r.site === 'liked') {
        side.push(h('section', { class: 'ws-box' }, h('h2', null, t('Likes')), h('dl', { class: 'ws-facts ws-facts-side' }, ...fact(t('Members who like it'), Number(r.n)), ...fact(t('Likes on the whole site'), Number(data.totals.likes)))));
      } else if (r.site) {
        const all = r.up + r.down;
        side.push(h('section', { class: 'ws-box' }, h('h2', null, t(QUESTION[r.site])), h('dl', { class: 'ws-facts ws-facts-side' }, ...fact(t('No'), r.down), ...fact(t('Yes'), r.up), ...fact(t('Yes share'), all ? `${num(Math.round((r.up / all) * 100))}%` : '—'), ...fact(t('Answers on the whole site'), Number(data.totals.votes)))));
      } else {
        const gone = taken.has(key(r));
        const undo = h('button', { type: 'button', class: 'ws-secondary', disabled: gone ? true : null }, gone ? t('Taken back') : t('Take back'));
        const out = h('p', { class: 'ws-result', role: 'status' });
        undo.addEventListener('click', async () => {
          undo.disabled = true;
          try {
            const item = r.kind === 'like' ? { type: 'like', payload: { entryId: r.entry_id, word: r.word, on: false } } : { type: 'vote', payload: { kind: r.kind, senseId: r.sense_id, value: null, entryId: r.entry_id, word: r.word } };
            const { results } = await postJSON('/api/contribute', { items: [item] });
            if (!results[0].ok) throw new Error(results[0].error ?? 'Not taken back');
            taken.add(key(r));
            then.update(r);
          } catch (err) {
            undo.disabled = false;
            out.textContent = err instanceof Error ? err.message : String(err);
          }
        });
        const up = r.kind === 'like' || r.value === 'yes';
        side.push(
          h(
            'section',
            { class: 'ws-box ws-item-side-act' },
            h('h2', null, r.kind === 'like' ? t('Your like') : t('Your answer')),
            h('p', { class: `ws-rating-is ${up ? 'ws-thumb-up' : 'ws-thumb-down'}` }, icon(r.kind === 'like' ? ICONS.like : up ? ICONS.thumbUp : ICONS.thumbDown, 16), r.kind === 'like' ? t('Liked') : r.value === 'yes' ? t('Yes') : t('No'), h('span', { class: 'ws-quiet' }, ` · ${ago(r.created_at)}`)),
            undo,
            out,
            h('p', { class: 'ws-quiet' }, t('Taken back here, it still shows on this device until the entry is opened on it again.'))
          )
        );
      }
      if (r.word) side.push(h('section', { class: 'ws-box ws-links' }, h('h2', null, t('Entry')), h('a', { href: `${definitionHref(r.word)}${r.sense_id ? `#${encodeURIComponent(r.sense_id)}` : ''}` }, t('Open the entry'))));
      return { name: name(r), lang: 'ctd', main: [head, what, r.word ? null : h('p', { class: 'ws-quiet' }, t('Given before the entry’s word was sent along; only its id is known.'))], side };
    }
  });
}

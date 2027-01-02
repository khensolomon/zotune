// Tools (?s=tools), for admins and owners: the jobs that are run by hand.
//
// Here, with the site's own API: the totals of use worked out now, the
// approved suggestions downloaded for the dictionary's data and marked as
// exported, old search counts deleted. Each that changes something first
// says what it would do.
//
// On GitHub: the Database workflow (migrations, the first owner) and the
// releases. The workspace holds no key to GitHub: the link opens the
// workflow, where GitHub signs the person in. The recent runs are read from
// GitHub's public API by this browser (60 requests an hour from one address).

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { ago, num } from './format.js';
import { pane } from './frame.js';
import { act, block, hero, loader, twice } from './ui.js';

const REPO = 'khensolomon/zotune';
const ACTIONS = `https://github.com/${REPO}/actions`;

const tool = (title, about, ...body) => h('section', { class: 'ws-card' }, h('h2', null, title), h('p', null, about), ...body);

function rollupTool() {
  const out = h('span', { class: 'ws-result', role: 'status' });
  return tool(
    'Totals of use',
    'The Overview’s totals are worked out every hour. This does it now, for today.',
    h('div', { class: 'ws-buttons' }, act('Work out totals now', async () => {
      out.textContent = 'Working…';
      try {
        const r = await post('/api/counts/rollup');
        out.textContent = `${r.days.join(', ')}: ${num(r.written)} totals written.`;
      } catch (err) {
        out.textContent = '';
        throw err;
      }
    }), out)
  );
}

function exportTool() {
  const out = h('span', { class: 'ws-result', role: 'status' });
  const check = async () => {
    const r = await post('/api/workspace/suggestions/exported', {});
    out.textContent = `${num(r.approved)} approved ${r.approved === 1 ? 'suggestion waits' : 'suggestions wait'} to be exported.`;
    return r.approved;
  };
  check().catch((err) => (out.textContent = err.message));
  return tool(
    'Export suggestions',
    'Approved suggestions wait here until they are taken into the dictionary’s data. Download them, add them to the data, then mark them as exported.',
    h('div', { class: 'ws-buttons' }, h('a', { class: 'ws-secondary', href: '/api/workspace/suggestions?status=approved&format=json', download: '' }, 'Download the approved (JSON)'), act('Check only', check), twice('Mark as exported', 'Mark every approved one as exported?', async () => {
      const r = await post('/api/workspace/suggestions/exported', { apply: true });
      out.textContent = `${num(r.exported)} marked as exported.`;
    })),
    out
  );
}

function pruneTool() {
  const out = h('span', { class: 'ws-result', role: 'status' });
  const days = h('select', { 'aria-label': 'Older than' }, [[90, '90 days'], [180, '180 days'], [365, 'a year']].map(([v, label]) => h('option', { value: v }, label)));
  return tool(
    'Old search counts',
    'Searches are counted per word and day and kept until deleted. Labels and notes on words stay.',
    h('div', { class: 'ws-buttons' }, h('span', null, 'Older than'), days, twice('Delete the counts', 'Delete them for good?', async () => {
      const r = await post('/api/workspace/searches/prune', { days: Number(days.value) });
      out.textContent = `${num(r.deleted)} rows from before ${r.before} deleted.`;
    })),
    out
  );
}

/** Whether search engines read the same dictionary the app does (docs/search-engines.md). */
function headwordsTool() {
  const out = h('p', { class: 'ws-result', role: 'status' }, 'Asking…');
  Promise.all([get('/api/workspace/headwords'), fetch('/data/source.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`/data/source.json answered ${r.status}`))))]).then(
    ([{ release }, source]) => {
      if (!release) out.replaceChildren(h('span', { class: 'ws-pill is-bad' }, 'Not loaded'), ' No word has a page of its own for search engines yet. Run the Database workflow with task “headwords”, apply ticked.');
      else if (release.ref !== source.ref) out.replaceChildren(h('span', { class: 'ws-pill is-bad' }, 'Out of date'), ` Search engines read ${num(release.words)} headwords of release ${release.ref.slice(0, 12)}, loaded ${ago(release.loaded_at)}; the app now reads ${source.ref.slice(0, 12)}. Run the Database workflow with task “headwords”, apply ticked.`);
      else out.replaceChildren(h('span', { class: 'ws-pill is-on' }, 'Up to date'), ` ${num(release.words)} headwords of release ${release.ref.slice(0, 12)}, loaded ${ago(release.loaded_at)}.`);
    },
    (err) => out.replaceChildren(h('span', { class: 'ws-fault' }, err.message))
  );
  return tool('Headwords for search engines', 'Each word’s page carries its title and a line of its meanings for search engines and link previews. They come from a copy of the headwords, loaded again after every data release.', out, h('div', { class: 'ws-buttons' }, h('a', { class: 'ws-secondary', href: '/sitemap.xml', target: '_blank', rel: 'noopener' }, 'The sitemap')));
}

function runs() {
  return loader(async () => {
    const res = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?per_page=12`, { headers: { accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(res.status === 403 || res.status === 429 ? 'GitHub allows 60 requests an hour from one address without a key; try again later.' : `GitHub answered ${res.status} for the runs.`);
    const { workflow_runs: list } = await res.json();
    if (!Array.isArray(list)) throw new Error('GitHub answered without runs.');
    return h(
      'table',
      { class: 'ws-table' },
      h('thead', null, h('tr', null, ['Run', 'Branch', 'Result', 'When'].map((c) => h('th', { scope: 'col' }, c)))),
      h(
        'tbody',
        null,
        list.map((r) =>
          h(
            'tr',
            null,
            h('td', null, h('a', { href: r.html_url, target: '_blank', rel: 'noopener' }, r.display_title && r.display_title !== r.name ? `${r.name}: ${r.display_title}` : r.name)),
            h('td', null, r.head_branch ?? '—'),
            h('td', null, h('span', { class: r.conclusion === 'failure' ? 'ws-pill is-bad' : r.conclusion === 'success' ? 'ws-pill is-on' : 'ws-pill' }, r.status === 'completed' ? (r.conclusion ?? 'done') : r.status.replace('_', ' '))),
            h('td', null, ago(Math.floor(Date.parse(r.run_started_at ?? r.created_at) / 1000)))
          )
        )
      )
    );
  });
}

export async function toolsPane() {
  const site = await get('/api/health');
  const list = runs();
  return pane(
    'ws-tools',
    [
    hero('Tools', 'Tools', 'The jobs that are run by hand.', `v${site.version.replace('+', '.')} on ${site.env}`),
    block('On this site', rollupTool(), exportTool(), pruneTool()),
    block('On GitHub', headwordsTool(), tool(
      'Database',
      'Migrations are never applied by a deploy, since beta and live share one database. The Database workflow lists the ones not yet applied, and applies them when “apply” is ticked; its task “grant” makes the first owner.',
      h('div', { class: 'ws-buttons' }, h('a', { class: 'ws-secondary', href: `${ACTIONS}/workflows/database.yml`, target: '_blank', rel: 'noopener' }, 'Open the Database workflow'), h('a', { class: 'ws-secondary', href: `${ACTIONS}/workflows/deploy.yml`, target: '_blank', rel: 'noopener' }, 'Deploys'), h('a', { class: 'ws-secondary', href: `${ACTIONS}/workflows/apps.yml`, target: '_blank', rel: 'noopener' }, 'Apps'))
    )),
    block('Recent runs on GitHub', h('div', { class: 'ws-card' }, list.el, h('div', { class: 'ws-buttons' }, act('Ask again', () => list.draw()))))
    ],
    { narrow: true }
  );
}

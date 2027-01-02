// The workspace's Tools (admins), as MyOrdbok's: a form for each tool
// command, built from their one description (shared/commands.js), that
// builds the command line to run on GitHub (Actions → Run, Command). The
// workspace holds no key to GitHub or to the stores: GitHub signs the person
// in and checks that they may run the workflow, then checks the line word by
// word itself.
//
// Group, then task, then the action, if the task has several; then only
// that command's fields; Check only or Do it for a command that changes
// something. The line is the same the Run workflow and scripts/run.mjs read
// (line() and parse(), shared), so what is shown here is what will run.
//
// Below, the Run workflow's recent runs and, opened, what each found, read
// from GitHub without a key (tool-runs.js): the repository is public. The
// newest Google and Apple status runs also show beside their forms (what
// each track holds; the version being prepared and the builds), so a version
// code or build number is picked from what is there. Last,
// the jobs done with the site's own API: the totals of use worked out now,
// the approved suggestions exported, old search counts deleted, and whether
// the headwords search engines read are the dictionary's.

import { h } from '../dom.js';
import { get, post } from '../api.js';
import { COMMANDS, line, parse } from '../../../shared/commands.js';
import { ago, num } from './format.js';
import { act, twice } from './ui.js';
import { finding, recentRuns } from './tool-runs.js';


const RUN_WORKFLOW = 'https://github.com/khensolomon/zotune/actions/workflows/run.yml';
const GROUP_NAMES = { google: 'Google Play', apple: 'App Store', database: 'Database', desktop: 'Desktop' };
/** How often the list is asked again while a run is under way (ms). */
const POLL = 20000;
const KEY = 'zo:tools';

/** A short name for the run, for finding it on GitHub. */
const runId = () => Math.random().toString(36).slice(2, 7);


const cap = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** The last command chosen here, by its words (per device). */
function remembered() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}

export async function toolsPane() {
  const groups = [...new Set(COMMANDS.map((c) => c.words[0]))];
  const last = remembered();
  let command = COMMANDS.find((c) => c.words.join(' ') === last) ?? COMMANDS[0];
  let values = {};
  let apply = false;
  let run = runId();

  const choose = h('div', { class: 'tools-choose' });
  const fields = h('div', { class: 'tools-fields' });
  const modes = h('div', { class: 'tools-modes', role: 'radiogroup', 'aria-label': 'Run as' });
  const code = h('pre', { class: 'tools-line', 'aria-live': 'polite' });
  const problem = h('p', { class: 'tools-problem', role: 'alert' });
  const copy = (h('button', { type: 'button', class: 'tools-copy' }, 'Copy'));
  const copyGh = (h('button', { type: 'button', class: 'tools-copy-gh' }, 'Copy as gh'));
  const copied = h('span', { class: 'tools-copied', role: 'status' });

  /**
   * A row of choices, one pressed.
   */
  const row = (label, options, current, name, pick) =>
    h(
      'div',
      { class: 'tools-row' },
      h('span', { class: 'tools-label' }, label),
      h(
        'div',
        { class: 'tools-chips', role: 'group', 'aria-label': label },
        options.map((o) => {
          const b = h('button', { type: 'button', class: 'tools-chip', 'aria-pressed': String(o === current) }, name(o));
          b.addEventListener('click', () => pick(o));
          return b;
        }),
      ),
    );

  /** The first command whose words start so. */
  const first = (words) => (COMMANDS.find((c) => words.every((w, i) => c.words[i] === w)));

  const draw = () => {
    const [g, task, action] = command.words;
    const tasks = [...new Set(COMMANDS.filter((c) => c.words[0] === g).map((c) => c.words[1]))];
    const actions = COMMANDS.filter((c) => c.words[0] === g && c.words[1] === task && c.words.length > 2).map((c) => c.words[2]);
    choose.replaceChildren(
      row('Tool', groups, g, (w) => GROUP_NAMES[w] ?? cap(w), (w) => select(first([w]))),
      row('Task', tasks, task, cap, (w) => select(first([g, w]))),
      ...(actions.length ? [row(cap(task), actions, action, cap, (w) => select(first([g, task, w])))] : []),
      h('p', { class: 'tools-about' }, command.title),
      overview(g),
    );
    fields.replaceChildren(...Object.entries(command.fields).map(([name, f]) => field(name, f)));
    modes.hidden = !command.changes;
    modes.replaceChildren(
      ...[
        [false, 'Check only', 'Shows what would change; changes nothing'],
        [true, 'Do it', 'Makes the change'],
      ].map(([on, title, about]) => {
        const b = h('button', { type: 'button', role: 'radio', class: 'tools-mode', 'aria-checked': String(apply === on) }, h('b', null, String(title)), h('span', null, String(about)));
        b.addEventListener('click', () => {
          apply = Boolean(on);
          draw();
        });
        return b;
      }),
    );
    show();
  };

  
  const select = (next) => {
    command = next;
    values = {};
    apply = false;
    run = runId();
    try {
      localStorage.setItem(KEY, JSON.stringify(next.words.join(' ')));
    } catch {
      // Not remembered on this device: the first command next time.
    }
    draw();
  };

  /**
   * One field, as its description says.
   */
  const field = (name, f) => {
    const id = `tools-${name}`;
    const value = values[name] ?? f.default ?? '';
    let input;
    if (f.choices) input = (h('select', { id }, f.choices.map((c) => h('option', { value: c, selected: String(value) === c }, f.names?.[c] ?? c))));
    else if (f.type === 'text' && (f.max ?? 0) > 80) input = (h('textarea', { id, rows: 2, maxlength: f.max }, String(value)));
    else
      input = (
        h('input', { id, type: f.type === 'text' ? 'text' : 'number', value: String(value), ...(f.min !== undefined ? { min: f.min } : {}), ...(f.max !== undefined ? { max: f.max } : {}), ...(f.type === 'int' ? { step: 1 } : {}), ...(f.type === 'text' && f.max ? { maxlength: f.max } : {}) })
      );
    input.addEventListener('input', () => {
      const raw = input.value;
      if (raw === '') delete values[name];
      else values[name] = f.type === 'int' || f.type === 'number' ? Number(raw) : raw;
      show();
    });
    return h('label', { class: 'tools-field', for: id }, h('span', null, f.label, f.required ? h('em', null, ' needed') : ''), input, f.help ? h('small', null, f.help) : '');
  };

  /** The line, checked as the Run workflow will check it. */
  const show = () => {
    const text = line(command, values, apply, run);
    code.textContent = text;
    try {
      const parsed = parse(text);
      problem.textContent = '';
      code.title = parsed.summary;
      copy.disabled = copyGh.disabled = false;
    } catch (err) {
      problem.textContent = err instanceof Error ? err.message : String(err);
      copy.disabled = copyGh.disabled = true;
    }
    copied.textContent = '';
  };

  
  const toClipboard = async (text, said) => {
    try {
      await navigator.clipboard.writeText(text);
      copied.textContent = said;
    } catch {
      copied.textContent = 'Not copied: select the line and copy it';
    }
  };
  copy.addEventListener('click', () => toClipboard(code.textContent ?? '', `Copied (run ${run})`));
  copyGh.addEventListener('click', () => toClipboard(`gh workflow run run.yml -R khensolomon/zotune -f command='${(code.textContent ?? '').replace(/'/g, `'\\''`)}'`, 'Copied as a gh command'));

  /** The newest status findings, per group (google, apple). */
  const known = {};
  /** What the newest status run of a group found, beside its forms. */
  const overview = (g) => {
    const k = known[g];
    if (!k?.data) return '';
    const when = `from the Status run of ${new Date(k.at).toLocaleString()}`;
    if (g === 'google' && k.data.tracks) {
      const rows = Object.entries(k.data.tracks).flatMap(([track, list]) =>
        (list).map((r) => h('tr', null, h('td', null, track), h('td', null, h('b', null, r.codes.join(', ') || '–')), h('td', null, `${r.status}${r.share ? ` · ${Math.round(r.share * 100)} %` : ''}`))),
      );
      return h('div', { class: 'tools-known' }, h('span', { class: 'tools-label' }, 'On the tracks ', h('small', null, when)), h('table', null, h('tbody', null, rows)));
    }
    if (g === 'apple') {
      const p = k.data.preparing;
      // The newest few builds of each platform (iOS, macOS).
      const all = (k.data.builds ?? []);
      const builds = [...new Set(all.map((b) => b.platform ?? 'iOS'))].flatMap((pl) => all.filter((b) => (b.platform ?? 'iOS') === pl).slice(0, 3));
      return h(
        'div',
        { class: 'tools-known' },
        h('span', { class: 'tools-label' }, 'App Store Connect ', h('small', null, when)),
        h('p', null, p ? `Being prepared${p.platform ? ` (${p.platform})` : ''}: ${p.version}, build ${p.build ?? 'not chosen yet'}` : 'No version being prepared'),
        h('table', null, h('tbody', null, builds.map((b) => h('tr', null, h('td', null, b.platform ?? 'iOS'), h('td', null, h('b', null, b.build)), h('td', null, b.version), h('td', null, b.expired ? 'expired' : b.state))))),
      );
    }
    return '';
  };

  const runsList = h('ul', { class: 'tools-runs' });
  const runsNote = h('p', { class: 'tools-runs-note' });
  let timer;

  /** A run's line, as it was understood. */
  const understood = (text) => {
    try {
      return parse(text).summary;
    } catch {
      return text;
    }
  };

  
  const state = (r) => (r.status !== 'completed' ? (r.status === 'queued' ? 'Queued' : 'Running') : r.conclusion === 'success' ? 'Done' : r.conclusion === 'cancelled' ? 'Cancelled' : 'Failed');

  /** What a run found, under its row. */
  const findingView = (f) => {
    if (!f) return h('p', { class: 'tools-quiet' }, 'Nothing reported (yet).');
    if (f.error) return h('p', { class: 'tools-problem' }, f.error);
    const parts = [];
    if (f.data?.tracks) {
      parts.push(h('table', null, h('tbody', null, Object.entries(f.data.tracks).flatMap(([track, list]) => (list).map((r) => h('tr', null, h('td', null, track), h('td', null, r.codes.join(', ')), h('td', null, r.status)))))));
    } else if (f.data?.builds) {
      if (f.data.preparing) parts.push(h('p', null, `Being prepared: ${f.data.preparing.version}, build ${f.data.preparing.build ?? 'not chosen yet'}`));
    }
    if (f.last) parts.push(h('pre', { class: 'tools-last' }, f.last));
    return h('div', null, parts);
  };

  const refresh = async () => {
    clearTimeout(timer);
    try {
      const runs = await recentRuns();
      runsNote.textContent = runs.length ? '' : 'No runs yet.';
      runsList.replaceChildren(
        ...runs.map((r) => {
          const more = h('div', { class: 'tools-finding', hidden: true });
          const head = h(
            'button',
            { type: 'button', class: 'tools-run', 'aria-expanded': 'false', 'data-state': state(r).toLowerCase() },
            h('code', null, r.name ?? '–'),
            h('span', { class: 'tools-run-what' }, understood(r.line)),
            h('span', { class: 'tools-run-state' }, h('i'), state(r)),
            h('span', { class: 'tools-run-who' }, `${r.actor} · ${new Date(r.at).toLocaleString()}`),
          );
          head.addEventListener('click', async () => {
            const open = more.hidden;
            more.hidden = !open;
            head.setAttribute('aria-expanded', String(open));
            if (!open || more.childElementCount) return;
            more.replaceChildren(h('p', { class: 'tools-quiet' }, 'Asking GitHub…'));
            try {
              more.replaceChildren(findingView(await finding(r)), h('a', { href: r.url, target: '_blank', rel: 'noopener' }, 'The run on GitHub ↗'));
            } catch (err) {
              more.replaceChildren(h('p', { class: 'tools-problem' }, err instanceof Error ? err.message : String(err)));
            }
          });
          return h('li', null, head, more);
        }),
      );
      // The newest finished status of each group, beside the forms.
      for (const g of ['google', 'apple']) {
        const r = runs.find((x) => x.status === 'completed' && x.conclusion === 'success' && x.line.startsWith(`${g} status`));
        if (!r || known[g]?.at === r.at) continue;
        const f = await finding(r);
        if (f?.data) {
          known[g] = { at: r.at, data: f.data };
          if (command.words[0] === g) draw();
        }
      }
      if (runs.some((r) => r.status !== 'completed') && runsList.isConnected) timer = setTimeout(refresh, POLL);
    } catch (err) {
      runsNote.textContent = err instanceof Error ? err.message : String(err);
    }
  };
  const again = h('button', { type: 'button', class: 'tools-copy-gh' }, 'Refresh');
  again.addEventListener('click', refresh);
  copy.addEventListener('click', () => {
    // The run will be on GitHub soon: ask after it for a while.
    clearTimeout(timer);
    timer = setTimeout(refresh, POLL);
  });

  draw();
  refresh();
  return [h(
    'main',
    { class: 'ws-main ws-account ws-settings ws-tools', 'aria-label': 'Tools', lang: 'en' },
    h(
      'div',
      { class: 'ws-work ws-settings-page tools-page' },
      h('header', { class: 'ws-settings-head' }, h('h1', null, 'Tools'), h('p', null, 'Builds the command; GitHub runs it, under your GitHub sign-in. This page holds no key to GitHub or the stores.')),
      h(
        'div',
        { class: 'tools-grid' },
        h('section', { class: 'tools-card', 'aria-label': 'The command' }, choose, fields, modes),
        h(
          'section',
          { class: 'tools-card tools-out', 'aria-label': 'The command line' },
          h('span', { class: 'tools-label' }, 'The command'),
          code,
          problem,
          h('div', { class: 'tools-actions' }, copy, h('a', { class: 'tools-open', href: RUN_WORKFLOW, target: '_blank', rel: 'noopener' }, 'Open GitHub ↗')),
          h('div', { class: 'tools-more' }, copyGh, copied),
          h(
            'ol',
            { class: 'tools-steps' },
            h('li', null, 'Copy the command'),
            h('li', null, 'On GitHub: ', h('b', null, 'Run workflow'), ', paste it into ', h('b', null, 'Command'), ', run'),
            h('li', null, 'The run is titled by the command; what it found shows below'),
          ),
          // What a run costs and where it stops: GitHub's free runners on a public repository.
          h(
            'ul',
            { class: 'tools-limits', 'aria-label': 'How a run goes' },
            h('li', null, 'Builds run on GitHub’s own runners, free for a public repository; Android in about 10 minutes, iOS and the desktop in 15 to 25.'),
            h('li', null, 'A build that hangs is stopped at 60 minutes; it fails, nothing is uploaded.'),
            h('li', null, 'A store takes a build number once: the next upload comes from a later version.'),
            h('li', null, 'The website deploys itself on every push: dev to beta, master to live. A newer push to dev cancels the beta deploy it supersedes.'),
          ),
        ),
      ),
      h('section', { class: 'tools-card tools-recent', 'aria-label': 'Recent runs' }, h('div', { class: 'tools-recent-head' }, h('h2', null, 'Recent runs'), again), runsNote, runsList),
      h('section', { class: 'tools-site', 'aria-label': 'On this site' }, h('h2', null, 'On this site'), h('div', { class: 'tools-site-cards' }, rollupTool(), exportTool(), pruneTool(), headwordsTool())),
    ),
  )];
}

const tool = (title, about, ...body) => h('section', { class: 'tools-card' }, h('span', { class: 'tools-label' }, title), h('p', { class: 'tools-about' }, about), ...body);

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
      if (!release) out.replaceChildren(h('span', { class: 'ws-pill is-bad' }, 'Not loaded'), ' No word has a page of its own for search engines yet. Run the command “database headwords” above, with Do it.');
      else if (release.ref !== source.ref) out.replaceChildren(h('span', { class: 'ws-pill is-bad' }, 'Out of date'), ` Search engines read ${num(release.words)} headwords of release ${release.ref.slice(0, 12)}, loaded ${ago(release.loaded_at)}; the app now reads ${source.ref.slice(0, 12)}. Run the command “database headwords” above, with Do it.`);
      else out.replaceChildren(h('span', { class: 'ws-pill is-on' }, 'Up to date'), ` ${num(release.words)} headwords of release ${release.ref.slice(0, 12)}, loaded ${ago(release.loaded_at)}.`);
    },
    (err) => out.replaceChildren(h('span', { class: 'ws-fault' }, err.message))
  );
  return tool('Headwords for search engines', 'Each word’s page carries its title and a line of its meanings for search engines and link previews. They come from a copy of the headwords, loaded again after every data release.', out, h('div', { class: 'ws-buttons' }, h('a', { class: 'ws-secondary', href: '/sitemap.xml', target: '_blank', rel: 'noopener' }, 'The sitemap')));
}


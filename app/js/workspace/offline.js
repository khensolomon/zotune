// Offline copy (?s=offline, and the same block in Settings): what this
// device keeps of the dictionary, and what more it can keep. The words and
// meanings arrive by themselves; example sentences and the English lexicon
// are downloaded here, once each.

import { h } from '../dom.js';
import { data } from '../search-client.js';
import { used } from '../used.js';

const capital = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const stat = (value, label) => h('div', { class: 'stat' }, h('b', null, String(value)), h('span', null, label));

/** "12.3 MB" */
export function bytes(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function download(label, run, after) {
  const note = h('p', { class: 'loading-note', role: 'status' });
  const button = h('button', { type: 'button', class: 'btn' }, label);
  button.addEventListener('click', async () => {
    button.disabled = true;
    note.classList.remove('is-error');
    note.textContent = 'Downloading…';
    try {
      await run();
      used('offline');
      await after();
    } catch (err) {
      note.classList.add('is-error');
      note.textContent = err.message;
      button.disabled = false;
    }
  });
  return h('div', { class: 'setting' }, button, note);
}

/** What is on the device, from `info` (data.info()); `after` runs when a download is done. */
export function offlineBlock(info, after) {
  if (!info) return h('p', { class: 'loading-note' }, 'Preparing the dictionary…');
  const has = (tier) => info.tiers.includes(tier);
  const use = h('p', { class: 'meta-line' });
  navigator.storage?.estimate?.().then(
    (e) => {
      if (e.usage && e.quota) use.textContent = `zotune uses ${bytes(e.usage)} of the ${bytes(e.quota)} this device allows it.`;
    },
    (err) => console.warn('zotune: storage use not read:', err.message)
  );
  return h(
    'div',
    { class: 'offline' },
    h('div', { class: 'stats' }, stat(info.stats.words.toLocaleString(), 'words'), stat(info.stats.senses.toLocaleString(), 'meanings'), stat(has('examples') ? info.stats.examples.toLocaleString() : '—', 'example sentences')),
    h('div', { class: 'stats' }, info.stats.byStatus.map((s) => stat(s.count.toLocaleString(), capital(s.name)))),
    has('examples') ? h('p', { class: 'meta-line' }, 'Example sentences are on this device.') : download('Download example sentences (about 7 MB)', () => data.downloadExamples(), after),
    has('english') ? h('p', { class: 'meta-line' }, 'The English lexicon (WordNet) is on this device.') : download('Download the English lexicon (about 4.5 MB)', () => data.downloadEnglish(), after),
    use,
    h('p', { class: 'meta-line' }, `Tables format ${info.format}, version ${info.ref.slice(0, 12)}, from ${info.base}`)
  );
}

const PACKS = [
  { id: 'words', name: 'Words and meanings', about: 'Every headword with its meanings, forms and the words built on it. Kept by itself, and kept current.', size: null },
  { id: 'examples', name: 'Example sentences', about: 'The sentences shown under a meaning.', size: 'about 7 MB', get: () => data.downloadExamples() },
  { id: 'english', name: 'English lexicon (WordNet)', about: 'English words beside the meanings: what they mean, and words like them.', size: 'about 4.5 MB', get: () => data.downloadEnglish() }
];

/** Offline copy (?s=offline), laid out as MyOrdbok's: each part of the dictionary a row, with what is on this device. */
export async function offlinePane() {
  const list = h('ul', { class: 'offline-packs' });
  const status = h('p', { class: 'offline-status', role: 'status' });
  const use = h('p', { class: 'offline-use' });
  const source = h('p', { class: 'offline-use' });
  const page = h(
    'div',
    { class: 'ws-work offline' },
    h('h1', { class: 'ws-settings-title' }, 'Offline copy'),
    h('p', { class: 'offline-lead' }, 'The dictionary is kept on this device, so words are found without a connection. The larger parts are downloaded only when asked for.'),
    status,
    list,
    use,
    source,
    h('p', { class: 'offline-note' }, 'Likes, answers and suggestions wait on the device and are sent when a connection is back; comments and messages need one.')
  );
  const refresh = async () => {
    const info = await data.info();
    if (!info) {
      status.textContent = 'Preparing the dictionary…';
      return;
    }
    status.textContent = '';
    const has = (id) => id === 'words' || info.tiers.includes(id);
    list.replaceChildren(
      ...PACKS.map((pack) => {
        const mine = has(pack.id);
        const state = h('span', { class: 'offline-state' }, mine ? (pack.id === 'words' ? `On this device: ${info.stats.words.toLocaleString()} words, ${info.stats.senses.toLocaleString()} meanings` : pack.id === 'examples' ? `On this device: ${info.stats.examples.toLocaleString()} sentences` : 'On this device') : pack.size);
        const bar = h('progress', { hidden: true });
        const act = h('button', { type: 'button', class: 'offline-act', hidden: mine }, 'Download');
        act.addEventListener('click', async () => {
          act.disabled = true;
          bar.hidden = false;
          state.textContent = 'Downloading…';
          try {
            await pack.get();
            used('offline');
            await refresh();
          } catch (err) {
            act.disabled = false;
            bar.hidden = true;
            state.textContent = err instanceof Error ? err.message : String(err);
          }
        });
        return h('li', { class: mine ? 'offline-pack offline-have' : 'offline-pack' }, h('div', { class: 'offline-text' }, h('strong', null, pack.name), h('span', null, pack.about), state, bar), h('div', { class: 'offline-buttons' }, act));
      })
    );
    source.textContent = `Data release ${info.ref.slice(0, 12)}, tables format ${info.format}.`;
    const e = await navigator.storage?.estimate?.().catch(() => null);
    use.textContent = e?.usage && e?.quota ? `This site uses ${bytes(e.usage)} of the space the browser allows (${bytes(e.quota)}).` : '';
  };
  await refresh();
  return [h('main', { class: 'ws-main ws-account ws-offline', 'aria-label': 'Offline copy' }, page)];
}

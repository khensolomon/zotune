// Offline copy (?s=offline, and the same block in Settings): what this
// device keeps of the dictionary, and what more it can keep. The words and
// meanings arrive by themselves; example sentences and the English lexicon
// are downloaded here, once each.

import { h } from '../dom.js';
import { data } from '../search-client.js';
import { used } from '../used.js';
import { pane } from './frame.js';
import { block, hero } from './ui.js';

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

export async function offlinePane() {
  const box = h('div', null);
  const draw = async () => box.replaceChildren(offlineBlock(await data.info(), draw));
  await draw();
  box.className = 'ws-card';
  return pane(
    'ws-offline',
    [hero('Offline copy', 'The dictionary on this device', 'Words are found without a connection. Example sentences and the English lexicon are larger and are downloaded only when asked for. Likes, answers and suggestions wait on the device and are sent when a connection is back.'), block('On this device', box)],
    { narrow: true }
  );
}

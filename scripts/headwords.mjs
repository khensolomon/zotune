// Fills the headwords table (assets/db/migrations/0004_headwords.sql) from
// the dictionary's tables at the release named in app/data/source.json, so
// the Worker can write each word's page for readers that run no scripts and
// list it in the sitemap (docs/search-engines.md).
//
//   node scripts/headwords.mjs                 dry run: downloads, counts, shows a few
//   node scripts/headwords.mjs --out FILE      also writes the SQL to FILE
//   node scripts/headwords.mjs --apply         writes the SQL and runs it on the database
//
// Run at each data release (when app/data/source.json changes). The table is
// emptied and filled again in one file, so it never mixes two releases.
// Stdlib only; the tables are read with the app's own reader (app/js/cite.js).

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cite from '../app/js/cite.js';
import { matchKey } from '../app/js/text.js';
import { summaryOf } from '../shared/summary.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BATCH = 100;

const quote = (text) => `'${String(text).replace(/'/g, "''")}'`;

/** The rows for a model: one per headword that has meanings of its own. */
export function headwordRows(model) {
  const rows = new Map();
  for (const id of model.words.keys()) {
    if (!model.sensesByWord.has(id)) continue; // a spelling that only points to another word
    const e = cite.entry(model, id, { exampleLimit: 0 });
    if (!e || !e.word) continue;
    const summary = summaryOf(e.senses.map((s) => ({ type: s.typeName, terms: s.terms })));
    const key = matchKey(e.word);
    if (!summary || !key || key.length > 120 || e.word.length > 120) continue;
    rows.set(`${key}\t${e.word}`, { key, word: e.word, summary });
  }
  return [...rows.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.word < b.word ? -1 : 1));
}

/** The SQL that replaces the table's content with `rows` of release `ref`. */
export function headwordsSql(rows, ref) {
  const out = ['DELETE FROM headwords;'];
  for (let i = 0; i < rows.length; i += BATCH) {
    out.push(`INSERT INTO headwords (key, word, summary) VALUES\n${rows.slice(i, i + BATCH).map((r) => `(${quote(r.key)}, ${quote(r.word)}, ${quote(r.summary)})`).join(',\n')};`);
  }
  out.push(`INSERT INTO headwords_release (id, ref, words) VALUES (1, ${quote(ref)}, ${rows.length}) ON CONFLICT (id) DO UPDATE SET ref = excluded.ref, words = excluded.words, loaded_at = unixepoch();`);
  return `${out.join('\n')}\n`;
}

async function download(source) {
  const base = source.base.replace('{ref}', encodeURIComponent(source.ref));
  const texts = {};
  for (const path of cite.TIERS.core) {
    const res = await fetch(base + path);
    if (!res.ok) throw new Error(`Download of ${path} failed: HTTP ${res.status} from ${base + path}`);
    texts[path] = await res.text();
  }
  return texts;
}

async function main(args) {
  const known = ['--apply', '--out'];
  for (const [i, a] of args.entries()) if (a.startsWith('--') && !known.includes(a)) throw new Error(`Unknown option ${a}. Options: --out FILE, --apply.`);
  else if (!a.startsWith('--') && args[i - 1] !== '--out') throw new Error(`Unexpected argument ${a}.`);
  const apply = args.includes('--apply');
  const outAt = args.indexOf('--out');
  if (outAt >= 0 && !args[outAt + 1]) throw new Error('--out needs a file.');
  const source = JSON.parse(readFileSync(join(ROOT, 'app', 'data', 'source.json'), 'utf8'));
  console.log(`Reading the tables of ${source.ref.slice(0, 12)} (format ${source.format})…`);
  const texts = await download(source);
  const config = JSON.parse(texts['configuration.json']);
  cite.checkConfiguration(config, source.format);
  const tables = {};
  for (const path of cite.TIERS.core) if (path.endsWith('.tsv')) tables[path] = cite.parseTable(texts[path], path, config);
  const rows = headwordRows(cite.buildModel(config, tables));
  if (rows.length < 1000) throw new Error(`Only ${rows.length} headwords came out of the tables; refusing to replace the table with so few.`);
  console.log(`${rows.length} headwords. For example:`);
  for (const r of [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)]) console.log(`  ${r.word} ${r.summary}`);
  const sql = headwordsSql(rows, source.ref);
  const file = outAt >= 0 ? args[outAt + 1] : apply ? join(mkdtempSync(join(tmpdir(), 'zotune-headwords-')), 'headwords.sql') : null;
  if (file) {
    writeFileSync(file, sql);
    console.log(`SQL written to ${file} (${Math.round(sql.length / 1024)} KB).`);
  }
  if (!apply) {
    console.log('Dry run: nothing changed. Add --apply to replace the headwords in the database.');
    return;
  }
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'zotune', '--env', 'beta', '--remote', '--yes', '--file', file], { stdio: 'inherit', cwd: ROOT });
  console.log(`The database now holds the ${rows.length} headwords of ${source.ref.slice(0, 12)}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(`headwords: ${err.message}`);
    process.exit(1);
  });
}

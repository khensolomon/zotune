// Release version (Node standard library only).
//
//   node scripts/version.mjs                                  show the next version
//   node scripts/version.mjs --note "…" [--note "…"] --apply  stamp it
//   node scripts/version.mjs --note "…" --build 40 --apply    a higher build number of choice
//
// The version is today's date and the next build number (scripts/app-version.mjs
// has the form and why the build number never starts again). A stamp writes
// package.json, the source; package-lock.json and src-tauri/tauri.conf.json,
// which follow it; and a CHANGELOG.md section with the notes given. Everything
// is read and checked before anything is written. Without --apply nothing is
// written.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { fromPackageVersion, packageVersion, semverOf, storeBuild, releaseDate } from './app-version.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FILES = {
  pkg: join(ROOT, 'package.json'),
  lock: join(ROOT, 'package-lock.json'),
  tauri: join(ROOT, 'src-tauri', 'tauri.conf.json'),
  changelog: join(ROOT, 'CHANGELOG.md')
};
const VERSIONS_HEADING = '## Versions';

function fail(message) {
  console.error(`version: ${message}`);
  process.exit(1);
}

/**
 * The version after `current` (yy.mm.dd.build) on `date` (a Date, local time):
 * that date and the next build number, or `build` if given and higher.
 */
export function nextVersion(current, date, build) {
  const p = (n) => String(n).padStart(2, '0');
  const today = `${p(date.getFullYear() % 100)}.${p(date.getMonth() + 1)}.${p(date.getDate())}`;
  const m = /^(\d{2}\.\d{2}\.\d{2})\.(\d+)$/.exec(current);
  if (!m) throw new Error(`Invalid current version: ${current}`);
  if (m[1] > today) throw new Error(`The current version ${current} is later than today (${today}).`);
  const last = Number(m[2]);
  const next = build ?? last + 1;
  if (!Number.isInteger(next) || next <= last) throw new Error(`The build number must be a whole number above ${last}; got ${build}.`);
  const version = `${today}.${next}`;
  storeBuild(version); // refuses a number the stores cannot take
  return version;
}

/** tauri.conf.json with the version of `version` written in; refuses one without the store sections. */
export function stampTauri(conf, version) {
  if (!conf.bundle?.android || !conf.bundle?.iOS) throw new Error('src-tauri/tauri.conf.json has no bundle.android or bundle.iOS');
  return {
    ...conf,
    version: semverOf(version),
    bundle: {
      ...conf.bundle,
      android: { ...conf.bundle.android, versionCode: storeBuild(version) },
      iOS: { ...conf.bundle.iOS, bundleVersion: String(storeBuild(version)) }
    }
  };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const notes = [];
  let build;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--note' || args[i] === '--build') {
      const text = args[i + 1];
      if (!text || text.startsWith('--')) fail(`${args[i]} needs a value.`);
      if (args[i] === '--note') notes.push(text.trim());
      else build = Number(text);
      i++;
    } else if (args[i] !== '--apply') fail(`Unknown argument: ${args[i]}`);
  }

  const pkg = JSON.parse(await readFile(FILES.pkg, 'utf8'));
  const current = fromPackageVersion(pkg.version);
  const version = nextVersion(current, new Date(), build);
  const date = releaseDate(version);

  console.log(`current  v${current}`);
  console.log(`next     v${version}  (package.json ${packageVersion(version)}, installers ${semverOf(version)}, store build ${storeBuild(version)}, ${date})`);
  if (!apply) {
    console.log('Dry run. Add --note "…" for each change and --apply to write.');
    return;
  }
  if (!notes.length) fail('Give at least one --note describing the release.');

  const changelog = await readFile(FILES.changelog, 'utf8');
  const at = changelog.indexOf(`${VERSIONS_HEADING}\n`);
  if (at < 0) fail(`CHANGELOG.md has no "${VERSIONS_HEADING}" heading.`);
  const insertAt = at + VERSIONS_HEADING.length + 1;
  const section = `\n### v${version} — ${date}\n\n${notes.map((n) => `- ${n}`).join('\n')}\n`;

  const tauri = stampTauri(JSON.parse(await readFile(FILES.tauri, 'utf8')), version);
  const lock = JSON.parse(await readFile(FILES.lock, 'utf8'));
  pkg.version = packageVersion(version);
  lock.version = pkg.version;
  if (lock.packages?.['']) lock.packages[''].version = pkg.version;

  await writeFile(FILES.pkg, `${JSON.stringify(pkg, null, 2)}\n`);
  await writeFile(FILES.lock, `${JSON.stringify(lock, null, 2)}\n`);
  await writeFile(FILES.tauri, `${JSON.stringify(tauri, null, 2)}\n`);
  await writeFile(FILES.changelog, changelog.slice(0, insertAt) + section + changelog.slice(insertAt));
  console.log(`Wrote v${version} to package.json, package-lock.json, src-tauri/tauri.conf.json and CHANGELOG.md.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => fail(err.message));
}

// The desktop release's scripts: the installers gathered under their
// published names, and the updater's manifest made from their signatures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BUNDLES, collect } from '../scripts/collect-bundles.mjs';
import { PLATFORMS, manifest } from '../scripts/updater-manifest.mjs';

function built(os, { sig = true } = {}) {
  const from = mkdtempSync(join(tmpdir(), 'zotune-bundle-'));
  for (const b of BUNDLES[os]) {
    mkdirSync(join(from, b.dir), { recursive: true });
    writeFileSync(join(from, b.dir, `zotune_27.1.2${b.ends}`), b.name);
    if (b.signed && sig) writeFileSync(join(from, b.dir, `zotune_27.1.2${b.ends}.sig`), `sig of ${b.name}\n`);
  }
  return from;
}

test('the installers are gathered under names that stay the same from release to release', () => {
  const to = mkdtempSync(join(tmpdir(), 'zotune-release-'));
  const dry = collect({ os: 'linux', from: built('linux'), to: join(to, 'none') });
  assert.equal(dry.length, 4, 'three packages and the AppImage\'s signature');
  assert.throws(() => readFileSync(join(to, 'none', 'Zotune.linux.x64.deb')), 'a dry run copies nothing');
  for (const os of ['linux', 'win', 'mac']) collect({ os, from: built(os), to, apply: true });
  assert.equal(readFileSync(join(to, 'Zotune.win.x64.exe'), 'utf8'), 'Zotune.win.x64.exe');
  assert.equal(readFileSync(join(to, 'Zotune.mac.universal.app.tar.gz.sig'), 'utf8'), 'sig of Zotune.mac.universal.app.tar.gz\n');
});

test('a missing installer or signature stops the release', () => {
  assert.throws(() => collect({ os: 'win', from: built('win', { sig: false }), to: 'x' }), /TAURI_SIGNING_PRIVATE_KEY/);
  assert.throws(() => collect({ os: 'linux', from: mkdtempSync(join(tmpdir(), 'zotune-empty-')), to: 'x' }), /appimage\/\*\.AppImage: none/);
  assert.throws(() => collect({ os: 'bsd', from: 'x', to: 'x' }), /unknown --os/);
});

test('the updater\'s manifest names every system, its download and its signature', () => {
  const to = mkdtempSync(join(tmpdir(), 'zotune-release-'));
  for (const os of ['linux', 'win']) collect({ os, from: built(os), to, apply: true });
  assert.throws(() => manifest({ dir: to, version: '27.01.02.21', tag: 'v27.01.02.21', repo: 'khensolomon/zotune' }), /no signature for[\s\S]*darwin/);
  collect({ os: 'mac', from: built('mac'), to, apply: true });
  const out = manifest({ dir: to, version: '27.01.02.21', tag: 'v27.01.02.21', repo: 'khensolomon/zotune', date: new Date(0) });
  assert.equal(out.version, '27.1.2+21', 'semver, with the build the app compares too');
  assert.deepEqual(Object.keys(out.platforms).sort(), Object.keys(PLATFORMS).sort());
  assert.deepEqual(out.platforms['windows-x86_64'], { signature: 'sig of Zotune.win.x64.exe', url: 'https://github.com/khensolomon/zotune/releases/download/v27.01.02.21/Zotune.win.x64.exe' });
  assert.equal(out.platforms['darwin-aarch64'].url, out.platforms['darwin-x86_64'].url, 'one universal app for both kinds of Mac');
});

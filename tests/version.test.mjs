import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { packageVersion, fromPackageVersion, semverOf, releaseSemver, storeBuild, releaseDate, appVersion, stampHtml } from '../scripts/app-version.mjs';
import { nextVersion, stampTauri } from '../scripts/version.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('package.json holds the version; the lock file, the apps and the changelog follow it', () => {
  const stamped = JSON.parse(read('package.json')).version;
  const version = fromPackageVersion(stamped);
  assert.equal(appVersion(new URL('..', import.meta.url).pathname), version);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, stamped);
  assert.equal(lock.packages[''].version, stamped);
  const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.deepEqual(stampTauri(tauri, version), tauri, 'src-tauri/tauri.conf.json carries the stamped version');
  assert.match(read('CHANGELOG.md'), new RegExp(`^### v${version.replaceAll('.', '\\.')} — ${releaseDate(version)}$`, 'm'));
  assert.equal(existsSync(new URL('../app/version.json', import.meta.url)), false, 'no second copy of the version');
});

test('the source page leaves its version empty for whoever serves it', () => {
  const html = read('app/index.html');
  assert.equal(html.split('<meta name="application-name" content="zotune.com" data-version="">').length - 1, 1);
  assert.match(stampHtml(html, '26.10.17.5'), /data-version="26\.10\.17\.5"/);
  assert.throws(() => stampHtml('<head></head>', '26.10.17.5'), /found 0/);
  assert.throws(() => stampHtml(stampHtml(html, '26.10.17.5'), '26.10.17.6'), /found 0/, 'a page that already carries a version is not stamped twice');
  assert.throws(() => stampHtml(html, '26.1017.5'), /not yy\.mm\.dd\.build/);
});

test('one version, written for each reader of it', () => {
  assert.equal(packageVersion('26.12.30.15'), '26.12.30+15');
  assert.equal(fromPackageVersion('26.12.30+15'), '26.12.30.15');
  assert.equal(semverOf('26.01.05.15'), '26.1.5', 'semver allows no leading zeros');
  assert.equal(releaseSemver('26.01.05.15'), '26.1.5+15');
  assert.equal(storeBuild('26.12.30.15'), 15);
  assert.equal(releaseDate('26.12.30.15'), '2026-12-30');
  for (const bad of ['26.1018.2', '26.10.18.2', '26.10.18+0', '26.10.18+02', '26.13.01+1']) {
    assert.throws(() => fromPackageVersion(bad), Error, bad);
  }
  assert.throws(() => storeBuild('26.12.30.2100000001'), /outside/);
});

test('the build number goes up with every stamp and never starts again', () => {
  assert.equal(nextVersion('26.10.18.2', new Date(2026, 11, 30)), '26.12.30.3', 'a new day keeps counting');
  assert.equal(nextVersion('26.12.30.3', new Date(2026, 11, 30)), '26.12.30.4');
  assert.equal(nextVersion('26.12.30.3', new Date(2026, 11, 31), 40), '26.12.31.40');
  assert.throws(() => nextVersion('26.12.30.3', new Date(2026, 11, 31), 3), /above 3/);
  assert.throws(() => nextVersion('26.12.31.1', new Date(2026, 11, 30)), /later than today/);
});

test('a stamp writes the installers\' version and the stores\' build number', () => {
  const conf = { version: '0.0.0', identifier: 'com.zotune.app', bundle: { active: true, android: { minSdkVersion: 26, versionCode: 1 }, iOS: { bundleVersion: '1' } } };
  const stamped = stampTauri(conf, '26.01.05.15');
  assert.equal(stamped.version, '26.1.5');
  assert.equal(stamped.bundle.android.versionCode, 15);
  assert.equal(stamped.bundle.android.minSdkVersion, 26);
  assert.equal(stamped.bundle.iOS.bundleVersion, '15');
  assert.equal(stamped.identifier, 'com.zotune.app');
  assert.throws(() => stampTauri({ bundle: {} }, '26.01.05.15'), /no bundle\.android or bundle\.iOS/);
});

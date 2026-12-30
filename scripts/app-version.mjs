// The app version (Node standard library only). package.json is the only
// place it is written; everything else is derived from it here.
//
// The version is a date and a build number: 26.12.30.15 is build 15, made on
// 30 December 2026. The build number is one counter for every target (web,
// desktop, Android, iOS): it goes up by one with every stamp and never starts
// again, because a store accepts a build number once and only higher ones
// after it.
//
//   package.json          "version": "26.12.30+15"     the source
//   the page, the shell   26.12.30.15                  what the app shows
//   tauri.conf.json       version 26.12.30             installers want semver
//                         bundle.android.versionCode,
//                         bundle.iOS.bundleVersion 15  the store build number
//   Linux packages, tags  26.12.30+15                  dpkg and rpm order it
//
// The page carries the version in
// <meta name="application-name" content="zotune.com" data-version="…">,
// which app/index.html leaves empty and whoever serves the page fills in:
// the release build (which the app also packages) and the development server.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const META_EMPTY = '<meta name="application-name" content="zotune.com" data-version="">';

/** Android's versionCode may not pass this; iOS takes any such integer too. */
export const HIGHEST_BUILD = 2_100_000_000;

const DISPLAY = /^(\d{2})\.(\d{2})\.(\d{2})\.(\d+)$/;

function parts(version) {
  const m = DISPLAY.exec(String(version));
  if (!m) throw new Error(`version ${version} is not yy.mm.dd.build (as 26.12.30.15)`);
  const [, yy, mm, dd, build] = m;
  if (+mm < 1 || +mm > 12 || +dd < 1 || +dd > 31) throw new Error(`version ${version} does not name a date`);
  const n = Number(build);
  if (n < 1 || n > HIGHEST_BUILD) throw new Error(`version ${version}: build ${n} is outside 1–${HIGHEST_BUILD}`);
  return { yy, mm, dd, build: n };
}

/** package.json's form: 26.12.30.15 → 26.12.30+15. */
export function packageVersion(version) {
  const { yy, mm, dd, build } = parts(version);
  return `${yy}.${mm}.${dd}+${build}`;
}

/** The app's form from package.json's: 26.12.30+15 → 26.12.30.15. */
export function fromPackageVersion(text) {
  const m = /^(\d{2}\.\d{2}\.\d{2})\+([1-9]\d*)$/.exec(String(text));
  if (!m) throw new Error(`package.json version "${text}" is not yy.mm.dd+build (as 26.12.30+15)`);
  const version = `${m[1]}.${m[2]}`;
  parts(version);
  return version;
}

/** The installers' semver: 26.01.05.15 → 26.1.5 (semver allows no leading zeros). */
export function semverOf(version) {
  const { yy, mm, dd } = parts(version);
  return `${Number(yy)}.${Number(mm)}.${Number(dd)}`;
}

/** Semver with the build in its metadata, for Linux packages and the updater: 26.01.05.15 → 26.1.5+15. */
export function releaseSemver(version) {
  return `${semverOf(version)}+${parts(version).build}`;
}

/** The store build number: Android's versionCode and iOS's build. */
export function storeBuild(version) {
  return parts(version).build;
}

/** 26.12.30.15 → 2026-12-30 */
export function releaseDate(version) {
  const { yy, mm, dd } = parts(version);
  return `20${yy}-${mm}-${dd}`;
}

/** The version the repository under `root` is at, as yy.mm.dd.build. */
export function appVersion(root) {
  return fromPackageVersion(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version);
}

/** index.html with the version filled in; the empty meta must be there exactly once. */
export function stampHtml(html, version) {
  parts(version);
  const found = html.split(META_EMPTY).length - 1;
  if (found !== 1) throw new Error(`app/index.html must hold exactly one ${META_EMPTY}; found ${found}.`);
  return html.replace(META_EMPTY, `<meta name="application-name" content="zotune.com" data-version="${version}">`);
}

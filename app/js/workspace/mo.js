// What MyOrdbok's workspace sections lean on, under the names they use
// there, so that a section brought over from it stays the same code line for
// line: its text helpers (t, num, ago, shortDate, list), its elements (h,
// icon), and its requests (getJSON, postJSON, request).
//
// Zotune has one interface language, so t() only fills the {names} in.

import { h as element } from '../dom.js';
import * as api from '../api.js';
import { ICONS } from './icons.js';

export { ICONS };

const SVG = 'http://www.w3.org/2000/svg';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const grouped = new Intl.NumberFormat('en-GB');

export const num = (n) => grouped.format(n);

/** `text` with each {name} filled from `vars`; a number is written as num() writes it. */
export function t(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name) => {
    if (!(name in vars)) throw new Error(`“${text}” needs {${name}}.`);
    return typeof vars[name] === 'number' ? num(vars[name]) : vars[name];
  });
}

/** A text for later: the lists of choices are written with it. */
export const mark = (text) => text;

/** `text` with each {name} filled by a string or a node: the pieces, for an element's children. */
export function tx(text, vars) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    if (!(m[1] in vars)) throw new Error(`“${text}” needs {${m[1]}}.`);
    out.push(text.slice(last, m.index));
    const v = vars[m[1]];
    out.push(typeof v === 'number' ? num(v) : v);
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

/** "a, b and c". */
export function list(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** "3 Jan", with the year on request; { utc } reads the date as UTC. */
export function shortDate(date, options = {}) {
  const day = options.utc ? date.getUTCDate() : date.getDate();
  const month = options.utc ? date.getUTCMonth() : date.getMonth();
  const year = options.utc ? date.getUTCFullYear() : date.getFullYear();
  return `${day} ${MONTHS[month]}${options.year ? ` ${year}` : ''}`;
}

/** How long ago `seconds` (Unix time) was; short: "5 m", "2 h", "3 d". */
export function ago(seconds, short = false) {
  const diff = Date.now() / 1000 - seconds;
  if (short) {
    if (diff < 3600) return `${Math.max(1, Math.floor(diff / 60))} m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} h`;
    return `${Math.floor(diff / 86400)} d`;
  }
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 172800) return 'yesterday';
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)} days ago`;
  return shortDate(new Date(seconds * 1000), { year: true });
}

/**
 * An element, as dom.js makes it. A `style` is set through the element's own
 * style, which the page's policy allows where a style attribute is refused.
 */
export function h(tag, attrs, ...children) {
  if (!attrs || !('style' in attrs)) return element(tag, attrs, ...children);
  const { style, ...rest } = attrs;
  const el = element(tag, rest, ...children);
  el.style.cssText = style;
  return el;
}

/** An icon of icons.js (or any constant SVG inside), `size` pixels square. */
export function icon(inside, size = 20) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  // The site's own icons are sized by its stylesheet; these keep the size they were made at.
  svg.style.width = svg.style.height = `${size}px`;
  svg.innerHTML = inside;
  return svg;
}

export const getJSON = (path) => api.get(path);
export const postJSON = (path, body) => api.post(path, body);
/** The response itself, for a download. */
export const request = (path) => fetch(path, { credentials: 'same-origin' });

export const definitionHref = (word) => `/definition/${encodeURIComponent(word)}`;

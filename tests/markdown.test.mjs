import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse, parseInline, slug } from '../app/js/markdown.js';

test('headings, paragraphs and lists', () => {
  const blocks = parse('# Privacy\n\nLast updated today.\nSecond line.\n\n## On your device\n\n- one\n- two\n\n1. first\n2. second\nAfter.');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'paragraph', 'heading', 'list', 'list', 'paragraph']);
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[2].id, 'on-your-device');
  assert.deepEqual(blocks[1].inline, [{ type: 'text', text: 'Last updated today. Second line.' }]);
  assert.equal(blocks[3].ordered, false);
  assert.equal(blocks[3].items.length, 2);
  assert.equal(blocks[4].ordered, true);
});

test('inline marks and links', () => {
  assert.deepEqual(parseInline('a **b** *c* `d` [e](/f)'), [
    { type: 'text', text: 'a ' },
    { type: 'strong', children: [{ type: 'text', text: 'b' }] },
    { type: 'text', text: ' ' },
    { type: 'em', children: [{ type: 'text', text: 'c' }] },
    { type: 'text', text: ' ' },
    { type: 'code', text: 'd' },
    { type: 'text', text: ' ' },
    { type: 'link', href: '/f', children: [{ type: 'text', text: 'e' }] }
  ]);
  assert.deepEqual(parseInline('`**not bold**`'), [{ type: 'code', text: '**not bold**' }]);
  assert.deepEqual(parseInline('<b>x</b>'), [{ type: 'text', text: '<b>x</b>' }], 'HTML stays text');
});

test('only safe links are allowed', () => {
  for (const href of ['https://example.com', 'mailto:a@b.c', '/privacy', '#top']) assert.equal(parseInline(`[x](${href})`)[0].href, href);
  assert.throws(() => parseInline('[x](javascript:alert(1))'), /not allowed/);
  assert.throws(() => parseInline('[x](privacy.html)'), /not allowed/);
});

test('heading ids', () => {
  assert.equal(slug('Usage statistics'), 'usage-statistics');
  assert.equal(slug('Zolai–English, at a glance!'), 'zolai-english-at-a-glance');
});

test('every page in app/content reads, starts with a title and links only to known places', () => {
  const dir = new URL('../app/content/', import.meta.url);
  const pages = readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.deepEqual(pages.sort(), ['cookies.md', 'credits.md', 'privacy.md', 'terms.md']);
  const routes = ['/privacy', '/terms', '/cookies', '/credits', '/settings', '/about', '/contact', '/'];
  const ids = Object.fromEntries(pages.map((f) => [`/${f.replace('.md', '')}`, parse(readFileSync(new URL(f, dir), 'utf8')).filter((b) => b.type === 'heading').map((b) => b.id)]));
  for (const f of pages) {
    const blocks = parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(blocks[0].type, 'heading', `${f} starts with a title`);
    assert.equal(blocks[0].level, 1);
    const links = [];
    const walk = (nodes) => nodes.forEach((n) => (n.type === 'link' ? links.push(n.href) : n.children && walk(n.children)));
    blocks.forEach((b) => (b.items ? b.items.forEach(walk) : walk(b.inline)));
    for (const href of links.filter((l) => l.startsWith('/'))) {
      const [path, hash] = href.split('#');
      assert.ok(routes.includes(path), `${f} links to unknown page ${path}`);
      if (hash && ids[path]) assert.ok(ids[path].includes(hash), `${f} links to missing section ${href}`);
    }
  }
});

test('the footer links to the separate pages', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));
  for (const p of ['/about', '/privacy', '/terms', '/cookies']) assert.match(footer, new RegExp(`<a href="${p}">`));
  assert.doesNotMatch(footer, /hidden/, 'a reader without scripts sees the footer');
  const css = readFileSync(new URL('../app/css/app.css', import.meta.url), 'utf8');
  assert.match(css, /body\[data-layout='home'\] \.site-footer \{ display: none; \}/, 'the home page has no footer');
  assert.doesNotMatch(html, /about#(privacy|terms|cookies)/);
});

test('the page says what Zotune is and links to its privacy policy before any script runs', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  const fixed = html.slice(html.indexOf('<!--static-->'), html.indexOf('<!--/static-->'));
  assert.match(html, /<title>Zotune: /);
  assert.match(fixed, /<h1>Zotune<\/h1>/);
  assert.match(fixed, /free Zolai–English dictionary/);
  assert.match(fixed, /<a href="\/privacy">Privacy policy<\/a>/);
});

test('the privacy page says what is received at sign-in, how it is used, shared, kept and deleted', () => {
  const text = readFileSync(new URL('../app/content/privacy.md', import.meta.url), 'utf8');
  for (const part of ['What Zotune receives', 'How it is used', 'Who it is shared with', 'How long it is kept, and deleting it', 'Google API Services User Data Policy', '`openid`, `email` and `profile`']) assert.ok(text.includes(part), part);
});

test('every link into a page of text names a heading that page has', async () => {
  const { readdirSync } = await import('node:fs');
  const { parse } = await import('../app/js/markdown.js');
  const ids = {};
  const dir = new URL('../app/content/', import.meta.url);
  for (const f of readdirSync(dir)) ids[f.replace('.md', '')] = new Set(parse(readFileSync(new URL(f, dir), 'utf8')).filter((b) => b.type === 'heading').map((b) => b.id));
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, d)) : [new URL(e.name, d)]));
  const sources = [...walk(new URL('../app/js/', import.meta.url)), ...walk(dir), new URL('../app/index.html', import.meta.url)];
  let seen = 0;
  for (const file of sources) {
    for (const [, page, id] of readFileSync(file, 'utf8').matchAll(/\/(privacy|terms|cookies)#([a-z0-9-]+)/g)) {
      seen += 1;
      assert.ok(ids[page].has(id), `${file.pathname.split('/app/')[1]} links to /${page}#${id}, which that page does not have`);
    }
  }
  assert.ok(seen > 0);
});

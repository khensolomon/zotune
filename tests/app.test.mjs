import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchKey, markedParts } from '../app/js/text.js';
import { buildIndex, search, resolve, neighbours } from '../app/js/search-index.js';
import { route, match, hashPath, isServerPath } from '../app/js/router.js';

const docs = [
  { id: 'w1', word: 'it', gloss: 'love', keys: [['it', 'word', 0], ['love', 'english', 0]] },
  { id: 'w2', word: 'itna', gloss: 'love, affection', keys: [['itna', 'word', 0], ['it na', 'spelling', 0], ['love', 'english', 0.1], ['affection', 'english', 0.2]] },
  { id: 'w5', word: 'Pasian', gloss: 'God', keys: [['Pasian', 'word', 0], ['God', 'english', 0]] },
  { id: 'w6', word: 'pasian', gloss: 'worship', keys: [['pasian', 'word', 0]] }
];

test('matchKey joins split and hyphenated spellings', () => {
  assert.equal(matchKey('amaute'), 'amaute');
  assert.equal(matchKey('amau te'), 'amaute');
  assert.equal(matchKey(' Amau-te '), 'amaute');
  assert.equal(matchKey('it·na'), 'itna');
  assert.equal(matchKey('café'), 'cafe');
  assert.equal(matchKey(''), '');
});

test('markedParts separates Zolai mentions and links', () => {
  assert.deepEqual(markedParts('from <it>, and {na} here'), [
    { kind: 'text', text: 'from ' },
    { kind: 'link', text: 'it' },
    { kind: 'text', text: ', and ' },
    { kind: 'zo', text: 'na' },
    { kind: 'text', text: ' here' }
  ]);
  assert.deepEqual(markedParts('<a/b>').map((p) => p.text), ['a', '/', 'b']);
});

test('search finds Zolai, spellings and English from one input', () => {
  const index = buildIndex(docs);
  assert.equal(search(index, 'itna')[0].word, 'itna');
  assert.equal(search(index, 'it na')[0].word, 'itna');
  assert.equal(search(index, 'IT-NA')[0].word, 'itna');
  const english = search(index, 'affection');
  assert.equal(english[0].word, 'itna');
  assert.equal(english[0].side, 'english');
  assert.deepEqual(search(index, '   '), []);
  assert.deepEqual(search(index, 'zzzz'), []);
});

test('exact headword outranks a longer prefix match', () => {
  const hits = search(buildIndex(docs), 'it');
  assert.equal(hits[0].word, 'it');
  assert.ok(hits.some((h) => h.word === 'itna'));
});

test('resolve prefers the spelling with the same case', () => {
  const index = buildIndex(docs);
  assert.equal(resolve(index, 'Pasian'), 'w5');
  assert.equal(resolve(index, 'pasian'), 'w6');
  assert.equal(resolve(index, 'nothing like this'), null);
});

test('neighbours follow alphabetical order', () => {
  const n = neighbours(buildIndex(docs), 'w2');
  assert.equal(n.prev, 'it');
  assert.ok(['Pasian', 'pasian'].includes(n.next));
});

test('router matches deep links', () => {
  route('/definition', 'empty');
  route('/definition/:word', 'word');
  assert.deepEqual(match('/definition/it%20na'), { view: 'word', params: { word: 'it na' } });
  assert.deepEqual(match('/definition/'), { view: 'empty', params: {} });
  assert.equal(match('/nowhere'), null);
});

test('hash addresses become plain paths; anchors are left alone', () => {
  const o = 'https://zotune.com';
  assert.equal(hashPath('#/definition/itna', o), '/definition/itna');
  assert.equal(hashPath('#/definition/ITNA', o), '/definition/ITNA');
  assert.equal(hashPath('#/settings#words', o), '/settings#words');
  assert.equal(hashPath('#/definition/in%20na', o), '/definition/in%20na');
  assert.equal(hashPath('#/', o), '/');
  assert.equal(hashPath('#words', o), null);
  assert.equal(hashPath('', o), null);
  assert.equal(hashPath('#//evil.example/x', o), null);
});

test('the security policy lets only the support forms leave the site', () => {
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
  const formAction = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('form-action '));
  assert.equal(formAction, "form-action 'self' https://www.paypal.com https://github.com");
});

test('nothing is sent to Google: no script, no address allowed, and its leftovers are cleared', async () => {
  const { analyticsCookies, cookieDomains } = await import('../app/js/leftovers.js');
  const html = readFileSync(new URL('../app/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /analytics|googletagmanager|gtag/i, 'the page and its Content Security Policy name no statistics address');
  assert.deepEqual(analyticsCookies(['_ga', '_ga_ABC123', '__cf_bm', 'theme', '_gat']), ['_ga', '_ga_ABC123']);
  assert.deepEqual(cookieDomains('beta.zotune.com'), ['beta.zotune.com', '.beta.zotune.com', 'zotune.com', '.zotune.com', 'com', '.com']);
});

test('a failed sign-in is explained; a sign-in starts on this site and comes back to it', async () => {
  const { signInError, signInHref, providerOrder, roleName, SIGN_IN_ERRORS } = await import('../app/js/account.js');
  assert.equal(signInError(null), null);
  assert.equal(signInError('cancelled'), SIGN_IN_ERRORS.cancelled);
  assert.match(signInError('not_configured', 'GOOGLE_CLIENT_SECRET'), /GOOGLE_CLIENT_SECRET is not set/);
  assert.doesNotMatch(signInError('not_configured', '<script>'), /script/);
  assert.equal(signInError('new_code'), 'The sign-in could not be completed.');
  assert.equal(signInHref('github', '/definition/itna?x=1', 'n1'), '/api/auth/github/start?return=%2Fdefinition%2Fitna%3Fx%3D1&n=n1');
  assert.notEqual(signInHref('google'), signInHref('google'), 'each address is new');
  assert.throws(() => signInHref('twitter', '/'), /Unknown sign-in provider/);
  const all = ['github', 'google', 'apple'];
  assert.deepEqual(providerOrder(all, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)'), ['apple', 'github', 'google']);
  assert.deepEqual(providerOrder(all, 'Mozilla/5.0 (Linux; Android 15)'), ['google', 'github', 'apple']);
  assert.deepEqual(providerOrder(all, 'Mozilla/5.0 (X11; Linux x86_64)'), all);
  assert.deepEqual(providerOrder(['github'], 'Macintosh'), ['github'], 'a provider not offered is not put first');
  assert.deepEqual(['member', 'editor', 'admin', 'owner'].map(roleName), ['Member', 'Editor', 'Administrator', 'Owner']);
});

test('a click on a sign-in link or a file leaves the page; a click on a page of the app does not', async () => {
  const { signInHref } = await import('../app/js/account.js');
  for (const p of ['github', 'google', 'apple']) assert.equal(isServerPath(new URL(signInHref(p, '/settings'), 'https://zotune.com').pathname), true, p);
  assert.equal(isServerPath('/assets/logo.svg'), true);
  for (const page of ['/', '/settings', '/definition/api', '/apiary']) assert.equal(isServerPath(page), false, page);
});

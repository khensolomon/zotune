import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index.js';
import { appOf } from '../worker/lib/guard.js';
import { newUserCode, userCode } from '../worker/routes/link.js';
import { appName } from '../app/js/api.js';
import { dashed } from '../app/js/views/link.js';
import { SITE, site, failure } from './helpers/site.mjs';

const APP = { 'x-zotune-app': 'android/27.01.02+18' };
/** A request as the app makes it: its header, no Origin, no cookie, a bearer token once linked. */
const asApp = (s, path, { data, token } = {}) =>
  worker.fetch(new Request(`${SITE}/api/${path}`, { method: data === undefined ? 'GET' : 'POST', headers: { ...APP, ...(data === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) }), s.env);

test('the app names itself; nothing else passes for it', () => {
  const named = (v) => appOf(new Request(SITE, { headers: v === null ? {} : { 'x-zotune-app': v } }));
  assert.equal(named('ios/27.01.02+18'), 'ios/27.01.02+18');
  assert.equal(named('desktop/27.01.02.18'), 'desktop/27.01.02.18');
  for (const v of [null, 'web/27.01.02+18', 'android', 'android/1.0', 'android/27.01.02+18 x']) assert.equal(named(v), null, String(v));
  assert.equal(appName('android', '27.01.02+18'), 'android/27.01.02+18');
  assert.equal(appName('linux', '27.01.02+18'), 'desktop/27.01.02+18');
  assert.equal(appName('ios', ''), null);
  assert.equal(userCode('acde-fghj'), 'ACDEFGHJ');
  assert.throws(() => userCode('ABCD-EFG0'), /eight letters/);
  assert.match(newUserCode(), /^[ACDEFGHJKMNPQRTUVWXY34679]{8}$/);
  assert.deepEqual([dashed('ABC'), dashed('ABCDEFGH')], ['ABC', 'ABCD-EFGH']);
});

test('an app is linked by a code the member approves on the website, and then acts as that member', async () => {
  const s = await site();
  assert.equal((await s.post(null, 'link/start', {})).status, 403, 'a browser does not link itself');
  const ask = await (await asApp(s, 'link/start', { data: {} })).json();
  assert.match(ask.user_code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(ask.url, `${SITE}/link?code=${ask.user_code}`);
  assert.deepEqual([ask.expires_in, ask.interval], [600, 4]);
  assert.deepEqual(await (await asApp(s, 'link/poll', { data: { device_code: ask.device_code } })).json(), { status: 'pending' });

  // The website: signed in, the member sees which device asks, and approves.
  assert.equal((await s.get(null, `link/code/${ask.user_code}`)).status, 401);
  assert.equal((await (await s.get('Mya', `link/code/${ask.user_code}`)).json()).device, 'android');
  assert.equal((await s.get('Mya', 'link/code/ACDE-FGHJ')).status, 404);
  // The app cannot approve itself, even with a member's session.
  const forged = await worker.fetch(new Request(`${SITE}/api/link/code/${ask.user_code}`, { method: 'POST', headers: { ...APP, cookie: s.who.Mya.cookie, 'content-type': 'application/json' }, body: '{"approve":true}' }), s.env);
  assert.equal(forged.status, 403);
  assert.equal((await s.post('Mya', `link/code/${ask.user_code}`, { approve: 'yes' })).status, 400);
  assert.equal((await s.post('Mya', `link/code/${ask.user_code}`, { approve: true })).status, 200);
  // The user code alone collects nothing; the app's own secret does, once.
  assert.deepEqual(await (await asApp(s, 'link/poll', { data: { device_code: 'x'.repeat(43) } })).json(), { status: 'expired' });
  const got = await (await asApp(s, 'link/poll', { data: { device_code: ask.device_code } })).json();
  assert.equal(got.status, 'approved');
  assert.deepEqual(await (await asApp(s, 'link/poll', { data: { device_code: ask.device_code } })).json(), { status: 'expired' });
  assert.equal(s.count('device_links'), 0);

  // The app, with its token: the member, and writes without an Origin.
  assert.equal((await (await asApp(s, 'me', { token: got.token })).json()).member.name, 'Mya');
  assert.equal((await (await asApp(s, 'me')).json()).member, null);
  const sent = await asApp(s, 'contribute', { token: got.token, data: { items: [{ type: 'like', payload: { entryId: 'e1', word: 'itna', on: true } }] } });
  assert.equal(sent.status, 200);
  assert.equal(s.count('likes', `user_id = ${s.who.Mya.id}`), 1);
  // Without the app's header, a write with no Origin is still refused.
  const bare = await worker.fetch(new Request(`${SITE}/api/contribute`, { method: 'POST', headers: { authorization: `Bearer ${got.token}`, 'content-type': 'application/json' }, body: '{"items":[]}' }), s.env);
  assert.equal(bare.status, 403);

  // The account lists the linked app, and signs it out.
  const { devices } = await (await s.get('Mya', 'devices')).json();
  assert.deepEqual(devices.map((d) => d.device), ['android']);
  assert.equal((await s.post('Nu', `devices/${devices[0].id}/remove`, {})).status, 404, "another member's device");
  assert.equal((await s.post('Mya', `devices/${devices[0].id}/remove`, {})).status, 200);
  assert.equal((await (await asApp(s, 'me', { token: got.token })).json()).member, null);
});

test('a refused or forgotten code gives nothing; the app signs itself out', async () => {
  const s = await site();
  const ask = await (await asApp(s, 'link/start', { data: {} })).json();
  await s.post('Mya', `link/code/${ask.user_code}`, { approve: false });
  assert.deepEqual(await (await asApp(s, 'link/poll', { data: { device_code: ask.device_code } })).json(), { status: 'denied' });
  assert.equal(s.count('sessions', 'device IS NOT NULL'), 0);
  // A code left waiting past its time.
  const late = await (await asApp(s, 'link/start', { data: {} })).json();
  s.raw.prepare('UPDATE device_links SET expires_at = unixepoch() - 1').run();
  assert.match(await failure(await s.post('Mya', `link/code/${late.user_code}`, { approve: true })), /expired or was already used/);
  assert.deepEqual(await (await asApp(s, 'link/poll', { data: { device_code: late.device_code } })).json(), { status: 'expired' });
  // Linked, then signed out from the app itself.
  const third = await (await asApp(s, 'link/start', { data: {} })).json();
  await s.post('Mya', `link/code/${third.user_code}`, { approve: true });
  const { token } = await (await asApp(s, 'link/poll', { data: { device_code: third.device_code } })).json();
  assert.equal((await asApp(s, 'auth/signout', { token, data: {} })).status, 200);
  assert.equal((await (await asApp(s, 'me', { token })).json()).member, null);
  assert.equal(s.count('sessions', `user_id = ${s.who.Mya.id} AND device IS NULL`), 1, "the member's browser stays signed in");
});

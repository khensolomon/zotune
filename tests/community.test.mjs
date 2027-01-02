import assert from 'node:assert/strict';
import { test } from 'node:test';
import { site, failure } from './helpers/site.mjs';

const FIELDS = { word: 'itna', gloss: 'love', pos: 'noun', note: 'as in the Tedim Bible' };

test('searches are counted per word and day, and editors sort what was never found', async () => {
  const s = await site();
  for (const [term, found] of [['Itna', true], ['itna', true], ['zzyx', false], ['zzyx', false], ['zzyx', false], ['lungdam mahmah', false]]) {
    assert.equal((await s.post(null, 'searches', { term, found })).status, 200);
  }
  assert.equal((await s.post(null, 'searches', { term: 'a@b.com', found: false })).status, 400);
  assert.equal((await s.post(null, 'searches', { term: 'x'.repeat(61), found: false })).status, 400);
  assert.equal(s.count('search_counts'), 3);
  assert.equal((await s.get('Mya', 'workspace/searches')).status, 403);
  const missed = await (await s.get('Edith', 'workspace/searches')).json();
  assert.deepEqual(missed.words.map((w) => [w.term, w.hits]), [['zzyx', 3], ['lungdam mahmah', 1]]);
  assert.deepEqual(missed.total, { words: 2, hits: 4 });
  assert.deepEqual(missed.counts, { listed: 2, words: 3, hits: 6, missed: 2, found: 1, labels: { none: 2, add: 0, misspelling: 0, noise: 0 } }, 'the counts of the period, across show and label');
  assert.equal((await (await s.get('Edith', 'workspace/searches?min=5')).json()).words.length, 0);
  assert.equal((await (await s.get('Edith', 'workspace/searches?shape=phrase')).json()).words[0].term, 'lungdam mahmah');
  assert.equal((await s.get('Edith', 'workspace/searches?shape=round')).status, 400);
  const one = await (await s.get('Edith', 'workspace/searches/word?term=zzyx')).json();
  assert.deepEqual([one.found, one.now, one.daily.length, one.label, one.near], [false, false, 1, null, []]);
  assert.equal((await s.get('Edith', 'workspace/searches/word?term=nothere')).status, 404);
  const found = await (await s.get('Edith', 'workspace/searches?show=found')).json();
  assert.deepEqual(found.words.map((w) => w.term), ['itna']);
  // Noise leaves the default list; "add" stays in it.
  assert.equal((await s.post('Edith', 'workspace/searches/mark', { terms: ['zzyx'], label: 'noise' })).status, 200);
  assert.equal((await s.post('Edith', 'workspace/searches/mark', { terms: ['lungdam mahmah'], label: 'add', note: 'common' })).status, 200);
  const open = await (await s.get('Edith', 'workspace/searches')).json();
  assert.deepEqual(open.words.map((w) => [w.term, w.label, w.note]), [['lungdam mahmah', 'add', 'common']]);
  assert.equal((await (await s.get('Edith', 'workspace/searches?label=noise')).json()).words.length, 1);
  assert.equal((await s.post('Edith', 'workspace/searches/mark', { terms: ['zzyx', 'itna'], note: 'x' })).status, 400);
  await s.post('Edith', 'workspace/searches/mark', { terms: ['zzyx'], label: null });
  assert.equal(s.count('search_marks'), 1);
  const csv = await (await s.get('Edith', 'workspace/searches?show=all&format=csv')).text();
  assert.equal(csv.trim().split('\n').length, 4);
  assert.equal((await s.post('Edith', 'workspace/searches/prune', { days: 30 })).status, 403);
  assert.equal((await s.post('Adam', 'workspace/searches/prune', { days: 7 })).status, 400);
  assert.equal((await (await s.post('Adam', 'workspace/searches/prune', { days: 30 })).json()).deleted, 0);
  // Counting turned off: taken, not kept.
  await s.post('Adam', 'workspace/settings', { key: 'usage.counting', value: 'off' });
  assert.deepEqual(await (await s.post(null, 'searches', { term: 'new', found: false })).json(), { ok: true, counted: false });
});

test('the outbox is taken item by item: likes, answers and suggestions', async () => {
  const s = await site();
  assert.equal((await s.post(null, 'contribute', { items: [{ type: 'like', payload: { entryId: 'e1', on: true } }] })).status, 401);
  const res = await s.post('Mya', 'contribute', {
    items: [
      { type: 'like', payload: { entryId: 'e1', word: 'itna', on: true } },
      { type: 'like', payload: { entryId: 'e1', word: 'itna', on: true } },
      { type: 'bookmark', payload: { entryId: 'e1', on: true } },
      { type: 'vote', payload: { kind: 'correct', senseId: 's1', value: 'no', entryId: 'e1', word: 'itna' } },
      { type: 'vote', payload: { kind: 'helpful', senseId: 's1', value: 'yes' } },
      { type: 'vote', payload: { kind: 'funny', senseId: 's1', value: 'yes' } },
      { type: 'proposal', payload: { entryId: 'e1', fields: FIELDS } },
      { type: 'proposal', payload: { entryId: 'new:lungdam', fields: { word: 'lungdam' } } },
      { type: 'dance', payload: {} }
    ]
  });
  const { results } = await res.json();
  assert.deepEqual(results.map((r) => r.ok), [true, true, true, true, true, false, true, false, false]);
  assert.match(results[5].error, /helpful or correct/);
  assert.match(results[7].error, /needs the word and its meaning/);
  assert.equal(s.count('likes'), 1);
  assert.equal(s.count('sense_votes'), 2);
  assert.equal(s.count('suggestions', "status = 'pending'"), 1);
  await s.post('Mya', 'contribute', { items: [{ type: 'like', payload: { entryId: 'e1', on: false } }, { type: 'vote', payload: { kind: 'helpful', senseId: 's1', value: null } }] });
  assert.equal(s.count('likes'), 0);
  assert.equal(s.count('sense_votes'), 1);
  // An editor's own suggestion is approved as it arrives.
  await s.post('Edith', 'contribute', { items: [{ type: 'proposal', payload: { entryId: 'new:lungdam', fields: { word: 'lungdam', gloss: 'thanks' } } }] });
  assert.equal(s.count('suggestions', "status = 'approved' AND entry_id IS NULL"), 1);
});

test('a member sees and withdraws their own suggestions; editors review; admins export', async () => {
  const s = await site();
  const send = (as, word) => s.post(as, 'contribute', { items: [{ type: 'proposal', payload: { entryId: 'e1', fields: { ...FIELDS, word } } }] });
  const ids = [];
  for (const [as, word] of [['Mya', 'a'], ['Mya', 'b'], ['Nu', 'c']]) ids.push((await (await send(as, word)).json()).results[0].id);
  const mine = await (await s.get('Mya', 'workspace/suggestions')).json();
  assert.deepEqual(mine.suggestions.map((x) => x.word), ['b', 'a']);
  assert.equal(mine.reviews, false);
  const all = await (await s.get('Edith', 'workspace/suggestions')).json();
  assert.equal(all.suggestions.length, 3);
  assert.equal(all.suggestions[0].by.name, 'Nu');
  assert.equal((await s.post('Nu', `workspace/suggestions/${ids[0]}/withdraw`, {})).status, 403);
  assert.equal((await s.post('Mya', `workspace/suggestions/${ids[0]}/withdraw`, {})).status, 200);
  assert.equal((await s.post('Mya', `workspace/suggestions/${ids[1]}/review`, { decision: 'approve' })).status, 403);
  assert.equal((await s.post('Edith', `workspace/suggestions/${ids[1]}/review`, { decision: 'maybe' })).status, 400);
  assert.equal((await s.post('Edith', `workspace/suggestions/${ids[1]}/review`, { decision: 'approve', note: 'good' })).status, 200);
  assert.equal((await s.post('Edith', `workspace/suggestions/${ids[1]}/review`, { decision: 'reject' })).status, 409);
  assert.equal((await s.post('Edith', `workspace/suggestions/${ids[0]}/review`, { decision: 'approve' })).status, 409, 'a withdrawn one is not reviewed');
  await s.post('Edith', `workspace/suggestions/${ids[2]}/review`, { decision: 'reject', note: 'not Zolai' });
  const after = await (await s.get('Mya', 'workspace/suggestions?status=all')).json();
  assert.deepEqual(after.counts, { approved: 1, withdrawn: 1 });
  assert.equal(after.suggestions.find((x) => x.id === ids[1]).review.note, 'good');
  assert.equal((await (await s.get('Edith', 'workspace/summary')).json()).waiting, 0);
  // Export: admins only; counted unless apply.
  assert.equal((await s.get('Edith', 'workspace/suggestions?status=approved&format=json')).status, 403);
  const file = await s.get('Adam', 'workspace/suggestions?status=approved&format=json');
  assert.match(file.headers.get('content-disposition'), /zotune-suggestions-approved/);
  assert.equal((await file.json()).suggestions[0].fields.gloss, 'love');
  assert.deepEqual(await (await s.post('Adam', 'workspace/suggestions/exported', {})).json(), { ok: true, applied: false, approved: 1 });
  assert.equal((await (await s.post('Adam', 'workspace/suggestions/exported', { apply: true })).json()).exported, 1);
  assert.equal(s.count('suggestions', "status = 'exported'"), 1);
});

test("ratings: a member's own, and for editors the site's", async () => {
  const s = await site();
  const vote = (as, value) => s.post(as, 'contribute', { items: [{ type: 'like', payload: { entryId: 'e1', word: 'itna', on: true } }, { type: 'vote', payload: { kind: 'correct', senseId: 's1', value, entryId: 'e1', word: 'itna' } }] });
  await vote('Mya', 'no');
  await vote('Nu', 'no');
  await vote('Edith', 'yes');
  const mine = await (await s.get('Mya', 'workspace/ratings')).json();
  assert.equal(mine.likes[0].word, 'itna');
  assert.equal(mine.votes[0].value, 'no');
  assert.equal((await s.get('Mya', 'workspace/ratings?scope=site')).status, 403);
  const all = await (await s.get('Edith', 'workspace/ratings?scope=site')).json();
  assert.deepEqual({ ...all.totals }, { likes: 3, votes: 3, members: 3 });
  assert.deepEqual({ ...all.liked[0] }, { entry_id: 'e1', word: 'itna', n: 3 });
  assert.deepEqual({ ...all.wrong[0] }, { sense_id: 's1', entry_id: 'e1', word: 'itna', no: 2, yes: 1 });
  assert.deepEqual(all.unhelpful, []);
});

test('comments show at once; the author deletes, editors hide, anyone reports', async () => {
  const s = await site();
  assert.equal((await s.post(null, 'comments', { entryId: 'e1', word: 'itna', body: 'hi' })).status, 401);
  assert.equal((await s.post('Mya', 'comments', { entryId: 'e1', word: 'itna', body: '  ' })).status, 400);
  const made = await (await s.post('Mya', 'comments', { entryId: 'e1', word: 'itna', body: 'Also used for charity.' })).json();
  await s.post('Nu', 'comments', { entryId: 'e1', word: 'itna', body: 'Second' });
  const seen = await (await s.get('Mya', 'comments?entry=e1')).json();
  assert.deepEqual(seen.comments.map((c) => [c.body, c.mine]), [['Second', false], ['Also used for charity.', true]]);
  assert.equal((await (await s.get(null, 'comments?entry=e2')).json()).comments.length, 0);
  // Reported: a problem in the Inbox, with the comment's text.
  assert.equal((await s.post(null, `comments/${made.comment.id}/report`, { reason: 'rude' })).status, 400);
  assert.equal((await s.post(null, `comments/${made.comment.id}/report`, { reason: 'spam', note: 'ad' })).status, 200);
  const inbox = await (await s.get('Adam', 'workspace/messages')).json();
  assert.match(inbox.messages[0].body, /reported as spam[\s\S]*Also used for charity/);
  assert.equal(inbox.messages[0].page, '/definition/itna');
  // Hidden by an editor; shown again; deleted by its author only.
  assert.equal((await s.post('Mya', `workspace/comments/${made.comment.id}`, { status: 'hidden' })).status, 403);
  assert.equal((await s.post('Edith', `workspace/comments/${made.comment.id}`, { status: 'hidden' })).status, 200);
  assert.equal((await (await s.get(null, 'comments?entry=e1')).json()).comments.length, 1);
  const hidden = await (await s.get('Edith', 'workspace/comments?show=hidden')).json();
  assert.deepEqual([hidden.comments.length, hidden.counts.hidden, hidden.counts.visible], [1, 1, 1]);
  assert.equal((await s.post('Nu', `comments/${made.comment.id}/delete`, {})).status, 403);
  assert.equal((await s.post('Mya', `comments/${made.comment.id}/delete`, {})).status, 200);
  // Closed by an admin.
  await s.post('Adam', 'workspace/settings', { key: 'comments.open', value: 'off' });
  assert.match(await failure(await s.post('Mya', 'comments', { entryId: 'e1', word: 'itna', body: 'again' })), /closed/);
  assert.equal((await (await s.get(null, 'comments?entry=e1')).json()).open, false);
});

test('messages: the form, the Inbox, the answer the member reads', async () => {
  const s = await site();
  assert.equal((await s.post(null, 'messages', { kind: 'hello', body: 'Hi there' })).status, 400);
  assert.equal((await s.post(null, 'messages', { kind: 'question', body: 'Hi there', reply_to: 'nobody' })).status, 400);
  assert.deepEqual(await (await s.post(null, 'messages', { kind: 'question', body: 'Is there an app?', reply_to: 'a@example.com', page: '/about' })).json(), { ok: true, answered: 'mail' });
  await s.post(null, 'messages', { kind: 'other', body: 'A link elsewhere', page: '//evil.example/x' });
  assert.equal(s.raw.prepare("SELECT page FROM messages WHERE body = 'A link elsewhere'").get().page, null, 'a page is a path of this site');
  s.raw.prepare("DELETE FROM messages WHERE body = 'A link elsewhere'").run();
  assert.deepEqual(await (await s.post(null, 'messages', { kind: 'other', body: 'Buy now', website: 'http://spam' })).json(), { ok: true });
  assert.deepEqual(await (await s.post('Mya', 'messages', { kind: 'idea', body: 'Add audio' })).json(), { ok: true, answered: 'inbox' });
  assert.equal(s.count('messages'), 2, 'the trap kept nothing');
  assert.equal((await s.get('Edith', 'workspace/messages')).status, 403);
  assert.equal((await (await s.get('Adam', 'workspace/summary')).json()).unread, 2);
  const box = await (await s.get('Adam', 'workspace/messages')).json();
  assert.deepEqual(box.messages.map((m) => [m.kind, m.from?.name ?? null, m.reply_to]), [['idea', 'Mya', null], ['question', null, 'a@example.com']]);
  const [idea, question] = box.messages;
  assert.equal((await s.post('Adam', `workspace/messages/${question.id}`, { answer: 'Soon' })).status, 409, 'a visitor has no Inbox');
  assert.equal((await s.post('Adam', `workspace/messages/${question.id}`, { status: 'done', note: 'mailed' })).status, 200);
  assert.equal((await s.post('Adam', `workspace/messages/${idea.id}`, { answer: 'Good idea, noted.' })).status, 200);
  assert.equal((await (await s.get('Mya', 'workspace/summary')).json()).answers, 1);
  const mine = await (await s.get('Mya', 'messages')).json();
  assert.deepEqual([mine.messages[0].status, mine.messages[0].answer, mine.messages[0].unseen], ['replied', 'Good idea, noted.', true]);
  await s.post('Mya', 'messages/seen', {});
  assert.equal((await (await s.get('Mya', 'workspace/summary')).json()).answers, 0);
  assert.equal((await (await s.get('Adam', 'workspace/messages?status=all&kind=idea')).json()).messages[0].seen, true);
  assert.equal((await s.post('Adam', `workspace/messages/${question.id}/delete`, {})).status, 200);
  assert.equal(s.count('messages'), 1);
});

test('notices show in their window, to those they are for', async () => {
  const s = await site();
  const now = Math.floor(Date.now() / 1000);
  const body = { kind: 'maintenance', text: 'Down for an hour on Sunday', starts_at: now + 3600, ends_at: now + 7200, announce_at: now - 60 };
  assert.equal((await s.post('Edith', 'workspace/notices', body)).status, 403);
  assert.equal((await s.post('Adam', 'workspace/notices', { ...body, ends_at: now })).status, 400);
  assert.equal((await s.post('Adam', 'workspace/notices', { ...body, link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await s.post('Adam', 'workspace/notices', { ...body, link: '//evil.example' })).status, 400);
  const made = await (await s.post('Adam', 'workspace/notices', body)).json();
  await s.post('Adam', 'workspace/notices', { kind: 'info', text: 'For editors', audience: 'editor', starts_at: now - 10, ends_at: now + 100 });
  await s.post('Adam', 'workspace/notices', { kind: 'info', text: 'Over', starts_at: now - 100, ends_at: now - 10 });
  await s.post('Adam', 'workspace/notices', { kind: 'info', text: 'Not yet', starts_at: now + 100, ends_at: now + 200 });
  const open = await s.get(null, 'notices');
  assert.equal(open.headers.get('cache-control'), 'public, max-age=300');
  assert.deepEqual((await open.json()).notices.map((n) => n.text), ['Down for an hour on Sunday']);
  assert.equal((await (await s.get('Mya', 'notices?for=me')).json()).notices.length, 1);
  assert.deepEqual((await (await s.get('Edith', 'notices?for=me')).json()).notices.map((n) => n.text), ['Down for an hour on Sunday', 'For editors']);
  assert.equal((await (await s.get('Adam', 'workspace/notices')).json()).notices.length, 4);
  const changed = await (await s.post('Adam', `workspace/notices/${made.notice.id}`, { ...body, text: 'Moved to Monday' })).json();
  assert.equal(changed.notice.text, 'Moved to Monday');
  assert.equal((await s.post('Adam', `workspace/notices/${made.notice.id}/delete`, {})).status, 200);
  assert.equal((await s.post('Adam', `workspace/notices/${made.notice.id}/delete`, {})).status, 404);
});

test('a deleted account takes what the member gave; reviewed suggestions stay as Former member', async () => {
  const s = await site();
  const mya = s.who.Mya.id;
  const out = await (await s.post('Mya', 'contribute', {
    items: [
      { type: 'like', payload: { entryId: 'e1', on: true } },
      { type: 'vote', payload: { kind: 'correct', senseId: 's1', value: 'no' } },
      { type: 'proposal', payload: { entryId: 'e1', fields: FIELDS } },
      { type: 'proposal', payload: { entryId: 'e2', fields: FIELDS } }
    ]
  })).json();
  await s.post('Edith', `workspace/suggestions/${out.results[2].id}/review`, { decision: 'approve' });
  await s.post('Mya', 'comments', { entryId: 'e1', word: 'itna', body: 'mine' });
  await s.post('Mya', 'messages', { kind: 'idea', body: 'Add audio' });
  assert.equal((await s.post('Mya', 'workspace/account/delete', { confirm: 'mya@example.com' })).status, 200);
  for (const table of ['likes', 'sense_votes', 'comments', 'messages']) assert.equal(s.count(table, `user_id = ${mya}`), 0, table);
  assert.equal(s.count('suggestions'), 1);
  assert.equal(s.count('suggestions', "user_id = 0 AND status = 'approved'"), 1);
  assert.equal((await (await s.get('Edith', 'workspace/suggestions?status=approved')).json()).suggestions[0].by.name, 'Former member');
});

test('the home page gets the words found most this week, never one reader\'s single lookup', async () => {
  const s = await site();
  s.raw.prepare("INSERT INTO headwords (key, word, summary) VALUES ('itna', 'itna', '(noun): love'), ('lungdam', 'lungdam', '(verb): thank'), ('kiitna', 'ki-itna', '(noun): mutual love')").run();
  for (let i = 0; i < 3; i++) await s.post(null, 'searches', { term: 'itna', found: true });
  for (let i = 0; i < 3; i++) await s.post(null, 'searches', { term: 'ki-itna', found: true });
  // A page may claim anything was found: only the dictionary's own words are shown to everyone.
  for (let i = 0; i < 9; i++) await s.post(null, 'searches', { term: 'buy pills', found: true });
  await s.post(null, 'searches', { term: 'lungdam', found: true });
  for (let i = 0; i < 5; i++) await s.post(null, 'searches', { term: 'zzyx', found: false });
  const res = await s.get(null, 'searches/popular');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=600');
  assert.deepEqual((await res.json()).words, [{ term: 'itna' }, { term: 'ki-itna' }]);
});

test('a misspelling is given its right spelling, which must be a headword; readers are then shown the way', async () => {
  const s = await site();
  s.raw.prepare("INSERT INTO headwords (key, word, summary) VALUES ('itna', 'itna', '(noun): love')").run();
  await s.post(null, 'searches', { term: 'ittna', found: false });
  assert.deepEqual(await (await s.get(null, 'searches/meant?term=ittna')).json(), { means: null });
  assert.match(await failure(await s.post('Edith', 'workspace/searches/mark', { terms: ['ittna'], means: 'zzz' })), /not a headword/);
  assert.equal((await s.post('Edith', 'workspace/searches/mark', { terms: ['ittna', 'itna'], means: 'itna' })).status, 400);
  assert.equal((await s.post('Edith', 'workspace/searches/mark', { terms: ['ittna'], means: 'Itna' })).status, 200);
  const row = (await (await s.get('Edith', 'workspace/searches?label=misspelling')).json()).words[0];
  assert.deepEqual([row.term, row.label, row.means], ['ittna', 'misspelling', 'itna']);
  assert.deepEqual(await (await s.get(null, 'searches/meant?term=ittna')).json(), { means: 'itna' });
  // Another label takes the spelling away with it.
  await s.post('Edith', 'workspace/searches/mark', { terms: ['ittna'], label: 'noise' });
  assert.deepEqual(await (await s.get(null, 'searches/meant?term=ittna')).json(), { means: null });
});

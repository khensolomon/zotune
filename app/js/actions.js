// User actions. Each one is applied locally first, then queued in the outbox
// for the API. Nothing here needs a network connection.
//
// Signed in on the website, the outbox is sent to POST /api/contribute
// (worker/routes/contribute.js) as things are queued, at start, on coming
// back online and on signing in. What the server takes leaves the outbox;
// what it refuses stays, with the server's reason, until removed in
// Settings. Signed out, or in the apps, everything waits. Bookmarks are the
// device's own and are never queued.

import * as store from './store.js';
import { used } from './used.js';
import { post } from './api.js';
import * as account from './account.js';

const changes = new EventTarget();
let persistAsked = false;

async function askPersist() {
  if (persistAsked || !navigator.storage?.persist) return;
  persistAsked = true;
  try {
    await navigator.storage.persist();
  } catch (err) {
    console.warn('zotune: persistent storage request failed:', err.message);
  }
}

async function queue(type, payload) {
  await store.put('outbox', { type, payload, at: new Date().toISOString() });
  changes.dispatchEvent(new Event('change'));
  askPersist();
  send().catch((err) => console.warn('zotune: not sent yet:', err.message));
}

const BATCH = 100;
let sending = null;

/**
 * Sends what waits in the outbox, if a member is signed in. Returns how many
 * the server took and how many it refused. One run at a time: a call while
 * one is under way gets that run's result.
 */
export function send() {
  sending ??= (async () => {
    const out = { sent: 0, refused: 0 };
    if (!account.available() || !(await account.member())) return out;
    const waiting = (await store.getAll('outbox')).filter((o) => !o.error);
    for (let i = 0; i < waiting.length; i += BATCH) {
      const batch = waiting.slice(i, i + BATCH);
      const { results } = await post('/api/contribute', { items: batch.map(({ type, payload }) => ({ type, payload })) });
      if (!Array.isArray(results) || results.length !== batch.length) throw new Error('POST /api/contribute did not answer for every item');
      for (const [j, r] of results.entries()) {
        if (r.ok) await store.del('outbox', batch[j].id);
        else await store.put('outbox', { ...batch[j], error: r.error });
        out[r.ok ? 'sent' : 'refused'] += 1;
      }
    }
    if (out.sent || out.refused) changes.dispatchEvent(new Event('change'));
    return out;
  })().finally(() => {
    sending = null;
  });
  return sending;
}

/** Removes one thing from the outbox: something the server refused. */
export async function discard(id) {
  await store.del('outbox', id);
  changes.dispatchEvent(new Event('change'));
}

/** Mark kinds: `bookmark`, `like`. */
export async function isMarked(kind, entryId) {
  return Boolean(await store.get('marks', [kind, entryId]));
}

export async function toggleMark(kind, entry) {
  const on = !(await isMarked(kind, entry.id));
  if (on) await store.put('marks', { kind, entryId: entry.id, word: entry.word, at: new Date().toISOString() });
  else await store.del('marks', [kind, entry.id]);
  if (kind === 'like') await queue(kind, { entryId: entry.id, word: entry.word, on });
  else changes.dispatchEvent(new Event('change'));
  if (on) used(kind);
  return on;
}

export async function marks(kind) {
  const all = await store.getAll('marks');
  return all.filter((m) => m.kind === kind).sort((a, b) => b.at.localeCompare(a.at));
}

/** Vote kinds: `helpful`, `correct`. Values: `yes`, `no`. Voting the same value again removes the vote. `about` names the entry: { entryId, word }. */
export async function vote(kind, senseId, value, about = {}) {
  if (!['helpful', 'correct'].includes(kind)) throw new Error(`Unknown vote kind: ${kind}`);
  if (!['yes', 'no'].includes(value)) throw new Error(`Unknown vote value: ${value}`);
  const current = await store.get('votes', [kind, senseId]);
  const next = current?.value === value ? null : value;
  if (next) await store.put('votes', { kind, senseId, value: next, at: new Date().toISOString() });
  else await store.del('votes', [kind, senseId]);
  await queue('vote', { kind, senseId, value: next, ...about });
  if (next) used('vote');
  return next;
}

export async function votesFor(senseIds) {
  const all = await store.getAll('votes');
  const wanted = new Set(senseIds);
  const out = {};
  for (const v of all) if (wanted.has(v.senseId)) out[`${v.kind}:${v.senseId}`] = v.value;
  return out;
}

/** A proposed change to an entry, made in the workspace editor. */
export async function propose(entryId, fields) {
  await queue('proposal', { entryId, fields });
  used('suggest');
}

export const outbox = () => store.getAll('outbox');

export function onChange(fn) {
  changes.addEventListener('change', fn);
  return () => changes.removeEventListener('change', fn);
}

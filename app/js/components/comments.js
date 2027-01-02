// Comments under an entry, as MyOrdbok's (worker/routes/comments.js): plain
// text from signed-in members, newest first, the first five shown. The form
// is one quiet line beside the writer's face that opens when written in.
// The author deletes their own (asked twice). Anyone else has ⋯: report the
// comment, which reaches the admins' Inbox and hides it on this device, or
// hide everything that person wrote, on this device.
//
// Loaded when the section comes near the screen, so the entry never waits
// for the network; offline, or when the read fails, there is no section.

import { h, icon } from '../dom.js';
import { get, post } from '../api.js';
import { used } from '../used.js';
import { inApp } from '../account.js';
import { ago, num } from '../workspace/format.js';

const BODY_MAX = 2000;
const FIRST = 5;
const HIDDEN_KEY = 'zo:hidden-writers';
const REPORTED_KEY = 'zo:reported-comments';
const DOTS = ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'];
const PERSON = ['M12 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', 'M5 19.5a7 7 0 0 1 14 0'];
const REASONS = [
  ['abusive', 'Offensive or abusive'],
  ['spam', 'Spam or advertising'],
  ['wrong', 'Wrong or misleading'],
  ['other', 'Something else']
];

/** A list of numbers kept on this device. */
function kept(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}
function keepList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(-500)));
  } catch (err) {
    console.warn('zotune: the choice holds for this page only:', err.message);
  }
}

function face(who) {
  if (who?.avatar_url) return h('img', { class: 'comment-face', src: who.avatar_url, alt: '', width: 32, height: 32, referrerpolicy: 'no-referrer', loading: 'lazy' });
  if (who) return h('span', { class: 'comment-face comment-initial', 'aria-hidden': 'true' }, who.name.slice(0, 1).toUpperCase());
  return h('span', { class: 'comment-face comment-nobody', 'aria-hidden': 'true' }, icon(PERSON));
}

const message = (err) => (err instanceof Error ? err.message : String(err));

export function commentsBlock(entry) {
  const count = h('span', { class: 'comments-count' });
  const list = h('ol', { class: 'comments-list' });
  const more = h('button', { type: 'button', class: 'comments-more', hidden: true });
  const hiddenNote = h('p', { class: 'comments-hidden', hidden: true });
  const form = h('div', { class: 'comments-form' });
  const section = h('section', { class: 'comments', id: 'comments', 'aria-labelledby': 'comments-title' }, h('h2', { id: 'comments-title', class: 'comments-title' }, h('span', null, 'Comments', count)), form, list, hiddenNote, more);

  let items = [];
  let all = false;

  const show = () => {
    const writers = kept(HIDDEN_KEY);
    const reported = kept(REPORTED_KEY);
    const seen = items.filter((c) => c.mine || (!writers.includes(c.by) && !reported.includes(c.id)));
    const out = items.length - seen.length;
    count.textContent = seen.length ? ` · ${num(seen.length)}` : '';
    const shown = all ? seen : seen.slice(0, FIRST);
    list.replaceChildren(...shown.map(item));
    more.hidden = shown.length === seen.length;
    more.textContent = `Show all ${num(seen.length)} comments`;
    hiddenNote.hidden = out === 0;
    const undo = h('button', { type: 'button', class: 'comments-unhide' }, 'Show them');
    undo.addEventListener('click', () => {
      keepList(HIDDEN_KEY, []);
      keepList(REPORTED_KEY, []);
      show();
    });
    hiddenNote.replaceChildren(out === 1 ? '1 comment hidden on this device.' : `${num(out)} comments hidden on this device.`, ' ', undo);
  };
  more.addEventListener('click', () => {
    all = true;
    show();
  });

  function item(c) {
    const date = new Date(c.at * 1000);
    const head = h('p', { class: 'comment-head' }, h('strong', null, c.name), c.editor ? h('span', { class: 'comment-editor' }, 'Editor') : null, h('time', { datetime: date.toISOString(), title: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) }, ago(c.at)));
    const li = h('li', { class: c.editor ? 'comment comment-by-editor' : 'comment', id: `comment-${c.id}` }, face(c), h('div', { class: 'comment-main' }, head, h('p', { class: 'comment-body', dir: 'auto' }, c.body)));
    head.append(c.mine ? remover(c) : menu(c, li));
    return li;
  }

  function menu(c, li) {
    const toggle = h('button', { type: 'button', class: 'comment-menu-toggle', 'aria-label': 'More for this comment', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon(DOTS));
    const box = h('div', { class: 'comment-menu', role: 'menu', hidden: true });
    const wrap = h('span', { class: 'comment-menu-wrap' }, toggle, box);
    const close = () => {
      box.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true);
    };
    const outside = (e) => wrap.contains(e.target) || close();
    const choice = (label, run) => {
      const b = h('button', { type: 'button', role: 'menuitem', class: 'comment-menu-item' }, label);
      b.addEventListener('click', run);
      return b;
    };
    const title = (text, cls = 'comment-menu-title') => h('p', { class: cls }, text);
    const main = () =>
      box.replaceChildren(
        choice('Report', reasons),
        choice("Hide this person's comments", () => {
          keepList(HIDDEN_KEY, [...new Set([...kept(HIDDEN_KEY), c.by])]);
          close();
          show();
        })
      );
    const reasons = () =>
      box.replaceChildren(
        title('Why report it?'),
        ...REASONS.map(([reason, label]) =>
          choice(label, async () => {
            box.replaceChildren(title('Sending…'));
            try {
              await post(`/api/comments/${c.id}/report`, { reason });
              keepList(REPORTED_KEY, [...kept(REPORTED_KEY), c.id]);
              box.replaceChildren(title('Thank you. The editors will look at it.'));
              setTimeout(() => {
                close();
                li.classList.add('is-leaving');
                setTimeout(show, 250);
              }, 1400);
            } catch (err) {
              box.replaceChildren(title(message(err), 'comment-menu-title is-error'));
            }
          })
        )
      );
    toggle.addEventListener('click', () => {
      if (!box.hidden) return close();
      main();
      box.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', outside, true);
      return undefined;
    });
    wrap.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      close();
      toggle.focus();
    });
    return wrap;
  }

  function remover(c) {
    const del = h('button', { type: 'button', class: 'comment-delete' }, 'Delete');
    let sure = false;
    del.addEventListener('click', async () => {
      if (!sure) {
        sure = true;
        del.textContent = 'Delete it?';
        del.classList.add('is-asking');
        setTimeout(() => {
          sure = false;
          if (!del.isConnected) return;
          del.textContent = 'Delete';
          del.classList.remove('is-asking');
        }, 4000);
        return;
      }
      del.disabled = true;
      try {
        await post(`/api/comments/${c.id}/delete`);
        items = items.filter((x) => x.id !== c.id);
        show();
      } catch (err) {
        del.disabled = false;
        del.textContent = message(err);
      }
    });
    return del;
  }

  const writer = (open, me) => {
    if (!open) return h('p', { class: 'comments-note' }, 'Comments are closed for now.');
    if (!me) return h('div', { class: 'comments-compose' }, face(null), h('a', { class: 'comments-input comments-signin', href: inApp() ? '/settings#account' : `/workspace?return=${encodeURIComponent(location.pathname + location.search)}` }, 'Sign in to add a comment'));
    const idle = 'Add a comment…';
    const hint = 'Add a comment: a usage, a correction, a question…';
    const box = h('textarea', { class: 'comments-input', rows: 1, maxlength: BODY_MAX, dir: 'auto', placeholder: idle, 'aria-label': 'Your comment' });
    const left = h('span', { class: 'comments-left' });
    const cancel = h('button', { type: 'button', class: 'comments-cancel' }, 'Cancel');
    const send = h('button', { type: 'submit', class: 'comments-send', disabled: true }, 'Post');
    const out = h('p', { class: 'comments-result', role: 'status' });
    const f = h('form', { class: 'comments-compose' }, face(me), h('div', { class: 'comments-write' }, box, h('div', { class: 'comments-actions' }, left, cancel, send), out));
    const update = () => {
      const n = box.value.trim().length;
      send.disabled = n < 2;
      left.textContent = n > BODY_MAX - 100 ? `${num(BODY_MAX - box.value.length)} left` : '';
      const opened = document.activeElement === box || box.value.length > 0;
      f.classList.toggle('is-open', opened);
      box.placeholder = opened ? hint : idle;
      // The height follows the lines written, up to 320px.
      const lines = opened && box.value.length > 0;
      box.style.height = lines ? 'auto' : '';
      if (lines) box.style.height = `${Math.min(box.scrollHeight + 2, 320)}px`;
      box.style.overflowY = lines && box.scrollHeight + 2 > 320 ? 'auto' : '';
    };
    box.addEventListener('input', update);
    box.addEventListener('focus', update);
    box.addEventListener('blur', () => setTimeout(() => f.contains(document.activeElement) || update(), 0));
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) f.requestSubmit();
      if (e.key === 'Escape' && !box.value) box.blur();
    });
    cancel.addEventListener('click', () => {
      box.value = '';
      out.textContent = '';
      box.blur();
      update();
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      out.textContent = '';
      send.disabled = true;
      try {
        const { comment } = await post('/api/comments', { entryId: entry.id, word: entry.word, body: box.value });
        used('comment');
        items = [comment, ...items];
        show();
        box.value = '';
        box.blur();
        update();
      } catch (err) {
        out.textContent = message(err);
        send.disabled = false;
      }
    });
    return f;
  };

  const load = async () => {
    if (navigator.onLine === false) return section.remove();
    try {
      const got = await get('/api/comments', { entry: entry.id });
      items = got.comments;
      form.replaceChildren(writer(got.open, got.me));
      show();
    } catch (err) {
      console.warn('zotune: comments not read:', message(err));
      section.remove();
    }
    return undefined;
  };
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      load();
    },
    { rootMargin: '400px' }
  );
  seen.observe(section);
  return section;
}

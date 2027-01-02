// /workspace: where members, editors and admins work, laid out as MyOrdbok's
// (workspace/frame.js): it fills the window, with a rail of sections.
//
//   ?s=overview        everyone: the home board, with the site's use for
//                      those who see the statistics
//   ?s=contributions   everyone: suggestions; editors review them
//   ?s=ratings         everyone: likes and answers; editors the site's
//   ?s=inbox           everyone: messages to the team and the answers;
//                      admins what readers sent (&mine=1: their own)
//   ?s=offline         everyone: the dictionary on this device
//   ?s=searches        editors: what readers look up
//   ?s=comments        editors: comments to hide or show
//   ?s=members, notices, settings, tools     admins and owners
//
// Signed out, the page is the sign-in, and ?return=/a/path goes back there
// once signed in. A section the member's level does not have falls back to
// the Overview; the Worker checks the level again on every request, so the
// page only decides what to show.

import { h, mount } from '../dom.js';
import * as account from '../account.js';
import { get, siteUrl } from '../api.js';
import { navigate } from '../router.js';
import { accountCard } from '../components/account-card.js';
import { pane, rail, railOpen } from '../workspace/frame.js';
import { SECTIONS, sectionFor, sectionsFor } from '../workspace/sections.js';
import { overviewPane } from '../workspace/overview.js';
import { membersPanes } from '../workspace/members.js';
import { settingsPane } from '../workspace/settings.js';
import { contributionsPanes } from '../workspace/contributions.js';
import { ratingsPanes } from '../workspace/ratings.js';
import { searchesPanes } from '../workspace/searches.js';
import { commentsPanes } from '../workspace/comments.js';
import { inboxPanes, messagesPane } from '../workspace/inbox.js';
import { noticesPane } from '../workspace/notices.js';
import { toolsPane } from '../workspace/tools.js';
import { offlinePane } from '../workspace/offline.js';
import { accountPane } from '../workspace/account.js';

export { SECTIONS, sectionFor, sectionsFor };

/** A path of this site to go back to, or null: never another site's address. */
export function safeReturn(value) {
  return typeof value === 'string' && /^\/(?!\/)[^\\]*$/.test(value) && !value.startsWith('/api/') ? value : null;
}

const alone = (cls, text, ...more) => h('div', { class: 'ws', dataset: { panes: 'one' } }, h('span'), h('main', { class: 'ws-main' }, h('div', { class: cls }, h('h1', null, 'Workspace'), h('p', null, text), ...more)));

export default {
  nav: null,
  layout: 'workspace',
  title: 'Workspace',
  async render(root, _params, ctx) {
    const query = new URLSearchParams(location.search);
    const error = account.signInError(query.get('error'), query.get('missing'));
    const back = safeReturn(query.get('return'));
    // As MyOrdbok's app: the workspace and the sign-in are the website's.
    if (account.inApp()) {
      mount(root, alone('ws-signin', 'The workspace opens on the website.', h('p', null, h('a', { class: 'you-workspace', href: siteUrl('/workspace'), target: '_blank', rel: 'noopener' }, 'Open zotune.com/workspace')), h('p', null, h('a', { href: '/' }, 'Back to the dictionary'))));
      return;
    }
    const me = await account.member({ fresh: true });
    if (!me) {
      mount(root, alone('ws-signin', 'For members of Zotune: sign in to open it.', accountCard({ back: back ?? '/workspace', error }), h('p', null, h('a', { href: back ?? '/' }, back ? 'Back' : 'Back to the dictionary'))));
      return;
    }
    if (back) {
      navigate(back, { replace: true });
      return;
    }
    const section = query.get('s') === 'account' ? 'account' : sectionFor(query.get('s'), me.role);
    ctx.setTitle(`${section === 'account' ? 'Account' : SECTIONS.find((s) => s.id === section).label} · Workspace`);
    const admin = me.role === 'admin' || me.role === 'owner';
    const el = h('div', { class: 'ws', dataset: { section, ...(railOpen() ? { rail: 'open' } : {}) } });
    const bar = rail(me, section, () => el);
    const summary = () =>
      get('/api/workspace/summary').then(
        (sum) => bar.setBadges({ waiting: me.role === 'member' ? 0 : sum.waiting, mail: sum.answers + sum.unread }),
        (err) => console.warn('zotune: the workspace summary was not read:', err.message)
      );
    summary();
    const sections = {
      account: () => accountPane(me, error ? h('p', { class: 'ws-alert', role: 'alert' }, error) : null),
      overview: () => overviewPane(me),
      suggestions: () => contributionsPanes(el, me, summary, 'suggestions'),
      contributions: () => contributionsPanes(el, me, summary, 'contributions'),
      ratings: () => ratingsPanes(el, me.role !== 'member'),
      inbox: () => (admin && query.get('mine') !== '1' ? inboxPanes(el, () => summary()) : messagesPane(() => summary())),
      offline: () => offlinePane(),
      searches: () => searchesPanes(el, { admin, editor: me.role !== 'member' }),
      comments: () => commentsPanes(el),
      members: () => membersPanes(el),
      notices: () => noticesPane(),
      settings: () => settingsPane(),
      tools: () => toolsPane()
    };
    let panes;
    try {
      panes = await sections[section]();
    } catch (err) {
      panes = pane('ws-failed', [h('p', { class: 'ws-fault', role: 'alert' }, err instanceof Error ? err.message : String(err))]);
    }
    if (panes.length === 1) el.dataset.panes = 'one';
    el.append(bar.el, ...panes);
    mount(root, el);
  }
};

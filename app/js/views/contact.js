// /contact: the form that writes to the team (worker/routes/messages.js).
// A member's answer arrives in their Inbox in the workspace; a visitor
// leaves an address.

import { h, mount } from '../dom.js';
import * as account from '../account.js';
import { siteUrl } from '../api.js';
import { messageForm } from '../workspace/inbox.js';

export default {
  nav: null,
  layout: 'page',
  title: 'Contact',
  async render(root) {
    const me = await account.member();
    mount(
      root,
      h(
        'div',
        { class: 'page' },
        h(
          'div',
          { class: 'doc' },
          h('h1', null, 'Contact'),
          h('p', null, 'A question, something wrong in the dictionary, an idea: write it here.', me ? [' The answer will be in your ', h('a', { href: siteUrl('/workspace?s=inbox'), ...(account.inApp() ? { target: '_blank', rel: 'noopener' } : {}) }, 'Inbox'), '.'] : ' Leave an address for an answer, or sign in and read it in your Inbox.'),
          messageForm({ signedIn: Boolean(me) })
        )
      )
    );
  }
};

# Privacy

Last updated 1 January 2027.

Zotune (zotune.com) is a free Zolai–English dictionary. This page says what Zotune keeps, what it receives when you sign in, how that is used, and how to have it deleted. Reading and searching need no account.

## On your device

Bookmarks, likes, your helpful and correct answers, suggestions and recent words are kept in your browser. They stay there until you clear the site's data. The dictionary itself is downloaded once and kept in your browser, so it works offline.

## What is downloaded

The dictionary tables come from the [laisiangtho/bible](https://github.com/laisiangtho/bible) repository on GitHub. Your browser downloads them from `raw.githubusercontent.com`, so GitHub sees the request, as it does for any file it serves.

## Likes, answers and suggestions

A like, your helpful and correct answers and your suggestions are kept on your device first. When you are signed in they are also sent to zotune and kept with your account, so reviewers can check suggestions and editors can see which meanings readers doubt. Signed out, they wait on your device; Settings shows what is waiting. Bookmarks and recent words never leave your device.

## Comments and messages

A comment you write under a word is shown to everyone with your name, until you delete it or an editor hides it. A message you send from the Contact page is read by zotune's admins; signed in, the answer is shown in your Inbox, and otherwise you may leave an email address, which is used only to answer you.

## Accounts and signing in

Reading and searching need no account. Signing in is optional, and is done with an account you already have at Google, GitHub or Apple. Zotune never sees your password.

### What Zotune receives from Google, GitHub or Apple

When you sign in, the provider tells Zotune only this:

- your name;
- your profile picture (its address at the provider);
- your email address, and whether the provider has verified it;
- the number by which the provider identifies your account.

From Google, Zotune asks for the `openid`, `email` and `profile` permissions and nothing else. It cannot read your mail, contacts, calendar, files or anything else in your Google account, and it never asks to.

### The apps

The Android, iPhone, iPad and desktop apps sign in through the website: the app shows a code, and you approve it on zotune.com while signed in. The app is then given a sign-in of its own, kept on that device for up to a year. Your account lists the linked apps, and each can be signed out from there.

### How it is used

- Your name and picture are shown to you, and beside the comments you write.
- Your email address and the provider's account number are used only to recognise you when you sign in again, also when you sign in another way. The email is not shown to other readers and is not used for newsletters or marketing.
- An address Apple hides behind its relay is not kept.

### Who it is shared with

Nobody. Zotune does not sell, rent or give what it receives from Google, GitHub or Apple to anyone, does not use it for advertising, and does not use it to train AI models. It is kept in Zotune's database at Cloudflare, which hosts the site, and is read only by Zotune's own software and its administrators.

Zotune's use of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

### How long it is kept, and deleting it

It is kept for as long as you have an account. Signing in sets one cookie, `__Host-zo_session`, which keeps you signed in on this device for up to 30 days and is removed when you sign out.

You can delete your account at any time, from the person button at the top of the page or from [Settings](/settings#account): your name, picture, email and sign-ins are removed from Zotune at once, with your likes, answers, comments, messages and the suggestions not yet approved. An approved suggestion stays, without your name. What is kept on your device (bookmarks, likes, the dictionary) stays there until you clear it. You can also ask for deletion from the [Contact](/contact) page, and withdraw Zotune's access in your Google, GitHub or Apple account's settings.

## Usage counts

Zotune counts its own use, to see how the dictionary is used and what it lacks. No other company's tracking is used, and nothing is sent to anyone else.

Once a day, and as plain numbers only, your browser says: how many entries were opened, how often each feature was used, how many minutes the site was in front, on how many of the last seven days it was used, the browser's language, and the errors met. While the site is open it also says, about once a minute, which kind of page is in front. Cloudflare adds the country and its estimate of the city from the request; the address itself is not kept.

A word or short phrase you look up is counted with whether the dictionary had it, so editors can add what is missing. Sentences, addresses and numbers are never sent, and nothing says who looked a word up.

None of this names you or your device, and none of it is tied to an account. You can turn it off under [Settings](/settings#counts), Send usage counts; what was gathered and not yet sent is then dropped. The apps count the same way, and say which kind of device they run on (Android, iPhone or iPad, a computer).

Until 31 December 2026 the site could send usage statistics to Google Analytics if you allowed it; that has ended, and what it left in your browser is removed the next time you open zotune.

## Hosting

The site is served by Cloudflare. Like any host, Cloudflare processes each request to deliver the page and to protect the site from abuse. To stop one address from flooding the site, Cloudflare counts the requests each address makes for a minute; Zotune does not keep the addresses.

## Children

Zotune is a dictionary for everyone and asks no one's age. It does not knowingly keep personal information about children beyond what any member's account holds.

## Changes

When this page changes, the date at its top changes with it.

## Contact

Questions about privacy, and requests to see or delete what Zotune holds about you, can be sent from the [Contact](/contact) page or raised on [GitHub](https://github.com/khensolomon/zotune/issues). Cookies and other storage are listed under [Cookies](/cookies).

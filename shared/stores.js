/**
 * Where each system gets the app, for the screen that asks an old build to
 * update (app/js/app-shell.js). null: not in that store yet; the screen then
 * says so without a link.
 */
export const STORES = Object.freeze({
  android: 'https://play.google.com/store/apps/details?id=com.zotune.app',
  // The App Store's address carries the app's number there: known once the app record has one.
  ios: null,
  desktop: 'https://github.com/khensolomon/zotune/releases/latest'
});

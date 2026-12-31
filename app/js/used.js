// What the app counts of its own use (counting.js): a feature used, said
// where it happens and counted in one place. Plain names, never what was
// looked up or written.
//
// Whether this device counts at all is the reader's choice, in Settings
// (Send usage counts); on until turned off, and kept on this device.

export const USED = 'zo:used';
export const CHOICE_EVENT = 'zo:used:choice';
const CHOICE = 'zo:usage-counts';
/** The choice, where this device's storage could not keep it. */
let held = null;

/** The features counted (worker/routes/counting.js holds the same list). */
export const FEATURES = Object.freeze(['look', 'miss', 'like', 'bookmark', 'vote', 'suggest', 'offline', 'comment']);

/** A feature used, once. */
export function used(key) {
  if (!FEATURES.includes(key)) throw new Error(`Not a counted feature: ${key}`);
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(USED, { detail: key }));
}

/** Whether this device sends its counts: on unless turned off. */
export function counting() {
  if (held !== null) return held;
  try {
    return localStorage.getItem(CHOICE) !== 'off';
  } catch {
    return true; // storage blocked: the default
  }
}

export function setCounting(on) {
  try {
    if (on) localStorage.removeItem(CHOICE);
    else localStorage.setItem(CHOICE, 'off');
    held = null;
  } catch (err) {
    console.warn('The choice could not be kept on this device; it holds for this visit only:', err);
    held = on;
  }
  window.dispatchEvent(new CustomEvent(CHOICE_EVENT, { detail: on }));
}

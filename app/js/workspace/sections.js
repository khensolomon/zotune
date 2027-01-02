// The workspace's sections, and which level has which (views/workspace.js).

/** Sections in rail order, and the least level that has each. */
export const SECTIONS = Object.freeze([
  { id: 'overview', label: 'Overview', least: 'member', group: 'home' },
  { id: 'suggestions', label: 'Suggestions', least: 'editor', group: 'work', badge: 'waiting' },
  { id: 'comments', label: 'Comments', least: 'editor', group: 'work' },
  { id: 'searches', label: 'Searches', least: 'editor', group: 'readers' },
  { id: 'contributions', label: 'Contributions', least: 'member', group: 'readers' },
  { id: 'ratings', label: 'Ratings', least: 'member', group: 'readers' },
  { id: 'offline', label: 'Offline copy', least: 'member', group: 'own' },
  { id: 'inbox', label: 'Inbox', least: 'member', group: 'own', badge: 'mail' },
  { id: 'members', label: 'Members', least: 'admin', group: 'site' },
  { id: 'notices', label: 'Notices', least: 'admin', group: 'site' },
  { id: 'settings', label: 'Settings', least: 'admin', group: 'site' },
  { id: 'tools', label: 'Tools', least: 'admin', group: 'site' }
]);

const LEVELS = ['member', 'editor', 'admin', 'owner'];
const atLeast = (role, least) => LEVELS.indexOf(role) >= LEVELS.indexOf(least);

/** The sections a member of `role` has. */
export function sectionsFor(role) {
  return SECTIONS.filter((s) => atLeast(role, s.least));
}

/** The section to show for `?s=asked`: the one asked for if the level has it, otherwise the Overview. */
export function sectionFor(asked, role) {
  return sectionsFor(role).find((s) => s.id === asked)?.id ?? 'overview';
}

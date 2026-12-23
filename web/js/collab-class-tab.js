// The tabs of a class followed (#9238): its page's (…/#class, web/js/collab-class-page.js), opened from the Collaboration
// tab, and a student's project opened from it (…/#student), in the ordinary follow page. A link is a secret, so that tab's
// address does not have it: a tab a page opens starts with a copy of the page's sessionStorage, where the link is just
// while the tab is made; web/js/collab-follow.js takes it at start-up, once.
import { prefKey } from './prefs.js';

export const CLASS_HASH = '#class', STUDENT_HASH = '#student';
const KEY = prefKey('silinx.collab.student');
const here = hash => location.pathname + location.search + hash;

/** The class's page, in a tab of its own. */
export const openClassTab = () => { window.open(here(CLASS_HASH), '_blank', 'noopener'); };

/** A student's project (its viewers' link), in a tab of its own; false: the browser opened none. */
export function openStudentTab(link) {
  let tab = null;
  try {
    sessionStorage.setItem(KEY, link);
    tab = window.open(here(STUDENT_HASH), '_blank');
  } catch { /* no session storage: none opened */ } finally { try { sessionStorage.removeItem(KEY); } catch { /* none */ } }
  if (tab) tab.opener = null;
  return !!tab;
}

/** The link this tab was opened with (null: none, or taken already). */
export function takeStudent() {
  try { const link = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); return link; } catch { return null; }
}

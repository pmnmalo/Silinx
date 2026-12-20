// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The side panel's Teaching tab (#3533): hidden in every build until it is mature (#7391), its code kept. Not a
// release's gate: a release and the development build show the same features (#9159). Isomorphic module.

/** Whether the Teaching tab is shown: false until it is mature; true shows it. */
const TEACHING_SHOWN = false;
let teaching = TEACHING_SHOWN;

/** Whether the side panel's Teaching tab is shown (#7391). */
export const teachingOn = () => teaching;
/** The Teaching tab shown or hidden (the tests of the tab, test/ui/teaching-tab.test.js); showTeachingTab() applies it. */
export function setTeaching(on) { teaching = !!on; }

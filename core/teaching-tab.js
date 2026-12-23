// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The side panel's Teaching tab (#3533): shown in the development build, and only there (#10119, the maintainer's
// decision, 2026-12-23): the site's dev/, the development single file and zip, and a checkout's local server; hidden in
// a release. An exception for this tab alone, not a release's gate: every other feature is in every build (#9159).
// Isomorphic module.
import { BUILD } from './version.js';

/** The local server's word (the single file has BUILD): it serves this line with true when it is a development build's
 *  (server/teaching-build.js). False as it is: a build that cannot tell hides the tab. */
const SERVER_DEVELOPMENT = false;
let teaching = !!BUILD || SERVER_DEVELOPMENT;

/** Whether the side panel's Teaching tab is shown (#10119). */
export const teachingOn = () => teaching;
/** The Teaching tab shown or hidden (the tests of the tab, test/ui/teaching-tab.test.js); showTeachingTab() applies it. */
export function setTeaching(on) { teaching = !!on; }

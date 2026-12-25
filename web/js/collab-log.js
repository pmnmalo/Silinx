// The Collaboration tab's messages (#4632): git (clone, commit, push, pull, branches, merges), GitHub (the sign-in, GitHub
// Checks), live sharing (share, follow, the editors' edits, who is in), the relay and Share Project…'s links and short
// links. The tab is the Design pane's: its messages are the console's Design ones (web/js/messages.js), whatever process
// ran last. Every collaboration module writes through collabLog (test/collab-log.test.js checks it); the lines of a
// shared project's runs, mirrored to its followers (web/js/collab-runs.js), keep their processes' sources.
import { appText, log } from './console.js';

/** The console's source of the collaboration's messages: Design's. */
export const COLLAB_SOURCE = 'check';

// (live sharing's lines of this name have no Portuguese yet: whole in English, not only their name translated, #10714)
const LIVE = /^(?:(?:ERROR|WARNING): )?Follow a shared project: /;
/** The line as the console draws it: in the interface's language. */
const collabText = line => (LIVE.test(line) ? line : appText(line));

/** A line of the console from the collaboration (`cls`, `opts` as log's), under Design, drawn in the interface's language as
 *  an application's line (#10710). */
export const collabLog = (text, cls = '', opts = {}) => log(text, cls, { draw: collabText, ...opts, src: COLLAB_SOURCE });

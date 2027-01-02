// A shared project's state in the page (#3181), read by the editors without importing the sharing itself: whether this
// page shares its project (the owner) or follows another's (a follower, read only; an editor, its text files too,
// #3182, its drawings edited live too, #3183), and the follower's notice.
import { h } from './dom.js';
import { editablePath } from '/core/collab-shared-paths.js';
import { liveDrawing } from '/core/drawing-kinds.js';

export const collab = {
  role: null,      // 'owner' | 'follower' | null
  owner: '',       // the owner's name (a follower's)
  project: null,   // the project shared or followed
  session: null,   // core/collab-client.js's room
  settled: null,   // (an owner's: () => the editors' changes received so far written, web/js/collab-share.js, #9516)
  checked: null,   // (an owner's: path => a promise while an editor's change of that drawing waits to be checked and written, else null, #3355)
  refusals: null,  // (an owner's: path => how many editors' changes of that drawing were not written so far, #3355)
  pulled: null,    // (an owner's: path => a drawing's file as it is on the disk now, in the shared one: its text, #11985)
  took: null,      // (an owner's: (path, text) => its editor has the file's text of the disk now, #9516)
  editor: false,   // (a follower whose link edits the project's text files, #3182)
};
export const following = () => collab.role === 'follower';
/** Whether the project is shared live, this page its owner's or a follower's: the sharing joins its texts (#11868). */
export const sharedLive = () => !!collab.role;
/** The owner's: a promise while an editor's change of that drawing waits to be checked and written; else null (#3355). */
export const editChecked = path => collab.checked?.(path) ?? null;
/** The owner's: how many editors' changes of that drawing were not written so far: a save whose text was made before one may have it (#3355). */
export const editRefusals = path => collab.refusals?.(path) ?? 0;
/** Whether this page edits a file of the project it follows (an editor's link, a text file: its editor bound live). */
export const editsHere = path => following() && collab.editor && editablePath(path);
/** Whether this page edits a drawing of the project it follows (an editor's link, a drawing edited live, #3183: its
 *  editor bound to the drawing's structure, collab-drawing.js). */
export const editsDrawingHere = path => following() && collab.editor && liveDrawing(path);

/** A follower's read-only notice, for the right end of an editor's toolbar (docs/UI-GUIDELINES.md); null otherwise (or
 *  for a file this page edits). */
export const followNotice = (path = null) => (following() && !(path && (editsHere(path) || editsDrawingHere(path)))
  ? h('span', { class: 'gen-banner read-only', 'data-follow-notice': '' }, `Read-only, following ${collab.owner}'s project`)
  : null);

/** The error of a change a follower's page refuses. */
export const readOnlyError = () => Object.assign(new Error(`read only: you follow ${collab.owner}'s project (its owner edits it)`), { status: 403, readOnly: true });

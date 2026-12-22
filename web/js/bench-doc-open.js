// The open document of a multi-device project's System file (#6678, the System editor removed): its bench's, in the Circuit
// editor (bench.circ.json), or an old System document's (.sys.json, not migrated onto a bench), a text file.
// Written by a command (a node's constraints, its top module, its firmware built), it is opened again on what was written.
import { findDoc, closeDoc, activateDoc, openFile } from './app.js';
import { docsState } from './state-docs.js';

/** The open document of the bench `file` (#6678: a System document of before is read only by its migration, #7925), or null. */
export const systemDocOf = file => findDoc(`circ:${file}`);

// the benches being opened again now: while one is, <html data-reopening>, and no document that comes to the front brings its
// side panel's tab forward (web/js/tasks.js, #9591: the user brought none)
let reopening = 0;

/** The System file `file` written: its open document (one with no unsaved changes) opened again, the one in front kept, and
 *  the side panel's tab as it is (#9591). */
export async function reopenSystemDoc(file) {
  const d = systemDocOf(file);
  if (!d || d.dirty) return;
  const front = docsState.active === d ? null : docsState.active, html = document.documentElement;
  reopening++;
  html.dataset.reopening = '';
  try {
    await closeDoc(d);
    await openFile(file);
    if (front && docsState.docs.includes(front)) activateDoc(front);
    await new Promise(r => setTimeout(r, 0));   // (the documents' tabs' change is seen a tick later)
  } finally { if (!--reopening) delete html.dataset.reopening; }
}

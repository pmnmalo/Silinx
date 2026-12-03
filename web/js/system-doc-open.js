// The open document of a multi-device project's System file (#6678, the System editor removed): its bench's, in the Circuit
// editor (bench/bench.circ.json), or an old System document's (.sys.json, not migrated onto a bench), a text file.
// Written by a command (a node's constraints, its top module, its firmware built), it is opened again on what was written.
import { findDoc, closeDoc, activateDoc, openFile } from './app.js';
import { docsState } from './state-docs.js';
import { isSystemFile } from '/core/system-doc.js';

/** The open document of the System file `file`, or null. */
export const systemDocOf = file => findDoc(isSystemFile(file) ? `file:${file}` : `circ:${file}`);

/** The System file `file` written: its open document (one with no unsaved changes) opened again, the one in front kept. */
export async function reopenSystemDoc(file) {
  const d = systemDocOf(file);
  if (!d || d.dirty) return;
  const front = docsState.active === d ? null : docsState.active;
  await closeDoc(d);
  await openFile(file);
  if (front && docsState.docs.includes(front)) activateDoc(front);
}

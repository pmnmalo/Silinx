// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Files of a project deleted in Silinx (#11753), over a project store `P` (the page's, the MCP server's): a microcontroller whose
// program set as its top is among them has none set from then on, and its build finds its program as for a device that never had one
// (core/bench-layout.js missingProgram: one gone outside Silinx is refused by its name). One function for the Files page, the
// Design pane and the MCP; a followed project's owner does its own (core/collab-files.js). Isomorphic.
import { BENCH_PATH } from './bench-doc.js';
import { benchWithout } from './bench-paths.js';

/** The line that says a device has no program set as its top any more. */
export const programUnsetLine = ({ id, file }) => `${id}: its program ${file} is deleted: no program is set as its top now.`;

/** `fn()` run, which deletes files of the project `name` (its own errors its caller's); then the bench written, when a device's program is among those that are
 *  gone (after them: a stop between leaves a program that its build says is not there, never another built in its place).
 *  Returns { result (fn's), lines (one a device; an ERROR, the bench not written) }. */
export async function deletingFiles(P, name, fn) {
  const before = await P.fileTree(name);
  let result;
  // (one of several files not deleted: the bench follows those that were, then the error)
  try { result = await fn(); } catch (e) { await follow(P, name, before).catch(() => {}); throw e; }
  return { result, lines: await follow(P, name, before) };
}

// the bench written without the programs gone since `before`: a line each
async function follow(P, name, before) {
  if (!before.includes(BENCH_PATH)) return [];
  const after = new Set(await P.fileTree(name)), gone = before.filter((f) => !after.has(f));
  if (!gone.length || !after.has(BENCH_PATH)) return [];
  let r = null;
  try {
    r = benchWithout(await P.readFile(name, BENCH_PATH), before, gone);
    if (r) await P.writeFile(name, BENCH_PATH, r.text);
  } catch (e) { return [`ERROR: ${BENCH_PATH} is not written, a program deleted is still set as its device's top: ${e.message}`]; }
  return r ? r.unset.map(programUnsetLine) : [];
}

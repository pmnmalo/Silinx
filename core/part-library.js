// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The user's library of part packages (#6394, core/part-check.js): the parts kept outside any project, to use in any
// of them (a part a circuit uses is copied into its project's parts/, so that the project stays whole). Kept by a
// store: the local server's configuration folder (~/.silinx/parts/, server/part-library.js), or the browser's storage
// in the browser's edition alone. A part comes in only by the user's own act (Import Part…, New Part…, the MCP's
// import_part and new_part), as a file of data: checked, and what is kept is the package written back from what
// passed, never the file's text. What is kept is checked again each time it is read: a file changed outside Silinx is
// left out with its reason. At most MAX_LIBRARY_PARTS. The store: { list() → [{ id, text }], write(id, text),
// remove(id) }. Isomorphic module.
import { checkPartText, partFile, PartError } from './part-check.js';
import { partProblem } from './part-package.js';

export const MAX_LIBRARY_PARTS = 200;

/** The library's parts read back and checked again: { parts: [{ part, text }] (by id), dropped: [reasons] }. */
export async function readLibrary(store) {
  const parts = [], dropped = [];
  for (const { id, text } of (await store.list()).sort((a, b) => a.id.localeCompare(b.id))) {
    if (parts.length >= MAX_LIBRARY_PARTS) { dropped.push(`more than ${MAX_LIBRARY_PARTS} parts`); break; }
    try {
      const part = checkPartText(text);
      if (part.id !== id) dropped.push(`${id}: its id "${part.id}" is not its name in the library`);
      else parts.push({ part, text });
    } catch (e) {
      if (!(e instanceof PartError)) throw e;
      dropped.push(`${id}: ${e.message}`);
    }
  }
  return { parts, dropped };
}

/** One part of the library by its id (checked again), or null. */
export async function libraryPart(store, id) {
  return (await readLibrary(store)).parts.find((x) => x.part.id === id) ?? null;
}

/**
 * A package's file (its text) added to the library: checked, written back. A part of that id there already is
 * replaced only with `replace`, else refused, `how` saying what does it (#11364). { part, replaced }; throws PartError when it is refused, or when the library is full.
 */
export async function addToLibrary(store, text, { replace = false, how = 'replace: true replaces it' } = {}) {
  const part = checkPartText(text);
  const why = partProblem(part);
  if (why) throw new PartError(why);
  const { parts } = await readLibrary(store);
  const had = parts.some((x) => x.part.id === part.id);
  if (had && !replace) throw new PartError(`your library has a part ${part.id} already (${how})`);
  if (!had && parts.length >= MAX_LIBRARY_PARTS) throw new PartError(`your library holds at most ${MAX_LIBRARY_PARTS} parts (remove one first)`);
  await store.write(part.id, partFile(part).text);
  return { part, replaced: had };
}

/** A part removed from the library, by its id; throws PartError when it has none of that id. */
export async function removeFromLibrary(store, id) {
  if (!(await store.list()).some((x) => x.id === id)) throw new PartError(`your library has no part ${String(id).slice(0, 40)}`);
  await store.remove(id);
}

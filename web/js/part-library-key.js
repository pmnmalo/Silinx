// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// Where this browser keeps your library of part packages (#6394, web/js/circuit-part-packages.js), and whether it keeps
// any: a cheap look, so that the Parts panel reads the library (and loads its modules: the checks, the simulator's)
// only when there is one to read (#6526).

/** The browser storage's key of your library of part packages. */
export const LIBRARY_KEY = 'silinx.parts.library';

/** Whether this browser keeps a part in your library (its storage's entry, not checked: that is the library's read). */
export function hasLibraryParts() {
  try {
    const o = JSON.parse(globalThis.localStorage?.getItem(LIBRARY_KEY) ?? 'null');
    return !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0;
  } catch { return false; }
}

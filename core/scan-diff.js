// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What changed in a project's folder between two looks at it, as both editions tell it to the page: the local server's
// watcher (server/project-watch.js: each file's size and time) and the browser edition's on a workspace folder
// (web/js/folder-watch.js: each file's text). Isomorphic, no imports.

/** What changed between two scans (Maps by path; same: whether two values are the same): [{ path, kind: 'created' |
 *  'changed' | 'deleted' }], by path. */
export function diffScans(before, after, same = (a, b) => a === b) {
  const out = [];
  for (const [rel, sig] of after) {
    if (!before.has(rel)) out.push({ path: rel, kind: 'created' });
    else if (!same(before.get(rel), sig)) out.push({ path: rel, kind: 'changed' });
  }
  for (const rel of before.keys()) if (!after.has(rel)) out.push({ path: rel, kind: 'deleted' });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

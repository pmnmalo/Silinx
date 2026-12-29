// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the console says of a change that a stop of Silinx left halfway, once it is finished or taken back (#11406, #11407, #11517,
// server/change-note.js). Isomorphic.
const what = n => (n.op === 'delete' ? `the deletion of ${n.path}` : n.op === 'add' ? `the addition of ${n.path}` : `the rename of ${n.from} to ${n.to}`);
/** A file's or a folder's change `n` ({ op, from, to } or { op, path }: a deletion, a new file) finished. */
export const changeFinished = (name, n) => `Project "${name}": ${what(n)}, stopped halfway, was finished.`;
/** A file's or a folder's rename `n` taken back: `why` it could not be finished. */
export const changeTakenBack = (name, n, why) => `WARNING: Project "${name}": ${what(n)}, stopped halfway, could not be finished (${why}): taken back.`;
/** A project's rename finished, and one taken back. */
export const projectRenameFinished = (from, to) => `Project "${to}": its rename from "${from}", stopped halfway, was finished.`;
export const projectRenameTakenBack = (from, to, why) => `WARNING: Project "${from}": its rename to "${to}", stopped halfway, could not be finished (${why}): taken back.`;

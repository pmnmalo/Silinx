// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the console says of a change that a stop of Silinx left halfway, once it is finished or taken back (#11406, #11407, #11517,
// server/change-note.js), Rename Module's too (#11544, core/whole-change.js) and Move to Library's (#11608). Isomorphic.
// (a module's rename that keeps its name moves its file alone)
const what = n => (n.op === 'library' ? `the move of the module ${n.from} to the Library` : n.op === 'module' && n.from === n.to && n.moves?.length ? `the rename of ${n.moves[0].join(' to ')}` : n.op === 'module' ? `the rename of the module ${n.from} to ${n.to}` : n.op === 'delete' ? `the deletion of ${n.path}` : n.op === 'add' ? `the addition of ${n.path}` : `the rename of ${n.from} to ${n.to}`);
/** A file's or a folder's change `n` ({ op, from, to } or { op, path }: a deletion, a new file) finished. */
export const changeFinished = (name, n) => `Project "${name}": ${what(n)}, stopped halfway, was finished.`;
/** A file's or a folder's rename `n` taken back: `why` it could not be finished. */
export const changeTakenBack = (name, n, why) => `WARNING: Project "${name}": ${what(n)}, stopped halfway, could not be finished (${why}): taken back.`;
/** A change left as it is, some of it done: `why` it could be neither finished nor taken back. */
export const changeUnsettled = (name, n, why) => `WARNING: Project "${name}": ${what(n)}, stopped halfway, could be neither finished nor taken back (${why}): look for ${n.op === 'library' ? 'its files in both places' : 'both names in its files'}.`;
/** A project's rename finished, and one taken back. */
export const projectRenameFinished = (from, to) => `Project "${to}": its rename from "${from}", stopped halfway, was finished.`;
export const projectRenameTakenBack = (from, to, why) => `WARNING: Project "${from}": its rename to "${to}", stopped halfway, could not be finished (${why}): taken back.`;

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the console says of a change that a stop of Silinx left halfway, once it is finished or taken back (#11406, #11407, #11517,
// server/change-note.js), Rename Module's too (#11544, core/whole-change.js) a module's moves and copies between places (#11608, #11619) Implement in…, Remove with local copies (#11672) Convert to Schematic (#11711) and a device's rename (#11712). Isomorphic.
import { placeText } from './module-places.js';

// (a module's rename that keeps its name moves its file alone)
const what = n => (n.op === 'change' ? `the change of the device ${n.from}` : n.op === 'off' ? `the deletion of the device${/, /.test(n.from) ? 's' : ''} ${n.from} from the bench` : n.op === 'copy' ? `the copy of the device${/, /.test(n.from) ? 's' : ''} ${n.from} to ${n.to}` : n.op === 'device' ? `the rename of the device${/, /.test(n.from) ? 's' : ''} ${n.from} to ${n.to}` : n.op === 'convert' ? `the conversion of the module ${n.from} to a schematic` : n.op === 'remove' ? `the removal of ${n.from}, with local copies` : n.op === 'implement' ? `the implementation of the module ${n.from} in ${n.to}` : n.op === 'move' ? `the ${n.moves?.length ? 'move' : 'copy'} of the module ${n.from} to ${placeText(n.to)}` : n.op === 'module' && n.from === n.to && n.moves?.length ? `the rename of ${n.moves[0].join(' to ')}` : n.op === 'module' ? `the rename of the module ${n.from} to ${n.to}` : n.op === 'delete' ? `the deletion of ${n.path}` : n.op === 'add' ? `the addition of ${n.path}` : `the rename of ${n.from} to ${n.to}`);
/** A file's or a folder's change `n` ({ op, from, to } or { op, path }: a deletion, a new file) finished. */
export const changeFinished = (name, n) => `Project "${name}": ${what(n)}, stopped halfway, was finished.`;
/** A file's or a folder's rename `n` taken back: `why` it could not be finished. */
export const changeTakenBack = (name, n, why) => `WARNING: Project "${name}": ${what(n)}, stopped halfway, could not be finished (${why}): taken back.`;
/** A change left as it is, some of it done: `why` it could be neither finished nor taken back. */
export const changeUnsettled = (name, n, why) => `WARNING: Project "${name}": ${what(n)}, stopped halfway, could be neither finished nor taken back (${why}): look for ${n.op === 'change' ? 'its board on the bench, its folder and its constraints file' : ['copy', 'off'].includes(n.op) ? 'its folder and its board on the bench' : n.op === 'convert' ? 'its HDL file and its schematic' : n.op === 'remove' ? 'its local copies and its files in lib/' : n.op === 'implement' ? 'its files in both places, and its chip on the bench' : n.op === 'move' && n.moves?.length ? 'its files in both places' : 'both names in its files'}.`;
// what the person does for a change left halfway to be finished (#10853): `code`, the system's, says what to do with `where`
const toFinish = (code, where) => `To finish it, ${/^(ENOSPC|EDQUOT)$/.test(code) ? `free some space on the disk of ${where}`
  : code === 'EBUSY' ? `close the program that has ${where} open`
    : /^(EPERM|EACCES|EROFS)$/.test(code) ? `close the program that has ${where} open, or give back the right to write in it`
      : `check that ${where} is whole and can be read and written`}, then open the project again.`;
/** A file's or a folder's change `n` that could not be finished, `why` (`code`: the system's, if it is), and is noted still
 *  (#10853): a rename neither finished nor taken back, a deletion or a new file that silinx.json does not say yet. */
export const changeLeft = (name, n, why, code = null) => `${n.op === 'rename' ? changeUnsettled(name, n, why) : `WARNING: Project "${name}": ${what(n)}, stopped halfway, could not be finished (${why}).`} ${toFinish(code, 'silinx.json')}`;
/** A project's rename finished, and one taken back. */
export const projectRenameFinished = (from, to) => `Project "${to}": its rename from "${from}", stopped halfway, was finished.`;
export const projectRenameTakenBack = (from, to, why) => `WARNING: Project "${from}": its rename to "${to}", stopped halfway, could not be finished (${why}): taken back.`;
/** One neither finished nor taken back (#10853), said as the project `name` opens, under the name its folder has, `folder` (a
 *  hidden one, of a change of case, when no list shows it): `why` it was not finished, `left`: what could not be put back. */
export const projectRenameUnsettled = (name, from, to, why, left, folder = name) => `WARNING: Project "${name}": its rename from "${from}" to "${to}", stopped halfway, could be neither finished (${why}) nor taken back (${left}). ${toFinish(why, `the workspace's folder ${folder}`)}`;

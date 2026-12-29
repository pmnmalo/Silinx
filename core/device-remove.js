// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device deleted from the bench (#7570, the maintainer's decision): it leaves the project's hierarchy, its folder stays
// on the disk and in the Files view (nothing deleted): its sources leave silinx.json (no longer compiled nor listed; a
// drawing's file excluded, as Remove from Project's), the Library's untouched. They come back by Add to Project, or by a
// device of the folder's name placed again (its sources back, its top when its folder has one root module). The
// interface's (web/js/device-remove-ui.js) and the MCP server's edit_circuit's; one set of messages. A single device's the
// same (the maintainer's, 2026-12-06): its folder its device's (deviceDir), its project's top modules unset with its sources.
// Isomorphic module.
import { fileEntry, addToProject, removeFromProject } from './project-entries.js';
import { VIEW_RE } from './view-hdl.js';
import { inLibrary } from './bench-layout.js';
import { deviceDir, folderBase } from './import-source.js';

const under = (p, id) => String(p).startsWith(`${id}/`) && !inLibrary(p);
// a file of a device's folder that is a source: an HDL file, a drawing
const isSource = (p) => !!fileEntry(p) || VIEW_RE.test(p);

/** The sources the project holds in the folder of the device `id` (`tree`: the project's files): its listed HDL files and
 *  its drawings not excluded, in the tree's order. */
export function deviceSources(pj, tree, id) {
  const listed = new Set((pj.files ?? []).map((f) => f.path)), out = new Set(pj.excluded ?? []);
  return (tree ?? []).filter((p) => under(p, id) && isSource(p) && (listed.has(p) || (VIEW_RE.test(p) && !out.has(p))));
}

/** The devices `ids` deleted: the project `pj` (a copy) without their folders' sources; { pj, removed: [{ id, files }] }
 *  (a device with none left out). `single`: a single device's, its project's top and test bench unset too. */
export function removeDeviceSources(pj, tree, ids, { single = false } = {}) {
  const next = structuredClone(pj), removed = [];
  for (const id of ids) {
    const files = deviceSources(pj, tree, id);
    if (!files.length) continue;
    removeFromProject(next, files);
    removed.push({ id, files });
  }
  if (single && removed.length) Object.assign(next, { top: '', simTop: '' });
  return { pj: next, removed };
}

/** A single device's folder (its part's label `label`): its project's device folder (core/import-source.js deviceDir), else
 *  its label. */
export const singleFolder = (pj, label) => deviceDir(pj) ?? String(label ?? '');

/** Whether `label` is a name given to a device of the board `board` (#11289), not one its placing gives: fpga, fpga2…, its board's
 *  folder's (basys2, basys2_2…). */
export const namedDevice = (label, board) => !!label && !/^fpga\d*$/i.test(label) && !(board && new RegExp(`^${folderBase(board)}(_\\d+)?$`, 'i').test(label));

/** The folder whose sources a single device placed on its empty bench (its part `{ label, board }`) brings back: its label's,
 *  else, when its label is no name given to it (namedDevice), its board's default (basys2), when the project's files (`tree`) hold
 *  sources there; else null. */
export function placedFolder(pj, tree, { label, board, given = false }) {
  const has = (id) => !!id && addDeviceSourcesBack(pj, tree, id).files.length > 0;
  return [label, board && !given && !namedDevice(label, board) ? folderBase(board) : null].find(has) ?? null;
}

/** The sources of the folder of the device `id` placed again that the project does not hold: { pj (a copy), files }. */
export function addDeviceSourcesBack(pj, tree, id) {
  const next = structuredClone(pj), held = new Set(deviceSources(pj, tree, id));
  const files = (tree ?? []).filter((p) => under(p, id) && isSource(p) && !held.has(p));
  for (const p of files) addToProject(next, p);
  return { pj: next, files };
}

/** The top module of the device `id` found again: the one root module of the hierarchy (`roots`, the view's roots' names;
 *  `fileOf(name)` its file) in its folder, or null (none, or several). */
export function folderTop(roots, fileOf, id) {
  const mine = roots.filter((r) => under(fileOf(r) ?? '', id));
  return mine.length === 1 ? mine[0] : null;
}

/** What a device's deletion does, said (the confirmation's, the console's and the MCP's lines). */
export const removedText = ({ id, files }) => `${id}: its sources ${files.join(', ')} leave the project; its folder ${id}/ stays on the disk and in the Files view (Add to Project, or a device named ${id} placed again, brings them back)`;
/** A device placed again, its folder's sources back, said. */
export const addedBackText = (id, files, top) => `${id}: its folder's sources ${files.join(', ')} back in the project${top ? `, ${top} its top module` : ''}`;

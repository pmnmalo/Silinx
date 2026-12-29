// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device deleted from the bench in the interface (#7570, core/device-remove.js, the maintainer's decision): a confirmation
// when its folder holds sources the project has, naming them (they leave the project, its folder stays on the disk and in
// the Files view, to be added back); then one command, its Undo the project's (web/js/history.js: the bench and silinx.json
// written back, its top with its part), the bench written without its part and silinx.json without its sources, the
// console saying so. A device with none: no question, the same command. A device placed again on the bench, its folder's
// sources back (and its top, its folder's one root module): addedBack. The Circuit editor's Delete, its part's menu's, the
// Design pane's row's Delete. A single device's the same (the maintainer's, 2026-12-06): its device's folder, its project's
// top unset with its sources, found again when a device is placed on its empty bench (placedSingle). Loaded when used.
import { S, findDoc, flushDoc, viewRoots, moduleInfo } from './app.js';
import { saveProjectJson } from './design.js';
import { api } from './api.js';
import { confirmDlg, runAction } from './ui.js';
import { appLog, commandError } from './console.js';
import { filesState } from './state-files.js';
import { benchNow } from './bench-now.js';
import { textTag } from '/core/text-tag.js';
import { BENCH_PATH, partNodeKind } from '/core/bench-doc.js';
import { systemOnBench } from '/core/project-devices.js';
import { partDef } from '/core/circuit-parts.js';
import { deleteItems } from '/core/circuit-group.js';
import { cablesGoneText } from '/core/circuit-edit.js';
import { removeDeviceSources, addDeviceSourcesBack, folderTop, removedText, addedBackText, singleFolder, placedFolder } from '/core/device-remove.js';

const tree = () => filesState.diskTree || filesState.fileTree || [];
// a part that is a device of the bench (a board, a microcontroller: its node's folder its label), not a circuit's
const deviceOf = (p) => { const k = partNodeKind(p, partDef(p.type)); return k && k !== 'circuit' ? String(p.label || p.id) : null; };
// a device's folder: a System's node's its label, a single device's its project's device folder
const folderOf = (p) => { const id = deviceOf(p); return id && !systemOnBench(S.project) ? singleFolder(S.project, id) : id; };

/** The bench's parts `ids` deleted (the Circuit editor `ed` of bench.circ.json): handled here (true) when one is a device
 *  (`always`: even with no sources, the Design pane's), else false (the editor's own delete, as any part's). */
export async function deleteDevices(ed, ids, { always = false } = {}) {
  const parts = (ed.getModel().parts ?? []).filter((p) => ids.includes(p.id));
  if (!S.project) return false;
  const devices = parts.map(folderOf).filter(Boolean), single = !systemOnBench(S.project);
  if (!devices.length) return false;
  const { removed } = removeDeviceSources(S.project, tree(), devices, { single });
  if (!removed.length && !always) return false;
  // (its cables, which go with it, named too, #11685)
  const now = ed.getModel(), cut = deleteItems(now, ids), cables = cut.error ? null : cablesGoneText(now, cut.model, ids);
  if (removed.length && !await confirmDlg('Delete Device', `${[...removed.map(removedText), ...(cables ? [cables] : [])].join('\n')}.\n\nDelete ${devices.join(', ')}? One Undo brings it back.`, { yes: 'Delete', no: 'Cancel' })) return true;
  // (whole, #9369: silinx.json not written, the bench as it was)
  const whole = (fn) => runAction(`Delete ${devices.join(', ')}`, fn, { whole: true }).catch((e) => commandError('Delete', e.message));
  await whole(async () => {
    const d = findDoc(`circ:${BENCH_PATH}`);
    if (d?.dirty && !await flushDoc(d)) return;   // (not saved, said: its changes nor the disk's lost)
    const { model, text } = await benchNow(parts), r = deleteItems(model, ids);
    if (r.error) { commandError('Delete', r.error); return; }
    // (written as a command's: its Undo the bench back; the open bench shown what was written, web/js/docs-written.js)
    await api.writeFile(S.project.name, BENCH_PATH, JSON.stringify(r.model, null, 2), { ifMatch: textTag(text) });
    const next = removeDeviceSources(S.project, tree(), devices, { single });
    if (next.removed.length) { Object.assign(S.project, { files: next.pj.files, excluded: next.pj.excluded, constraints: next.pj.constraints, top: next.pj.top, simTop: next.pj.simTop }); await saveProjectJson(); }
    await (await import('./project.js')).reloadProject();
    for (const x of next.removed) appLog(`Delete: ${removedText(x)}.`, 'info');
    const gone = cablesGoneText(model, r.model, ids);
    if (gone) appLog(`Delete: ${gone}.`, 'info');
  });
  return true;
}

/** The Design pane's row's Delete of the device `node` (a System's node; a single device's: none): its part deleted from the
 *  bench, as above. */
export async function deleteDeviceRow(node) {
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(BENCH_PATH);
  const ed = findDoc(`circ:${BENCH_PATH}`)?.circuitEditor, p = ed?.getModel().parts?.find((x) => (systemOnBench(S.project) ? deviceOf(x) === node?.id : !!deviceOf(x)));
  if (p) await deleteDevices(ed, [p.id], { always: true });
}

/** The devices `ids` placed on the bench again (its save's, web/js/circuit-device-rename.js): their folders' sources back in
 *  the project, each one's top module its folder's one root (`setTop(id, mod)`: its part's module set). */
export async function addedBack(ids, setTop = null) {
  let changed = false;
  for (const id of ids) {
    const r = addDeviceSourcesBack(S.project, tree(), id);
    if (!r.files.length) continue;
    Object.assign(S.project, { files: r.pj.files, excluded: r.pj.excluded });
    await saveProjectJson();
    await (await import('./project.js')).reloadProject();
    const top = folderTop(viewRoots(false), (m) => moduleInfo(m)?.file, id);
    if (top && setTop) await setTop(id, top);
    appLog(`${addedBackText(id, r.files, top)}.`, 'info');
    changed = true;
  }
  return changed;
}

/** A single device placed on its empty bench (its part `{ label, board }`; bench-shape-ui.js's, once the bench is saved): the
 *  sources of its folder (its label's, else its board's) back in the project, its top its folder's one root. */
export async function placedSingle(dev) {
  const id = S.project && placedFolder(S.project, tree(), dev);
  if (id) await addedBack([id], async (_, mod) => (await import('./design.js')).setTop(mod, false));
}

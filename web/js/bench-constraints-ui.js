// A System's FPGA node's constraints in the interface (#5581's part 2, core/bench-constraints.js): its constraints
// file in its folder (`fpga/uart.ucf`), as an FPGA project's: I/O Pin Planning on its board, for its module, alone in the
// trees (#5642: its Text view the file, Edit Constraints (Text) of before; its Check, Check Constraints'; the file made
// when it has none yet by a save or a Check); the node told its file (its `constraints` in the System document) once it
// has one. The nodes' constraints files are read with the project's drawings
// (web/js/project.js, designState.viewTexts): the System's check and its runs read each node's pins from them
// (nodePinsHere). A System document of before, its pins in it, has them moved into the files when the project opens.
import { S, app, findDoc, openDoc, closeDoc } from './app.js';
import { api } from './api.js';
import { appLog, commandError } from './console.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { following } from './collab-state.js';
import { elaborate } from '/core/compile.js';
import { ucfPort } from '/core/board-constraints.js';
import { benchFileOf, readBenchModel, systemFileText } from '/core/bench-doc.js';
import { systemOnBench } from '/core/project-devices.js';
import { textTag } from '/core/text-tag.js';
import { changeNode } from '/core/bench-edit.js';
import { nodeDevice } from '/core/bench-fpga-project.js';
import { constraintsPaths, isFpga, nodeConstraintsIn, pinsMovedOut, pinsToConstraints, withNodePins } from '/core/bench-constraints.js';

/** The System `sys` with its FPGA nodes' pins read from their constraints files (as the project read them). */
export const nodePinsHere = sys => withNodePins(sys, designState.viewTexts || {});
/** The nodes' constraints files' texts of the System `sys`, as the project read them ({ path: text }). */
export const constraintsHere = sys => Object.fromEntries(constraintsPaths(sys).filter(p => designState.viewTexts?.[p] != null).map(p => [p, designState.viewTexts[p]]));

/** A module's ports, as the constraints read them (null: it does not elaborate); `lib`: the library it is of (a device's own). */
export function portsOf(mod, lib = designState.lib) {
  try { const d = elaborate(lib, mod); return d?.top ? d.top.ports.map(ucfPort) : null; } catch { return null; }
}

// the System document of the open project: { file, system, text } (its text as last read), or null
function projectSystemDoc({ alone = false } = {}) {
  if (!alone && !systemOnBench(S.project)) return null;   // (a Circuit or an FPGA project's bench is no System's, #6834)
  const file = benchFileOf(filesState.fileTree || []);
  return file ? readSystem(file, designState.viewTexts?.[file] ?? '') : null;
}

function readSystem(file, text) {
  const { system } = readBenchModel(text, { path: file, project: S.project?.name });
  return system ? { file, system, text } : null;
}

// the System document written (`system`) over the text it was read from, `had`, only (#9394), its open bench opened again on it (refused while it has unsaved changes); whether done
async function writeSystemDoc(file, system, title, had) {
  const { systemDocOf, reopenSystemDoc } = await import('./bench-doc-open.js');   // (its open document: the bench's, #6678)
  const doc = systemDocOf(file);
  if (doc?.dirty) { commandError(title, `${file} has unsaved changes: save it first`); return false; }
  const text = systemFileText(file, system, had);   // (a bench-only project's: its bench, #6477)
  try { await api.writeFile(S.project.name, file, text, { ifMatch: textTag(had) }); } catch (e) { commandError(title, e.message); return false; }
  designState.viewTexts = { ...designState.viewTexts, [file]: text };
  await reopenSystemDoc(file);   // (its open bench on what was written, #6678)
  return true;
}

/** The node `id` told its constraints file `path`, when it has not been yet. */
export const recordConstraints = (id, path, title) => recordFields(id, { constraints: path }, title);
/** The node `id`'s `fields` written on the bench, when they are not its already (`title`: what does it); whether it is so. */
export async function recordFields(id, fields, title) {
  // (as it is on the disk now, not as the project read it: another program's change just before kept, #9394)
  const at = projectSystemDoc()?.file, s = at ? readSystem(at, await api.readFile(S.project.name, at).catch(() => '')) : null;
  const n = s?.system.nodes.find(x => x.id === id);
  if (!n || Object.entries(fields).every(([k, v]) => JSON.stringify(n[k] ?? null) === JSON.stringify(v))) return true;
  const r = changeNode(s.system, id, fields);
  if (r.error) { commandError(title, r.error); return false; }
  return writeSystemDoc(s.file, r.system, title, s.text);
}

// the node `id` of the open System, as its document says it
export const nodeNamedBy = id => nodeOf(id);
const nodeOf = id => projectSystemDoc()?.system.nodes.find(x => x.id === id && x.kind === 'fpga') ?? null;

/** I/O Pin Planning of the FPGA node `id`: its module's ports on its board, written to its constraints file, on the
 *  Design page (#8085); `view`: the view shown first; `path`: its file, when it names none (#8301: the file of its folder,
 *  recorded as its own once saved). */
export async function openNodePins(id, { view, path: file = null } = {}) {
  const title = 'I/O Pin Planning', n = nodeOf(id);
  if (!n?.module) return commandError(title, `${id}: an FPGA with no module`);
  const device = nodeDevice(n);   // (its own chip's, no board, #11630)
  if (!device) return commandError(title, `${id}: no FPGA board '${n.board}'`);
  const path = (!n.constraints && file) || nodeConstraintsIn(n, filesState.fileTree || []), docId = `pins:${id}`;
  const { mountPinPlanner } = await import('./pinplanner.js');
  const old = findDoc(docId);
  if (old) await closeDoc(old);
  openDoc({ id: docId, title: `I/O Pin Planning (${id})`, icon: 'pins', create: (el, d) => mountPinPlanner(el, d, n.module, {
    board: n.board, device, constraints: path, node: n.id,
    saved: async () => { await recordConstraints(id, path, title); await app.reloadProject(); },
  }, { view }) });
}

/** The constraints of the FPGA node `n`: its I/O Pin Planning alone (#5642: its User Constraints folder before), opened
 *  on the Design page from any tree (#8085). */
export const nodeConstraintsProcs = n => ({ id: `uc-pins-${n.id}`, label: 'I/O Pin Planning', ico: 'pins', run: () => openNodePins(n.id) });

// the bench `file` written again by `write()` (`w`: { from, to, change }, its text before and now and that change of a model)
// with its open document following (#10155: the user may open and change it while the project opens; its save was refused as
// over another program's change), one that opened while it was written too
async function benchRewritten(file, w, write) {
  const { systemDocOf } = await import('./bench-doc-open.js'), doc = systemDocOf(file);
  if (doc?.rewritten) await doc.rewritten(async () => { await write(); return w; }); else await write();
  const now = systemDocOf(file);
  if (now !== doc) await now?.rewritten?.(async () => w);
}

/** A System document of before (its FPGA nodes' pins in it) made one of now as the project opens: the pins moved into
 *  the nodes' constraints files, said in the console. Whether it changed anything. */
export async function movePinsOnOpen() {
  if (following()) return false;   // (a followed project's: its owner's to move, #3181)
  const s = projectSystemDoc({ alone: true });   // (a device alone on its bench's too, #10178)
  if (!s || !s.system.nodes.some(n => isFpga(n) && n.pins && Object.keys(n.pins).length)) return false;
  // (a device alone: its constraints file the project's when its part names none, and not among the texts the project read)
  const given = !systemOnBench(S.project) && S.project.constraints;
  if (given) s.system = { ...s.system, nodes: s.system.nodes.map(n => (isFpga(n) && !n.constraints ? { ...n, constraints: given } : n)) };
  const texts = constraintsHere(s.system), files = filesState.fileTree || [];
  for (const p of constraintsPaths(s.system)) if (texts[p] == null && files.includes(p)) {
    // (there and not read: no file written over, no pin taken off)
    try { texts[p] = await api.readFile(S.project.name, p); } catch { return false; }
  }
  const r = pinsToConstraints(s.system, { texts, portsOf });
  if (!r.changed) return false;
  const text = systemFileText(s.file, r.system, s.text);
  // (each over the text the project read only, the bench last: one changed meanwhile by another program is left as it is,
  // and the next reading of the project moves the pins, #9394)
  try {
    for (const w of r.writes) await api.writeFile(S.project.name, w.path, w.text, { ifMatch: textTag(texts[w.path]) });
    const w = { from: s.text, to: text, change: pinsMovedOut(s.text, text) };
    await benchRewritten(s.file, w, () => api.writeFile(S.project.name, s.file, text, { ifMatch: textTag(s.text) }));
  } catch (e) { if (e.status === 412) return false; throw e; }
  designState.viewTexts = { ...designState.viewTexts, [s.file]: text, ...Object.fromEntries(r.writes.map(w => [w.path, w.text])) };
  for (const l of r.lines) appLog(`${s.file}: ${l} (a bench's pins are in its FPGAs' constraints files now).`, 'info');
  for (const l of r.left) appLog(`${s.file}: ${l}.`, 'info');
  return true;
}

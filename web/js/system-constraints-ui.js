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
import { systemFileOf, readSystem, systemFileText } from '/core/bench-doc.js';
import { isSystemProject } from '/core/project-kind.js';
import { changeNode } from '/core/bench-edit.js';
import { nodeBoard } from '/core/bench-fpga-project.js';
import { constraintsNodeOf, constraintsPaths, nodeConstraintsIn, pinsToConstraints, withNodePins } from '/core/bench-constraints.js';

/** The System `sys` with its FPGA nodes' pins read from their constraints files (as the project read them). */
export const nodePinsHere = sys => withNodePins(sys, designState.viewTexts || {});
/** The nodes' constraints files' texts of the System `sys`, as the project read them ({ path: text }). */
export const constraintsHere = sys => Object.fromEntries(constraintsPaths(sys).filter(p => designState.viewTexts?.[p] != null).map(p => [p, designState.viewTexts[p]]));

// a module's ports, as the constraints read them (null: it does not elaborate)
function portsOf(mod) {
  try { const d = elaborate(designState.lib, mod); return d?.top ? d.top.ports.map(ucfPort) : null; } catch { return null; }
}

// the System document of the open project: { file, system } (its text as last read), or null
function projectSystemDoc() {
  if (!isSystemProject(S.project)) return null;   // (a Circuit or an FPGA project's bench is no System's, #6834)
  const file = systemFileOf(filesState.fileTree || []);
  const r = file ? readSystem(designState.viewTexts?.[file] ?? '', { path: file, project: S.project?.name }) : null;
  return r?.system ? { file, system: r.system } : null;
}

// the System document written (`system`), its open bench opened again on it (refused while it has unsaved changes); whether done
async function writeSystemDoc(file, system, title) {
  const { systemDocOf, reopenSystemDoc } = await import('./system-doc-open.js');   // (its open document: the bench's, #6678)
  const doc = systemDocOf(file);
  if (doc?.dirty) { commandError(title, `${file} has unsaved changes: save it first`); return false; }
  const text = systemFileText(file, system, designState.viewTexts?.[file] ?? '');   // (a bench-only project's: its bench, #6477)
  await api.writeFile(S.project.name, file, text);
  designState.viewTexts = { ...designState.viewTexts, [file]: text };
  await reopenSystemDoc(file);   // (its open bench on what was written, #6678)
  return true;
}

// the node `id` told its constraints file `path`, when it has not been yet
async function recordConstraints(id, path, title) {
  const s = projectSystemDoc();
  const n = s?.system.nodes.find(x => x.id === id);
  if (!n || n.constraints === path) return true;
  const r = changeNode(s.system, id, { constraints: path });
  if (r.error) { commandError(title, r.error); return false; }
  return writeSystemDoc(s.file, r.system, title);
}

// the node `id` of the open System, as its document says it
const nodeOf = id => projectSystemDoc()?.system.nodes.find(x => x.id === id && x.kind === 'fpga') ?? null;

/** The id of the FPGA node whose constraints file is `path` (#8069: its row in the Design pane), or null: a node naming
 *  none, the file of its folder (#8301, core/bench-constraints.js constraintsNodeOf), with no top module too (its I/O Pin
 *  Planning says why it cannot open, not the project's). */
export const constraintsNode = path => constraintsNodeOf(projectSystemDoc()?.system, path)?.id ?? null;

/** I/O Pin Planning of the FPGA node `id`: its module's ports on its board, written to its constraints file, on the
 *  Design page (#8085); `view`: the view shown first; `path`: its file, when it names none (#8301: the file of its folder,
 *  recorded as its own once saved). */
export async function openNodePins(id, { view, path: file = null } = {}) {
  const title = 'I/O Pin Planning', n = nodeOf(id);
  if (!n?.module) return commandError(title, `${id}: an FPGA node with no module`);
  const board = nodeBoard(n);
  if (!board) return commandError(title, `${id}: no FPGA board '${n.board}'`);
  const path = (!n.constraints && file) || nodeConstraintsIn(n, filesState.fileTree || []), docId = `pins:${id}`;
  const { mountPinPlanner } = await import('./pinplanner.js');
  const old = findDoc(docId);
  if (old) await closeDoc(old);
  openDoc({ id: docId, title: `I/O Pin Planning (${id})`, icon: 'pins', create: (el, d) => mountPinPlanner(el, d, n.module, {
    board: n.board, device: board.device, constraints: path,
    saved: async () => { await recordConstraints(id, path, title); await app.reloadProject(); },
  }, { view }) });
}

/** The constraints of the FPGA node `n`: its I/O Pin Planning alone (#5642: its User Constraints folder before), opened
 *  on the Design page from any tree (#8085). */
export const nodeConstraintsProcs = n => ({ id: `uc-pins-${n.id}`, label: 'I/O Pin Planning', ico: 'pins', run: () => openNodePins(n.id) });

/** A System document of before (its FPGA nodes' pins in it) made one of now as the project opens: the pins moved into
 *  the nodes' constraints files, said in the console. Whether it changed anything. */
export async function movePinsOnOpen() {
  if (following()) return false;   // (a followed project's: its owner's to move, #3181)
  const s = projectSystemDoc();
  if (!s || !s.system.nodes.some(n => n.kind === 'fpga' && n.pins && Object.keys(n.pins).length)) return false;
  const r = pinsToConstraints(s.system, { texts: constraintsHere(s.system), portsOf });
  if (!r.writes.length) return false;
  for (const w of r.writes) await api.writeFile(S.project.name, w.path, w.text);
  const text = systemFileText(s.file, r.system, designState.viewTexts?.[s.file] ?? '');
  await api.writeFile(S.project.name, s.file, text);
  designState.viewTexts = { ...designState.viewTexts, [s.file]: text, ...Object.fromEntries(r.writes.map(w => [w.path, w.text])) };
  for (const l of r.lines) appLog(`${s.file}: ${l} (a bench's pins are in its FPGAs' constraints files now).`, 'info');
  return true;
}

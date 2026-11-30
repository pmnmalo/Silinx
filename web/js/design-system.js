// The Design pane's row of a System project's System (#4700, docs/SYSTEMS.md): the project's one System document
// (.sys.json), its top, shown as `<name> [System]` in place of the device, and under it one branch per node (#5414,
// #5416's phase 2: core/project-nodes.js projectNodes, the MCP's project_info's too), grouped by node (#5488: a node a
// folder, each row under the node whose folder holds its file): an FPGA node its module's hierarchy (its rows as any
// module's) and its folder's other modules and drawings, a microcontroller its firmware and its folder's sources, a
// circuit its drawing, a terminal none; the rows in no node's folder under the System. A project with one node (an FPGA or a design project) is drawn as before: its node implicit, no branch.
// Its text is read with the project's drawings (project.js's viewTexts).
import { S } from './app.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { isSystemProject } from '/core/project-kind.js';
import { systemsOn } from '/core/build-channel.js';
import { mcuBoard } from '/core/system-doc.js';
import { projectNodes } from '/core/project-nodes.js';
import { projectSystem } from '/core/project-system.js';
import { nodeOfPath, nodeFilesOf, LANG_NAMES, relInNode } from '/core/system-layout.js';
import { devicePlace, deviceKind, sourceTypesOf, importsOf } from '/core/source-types.js';
import { panes } from './state-panes.js';
import { designOnly } from './design-only.js';
import { cpuCode, isCpuDrawing } from './design-cpu.js';
import { processorBoardOf } from '/core/processor-board.js';
import { psOfBoard, isPsPath } from '/core/zynq-ps.js';
import { onLanguageChange, treeName } from './i18n.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';

// the System's editor, its simulation and its run (web/js/system-open.js) loaded when one is first opened, not at the page's
// start (#5093)
const openSystem = async f => (await import('./system-open.js')).openSystem(f);
const systemContextMenu = async (...a) => (await import('./system-open.js')).systemContextMenu(...a);
// (an assembly's circuit, #6314: drawings.js's, loaded when first used)
const openCircuit = async f => (await import('./drawings.js')).openCircuit(f);
const circuitMenu = async (e, f) => (await import('./drawings.js')).circuitContextMenu(e, f);
// (a System's assemblies, #6314: core/project-assembly.js loaded with the first System project, outside the page's start-up,
// #5093; the tree drawn again once it is)
let assembliesOf = null, assembliesLoading = null;
const loadAssemblies = () => (assembliesLoading ??= import('/core/project-assembly.js').then(m => { assembliesOf = m.projectAssemblies; import('./design.js').then(d => d.renderHierarchy()); }));
// (the Assembly's row named again in the new language, #6314)
onLanguageChange(() => { if (systemProject()) import('./design.js').then(m => m.renderHierarchy()); });

/** Whether the project open is a System project (and Systems are on in this build, #5202). */
export const systemProject = () => isSystemProject(S.project) && systemsOn();

/** The open project's nodes (core/project-nodes.js), its System document's text the view's. */
const shownNodes = () => projectNodes(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} });
// the open System project's System, as its project reads it (a bench-only project's named after it, #6433), or null
const shownModel = () => projectSystem(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} }).model;

const NODE_ICON = { fpga: 'chip', mcu: 'board', circuit: 'circuit', terminal: 'system' };
// a node's board, as the user knows it (its name, else its id)
const boardName = n => (n.kind === 'mcu' ? mcuBoard(n.board)?.name : S.devices?.boards?.find(b => b.id === n.board)?.name) || n.board;

/** The kind of device of the files of the open project (#6157, core/source-types.js deviceKind): a function of a path,
 *  its node's in a System project (a file in no node's folder an FPGA's: the System's own modules), else the project's
 *  ('design' for a design and simulation project, else 'fpga'). Its nodes read once. */
export function fileDevices() {
  if (!systemProject()) { const k = designOnly() ? 'design' : 'fpga'; return () => k; }
  const { nodes } = shownNodes(), ids = nodes.map(n => n.id);
  return path => { const id = nodeOfPath(path, ids); return id == null ? 'fpga' : deviceKind(nodes.find(n => n.id === id)); };
}

/** The folder of the open System project's first microcontroller node (#5488: its id), or null. */
export const mcuFolder = () => (systemProject() ? shownNodes().nodes.find(n => n.kind === 'mcu')?.id ?? null : null);

/** Where Add Source (its New Source and Import Files, #6417) puts a source of the folder kind `dir` in the open System project (#5488, #5873:
 *  core/source-types.js devicePlace): the node `node`'s folder (an [Add Source] tag's), else the selected node's (a
 *  node's row, or a row of a file in its folder), else the first FPGA node's, else the first node with sources, with its
 *  base language and its kind of device: { node, location, lang, kind }, or null (not a System project, no such node). */
export function newSourcePlace(dir, node = null) {
  if (!systemProject()) return null;
  const { system: f, nodes } = shownNodes();
  const sys = f ? shownModel() : null;
  const sel = panes.sel, id = node ?? sel?.node ?? nodeOfPath(sel?.file, nodes.map(n => n.id));
  return devicePlace(sys, { id, dir, preferred: S.project?.preferredLanguage });
}

/** Why the open System project's System cannot be read (`<file>: <why>`: one of version 1, #5488, or damaged), or null. */
export function systemProblem() {
  if (!systemProject()) return null;
  const { system, error } = shownNodes();
  return error ? `${system}: ${error}` : null;
}

/** Whether the open project's top is its System (#5443): a System project with no module as its top, its document read. */
export const systemTop = () => systemProject() && !!shownNodes().system;

/** The open System project's System: { file, system } (system null when it is not read), or null (no System). */
export function shownSystem() {
  const f = systemProject() ? shownNodes().system : null;
  return f ? { file: f, system: shownModel() } : null;
}

/** The Design pane's top row of any project (#5443, #5416's phase 5: one path, from its nodes): a System's row with its
 *  nodes' branches (systemRow), or the one implicit node of a project with one drawn as its device row as before: the
 *  device (an FPGA project's), Design (a design project's). Returns { item, owned, fill } (fill null: nothing more under
 *  it from the nodes). */
export function topRow(treeItem, select, { dev, menu }) {
  const sys = systemProject() ? systemRow(treeItem, select) : null;
  if (sys) return sys;
  const [n] = shownNodes().nodes;
  const label = n?.kind === 'design' ? 'Design' : dev;
  return { item: treeItem({ label, ico: 'chip', open: true, key: 'device', tags: sourceTags(n), onSelect: () => select({ type: 'device' }), onContext: menu }), owned: [], fill: null };
}

/** A device's row's [Add Source] (#5873, #6417, core/source-types.js): Add Source for the node `n` (a System's: `node`
 *  its id, its folder), when its kind of device has new sources or imports (a PIC24's imports only, a terminal's none). */
function sourceTags(n, node = null) {
  const kind = deviceKind(n);
  const wizard = (f, o) => () => import('./wizards.js').then(w => w[f](o));
  return sourceTypesOf(kind).length || importsOf(kind).length ? [{ id: 'add', text: 'Add Source', title: 'Add Source…', run: wizard('newSourceWizard', { node }) }] : [];
}

/** A Zynq board's processing system's row (#4686): `PS (Cortex-A9)`, its program's files (ps/'s) under it, the files of
 *  `node`'s folder's ps/ (a System's FPGA node), else the project's root ps/ (a Board project on a Zynq board); null on a
 *  board with no PS, or a Board project with no PS program yet (New Source ▸ PS Program makes one). */
export function psBranch(treeItem, fileRow, node = null, select = null) {
  const board = node ? node.board : S.project?.board;
  if (!psOfBoard(board, node?.variant)) return null;
  const tree = filesState.fileTree || [];
  const files = tree.filter(p => isPsPath(node ? relInNode(p, node.id) : p)).sort();
  if (!node && !files.length && !S.project?.ps) return null;
  // (its row's process: Compile PS Program, #4687: web/js/zynq-ps-ui.js)
  // (its [Add Source], #6417: its Import Files into its ps/, #6100; a Board project's New Source too, its PS Program
  // chosen; a System's FPGA node's PS program its Properties', its imports only)
  const wizard = (f, o) => () => import('./wizards.js').then(w => w[f](o));
  const tags = [{ id: 'add', text: 'Add Source', title: 'Add Source…', run: wizard('newSourceWizard', node ? { node: node.id, ps: true } : { type: 'ps', ps: true }) }];
  // (its menu: Compile PS Program and Run PS Program, in no task's tree, #6423)
  const onContext = e => Promise.all([import('./processes.js'), import('./ui.js')]).then(([p, u]) => { const items = p.rowMenuProcesses({ type: 'ps', node: node?.id ?? null }); if (items.length) u.popupMenu(items, e.clientX, e.clientY); });
  const it = treeItem({ label: 'PS', meta: '(Cortex-A9)', ico: 'mBoard', open: true, key: `ps:${node?.id ?? ''}`, tags, onSelect: select ? () => select({ type: 'ps', node: node?.id ?? null }) : undefined, onContext });
  for (const p of files) it.ul.append(fileRow(p).li);
  if (!files.length) it.setLeaf();
  return it;
}

// a node's row's selection (the Processes pane's), in the System document `f`
const nodeSel = (f, n) => ({ type: 'node', file: f, node: n.id, kind: n.kind, module: n.module, board: n.board, variant: n.variant, lang: n.lang });

/** The System's row (`treeItem`, design.js's) and its nodes' branches, one per node, each its folder's rows (#5488):
 *  { item, owned, fill(addModule, fileRow, moduleOf, roots), ulOf(path), finish() } (fill draws the branches once
 *  design.js's rows can be made: an FPGA node's module with addModule, then its folder's other root modules (`roots`, the
 *  view's), a node's files with fileRow, or its module's row if the file is a module's, moduleOf; ulOf the branch a row of
 *  the file `path` goes under, its node's, else null: the System's; finish marks the empty branches), or null (no
 *  System), tops the FPGA nodes' top modules (lower case). A node's sub-folders (a Zynq's PL and PS, later) are rows of its
 *  branch. */
function systemRow(treeItem, select) {
  const { system: f, nodes, owned } = shownNodes();
  if (!f) return null;
  const sys = shownModel();
  // (its processes no task's tree shows first, #6423: Implement System)
  const menu = e => import('./processes.js').then(p => systemContextMenu(e, f, p.rowMenuProcesses({ type: 'file', file: f, system: true })));
  // (a node's row: its device's items first, #5878: Add Source… (#6417), an FPGA node's I/O Pin Planning)
  // (a Board project's board: its device's items alone, no System's, #6322; its processes no task's tree shows first:
  // the Processes pane is not shown in the Silinx interface, #6423)
  const nodeMenu = (e, n) => Promise.all([import('./device-menu.js'), import('./processes.js')]).then(async ([m, p]) => {
    const extra = p.rowMenuProcesses(nodeSel(f, n));
    return single ? (await import('./ui.js')).popupMenu(m.deviceItems({ node: n, extra }), e.clientX, e.clientY) : systemContextMenu(e, f, m.deviceItems({ node: n, extra }));
  });
  // (a processor board's Board project, #5756: its one node the top row, its board's; no System row; its shield's row under
  // it, #5898: core/processor-shield.js)
  const mcus = nodes.filter(n => n.kind === 'mcu');
  const single = processorBoardOf(S.project) && mcus.length === 1 && nodes.every(n => n.kind === 'mcu' || n.kind === 'circuit') ? mcus[0] : null;
  // (the assemblies, #6314: a circuit node holding boards, its devices' rows under its own; core/project-assembly.js)
  if (!assembliesOf) loadAssemblies();
  const assemblies = assembliesOf ? assembliesOf(nodes, designState.viewTexts || {}) : [];
  const assemblyOf = new Map(assemblies.flatMap(a => a.devices.map(d => [d, a])));
  // (a Board project's board opens its program, not the System, #6314: its first row's, a source before its firmware)
  const nodeRow = (n, cls) => { const it = treeItem({ label: n.id, meta: n.board ? `(${boardName(n)})` : '', ico: NODE_ICON[n.kind] || 'system', open: true, key: `node:${f}:${n.id}`, cls, tags: sourceTags(n, n.id),
    onSelect: () => select(nodeSel(f, n)),
    onOpen: n === single ? () => it.ul.querySelector('.row')?.openIt?.() : () => openSystem(f), onContext: e => nodeMenu(e, n) }); return it; };
  // (an assembly's row, #6314: its circuit's, named Assembly, its circuit's file beside it)
  const assemblyRow = (a, cls) => treeItem({ label: treeName('Assembly'), meta: `(${a.circuit.split('/').pop()})`, ico: 'circuit', open: true, key: `asm:${a.circuit}`, cls,
    badges: [{ text: 'Circuit', base: true, title: 'Open', open: () => openCircuit(a.circuit), context: e => circuitMenu(e, a.circuit) }], source: { file: a.circuit, pair: true },
    onSelect: () => select({ type: 'circ', file: a.circuit, node: a.node }), onOpen: () => openCircuit(a.circuit), onContext: e => circuitMenu(e, a.circuit) });
  const singleAssembly = single ? assemblyOf.get(single.id) : null;
  const item = singleAssembly ? assemblyRow(singleAssembly, 'top-mod') : single ? nodeRow(single, 'top-mod') : treeItem({ label: sys?.name || f.split('/').pop(), ico: 'system', open: true, key: `sys:${f}`, cls: 'top-mod',
    badges: [{ text: 'System', base: true, title: 'Open', open: () => openSystem(f), context: menu }],
    onSelect: () => select({ type: 'file', file: f, system: true }), onOpen: () => openSystem(f), onContext: menu });
  const ids = nodes.map(n => n.id), branches = new Map();   // node id -> its branch's item
  // (a microcontroller's folder's sources, its firmware's first: its .asm, .c, .py, #5488; an FPGA node's are modules)
  const tree = filesState.fileTree || [];
  // (a drawing's C, #5486: its drawing's row's, not one of its own)
  const sources = n => { if (n.kind !== 'mcu') return []; const ps = nodeFilesOf(tree, n.id), code = new Set(ps.map(cpuCode).filter(Boolean)); return ps.filter(p => !n.files.includes(p) && !designState.hdlToSch?.[p] && !code.has(p)); };
  const fill = (addModule, fileRow, moduleOf, roots = [], drawingRow = null) => {
    // (an assembly's row where its circuit node's would be, its devices' rows under it, #6314; a Board project's its top)
    const asmRows = new Map(assemblies.map(a => [a.node, a === singleAssembly ? item : assemblyRow(a)]));
    for (const n of nodes) {
      const at = assemblyOf.get(n.id), asm = asmRows.get(n.id);
      if (asm) {
        if (asm !== item) item.ul.append(asm.li);
        branches.set(n.id, asm);
        continue;
      }
      const it = n === single && !singleAssembly ? item : nodeRow(n, n === single ? 'top-mod' : '');
      if (it !== item) (at ? asmRows.get(at.node) : item).ul.append(it.li);
      branches.set(n.id, it);
      // (a CPU node's drawings: rows as an FPGA node's, their last badge its base language's, #5488: [Py] MicroPython's,
      // #5487)
      const cpu = n.kind === 'mcu' ? (n.lang === 'micropython' ? 'Py' : LANG_NAMES[n.lang]) ?? null : null;
      if (n.module) addModule(it.ul, n.module, null, 0, n.module);
      // (a Zynq board's processing system, its program's files, #4686)
      const ps = n.kind === 'fpga' ? psBranch(treeItem, fileRow, n, select) : null;
      if (ps) it.ul.append(ps.li);
      const mine = roots.filter(r => r !== n.module && nodeOfPath(moduleFile(r), ids) === n.id);
      for (const m of mine) addModule(it.ul, m, null, 0, m, cpu);
      // (a circuit that is a module, its HDL generated from it: its module's row, #4069; a module's file once)
      // (its drawings first, as an FPGA node's modules, then its firmware and its other files)
      // (a microcontroller's sources before the firmware made from them, #6314: the others have none)
      // (an FPGA node's constraints file: Implement's and Emulate's Files page's, not the Design pane's, #6316)
      const files = [...sources(n), ...n.files.filter(p => !CONSTRAINTS_FILE.test(p))], drawn = p => !!(cpu && drawingRow && isCpuDrawing(p));
      for (const p of [...files.filter(drawn), ...files.filter(p => !drawn(p))]) {
        // (a drawing in a CPU node: its board's program, its C generated from it, its row: #5486, design-cpu.js)
        if (drawn(p)) { it.ul.append(drawingRow(p, cpu, sys?.nodes?.find(x => x.id === n.id) ?? n).li); continue; }
        // (a drawing: its module's row, its module's file its generated HDL: a CPU node's, a circuit node's, #6158)
        const m = moduleOf(p) ?? designState.viewModule?.[p] ?? null;
        if (!m) it.ul.append(fileRow(p).li);
        else if (!mine.includes(m) && m !== n.module) addModule(it.ul, m, null, 0, m, cpu);
      }
    }
    // (the root modules in no node's folder, none a node's own (its module, its circuit's): under the System)
    const theirs = new Set([...nodes.map(n => n.module), ...owned.map(moduleOf), ...owned.map(p => designState.viewModule?.[p])].filter(Boolean));
    for (const m of roots.filter(r => !theirs.has(r) && nodeOfPath(moduleFile(r), ids) == null)) addModule(item.ul, m, null, 0, m);
  };
  const ulOf = path => branches.get(nodeOfPath(path, ids))?.ul ?? null;
  const finish = () => { for (const it of branches.values()) if (!it.ul.children.length && it !== item) it.setLeaf(); };
  // (each FPGA node's top module, marked as an FPGA project's top, #5583)
  const tops = new Set(nodes.filter(n => n.kind === 'fpga' && n.module).map(n => String(n.module).toLowerCase()));
  // (a Zynq node's PS's files: its PS row's, #4686)
  const psFiles = nodes.filter(n => n.kind === 'fpga').flatMap(n => tree.filter(p => isPsPath(relInNode(p, n.id))));
  return { item, owned: [...owned, ...nodes.flatMap(sources), ...psFiles], fill, ulOf, finish, tops };
}

// a module's file (its drawing's, when it is drawn), or null
const moduleFile = name => designState.modules?.find(m => m.name === name)?.file ?? null;

// The Design pane's row of a multi-device project's System (#4700, docs/SPECIFICATION.md): the project's bench (bench.circ.json,
// #6590: Change Mode up to System makes it, #6714; an old project's System document, .sys.json, until it is migrated), its top, shown as `<name> [System]` in place of the device, and under it one branch per node (#5414,
// #5416's phase 2: core/project-device-info.js projectDeviceInfo, the MCP's project_info's too), grouped by node (#5488: a node a
// folder, each row under the node whose folder holds its file): an FPGA node its module's hierarchy (its rows as any
// module's) and its folder's other modules and drawings, a microcontroller its firmware and its folder's sources, a
// circuit its drawing, a terminal none; the rows in no node's folder under the System. A project with one node (an FPGA or a design project) is drawn as before: its node implicit, no branch.
// Its text is read with the project's drawings (project.js's viewTexts).
import { benchBadge } from './task-hierarchy.js';
import { S } from './app.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { mcuBoard, BENCH_PATH } from '/core/bench-doc.js';
import { inLibrary, LIBRARY_NODE } from '/core/bench-layout.js';
import { boardShortName } from '/core/devices.js';
import { projectBenchModel } from '/core/project-bench-model.js';
import { benchDevicesOf, benchCircuitsOf, benchKindOf, benchLoneOf, benchNodesOf } from '/core/bench-devices.js';
import { nodeOfPath, nodeFilesOf, LANG_NAMES, relInNode } from '/core/bench-layout.js';
import { devicePlace, deviceKind, sourceTypesOf, importsOf } from '/core/source-types.js';
import { panes } from './state-panes.js';
import { loadedFor } from './project-gate.js';
import { cpuCode, isCpuDrawing } from './design-cpu.js';
import { processorBoardOf } from '/core/processor-board.js';
import { psOfBoard, isPsPath, psNodeRoot } from '/core/zynq-ps.js';
import { ofAnother } from '/core/device-sources.js';
import { deviceDir } from '/core/import-source.js';
import { onLanguageChange, treeName } from './i18n.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';
import { withMenus } from './device-menu-rows.js';
import { projectDeviceInfo, benchTree } from '/core/project-device-info.js';
import { devicesInFoldersOf } from '/core/devices-in-folders.js';

// (a multi-device project's bench opened, #6633: its System's storage; an old System document's, not migrated yet, as a text
// file, #6678)
const openBench = f => openCircuit(f);
// the System's row's menu: its processes (`items`), Open (its bench), Check Bench (its lines in the Console), Emulate Bench
// (its check and run, web/js/bench-open.js, loaded when first used, #5093); a node's row's its device's (nodeMenu, #7567:
// the bench's Check and Try it its own row's)
const systemContextMenu = async (e, file, items = []) => (await import('./ui.js')).popupMenu([
  ...items, ...(items.length ? ['-'] : []),
  { label: 'Open', action: () => openBench(file) },
  { label: 'Check Bench', action: () => loadedFor('Check Bench', import('./bench-open.js'), m => m.checkBench(file)) },
  // (its Try it on its own drawing, #7785: web/js/circuit-try-bench.js)
  { label: 'Try it', action: async () => (await import('./try-it.js')).tryIt({ bench: true }) },
], e.clientX, e.clientY);
// (a bench's circuit, #6314: drawings.js's, loaded when first used)
const openCircuit = async f => (await import('./drawings.js')).openCircuit(f);
const circuitMenu = async (e, f) => (await import('./drawings.js')).circuitContextMenu(e, f);
// (a System's benches, #6314: core/project-assembly.js loaded with the first multi-device project, outside the page's start-up,
// #5093; the tree drawn again once it is)
let assembliesOf = null, assembliesLoading = null;
const loadAssemblies = () => (assembliesLoading ??= import('/core/project-assembly.js').then(m => { assembliesOf = m.projectAssemblies; import('./design.js').then(d => d.renderHierarchy()); import('./processes.js').then(p => p.renderProcesses()); }));   // (the task trees' benches too, #6537)
// (the Bench's row named again in the new language, #6314)
// (its rows named by the tree, the bench's and the Library's, #7429: drawn again in the new language)
onLanguageChange(() => { if (devicesInFolders() || document.querySelector('#hier .row[data-key="library"]')) import('./design.js').then(m => m.renderHierarchy()); });

/** Whether the open project's bench holds its devices each in its folder: by
 *  what its bench holds (#7925, core/bench-devices.js benchLoneOf: not one FPGA whose sources sit in its folder's src/); a
 *  project read without its bench, or whose bench holds no device yet, by the devices it was read with (#7956: a new multi-device project's empty bench its System's, its Cable tool and a board placed its node;
 *  its Design pane the bench's own modules all the same, renderSystem's). */
export const devicesInFolders = () => devicesInFoldersOf(S.project, viewed());   // (core/devices-in-folders.js's, the MCP's too, #8948)

/** The open project's nodes (core/project-device-info.js), its System document's text the view's. */
const shownNodes = () => projectDeviceInfo(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} });
/** The open project's devices, as its bench has them. */
export const projectNodes = () => shownNodes().nodes;
/** The open multi-device project's devices, their languages resolved (an FPGA of none of its own the project's, #7629):
 *  { nodes } for core/preferred-language.js pathDeviceLanguage (#7710, #7723), or null (a single device's language is the
 *  project's). */
export const shownDevices = () => (devicesInFolders() ? { nodes: shownNodes().nodes } : null);
// the open multi-device project's System, as its project reads it (a bench-only project's named after it, #6433), or null
const shownModel = () => projectBenchModel(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} }).model;

const NODE_ICON = { fpga: 'chip', mcu: 'board', circuit: 'circuit', terminal: 'system' };
// a node's board, as the user knows it (its name, else its id)
const boardName = n => (n.kind === 'mcu' ? mcuBoard(n.board)?.name : S.devices?.boards?.find(b => b.id === n.board)?.name) || n.board;

/** The kind of device of a project of one node (no multi-device System): 'design' when its bench holds no device (#7892:
 *  its System's node, read from its bench), else 'fpga'. */
export const singleKind = () => {
  // (by what its bench holds, #7925)
  const devs = benchDevicesOf(S.project, viewed());
  return devs ? (devs.length ? 'fpga' : 'design') : deviceKind(shownModel()?.nodes?.[0]) === 'design' ? 'design' : 'fpga';
};
// the open project's files and the texts its view read (its bench's, its circuits')
const viewed = () => ({ files: filesState.fileTree || [], texts: designState.viewTexts || {} });

/** The kind of device of the files of the open project (#6157, core/source-types.js deviceKind): a function of a path,
 *  its node's in a multi-device project (a file in no node's folder an FPGA's: the System's own modules), else the project's
 *  ('design' for a design and simulation project, else 'fpga'). Its nodes read once. */
export function fileDevices() {
  // (by what its bench holds, #7925: core/bench-devices.js benchKindOf)
  const at = viewed();
  if (benchCircuitsOf(S.project, at)) return path => benchKindOf(S.project, path, at);
  if (!devicesInFolders()) { const k = singleKind(); return () => k; }
  const { nodes } = shownNodes(), ids = nodes.map(n => n.id);
  // (a node's circuit, the bench's at the project's root among them: a drawing alone, no device's, #7426, #7427)
  // (a Library module's, lib/, the Library's own kind, #7428)
  return path => { if (path === BENCH_PATH || nodes.some(n => n.circuit === path)) return null; if (inLibrary(path)) return 'library'; const id = nodeOfPath(path, ids); return id == null ? 'fpga' : deviceKind(nodes.find(n => n.id === id)); };
}

/** Whether a path is a drawing of the open project's bench, which has no HDL file (#8219, core/bench-hdl.js): a
 *  function of a path, its texts read once (its module loaded when asked, not at start-up). */
export async function benchDrawingOf() {
  const { isBenchDrawing } = await import('/core/bench-hdl.js'), at = viewed(), pj = S.project;
  return (path) => !!pj && isBenchDrawing(pj, path, at);
}

// the bench's node alone, its place's (#7427: its own modules at the root)
const BENCH_NODE = { nodes: [{ id: 'bench', kind: 'circuit', circuit: BENCH_PATH, bench: true }] };

/** The devices of the open multi-device project (#7547: the console's line as it opens): their ids, its bench's and
 *  instruments' left out (a node on a board, or a device's own chip); [] for another project. */
// a device's own chip's meta (#7657): its part and package, XC3S250E CP132
const chipMeta = (chip) => String(chip).toUpperCase().replace(/-([A-Z]+\d+[A-Z]*)$/, ' $1');
// a row's meta from its words (its board's, its chip's) and its placement in a sub-circuit of the bench (in U1, #7716)
const metaOf = (base, n) => { const t = [base, n.within ? `in ${n.within}` : ''].filter(Boolean).join(', '); return t ? `(${t})` : ''; };
// a device's row's meta, in every tree (#11689): its chip's first (a microcontroller's bare chip is its board's node, #7662), else its board's
const nodeMeta = (n) => metaOf(n.chip ? chipMeta(n.chip) : n.board ? boardName(n) : '', n);
export const systemDevices = () => (devicesInFolders() ? shownNodes().nodes.filter(n => n.board || n.device || n.chip).map(n => n.id) : []);   // (a chip's too, #7657)

/** The folder of the open multi-device project's first microcontroller node (#5488: its id), or null. */
export const mcuFolder = () => (devicesInFolders() ? shownNodes().nodes.find(n => n.kind === 'mcu')?.id ?? null : null);

/** Where Add Source (its New Source and Import Files, #6417) puts a source of the folder kind `dir` in the open multi-device project (#5488, #5873:
 *  core/source-types.js devicePlace): the node `node`'s folder (an [Add Source] tag's), else the selected node's (a
 *  node's row, or a row of a file in its folder), else the first FPGA node's, else the first node with sources, with its
 *  base language and its kind of device: { node, location, lang, kind }, or null (not a multi-device project, no such node). */
export function newSourcePlace(dir, node = null) {
  // (the bench's own modules, its row's [Add Source], any project's: at the root, its src/ and sim/, #7427)
  if (node === 'bench') return devicePlace(BENCH_NODE, { id: 'bench', dir, preferred: S.project?.preferredLanguage });
  // (the Library's modules, any project's: lib/, a test bench lib/sim/, #7428)
  if (node === LIBRARY_NODE.id) return devicePlace({ nodes: [LIBRARY_NODE] }, { id: LIBRARY_NODE.id, dir, preferred: S.project?.preferredLanguage });
  // (by what its bench holds, #7925: a lone FPGA's sources in its folder's src/, else its devices', each in its folder)
  const lone = benchLoneOf(S.project, viewed());
  if (lone === undefined ? !devicesInFolders() : lone) return null;
  const sel = panes.sel;
  if (lone === null) {
    const nodes = benchNodesOf(S.project, viewed()), id = node ?? sel?.node ?? nodeOfPath(sel?.file, nodes.map(n => n.id));
    return devicePlace({ nodes }, { id, dir, preferred: S.project?.preferredLanguage });
  }
  const { system: f, nodes } = shownNodes();
  const sys = f ? shownModel() : null;
  const id = node ?? sel?.node ?? nodeOfPath(sel?.file, nodes.map(n => n.id));
  return devicePlace(sys, { id, dir, preferred: S.project?.preferredLanguage });
}

/** Why the open multi-device project's System cannot be read (`<file>: <why>`: one of version 1, #5488, or damaged), or null. */
export function systemProblem() {
  if (!devicesInFolders()) return null;
  const { system, error } = shownNodes();
  return error ? `${system}: ${error}` : null;
}

/** Whether the open project's top is its System (#5443): a multi-device project with no module as its top, its document read. */
export const systemTop = () => devicesInFolders() && !!shownNodes().system;
/** Whether the module `mod` (its file `file`) is an FPGA node's top module (#7533: its Unset as Top Module): the node
 *  `node`'s (its row's, #8228), else the node whose folder holds the file, else (no file, a Library module's) any. */
export function isDeviceTop(mod, file = null, node = null) {
  if (!mod || !devicesInFolders()) return false;
  // (`node` the row's device, a Library module's file being no device's folder, #8228)
  const { nodes } = shownNodes(), id = node ?? (file && !inLibrary(file) ? nodeOfPath(file, nodes.map(n => n.id)) : null);
  const any = node == null && (!file || inLibrary(file));
  return nodes.some(n => n.module && (any || n.id === id) && String(n.module || '').toLowerCase() === String(mod).toLowerCase());
}

/** The open multi-device project's System: { file, system } (system null when it is not read), or null (no System). */
export function shownSystem() {
  const f = devicesInFolders() ? shownNodes().system : null;
  return f ? { file: f, system: shownModel() } : null;
}

/** The open multi-device project's rows as every view draws them (#6537, core/project-device-info.js benchTree): { tree, assemblies }, its nodes
 *  `nodes` (core/project-device-info.js's, the shown ones by default). Its benches once their module is loaded (the tree drawn
 *  again then). */
function shownTree(nodes = shownNodes().nodes) {
  if (!assembliesOf) loadAssemblies();
  const board = processorBoardOf(S.project);
  const assemblies = assembliesOf ? assembliesOf(nodes, designState.viewTexts || {}, { board }) : [];
  return { tree: benchTree({ name: shownModel()?.name ?? '', nodes, assemblies, board }), assemblies };
}

// a device's language as its row's badge says it (#7192): an FPGA's VHDL-93, VHDL-2008, Verilog or SystemVerilog (`std`
// its VHDL standard; its Verilog's its node's, #8034), a microcontroller's C, C++, MicroPython or CircuitPython; changed in its part's Properties, on the bench, which
// the badge opens
const LANG_BADGE = {
  fpga: (n, std) => (n.lang === 'verilog' ? (n.verilogStandard === 'sv' ? 'SystemVerilog' : 'Verilog') : String(std ?? '') === '2008' ? 'VHDL-2008' : 'VHDL-93'),
  mcu: (n) => (n.runtime === 'circuitpython' ? 'CircuitPython' : LANG_NAMES[n.lang] ?? null),
};
function langBadge(n, std, menu) {
  const text = LANG_BADGE[n.kind]?.(n, std) ?? null;
  return text ? [{ text, title: 'Its language: change it in its Properties, on the bench', open: () => openCircuit(BENCH_PATH), context: menu }] : [];
}

/** The Design pane's top row of any project (#5443, #5416's phase 5: one path, from its nodes): a System's row with its
 *  nodes' branches (systemRow), or the one implicit node of a project with one: its bench (#6834), a Circuit project's
 *  modules under it, an FPGA project's device row under it; with no bench (a project not opened since), its device row as
 *  before: the device (an FPGA project's), Design (a design project's). Returns { item (the row its modules go under),
 *  outer (the row drawn under the project's, when not item), owned (the files its rows show), fill } (fill null:
 *  nothing more under it from the nodes). */
export function topRow(treeItem, select, { dev, menu, project = null }) {
  const sys = devicesInFolders() ? systemRow(treeItem, select, project) : null;
  if (sys) return sys;
  // (a bench holding no device, a design's, whatever the project's profile, #7925)
  const lone = benchLoneOf(S.project, viewed()), [n] = lone && deviceKind(lone) === 'design' ? [lone] : shownNodes().nodes;
  // (its bench, bench.circ.json, the top row, #6834: a Circuit project's in place of a Design device, its modules
  // under it, its menu and Add Source the device's were; an FPGA single device project's board's device row under it)
  const design = n?.kind === 'design', b = (filesState.fileTree || []).includes(BENCH_PATH) ? BENCH_PATH : null;
  // (the project is its bench, #6834: its row the project's, named after it, its menu the project's)
  // (its [Add Source]: a design project's, its device's; another's, the bench's own modules, #7427)
  const benchTags = design ? sourceTags(n) : sourceTags({ bench: true }, 'bench');
  const bench = b && (project ? projectRow(treeItem, project, b, { tags: benchTags, sel: design ? { type: 'device' } : { type: 'circ', file: b } })
    : treeItem({ label: treeName('Bench'), title: b, ico: 'circuit', open: true, key: `asm:${b}`, tags: benchTags,
      badges: [{ text: 'Circuit', base: true, title: 'Open', open: () => openCircuit(b), context: design ? menu : e => circuitMenu(e, b) }], source: { file: b, pair: true },
      onSelect: () => select(design ? { type: 'device' } : { type: 'circ', file: b }), onOpen: () => openCircuit(b), onContext: design ? menu : e => circuitMenu(e, b) }));
  if (bench && design) return { item: bench, outer: bench, project: !!project, owned: [b], fill: null };
  // (an FPGA project's device: its evaluation board when it has one, its device then its meta, #6895; else the device)
  // (its board's short name, its maker left out: Basys2, #6903)
  const board = !design && n?.board ? boardShortName(S.devices?.boards?.find(b => b.id === n.board) ?? { name: boardName(n) }) : null;
  const item = treeItem({ label: design ? 'Design' : board ?? dev, ...(board ? { meta: `(${dev})` } : {}), ico: 'chip', open: true, key: 'device', tags: sourceTags(n), badges: design || !n ? [] : langBadge({ ...n, verilogStandard: n.verilogStandard ?? S.project?.verilogStandard }, S.project?.vhdlStandard, menu), onSelect: () => select({ type: 'device' }), onContext: menu,
    ...(b && !design ? { onOpen: () => import('./device-menu.js').then(m => m.deviceProperties(null)) } : {}) });   // (its board on the bench shown, #7569, #7623)
  if (bench) bench.ul.append(item.li);
  return { item, outer: bench || null, project: !!(bench && project), owned: b ? [b] : [], fill: null };
}

/** The project's row when the project is its bench (#6834: Pedro, "a project is always a bench"): named after the
 *  project, its bench `file`'s [Circuit] badge opening it, selected as the bench was (`sel`: its processes, #6423), its
 *  menu the project's with the processes no task's tree shows and `extra` (the bench's own items) first. `project`: { name,
 *  mark, select, as(sel), menu(e, extra) } (web/js/design.js's). */
function projectRow(treeItem, project, file, { tags = [], extra = [], sel = null } = {}) {
  // (selected: the bench's processes, as its row's were, #6423; its menu: those no task's tree shows first)
  const menu = async e => {
    const own = sel ? (await import('./processes.js')).rowMenuProcesses(sel) : [];
    project.menu(e, [...own, ...(typeof extra === 'function' ? extra() : extra)]);
  };
  // (its file its tip, not on the row, as a module's, #7576, #7593)
  return treeItem({ label: project.name, title: file, ico: 'circuit', open: true, key: 'project', mark: project.mark, tags,
    // (no source of its own: as the project's row before, never one of several rows selected, #5720, #6877)
    badges: [{ text: 'Circuit', base: true, title: 'Open', open: () => openCircuit(file), context: menu }],
    onSelect: sel ? () => project.as(sel) : project.select, onOpen: () => openCircuit(file), onContext: menu });
}

/** A device's row's [Add Source] (#5873, #6417, core/source-types.js): Add Source for the node `n` (a System's: `node`
 *  its id, its folder), when its kind of device has new sources or imports (a PIC24's imports only, a terminal's none). */
function sourceTags(n, node = null) {
  const kind = deviceKind(n);
  const wizard = (f, o) => () => import('./wizards.js').then(w => w[f](o));
  return sourceTypesOf(kind).length || importsOf(kind).length ? [{ id: 'add', text: 'Add', title: 'Add Source…', run: wizard('newSourceWizard', { node }) }] : [];
}

/** A Zynq board's processing system's row (#4686): `PS (Cortex-A9)`, its program's files (ps/'s) under it, the files of
 *  `node`'s folder's ps/ (a System's FPGA node), else its device's folder's (a single device project on a Zynq board; one of
 *  before, its root's); null on a
 *  board with no PS, or a single device project with no PS program yet (New Source ▸ PS Program makes one). */
export function psBranch(treeItem, fileRow, node = null, select = null) {
  const board = node ? node.board : S.project?.board;
  if (!psOfBoard(board, node?.variant)) return null;
  const tree = filesState.fileTree || [];
  // (a single device project's: its device's folder's ps/, a project of before's at its root, #7200's step 3)
  const dev = node ? null : deviceDir(S.project), root = node ? node.id : dev ? psNodeRoot({ id: dev }, tree) : null;
  const files = tree.filter(p => isPsPath(root ? relInNode(p, root) : p)).sort();
  if (!node && !files.length && !S.project?.ps) return null;
  // (its row's process: Compile PS Program, #4687: web/js/zynq-ps-ui.js)
  // (its [Add Source], #6417: its Import Files into its ps/, #6100; a single device project's New Source too, its PS Program
  // chosen; a System's FPGA node's PS program its Properties', its imports only)
  const wizard = (f, o) => () => import('./wizards.js').then(w => w[f](o));
  const tags = [{ id: 'add', text: 'Add', title: 'Add Source…', run: wizard('newSourceWizard', node ? { node: node.id, ps: true } : { type: 'ps', ps: true }) }];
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
 *  { item, owned, fill(addModule, fileRow, moduleOf, roots), ulOf(path), langNameOf(id), finish() } (fill draws the branches once
 *  design.js's rows can be made: an FPGA node's module with addModule, then its folder's other root modules (`roots`, the
 *  view's), a node's files with fileRow, or its module's row if the file is a module's, moduleOf; ulOf the branch a row of
 *  the file `path` goes under, its node's, else null: the System's; finish marks the empty branches), or null (no
 *  System), tops the FPGA nodes' top modules (lower case), topOf(id) the node `id`'s (#8299), ids the nodes'. A node's sub-folders (a Zynq's PL and PS, later) are rows of its
 *  branch. */
function systemRow(treeItem, select, project = null) {
  const { system: f, nodes, owned } = shownNodes();
  if (!f) return null;
  const sys = shownModel();
  // (its processes no task's tree shows first, #6423: Implement Bench)
  const menu = e => import('./processes.js').then(p => systemContextMenu(e, f, p.rowMenuProcesses({ type: 'file', file: f, system: true })));
  // (a node's row: its device's items first, #5878: Add Source… (#6417); its I/O Pin Planning the Tasks' trees', #6808)
  // (a single device project's board: its device's items, its Open the menu's own, #11682; its processes no task's tree shows first:
  // the Processes pane is not shown in the Silinx interface, #6423)
  // (#7606: a multi-device project's node's Open (the bench) first, its processes last)
  const nodeMenu = (e, n) => Promise.all([import('./device-menu.js'), import('./processes.js'), import('./ui.js')]).then(async ([m, p, ui]) => {
    const open = single ? null : { label: 'Open', action: () => openBench(f) };
    ui.popupMenu(await m.deviceItems({ node: n, open, processes: p.rowMenuProcesses(nodeSel(f, n)), pins: false, remove: true }), e.clientX, e.clientY);
  });
  // (its rows as every view's, #6537: core/project-device-info.js benchTree; a processor board's single device project, #5756: its one node the top
  // row, its board's, no System row, its shield's Bench its top, #5898, #6314; a bench, a circuit node holding boards, its
  // devices' rows under its own, core/project-assembly.js)
  const { tree: rows, assemblies } = shownTree(nodes);
  // (a single device project's bench holding its board alone, no row of its own, #6477: its files and module not drawn elsewhere)
  const lone = rows.kind === 'node' ? nodes.filter(n => n.files?.includes(BENCH_PATH) && !assemblies.some(a => a.node === n.id)).flatMap(n => n.files) : [];
  const single = rows.board ? nodes.find(n => n.id === rows.board) : null;
  // (a single device project's board opens its program, not the System, #6314: its first row's, a source before its firmware)
  const nodeRow = (n, cls) => { const it = treeItem({ label: n.id, meta: nodeMeta(n), ico: NODE_ICON[n.kind] || 'system', open: true, key: `node:${f}:${n.id}`, cls, tags: sourceTags(n, n.id), badges: langBadge(n, n.vhdlStandard, (e) => nodeMenu(e, n)),
    onSelect: () => select(nodeSel(f, n)),
    // (its part on the bench, selected and shown, #7569)
    onOpen: () => import('./device-menu.js').then(m => m.deviceProperties(n)), onContext: e => nodeMenu(e, n) }); return it; };
  // (a bench's row, #6314: its circuit's, named Bench (#6466), its circuit's file beside it)
  // (a multi-device project's, its top, #6633: its menu the System's, its processes; selected, the System's processes)
  // (its file its tip, #7593; the project's bench's its [Add Source], the bench's own modules, #7427)
  const assemblyRow = (a, cls, top = false) => treeItem({ label: treeName('Bench'), title: a.circuit, ico: 'circuit', open: true, key: `asm:${a.circuit}`, cls, tags: a.circuit === BENCH_PATH ? sourceTags({ bench: true }, 'bench') : [],
    badges: [{ text: 'Circuit', base: true, title: 'Open', open: () => openCircuit(a.circuit), context: top ? menu : e => circuitMenu(e, a.circuit) }], source: { file: a.circuit, pair: true },
    onSelect: () => select(top ? { type: 'file', file: f, system: true } : { type: 'circ', file: a.circuit, node: a.node }), onOpen: () => openCircuit(a.circuit), onContext: top ? menu : e => circuitMenu(e, a.circuit) });
  const singleAssembly = rows.kind === 'bench' ? assemblies.find(a => a.node === rows.node) : null;
  // (the project its bench, #6834: its row the project's, the System's items in its menu)
  const systemItems = () => [{ label: 'Check Bench', action: () => loadedFor('Check Bench', import('./bench-open.js'), m => m.checkBench(f)) },
    { label: 'Try it', action: async () => (await import('./try-it.js')).tryIt({ bench: true }) }];   // (#7785; Emulate Bench gone, #8051)
  // (its [Add Source] the bench's own modules', as a single device project's, #7593)
  const item = singleAssembly && project ? projectRow(treeItem, project, singleAssembly.circuit, { tags: singleAssembly.circuit === BENCH_PATH ? sourceTags({ bench: true }, 'bench') : [], extra: !single && rows.system ? systemItems : [],
    sel: !single && rows.system ? { type: 'file', file: f, system: true } : { type: 'circ', file: singleAssembly.circuit, node: singleAssembly.node } })
    : singleAssembly ? assemblyRow(singleAssembly, 'top-mod', !single && !!rows.system) : single ? nodeRow(single, 'top-mod') : treeItem({ label: sys?.name || f.split('/').pop(), ico: 'system', open: true, key: `sys:${f}`, cls: 'top-mod',
    badges: [{ text: 'Bench', base: true, title: 'Open', open: () => openBench(f), context: menu }],
    onSelect: () => select({ type: 'file', file: f, system: true }), onOpen: () => openBench(f), onContext: menu });
  const ids = nodes.map(n => n.id), branches = new Map();   // node id -> its branch's item
  // (a microcontroller's folder's sources, its firmware's first: its .asm, .c, .py, #5488; an FPGA node's are modules)
  const tree = filesState.fileTree || [];
  // (a drawing's C, #5486: its drawing's row's, not one of its own)
  const sources = n => { if (n.kind !== 'mcu') return []; const ps = nodeFilesOf(tree, n.id), code = new Set(ps.map(cpuCode).filter(Boolean)); return ps.filter(p => !n.files.includes(p) && !designState.hdlToSch?.[p] && !code.has(p)); };
  // (rootsOf(id): a device's own root modules where another place has one of a name of them, #11301: its rows `<device>:<module>`,
  // each its own device's)
  const fill = (addModule, fileRow, moduleOf, roots = [], drawingRow = null, rootsOf = null) => {
    // (a bench's row where its circuit node's would be, its devices' rows under it, #6314; a single device project's its top)
    const asmRows = new Map(assemblies.map(a => [a.node, a === singleAssembly ? item : assemblyRow(a)]));
    // (each row under its parent in the tree: the top's, a bench's)
    const parentOf = new Map(), walk = r => r.children.forEach(c => { parentOf.set(`${c.kind}:${c.node}`, r); walk(c); });
    walk(rows);
    const under = (kind, id) => { const p = parentOf.get(`${kind}:${id}`); return !p || p === rows ? item : p.kind === 'bench' ? asmRows.get(p.node) : branches.get(p.node); };
    for (const n of nodes) {
      const asm = asmRows.get(n.id);
      if (asm) {
        if (asm !== item) under('bench', n.id).ul.append(asm.li);
        branches.set(n.id, asm);
        continue;
      }
      if (n.files?.some(f => lone.includes(f))) continue;   // (a single device project's lone bench: no row, #6477)
      const it = n === single && !singleAssembly ? item : nodeRow(n, n === single ? 'top-mod' : '');
      if (it !== item) under('node', n.id).ul.append(it.li);
      branches.set(n.id, it);
      // (a CPU node's drawings: rows as an FPGA node's, their last badge its base language's, #5488: [Py] MicroPython's,
      // #5487)
      const cpu = cpuName(n);
      // (a Library module its top, #8298: its row the device's own, `<device>:<module>` as its listings' (design.js
      // libraryUses), the same top under two devices two rows)
      const pathOf = m => (rootsOf ? `${n.id}:${m}` : m);
      // (another device's module of its top's name, its own gone, #11684: the device's too, its row a missing module's)
      const topFile = n.module ? moduleFile(n.module) : null;
      if (n.module) addModule(it.ul, n.module, null, 0, rootsOf || inLibrary(topFile) || ofAnother(topFile, n.id, ids) ? `${n.id}:${n.module}` : n.module);
      // (a Zynq board's processing system, its program's files, #4686)
      const ps = n.kind === 'fpga' ? psBranch(treeItem, fileRow, n, select) : null;
      if (ps) it.ul.append(ps.li);
      const isTop = r => (rootsOf ? String(r).toLowerCase() === String(n.module).toLowerCase() : r === n.module);
      const mine = rootsOf ? rootsOf(n.id).filter(r => !isTop(r)) : roots.filter(r => !isTop(r) && nodeOfPath(moduleFile(r), ids) === n.id);
      for (const m of mine) addModule(it.ul, m, null, 0, pathOf(m), cpu);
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
        else if (!mine.includes(m) && !isTop(m)) addModule(it.ul, m, null, 0, pathOf(m), cpu);
      }
    }
    // (the root modules in no node's folder, none a node's own (its module, its circuit's): under the System)
    const theirs = new Set([...nodes.map(n => n.module), ...[...owned, ...lone].map(moduleOf), ...[...owned, ...lone].map(p => designState.viewModule?.[p])].filter(Boolean));
    for (const m of roots.filter(r => !theirs.has(r) && nodeOfPath(moduleFile(r), ids) == null)) addModule(item.ul, m, null, 0, m);
  };
  // (a microcontroller's language's name, a Library drawing's it lists too, #11279)
  const langNameOf = id => cpuName(nodes.find(n => n.id === id));
  const ulOf = path => branches.get(nodeOfPath(path, ids))?.ul ?? null;
  const finish = () => { for (const it of branches.values()) if (!it.ul.children.length && it !== item) it.setLeaf(); };
  // (each FPGA node's top module, marked as an FPGA project's top, #5583)
  // (topOf(node): that node's alone, #8299: a Library top under a device whose top it is not is no top there)
  const topById = new Map(nodes.filter(n => n.kind === 'fpga' && n.module).map(n => [n.id, String(n.module).toLowerCase()]));
  const tops = new Set(topById.values()), topOf = id => topById.get(id) ?? null;
  // (a Zynq node's PS's files: its PS row's, #4686)
  const psFiles = nodes.filter(n => n.kind === 'fpga').flatMap(n => tree.filter(p => isPsPath(relInNode(p, n.id))));
  return { item, project: !!(singleAssembly && project), owned: [...owned, ...nodes.flatMap(sources), ...psFiles, ...lone], fill, ulOf, langNameOf, finish, tops, topOf, ids };
}

// a microcontroller node's language's name, its drawings' last badge (#5488, [Py] MicroPython's), or null
const cpuName = n => (n?.kind === 'mcu' ? (n.lang === 'micropython' ? 'Py' : LANG_NAMES[n.lang]) ?? null : null);

// a module's file (its drawing's, when it is drawn), or null
const moduleFile = name => designState.modules?.find(m => m.name === name)?.file ?? null;

// The tree of a multi-device project's Simulate and Implement panels, and a processor board's single device project's (#6537):
// the Design pane's rows (shownTree: the System, or a single device project's Bench or board; its benches; its nodes, in the same
// order and nesting) under the project's row, each with the task's own runs: the System's under its row (a Board
// project's, those that are not the whole System's, under its top: its board's own run it with its bench), a node's under
// its row, a bench's circuit's under its Bench in a multi-device project. A node with nothing to run in the task keeps its row,
// disabled, its tip why. web/js/processes.js draws it.
/** A node's row's name and meta in a task's tree, as the Design pane's row's (#7660): { label: uno, meta: (Arduino Uno),
 *  hier } (hier: a hierarchy's row, no status before its icon, web/js/processes.js). */
export const nodeNamed = n => { const meta = nodeMeta(n); return { label: n.id, ...(meta ? { meta } : {}), hier: true }; };

/**
 * The tree of the task `task` ('sim', 'impl') of the open project, or null (no System read): `runs` the System
 * row's own, `boardRuns` those a single device project keeps under its top, `menu` the System row's menu; `node(n)` a node's def
 * ({ children, menu, tags, status, title }: its runs) or a string, why it has nothing to run in this task.
 */
export function systemTaskTree(task, { runs = [], boardRuns = [], menu = null, node }) {
  const s = shownSystem();
  if (!s?.system) return null;
  const sys = s.system, { tree } = shownTree();
  const byId = new Map(sys.nodes.map(n => [n.id, n]));
  const nodeDef = n => (n ? node(n) : 'not on the bench');
  const def = r => {
    const own = r === tree && r.kind !== 'system' && !r.system ? boardRuns : [], kids = r.children.map(def);
    if (r.kind === 'system') return { id: `${task}-system`, label: `${sys.name} (bench)`, ico: 'system', ...(menu ? { menu } : {}), children: [...runs, ...kids] };
    // (a bench's circuit's own runs in a multi-device project; a single device project's bench runs with its board's)
    const d = nodeDef(byId.get(r.node)), mine = r.kind === 'bench' && !tree.board && typeof d === 'object' ? d.children || [] : [];
    // (a multi-device project's bench, its top, #6633: the System's runs and menu)
    // (its row the project's, as the Design pane's top row, #7593, #7660: the project's name, its [Circuit] badge)
    if (r.kind === 'bench' && r.system) return { id: `${task}-system`, label: S.project.name, raw: true, ico: 'circuit', badges: [benchBadge(r.circuit)], title: r.circuit, ...(menu ? { menu } : {}), children: [...runs, ...mine, ...kids] };
    if (r.kind === 'bench') return { id: `${task}-bench-${r.node}`, label: 'Bench', hier: true, ico: 'circuit', badges: [benchBadge(r.circuit)], title: r.circuit, children: [...own, ...mine, ...kids] };
    const n = byId.get(r.node), base = { id: `${task}-n-${r.node}`, ...(n ? nodeNamed(n) : { label: r.node, hier: true }), ico: NODE_ICON[n?.kind] || 'system' };
    if (typeof d === 'string') return { ...base, disabled: !own.length && !kids.length, title: `${r.node} ${d}`, children: [...own, ...kids] };
    return { ...base, ...d, children: [...own, ...(d.children || []), ...kids] };
  };
  // (a bench at the top, a multi-device project's or a processor board's single device project's: the tree's top row
  // itself, the project's name and its [Circuit] badge, as the Design pane's, #7660; a board's, the project's menu)
  if (tree.kind === 'bench' && tree.system) return withMenus([def(tree)], task);
  if (tree.kind === 'bench') return withMenus([{ ...def(tree), id: `${task}-project`, label: S.project.name, raw: true }], task);
  return withMenus([{ id: `${task}-project`, label: S.project.name, ico: 'project', raw: true, children: [def(tree)] }], task);
}

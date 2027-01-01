// The MCP server's tools of the projects and their files (server/mcp.js, #134): the examples, the projects,
// a new project, its top module and test bench, its settings and files, reading and writing a file.
import { convertedLine, textOfBytes } from '../core/file-bytes.js';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { readWithin } from './paths.js';
import { readBy } from './mcp-known.js';
import { orderExamples, exampleStarts, exampleName, exampleBoardType, exampleCircuitType, simulationExample } from '../core/examples.js';
import { nameUnnamed } from '../core/schname.js';
import { systemOnBench, noDevice, devicesOnBench, devicesApart } from '../core/project-devices.js';
import { STARTS, START_IDS, CIRCUIT_TYPE_IDS, startRefusal, circuitTypeRefusal } from '../core/project-start.js';
import { withBenchDevices, benchDevices } from '../core/bench-shape.js';
import { devicesOf, benchNames } from './mcp-devices.js';
import { LANGUAGE_IDS, languageOf, parseLanguage, withLanguage } from '../core/preferred-language.js';
import { deviceLanguagesOf } from '../core/device-languages.js';
import { placeText } from '../core/project-place.js';
import { withPlaces } from './project-places.js';
import { designProjectInfo } from './mcp-design-only.js';
import { newProcessorProject, newProcessorExampleProject } from './mcp-processor.js';
import { isProcessorBoard, processorBoardOf, BOARD_TYPES } from '../core/processor-board.js';
import { mcuBoard, nodeMcuBoard } from '../core/bench-doc.js';
import { boardWithChip } from '../core/boards-mcu.js';
import { loadConfig } from './toolchain.js';
import { flowFiles } from '../core/flow-files.js';
import { topRefusal } from '../core/project-entries.js';
import { benchTopWarnings, loneTopRefusal, topFiles } from '../core/bench-top.js';
import { makeSystemTop, makeNodeTop, nodeTopFile } from './mcp-bench-top.js';
import { firstDocument, opensText } from '../core/first-document.js';
import { isSystemFile, isSystemSource, benchFileOf, readBenchModel, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { findBoard } from '../core/devices.js';
import { projectDeviceInfo, benchTree, treeRows, treeText } from '../core/project-device-info.js';
import { projectAssemblies } from '../core/project-assembly.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { toolError, MAX_TEXT, projectPath, writeWhole, readProject, cpuRefusal, viewSourcesOf, STR, PROJECT, deviceName, boardDevice, redactor } from './mcp-util.js';
import { askedNode } from './mcp-node.js';
import { backupOfDir } from './backup-store.js';
import { lastBackup, BACKUP_HOW } from '../core/backup.js';
import { documentNotices, formatVersion, newerProject } from '../core/doc-format.js';
import { benchTexts } from './bench-texts.js';
import { projectTopConstraints, renamedLine } from '../core/top-constraints.js';
import { deviceDir, loneDevice } from '../core/import-source.js';
import { ownedSimBenches, simBenchLines, simChoices, simChoiceLabel } from '../core/sim-hierarchy.js';
import { BENCH } from '../core/module-places.js';
import { deviceRunLines, simStates, withStates } from './mcp-sim-status.js';
import { takenBack } from '../core/take-back.js';

// what list_projects holds from the projects themselves (#6929)
const LISTED_UNTRUSTED = 'the projects\' tops, boards and devices as their silinx.json say them, and why a damaged one cannot be read';

// a project the MCP server makes is untrusted (#2981): its tools' results say so
/** project_info's result with where the project is stored and its last back-up (#4971). */
function withBackup(name, r) {
  const folder = P.projectDir(name), last = lastBackup(backupOfDir(folder));
  return { ...r, text: `${r.text}\n  stored in the folder ${folder} on the disk; last back-up: ${last ? `${last.at}, ${BACKUP_HOW[last.how]}` : 'none recorded'}`,
    data: { ...r.data, stored: { kind: 'folder', folder }, lastBackup: last } };
}
// project_info's result with what its documents' formats say (#5906, core/doc-format.js; the interface's as each opens): a
// description or a document a newer Silinx saved (read only), one in an older format (written in the new one on its next
// save, a version kept first), one this Silinx does not read; data.documents, a line of the text each
async function withFormats(name, pj, r) {
  const texts = {};
  for (const f of await P.fileTree(name)) if (!/^build\//.test(f) && formatVersion(f) !== null) { const t = await P.readFile(name, f).catch(() => null); if (t !== null) texts[f] = t; }
  const notes = [...(newerProject(pj) ? [{ path: 'silinx.json', state: 'newer', message: newerProject(pj) }] : []), ...documentNotices(texts)];
  return notes.length ? { ...r, text: `${r.text}\n${notes.map(n => `  ${n.message}`).join('\n')}`, data: { ...r.data, documents: notes } } : r;
}
const UNTRUSTED = ' It is untrusted, as every project an assistant makes: AMD Vivado, Intel Quartus Prime and programming a board or a PROM wait until the user trusts it in the interface (Trust Project); the Silinx toolchain runs.';

// a schematic's text with its unnamed instances named (#3300): { text, names }, or null when none is (or not JSON)
function nameInstances(text) {
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (!m || !Array.isArray(m.symbols)) return null;
  const names = nameUnnamed(m);
  return names.length ? { text: JSON.stringify(m, null, 1), names } : null;
}


// the roots of a view's hierarchy as the Design pane lists them (#3819): the Implementation view's top first, then in
// natural order (x_2 before x_10); none when the sources do not compile. sources: the project's, read once for all of
// project_info's views (P.readSources, #9842), here and below; null: read here
async function hierarchyOf(name, pj, sim, sources = null) {
  const { compileForList } = await import('../core/uvm-outline.js');
  const { hierarchyRoots } = await import('../core/hier-order.js');
  try { return hierarchyRoots(compileForList(await viewSourcesOf(name, pj, sim, null, { list: true, sources })), { sim, top: pj.top || '' }); } catch { return []; }
}

// the Simulation tab's list (#8840, #8875, core/sim-hierarchy.js; the design's hierarchy with each test bench under the module
// it tests before, #8650): its top row's name, the project's (#9129), the test benches, each with the module it tests and
// its instances, its unit under test's among them, by whose they are: each device's (`nodes`, their order), the bench's own, the
// Library's (#11282); null with no test bench or when the sources do not compile
async function simTreeOf(name, pj, nodes = [], sources = null, states = {}) {
  const files = new Set((pj.files || []).filter(f => f.role === 'sim').map(f => f.path));
  if (!files.size) return null;
  const { compileForList } = await import('../core/uvm-outline.js');
  const lone = noDevice(pj) || devicesApart(pj) ? null : loneDevice(pj) ?? deviceDir(pj);
  const ids = devicesApart(pj) ? nodes.map(n => n.id) : lone ? [lone] : [];
  try {
    const srcs = await viewSourcesOf(name, pj, true, null, { list: true, sources });
    const benches = ownedSimBenches({ sources: srcs, files, ids, alone: noDevice(pj) ? null : nodes[0]?.id ?? null, compiled: compileForList });
    // (each one's last run's state, as the tab marks it, #11307)
    return { top: name, benches: withStates(benches, states, b => (b.device == null ? b.place ?? BENCH : ids.length ? b.device : '')) };
  } catch { return null; }
}

// the modules Simulate can run, as the Simulation tab's list (#1378; core/sim-hierarchy.js simChoices): the test benches,
// then the design's modules, the bench that holds a circuit among them by the Design pane's name, the project's (#9135):
// [{ module, name, testBench? }] (none: left out of project_info); null when the sources do not compile
async function simModulesOf(name, pj, sources = null) {
  const { compileForList } = await import('../core/uvm-outline.js');
  const { projectModulesOf } = await import('../core/circuit-modules.js');
  let mods;
  try {
    const srcs = await viewSourcesOf(name, pj, true, null, { list: true, sources }), role = f => (pj.files || []).find(x => x.path === f)?.role || 'design';
    mods = projectModulesOf(compileForList(srcs), srcs).filter(m => m.kind !== 'package').map(m => ({ name: m.name, file: m.file, role: role(m.file) }));
  } catch { return null; }
  // (a bench with no circuit, a bench of several devices' boards and cables alone, not listed)
  const { holdsCircuit } = await import('../core/circuit.js');
  const benchCircuit = holdsCircuit(await P.readFile(name, 'bench.circ.json').catch(() => ''));
  const p = { ...pj, name }, { benches, design } = simChoices(p, mods, { benchCircuit });
  return [...benches.map(n => ({ module: n, name: n, testBench: true })), ...design.map(n => ({ module: n, name: simChoiceLabel(p, mods, n) }))];
}
const simModulesLine = list => `  modules to simulate (the Simulation tab's list): ${list.map(m => (m.testBench ? `${m.name} (test bench)` : m.name !== m.module ? `${m.name} (${m.module})` : m.name)).join(', ')}`;

const SIM_TREE_LINE = '  simulation tree (the Simulation tab\'s: the project, its test benches under it, each with the module it tests):';

// a project's System (core/project-bench-model.js, #5416's phase 3: implicit for an FPGA or a design project) and its nodes
// (core/project-device-info.js, #5414): its System document's text read; each node as project_info says it
async function systemOf(name, pj) {
  const files = (await P.fileTree(name)).filter(f => !/^build\//.test(f));
  // (its devices each in its folder or not, by what its bench holds, #7925: core/project-devices.js devicesApart)
  // (its bench read whatever it holds: what its nodes are read from)
  const apart = devicesApart(pj), texts = await benchTexts(name, files, benchFileOf(files));
  const nodes = projectDeviceInfo(pj, { files, texts }).nodes;
  // (its benches, #6314, #6466: its circuit nodes' circuits read, those holding boards)
  for (const f of nodes.flatMap(n => n.files).filter(f => /\.circ\.json$/i.test(f))) texts[f] = await P.readFile(name, f).catch(() => '');
  const model = projectBenchModel(pj, { files, texts }).model, benches = projectAssemblies(nodes, texts, { board: processorBoardOf(pj) });
  // (its rows as every view of the interface draws them, #6537: a multi-device project's, a single device project's)
  // (a Circuit project's or an FPGA single device project's bench its top row, #6834: a Circuit project's modules under it, an
  // FPGA single device project's board's node)
  // (its device's row named as the Design pane names it, #6895: its evaluation board, its device after it; else its device)
  const dev = pj.device ? `${pj.device.part}${pj.device.speed}-${pj.device.package}` : null;
  let boardTitle = null;
  // (its board's short name, as the Design pane's: Basys2, #6903)
  try { const b = pj.board ? (await import('./devices.js')).resolveBoard(pj.board)?.board : null; boardTitle = pj.board ? (b ? (await import('../core/devices.js')).boardShortName(b) : pj.board) : null; } catch { boardTitle = pj.board; }
  const label = boardTitle ? `${boardTitle}${dev ? ` (${dev})` : ''}` : dev;
  const bench = !apart && files.includes(BENCH_PATH) ? { kind: 'bench', node: 'bench', circuit: BENCH_PATH,
    children: noDevice(pj) ? [] : nodes.map(n => ({ kind: 'node', node: n.id, ...(label ? { label } : {}), children: [] })) } : null;
  const tree = apart && model ? benchTree({ name: model.name, nodes, assemblies: benches, board: processorBoardOf(pj) }) : bench;
  return { system: model, nodes, benches, tree };
}
// project_info's devices in detail and the bench's model (#7926, decided at night 2026-12-13): deviceDetails and benchModel
const benchKeys = (nodes, system) => ({ deviceDetails: nodes, benchModel: system });
// the project's modules with their uses and its instances under its bench (#7198, core/module-uses.js): { modules: [{ name,
// file, uses }], instances (the tree with them, or null) }; none when its sources do not compile
// (`roots`: a Circuit project's modules, its Design pane's roots: on its bench's row after its chips, those no chip uses, #8223)
async function moduleViews(name, pj, nodes, tree, roots = null, sources = null) {
  const { compileForList } = await import('../core/uvm-outline.js');
  const U = await import('../core/module-uses.js');
  let lib;
  try { lib = compileForList(await viewSourcesOf(name, pj, false, null, { list: true, sources })); } catch { return { modules: [], instances: null }; }
  const circuits = {};
  for (const f of (await P.fileTree(name)).filter((x) => /\.circ\.json$/i.test(x) && !/^build\//.test(x))) { try { circuits[f] = JSON.parse(await P.readFile(name, f)); } catch { /* not read */ } }
  const own = devicesApart(pj) ? null : pj.top || null;
  const topOf = (id) => nodes.find((n) => n.id === id)?.module || (nodes.length === 1 ? own : null);
  // (the project's own modules, none of Silinx's (#7397), and the instances a device's top uses (#7396), as the Design
  // pane's Modules)
  const files = new Set([...(await P.fileTree(name)), ...(pj.files || []).map((f) => f.path)]);
  const { VIEW_RE } = await import('../core/view-hdl.js');
  const mods = [...lib.modules.values()].filter((m) => m.kind !== 'package' && U.ownModule(m, { files, drawingOf: (f) => (VIEW_RE.test(f) ? f : null) })).map((m) => m.name);
  const used = U.usedModules(lib, [pj.top, ...nodes.map((n) => n.module)]);
  // (each one's source, as its Modules row names it, #7415: its drawing, the one whose HDL file it is, else its file)
  const drawnOf = {};
  for (const f of [...files].filter((x) => VIEW_RE.test(x) && !/^build\//.test(x))) {
    try { const g = JSON.parse(await P.readFile(name, f))?.generatedFile; if (g) drawnOf[g] = f; } catch { /* not read */ }
  }
  // (a Library module's said so, #7429: the Design pane's Library row's; the bench's own (src/), its bench row's)
  const { inBench, inLibrary } = await import('../core/bench-layout.js');
  const benchOwn = (f) => !noDevice(pj) && inBench(f);
  const withSource = (u) => ({ ...u, source: VIEW_RE.test(u.file ?? '') ? u.file : drawnOf[u.file] ?? u.file ?? null, ...(inLibrary(u.file) ? { library: true } : benchOwn(u.file) ? { bench: true } : {}) });
  // (the Library modules a device lists, its row's where it uses them, #7492: the bench's parts' Modules)
  const { BENCH_PATH } = await import('../core/bench-doc.js');
  const libNames = new Set([...lib.modules.values()].filter((m) => inLibrary(m.file)).map((m) => m.name.toLowerCase()));
  for (const f of files) if (inLibrary(f) && VIEW_RE.test(f)) libNames.add(f.split('/').pop().replace(VIEW_RE, '').toLowerCase());
  const listedOf = (id) => (circuits[BENCH_PATH]?.parts ?? []).filter((p) => String(p.label || p.id) === id).flatMap((p) => p.modules ?? []).filter((m) => libNames.has(String(m).toLowerCase()));
  // (a circuit's chips, its ICs and its virtual chips, #8223: the bench's on its row, a circuit module's under its row)
  const { benchChipRows, circuitChips, circuitModuleName } = await import('../core/circuit-rows.js');
  const circuitOf = (m) => { const f = Object.keys(circuits).find((x) => x !== BENCH_PATH && lib.modules.has(String(m).toLowerCase()) && circuitModuleName(x).toLowerCase() === String(m).toLowerCase()); return f ? circuitChips(circuits[f]) : null; };
  const chipsOf = (c) => (c === BENCH_PATH && roots ? benchChipRows(circuits[c], roots) : circuitChips(circuits[c]));
  const instances = tree ? U.withInstances(tree, lib, { topOf, chipsOf, listedOf, circuitOf }) : null;
  if (instances) withConstraints(instances, flowFiles(pj, (await P.fileTree(name)).filter((f) => !/^build\//.test(f))));
  // (a device's top used there, #7531: one use per device)
  return { modules: U.moduleUses(lib, { modules: mods, circuits, used, tops: U.deviceTops(nodes, own) }).map(withSource), instances, libNames };
}
/** The uses of the module `module` of the project `name` (moduleUses's, #7625: remove_from_project's warning): [{ in,
 *  instance, top }], none when its sources do not compile. */

// (a bench of several devices, or one with an instrument, #8607: its bench its top, what it holds, no top nor part of its
// own: "its bench its top (2 devices: pico, basys2)"), else null
function heldText(pj) {
  const d = devicesOnBench(pj);
  if (!d || (d.length < 2 && !d.some((x) => x.kind === 'instrument'))) return null;
  const of = (xs, one, many) => (xs.length ? `${xs.length} ${xs.length === 1 ? one : many}: ${xs.map((x) => x.board || x.type).join(', ')}` : null);
  return `its bench its top (${[of(d.filter((x) => x.kind !== 'instrument'), 'device', 'devices'), of(d.filter((x) => x.kind === 'instrument'), 'instrument', 'instruments')].filter(Boolean).join('; ')})`;
}


// a multi-device example's devices (#9169): its bench's, each { label, board, name } (its board's name, an FPGA's or a
// microcontroller's), in the bench's order; none when its bench is not read
function exampleDevices(dir) {
  for (const f of [FOLDER_BENCH_PATH, BENCH_PATH]) {
    let doc;
    try { doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    return benchDevices(doc).map(d => ({ label: d.label ?? d.id, board: d.board, name: findBoard(d.board)?.name ?? mcuBoard(d.board)?.name ?? d.board ?? d.type }));
  }
  return [];
}
// a list in words: "a", "a and b", "a, b and c"
const listed = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
export async function moduleUsesOf(name, module) {
  const pj = await P.readProject(name);
  const { nodes, tree } = await systemOf(name, pj);
  const { modules } = await moduleViews(name, pj, nodes, tree);
  return modules.find((m) => String(m.name).toLowerCase() === String(module).toLowerCase())?.uses ?? [];
}
// each device's top its pins, its row's `pins` the device's constraints file (#8302: the Design pane's [I/O Pins], opened in
// I/O Pin Planning; its constraints files no rows, #8069's): a multi-device project's FPGA node's, a single device's
function withConstraints(top, flow) {
  const rows = treeRows(top).map((r) => r.row).filter((r) => r.kind === 'node');
  for (const f of flow.filter((x) => x.kind === 'constraints')) {
    const row = f.node ? rows.find((r) => r.node === f.node) : rows.length === 1 ? rows[0] : null;
    const at = row?.children.find((c) => c.kind === 'instance' && c.top);
    if (at) at.pins = f.path;
  }
}
// its instances' tree said: a device's row as the tree's, an instance `name : module`, a virtual chip's `[virtual]` (#7198,
// #7418)
// (a Library module's rows said so, where it is used, #7492; one a device lists, not instantiated, its name alone)
const instanceLines = (top, name, lib = new Set()) => treeText(top, (r) => {
  const tag = ['instance', 'chip', 'listed'].includes(r.kind) && lib.has(String(r.module).toLowerCase()) ? ' [Library]' : '';
  if (r.kind === 'chip') return `${r.instance} : ${r.module} [virtual]${tag}`;
  if (r.kind === 'ic') return `${r.instance} : ${r.chip}`;   // (a circuit's IC, #8223: U1 : SN74LS04)
  if (r.kind === 'module') return r.module;   // (a Circuit project's module no chip uses, #8223: its name alone)
  if (r.kind === 'listed') return `${r.module}${tag}`;
  if (r.kind === 'instance') return `${r.top ? `${r.module} (top)` : `${r.instance} : ${r.module}`}${tag}${r.pins ? ` [I/O Pins: ${r.pins}]` : ''}`;
  return r === top && r.kind === 'bench' ? `${name} (${r.circuit.split('/').pop()})` : treeLabel(r);
}).map((l) => `    ${l}`);
// (its source's file after its name, as its Modules row's, #7415)
const usesLine = (u) => `${u.name}${u.source ? ` (${u.source.split('/').pop()})` : ''} ×${u.uses.length}`;
// a row of a System's tree, as its views name it (core/project-device-info.js benchTree)
const treeLabel = r => (r.kind === 'system' ? `${r.name} (bench)` : r.kind === 'bench' ? `Bench (${r.circuit.split('/').pop()})` : r.label ?? r.node);
// the tree `top` said, its top row the project's when it is a bench (#6834: a project is its bench, named after it)
const treeLines = (top, name) => treeText(top, r => (r === top && r.kind === 'bench' ? `${name} (${r.circuit.split('/').pop()})` : treeLabel(r))).map(l => `    ${l}`);
const benchText = a => `${a.circuit} (${a.node}): ${a.devices.join(', ')}`;
// (a sub-circuit's device: where it is, #7716, as its row's meta)
const nodeText = n => `${n.id} (${[n.kind, n.board, n.within && `in ${n.within}`].filter(Boolean).join(', ')}${n.module ? `: module ${n.module}` : ''}${n.files.length ? `: ${n.files.join(', ')}` : ''}${n.folder ? `; ${n.folder}/: ${n.inFolder.length} file(s)` : ''})`;


// a chip's device for new_project_from_example's board none (#8049): its part (list_devices), package and speed, each one
// it has (by default its first plain speed grade, -1 or -4, not a low-power -1L)
async function chipDevice(part, pkg, speed) {
  const { findPart } = await import('../core/devices.js');
  const p = part ? findPart(String(part).toLowerCase()) : null;
  if (!p) throw toolError(`part: ${part ? `unknown device '${part}'` : 'give the device'} (list_devices)`);
  const k = String(pkg ?? '').toLowerCase();
  if (!p.packages?.[k]) throw toolError(`package: ${pkg ? `the ${p.part} has no package '${pkg}'` : 'give its package'}: ${Object.keys(p.packages ?? {}).join(', ')}`);
  const speeds = p.speeds ?? [], plain = speeds.find((x) => /^-\d$/.test(x)) ?? speeds[0];
  if (speed && speeds.length && !speeds.includes(String(speed))) throw toolError(`speed: the ${p.part} has no speed grade '${speed}': ${speeds.join(', ')}`);
  return { family: p.family, part: p.part, package: k, ...(speed ?? plain ? { speed: String(speed ?? plain) } : {}) };
}

// what New Project says of the constraints it wrote for an example on a board (#8356, core/board-port-lines.js
// newProjectPinLines): the top's ports the board has no part for, left unconnected; none when its top does not elaborate
async function newProjectPins(name, pj) {
  if (!pj.top || !pj.constraints) return [];
  try {
    const { elaborateView } = await import('./mcp-util.js');
    const { boardOfProject, ucfPort } = await import('../core/board-constraints.js');
    const { newProjectPinLines } = await import('../core/board-port-lines.js');
    const ports = ((await elaborateView(name, { top: pj.top, lint: false })).design?.top?.ports || []).map(ucfPort);
    return newProjectPinLines(pj.constraints, await P.readFile(name, pj.constraints), { ports, device: pj.device, board: boardOfProject(pj) });
  } catch { return []; }
}

export const PROJECT_TOOLS = [
  {
    name: 'list_examples', title: 'List the example projects',
    description: 'The examples New Project starts from (new_project_from_example), in its order: starts (circuit, single, multi: what a new project begins with), Board Type (fpga or a processor\'s), top, device, board.',
    inputSchema: { type: 'object', properties: { start: { type: 'string', enum: START_IDS }, circuit_type: { type: 'string', enum: CIRCUIT_TYPE_IDS, description: 'With start circuit.' }, board_type: { type: 'string', enum: BOARD_TYPES.map(t => t.id) }, board: STR('An FPGA board (list_devices): the FPGA examples that show nothing on it alone, with no parts wired to it, are marked (showsNothing).') }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ start, circuit_type: circuitType, board_type: type, board = null } = {}) {
      // (New Project's Circuit Type, by the same rule, #12125)
      if (circuitTypeRefusal(start, circuitType)) throw toolError(circuitTypeRefusal(start, circuitType));
      // (New Project's mark, by the same rule, #9792)
      const { aloneMark } = await import('../core/bare-board.js'), marked = n => { const mark = aloneMark(n, board); return { showsNothing: !!mark, ...(mark ? { mark } : {}) }; };
      if (board !== null) { if (isProcessorBoard(board)) throw toolError(`board: an FPGA board, not ${board} (board_type lists a processor board's examples)`); await boardDevice(board); }
      // (what each starts, #7734: start's words; no mode nor kind, no type of project, #7925)
      const starts = n => ({ starts: exampleStarts(n), ...(exampleCircuitType(n) ? { circuitType: exampleCircuitType(n) } : {}) });
      const about = (dir, n) => {
        // (read with its bench's devices, #7925: what it is, its bench's; an example's in bench/, format 3)
        const bench = ['bench/bench.circ.json', 'bench.circ.json'].map(f => path.join(dir, n, f)).find(f => fs.existsSync(f));
        const pj = withBenchDevices(JSON.parse(fs.readFileSync(path.join(dir, n, 'silinx.json'), 'utf8')), bench ? fs.readFileSync(bench, 'utf8') : null);
        // (a processor board's, #5874: a single device project of that board alone, its firmware its program)
        if (processorBoardOf(pj)) return { name: n, ...starts(n), boardType: exampleBoardType(n), top: null, simTop: null, board: pj.board, device: null, files: fs.readdirSync(path.join(dir, n), { recursive: true }).filter(f => !fs.statSync(path.join(dir, n, f)).isDirectory() && f !== 'silinx.json').length };
        // (a System example: its System its top, no board nor device, #4702; by its start, its description's kind not read, #7925)
        // (its devices its bench's, named, #9169: not every one "FPGA and microcontroller boards")
        if (exampleStarts(n).includes('multi')) return { name: n, ...starts(n), boardType: null, top: null, simTop: null, board: null, device: null, devices: exampleDevices(path.join(dir, n)), files: (pj.files || []).length };
        // (a simulation-only example, #9116: no device on its bench, its modules and test benches simulated; its files on disk,
        // its C function none of its description's)
        if (simulationExample(n)) return { name: n, ...starts(n), simulation: true, boardType: null, top: null, simTop: pj.simTop || null, board: null, device: null, files: fs.readdirSync(path.join(dir, n), { recursive: true }).filter(f => !fs.statSync(path.join(dir, n, f)).isDirectory() && f !== 'silinx.json').length };
        return { name: n, ...starts(n), boardType: exampleBoardType(n), top: pj.top, simTop: pj.simTop || null, board: pj.board || null, device: pj.device && !exampleStarts(n).includes('circuit') ? `${pj.device.part}${pj.device.package}${pj.device.speed}` : null, files: (pj.files || []).length };
      };
      // (the examples only, as New Project's Start from: not the test designs, #5108; New Project's by its start and Board
      // Type, #5874)
      const examples = orderExamples(P.templateNames(P.EXAMPLES_DIR)).filter(n => (!start || exampleStarts(n).includes(start)) && (!circuitType || exampleCircuitType(n) === circuitType) && (!type || exampleBoardType(n) === type)).map(n => about(P.EXAMPLES_DIR, n)).map(e => (board !== null && e.boardType === 'fpga' ? { ...e, ...marked(e.name) } : e));   // (#5202)
      const typeLabel = t => BOARD_TYPES.find(x => x.id === t).label;
      // (its modes, #5757: a Circuit example's circuit too)
      const text = examples.map(e => e.starts.join() === 'multi' && !e.boardType ? `${e.name}: a multi-device example (${e.devices.length ? `${listed(e.devices.map(d => `the ${d.name} ${d.label}`))} on its bench` : 'its devices on its bench'}), ${e.files} file(s)` : e.boardType && e.boardType !== 'fpga' ? `${e.name}: ${/^([AEIOU]|[FHLMNRSX][A-Z0-9])/.test(typeLabel(e.boardType)) ? 'an' : 'a'} ${typeLabel(e.boardType)} example (Board Type ${e.boardType}) for the ${mcuBoard(e.board).name}, ${e.files} file(s)` : e.simulation ? `${e.name}: a simulation-only example (modules and their test benches, no device), test bench ${e.simTop}, ${e.files} file(s)` : e.starts.join() === 'circuit' ? `${e.name}: ${e.circuitType === 'analog' ? 'an analog' : 'a'} Circuit example (drawings, no board), top ${e.top}${e.simTop ? `, test bench ${e.simTop}` : ''}, ${e.files} file(s)` : `${e.name}: top ${e.top}${e.simTop ? `, test bench ${e.simTop}` : ''}, ${e.board || 'no board'} (${e.device}), ${e.files} file(s)${e.starts.includes('circuit') ? '; a Circuit example too' : ''}${e.mark ? `; ${e.mark}` : ''}`);
      return { text: text.join('\n') || 'No example of that start and Board Type.', data: { examples } };
    },
  },
  {
    name: 'list_projects', title: 'List the projects',
    description: 'The projects of the Silinx workspace folder (the place the Start page\'s Where Projects Are Kept shows), with their top module, device and board, the devices on their benches, and where each is kept (the workspace folder, its GitHub repository).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run() {
      // (a project with no device: no board, no device, #3891; its devices on its bench, never a type of project, #7925)
      // (where each is kept, as Open Project's Stored In: the workspace folder, its GitHub repository, #4314)
      // (a damaged one, its silinx.json unreadable: listed with why, #4755)
      const listed = await withPlaces(await P.listProjects());
      const names = Object.fromEntries(await Promise.all(listed.filter(p => !p.damaged && devicesOnBench(p)?.length).map(async p => [p.name, await benchNames(p.name)])));
      const projects = listed.map(p => ({ ...(p.damaged ? { name: p.name, damaged: p.damaged } : noDevice(p) ? { name: p.name, top: p.top || null, board: null, device: null }
        // (a multi-device one's: its devices on its bench, no board nor device of its own; a processor board's: its board, no
        // FPGA device, #7631)
        : devicesApart(p) && !processorBoardOf(p) ? { name: p.name, top: null, board: null, device: null }
        : { name: p.name, top: p.top || null, board: p.board || null, device: p.device && !processorBoardOf(p) ? `${p.device.part}${p.device.package}${p.device.speed}` : null }), ...(p.damaged ? {} : { devices: devicesOf(p, names[p.name]) }), stored: p.stored, github: p.github }));
      // (#6929: each project's silinx.json, a zip's, a clone's or a follower's own text: labelled whenever one is listed)
      return { text: projects.length ? projects.map(p => p.damaged ? `${p.name}: damaged, ${p.damaged}; ${placeText(p)}` : p.devices?.length && !p.board && !p.device ? `${p.name}: on its bench ${p.devices.map(d => d.name).join(', ')}; ${placeText(p)}` : `${p.name}: top ${p.top || '(none)'}, ${!p.devices?.length && !p.board ? 'no device on its bench' : p.device ? `${p.board || 'no board'} (${p.device})` : p.board || 'no board'}; ${placeText(p)}`).join('\n') : 'No project in the workspace (new_project_from_example makes one).', data: { workspace: P.workspaceDir(), projects },
        untrusted: projects.length ? LISTED_UNTRUSTED : false };
    },
  },
  {
    name: 'new_project_from_example', title: 'New project from an example',
    description: 'Make a new project in the workspace from an example (list_examples), optionally for another board (list_devices: basys2, nexys2, basys3…): its pins are then the board\'s. A processor board\'s: on a board of its type.',
    inputSchema: { type: 'object', properties: { name: STR('The new project\'s name: a letter, then up to 63 letters, digits, - and _.'), example: STR('The example (list_examples).'), start: { type: 'string', enum: START_IDS, description: 'Its start (list_examples).' }, board: STR('The board (list_devices; default: the example\'s), or none: its chip, wired to parts for its ports.'), part: STR('With board none: the chip\'s device, e.g. xc6slx9 (default: the example\'s; on another package, its pins Silinx\'s free I/O pins when it knows the package\'s).'), package: STR('With board none and part: its package, e.g. tqg144.'), speed: STR('With board none and part: its speed grade, e.g. -2.'), variant: STR('The board\'s variant (default: the board\'s), e.g. 100 or 250 for the Basys2.'),
      language: { type: 'string', enum: [...LANGUAGE_IDS, 'vhdl'], description: 'An FPGA example\'s Preferred Language (default: the example\'s own): its drawings made again in it, its HDL written by hand kept.' } }, required: ['name', 'example'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ name, example: asked, board, variant, start, language: askedLanguage, part = null, package: pkg = null, speed = null }) {
      // (the language chosen kept, the example made in it, #7930: core/example-language.js, New Project's too)
      const language = askedLanguage === undefined ? null : parseLanguage(askedLanguage);   // (its enum checked first)
      const example = exampleName(asked);   // (an example's old name, #5894)
      // (a Circuit version, #5757: a circuit, its only start, unless another is given)
      const begins = start ?? (/^[a-z0-9_-]+$/i.test(String(example || '')) && exampleStarts(example).length === 1 && exampleStarts(example)[0] === 'circuit' ? 'circuit' : undefined);
      // (one of its modes, #5757: a Circuit example made with no board)
      if (begins !== undefined && /^[a-z0-9_-]+$/i.test(String(example || '')) && !exampleStarts(example).includes(begins)) throw toolError(`${example} is not a ${begins} example (it starts with ${exampleStarts(example).join(', ')})`);
      if (begins === 'circuit') {
        if (board || variant) throw toolError('start circuit: a circuit has no board');
        if (language) throw toolError('start circuit: language is an FPGA example\'s');
        try { await P.createProject({ name, template: example, start: 'circuit', madeBy: 'mcp' }); } catch (e) { throw toolError(e.message); }
        const pj = await P.readProject(name), opens = firstDocument(await P.fileTree(name), { top: pj.top, circuitProject: true, testBench: simulationExample(example) ? pj.simTop : '' });
        // (its bench's chip, the top module, and the parts on its ports said, #7044)
        const mb = (await import('../core/circuit-module-bench.js')).moduleBenchText(JSON.parse(await P.readFile(name, BENCH_PATH).catch(() => 'null')));
        // (a simulation-only one, #9116: its test benches what runs, simulate and regression)
        if (simulationExample(example)) return { text: `Project '${name}' made from the example ${example}: no device on its bench, its modules and test benches simulated (simulate, its test bench ${pj.simTop}; regression, every one of its verification plan).${opensText(opens)}${UNTRUSTED}`, data: { project: name, top: pj.top || null, simTop: pj.simTop || null, board: null, opens, trusted: false } };
        return { text: `Project '${name}' made from the example ${example}: ${pj.top ? `top ${pj.top}` : 'its bench its top (a circuit alone)'}, no board.${mb ? ` ${mb[0].toUpperCase()}${mb.slice(1)}.` : ''}${opensText(opens)}${UNTRUSTED}`, data: { project: name, top: pj.top, simTop: pj.simTop || null, board: null, opens, trusted: false } };
      }
      // (an example, as New Project's Start from: not a test design, #5108)
      const dir = P.EXAMPLES_DIR;
      if (!/^[a-z0-9_-]+$/i.test(String(example || '')) || !fs.existsSync(path.join(dir, example, 'silinx.json'))) throw toolError(`unknown example '${example}' (list_examples)`);
      // (a processor board's, #5874: a single device project of its board, or of another of its type)
      if (!['fpga', null].includes(exampleBoardType(example))) {
        if (language) throw toolError(`${example} is a processor board's example: language is an FPGA example's`);
        return newProcessorExampleProject(name, example, { board, variant });
      }
      let device;
      // (none: no evaluation board, the example's device; its bench the chip and the circuit around it, #6898)
      const none = board === 'none';
      if (none) {
        if (variant) throw toolError('board none: no board, so no variant');
        board = null;
        // (another chip, #8049: its part, package and speed, as change_device's)
        if (part || pkg || speed) device = await chipDevice(part, pkg, speed);
      } else if (part || pkg || speed) throw toolError('part, package and speed: with board none (a board\'s device is its own)');
      else if (board || variant) {
        const ex = JSON.parse(fs.readFileSync(path.join(dir, example, 'silinx.json'), 'utf8'));
        ({ board, device } = await boardDevice(board || ex.board, variant));
      }
      try { await P.createProject({ name, template: example, device, board, madeBy: 'mcp' }); } catch (e) { throw toolError(e.message); }
      const inLanguage = language ? await (await import('../core/example-language.js')).exampleInLanguage(P, name, language, { example }) : { lines: [], warnings: [] };
      const pj = await P.readProject(name), opens = firstDocument(await P.fileTree(name), { top: pj.top, circuitProject: noDevice(pj) });
      // (no board: its bench's chip and the parts around it said, #6898)
      // (its pins chosen by Silinx on another package, #8049: its constraints' header says so)
      const chip = none ? (await import('../core/chip-bench.js')).chipBenchLine(JSON.parse(await P.readFile(name, BENCH_PATH).catch(() => 'null')), pj.constraints ? await P.readFile(name, pj.constraints).catch(() => null) : null)
        // (a board's, with the parts it lacks: said too, #10324)
        : pj.board ? (await import('../core/board-example-bench.js')).boardBenchLine(JSON.parse(await P.readFile(name, BENCH_PATH).catch(() => 'null'))) : null;
      // (on a board: the ports it has no part for, left unconnected, said, #8356, as New Project's)
      const pins = pj.board ? await newProjectPins(name, pj) : [];
      // (one that shows nothing on the board until parts are wired to it: said, as New Project marks it, #9792)
      const { aloneMark } = await import('../core/bare-board.js'), mark = pj.board ? aloneMark(example, pj.board) : null;
      return { text: `Project '${name}' made from the example ${example}: ${heldText(pj) ?? `top ${pj.top}, ${pj.board || 'no board'} (${pj.device.part}${pj.device.package}${pj.device.speed})`}.${chip ? ` ${chip[0].toUpperCase()}${chip.slice(1)}.` : ''}${mark ? ` It ${mark.startsWith('no ') ? 'gives ' : ''}${mark}.` : ''}${opensText(opens)}${UNTRUSTED}${[...inLanguage.lines, ...pins].map((l) => `\n${l}`).join('')}`, data: { project: name, top: pj.top, simTop: pj.simTop || null, board: pj.board, ...(pj.board ? { showsNothing: !!mark, ...(mark ? { mark } : {}) } : {}), device: pj.device, language: languageOf(pj), warnings: [...inLanguage.warnings, ...pins], opens, trusted: false } };
    },
  },
  {
    name: 'new_project', title: 'New empty project',
    description: 'Make a new empty project in the workspace folder (the Start page\'s Where Projects Are Kept: workspace_folder changes it) for a board (default: the Basys2-250\'s device, no board); then write_file its sources (a test bench in sim/) and set_top. A circuit: drawings (new_source) simulated (test_bench_wizard, simulate), not implemented (set_design_properties with a board places it on its bench).',
    inputSchema: { type: 'object', properties: { name: STR('The new project\'s name: a letter, then up to 63 letters, digits, - and _.'), board: STR('The board (list_devices).'), variant: STR('The board\'s variant (default: the board\'s), e.g. 100 or 250 for the Basys2.'), start: { type: 'string', enum: START_IDS, description: `Its start: ${STARTS.map(m => `${m.id} (${m.short})`).join(', ')}.` }, circuit_type: { type: 'string', enum: CIRCUIT_TYPE_IDS, description: 'With start circuit (default digital); analog: a function generator and an oscilloscope on its bench too.' },
      language: { type: 'string', enum: [...LANGUAGE_IDS, 'vhdl'], description: 'Its Preferred Language (vhdl: vhdl-93; systemverilog: new sources .sv); default: the FPGA\'s of Settings ▸ Device Languages (set_device_languages; vhdl-93 unless set).' },
      runtime: { type: 'string', enum: ['micropython', 'circuitpython'], description: 'A Pico\'s or a Pico 2\'s Python.' } }, required: ['name'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ name, board, variant, start, circuit_type: circuitType, language, runtime }) {
      if (circuitTypeRefusal(start, circuitType)) throw toolError(circuitTypeRefusal(start, circuitType));
      // (a processor board, #5756: a single device project of it alone, core/processor-board.js)
      // (the language its device takes by default, #7192: Settings ▸ Device Languages, config.json's)
      const defaults = deviceLanguagesOf((await loadConfig()).languages);
      // (a Python board's firmware: CircuitPython where the defaults say so and the board runs it)
      const runtime0 = runtime ?? (defaults.python === 'circuitpython' && (mcuBoard(board)?.runtimes ?? []).includes('circuitpython') ? 'circuitpython' : undefined);
      if (isProcessorBoard(board) && (start === undefined || start === 'single')) return newProcessorProject(name, board, { runtime: runtime0, variant, language });
      if (runtime !== undefined) throw toolError('runtime: a Raspberry Pi Pico\'s Python firmware: give a processor board (board pico, pico-w, pico2 or pico2-w)');
      // (what it begins with, its start, #6906: core/project-start.js; nothing of it kept nor said, no type of project, #7925)
      if (start !== undefined && startRefusal(start)) throw toolError(startRefusal(start));
      // (multi-device, #4702: no board, its bench empty, no top document)
      if (start === 'multi') {
        if (board || variant || language !== undefined) throw toolError('start multi: a new project begins with an empty bench; place its devices on it (edit_circuit add), not board, variant or language');
        try { await P.createProject({ name, start, madeBy: 'mcp' }); } catch (e) { throw toolError(e.message); }
        // (its bench alone, its System's, #6477)
        return { text: `Empty project '${name}' made: no device on its bench ${BENCH_PATH} yet. Place its boards on the bench (edit_circuit add: each a board of the bench), join them with cables (edit_circuit cable), write their modules and firmware (write_file), then set each board's (edit_circuit set: module, firmware, interfaces).${UNTRUSTED}`, data: { project: name, board: null, bench: BENCH_PATH, devices: [], trusted: false } };
      }
      const designOnly = start === 'circuit';
      if (designOnly && (board || variant)) throw toolError('start circuit: a new project begins with no device; give start circuit or a board, not both');
      let device;
      if (board || variant) ({ board, device } = await boardDevice(board, variant));
      try { await P.createProject({ name, device, board, start: designOnly ? 'circuit' : null, circuitType: circuitType ?? null, madeBy: 'mcp' }); } catch (e) { throw toolError(e.message); }
      // (its Preferred Language, New Project's, the default when none is given, #6416; its top added as any module,
      // new_source or write_file, #5786)
      await P.updateProject(name, pj => withLanguage(pj, language !== undefined ? parseLanguage(language) : defaults.fpga));
      const pj = await P.readProject(name);
      const more = language !== undefined ? { preferredLanguage: pj.preferredLanguage, language: languageOf(pj) } : {};
      // (its bench, #6834: core/project-bench.js; its data's, project_info's tree)
      const bench = (await P.fileTree(name)).includes(BENCH_PATH) ? BENCH_PATH : null;
      if (designOnly) return { text: `Empty project '${name}' made: no device on its bench${circuitType === 'analog' ? `, a function generator (FG1) and an oscilloscope (OSC1) on it, not wired: wire its parts (edit_circuit ${BENCH_PATH}), then try_it` : '. Add its drawings with new_source, then set_top'}.`, data: { project: name, board: null, device: null, bench, devices: [], trusted: false } };
      return { text: `Empty project '${name}' made: ${pj.board || 'no board'} (${deviceName(pj.device)}). Write its sources with write_file in ${deviceDir(pj) ? `${deviceDir(pj)}/src/` : 'src/'}, then set_top.${UNTRUSTED}`, data: { project: name, board: pj.board || null, device: pj.device, bench, ...more, trusted: false } };
    },
  },
  {
    name: 'set_top', title: 'Set the top module and the test bench',
    description: 'Choose a project\'s top module (what run_process builds) and / or its test bench (what simulate runs), as Set as Top Module does: any module of its view, errors or not; the bench (bench.circ.json) of several devices (a device\'s module: its device\'s top; a microcontroller\'s program source, its path (main.c, main.py, .ino): its device\'s program). update_constraints: as Update Constraints does.',
    inputSchema: { type: 'object', properties: { project: PROJECT, top: STR('The top module (an entity or module of the project\'s design sources).'), sim_top: STR('The test bench (a simulation source\'s entity or module).'), node: STR('Its board.'), update_constraints: { type: 'boolean', description: 'Write the constraints file again from the board\'s pins (default false).' } }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async run({ project: name, top, sim_top: simTop, node: asked, update_constraints: constraints = false }) {
      const before = await readProject(name);
      const node = await askedNode(name, before, asked);
      if (!top && !simTop) throw toolError('give top, sim_top or both');
      if (node != null && !(top && systemOnBench(before))) throw toolError('node: with several devices on the bench, the board whose top module top is to be');
      // (a System: the project made a multi-device project, it its top, #5402)
      if (top && (isSystemSource(top) || isSystemFile(top))) { if (simTop) throw toolError('the bench as the top: give no sim_top with it'); return makeSystemTop(name, top); }
      // (a microcontroller's program source of a multi-device or processor board project: its node's program, its top, #7197)
      if (top && systemOnBench(before) && /\.(ino|c|cpp|s|asm|py)$/i.test(top)) { if (simTop) throw toolError('a microcontroller\'s program as the top: give no sim_top with it'); return makeNodeTop(name, null, top, node ?? null); }
      // each a module of its view, even one with errors (core/project-entries.js topRefusal, the interface's rule, #4733:
      // check_syntax says its errors); a C source's or a drawing's module not made for now too (#2995)
      let topFile = null, topMods = [];   // (the top's file: a multi-device project's node is the one whose folder holds it, #5583)
      const sources = top || simTop ? await P.readSources(name) : null;   // (read once for the two views, #10596)
      for (const [mod, sim] of [[top, false], [simTop, true]]) {
        if (!mod) continue;
        const { compileForList } = await import('../core/uvm-outline.js');
        const failed = [];
        const srcs = await viewSourcesOf(name, before, sim, failed, { list: true, sources });
        let mods = [];
        try { mods = [...compileForList(srcs).modules.values()].filter(m => m.kind !== 'package'); } catch { /* none */ }
        const same = a => String(a || '').toLowerCase() === String(mod).toLowerCase();
        const refusal = topRefusal(mod, sim, () => mods.some(m => same(m.name)) || failed.some(v => same(v.module)));
        if (refusal) throw toolError(refusal);
        // (a lone FPGA's: a module of its folder, or the Library's, #10770: core/bench-top.js)
        const lone = sim ? null : loneTopRefusal(before, mod, topFiles(mod, srcs, await P.fileTree(name), [...mods.filter(m => same(m.name)).map(m => m.file), ...failed.filter(v => same(v.module)).map(v => v.path)]));
        if (lone) throw toolError(lone.error);
        if (!sim) { topFile = await nodeTopFile(name, before, srcs, mod, node) ?? mods.find(m => same(m.name))?.file ?? failed.find(v => same(v.module))?.path ?? null; topMods = mods.map(m => m.name); }
      }
      // (a module of a multi-device project: its FPGA node's top module, the System still the project's top, #5583)
      if (top && systemOnBench(before)) { const r = await makeNodeTop(name, top, topFile, node ?? null); if (simTop) await P.updateProject(name, pj => ({ ...pj, simTop })); return r; }
      if (constraints && !before.board) throw toolError(`the project '${name}' has no board: its constraints cannot come from a board's pins`);
      // (a lone FPGA's constraints file its top's, #8302: core/top-constraints.js, as the interface's; renamed first)
      const c = top ? projectTopConstraints(before, top, { files: await P.fileTree(name), modules: topMods }) : null;
      await takenBack(async undo => {   // (back when the settings are not written, #10942)
        if (c?.rename) {
          await P.renameFile(name, c.rename.from, c.rename.to);
          undo(`${c.rename.to} → ${c.rename.from}`, () => P.renameFile(name, c.rename.to, c.rename.from));
        }
        await P.updateProject(name, pj => ({ ...pj, ...(top ? { top } : {}), ...(c ? { constraints: c.constraints } : {}), ...(simTop ? { simTop } : {}) }));
      });
      const pj = await P.readProject(name);
      if (constraints) await P.boardConstraints(P.projectDir(name), pj);
      const renamed = c?.rename ? `\n${renamedLine(deviceDir(pj) ?? '', c.rename.from, c.rename.to, top)}.` : '';
      return { text: `${name}: top ${pj.top || '(none)'}, test bench ${pj.simTop || '(none)'}${constraints ? `; ${pj.constraints} written from the ${pj.board}'s pins` : ''}.${renamed}`, data: { project: name, top: pj.top || null, simTop: pj.simTop || null, constraintsUpdated: constraints, ...(c ? { constraints: c.constraints } : {}) } };
    },
  },
  {
    name: 'project_info', title: 'A project\'s settings and files',
    description: 'Where a project is stored (stored), its last back-up (lastBackup); its bench\'s devices (devices: none, no flow; deviceDetails: their files), benchModel, benches (circuits holding boards: { node, circuit, devices }), tree, top module, test bench, device, board, constraints file, files (path, language, role: design/sim/impl), its hierarchies\' roots (the Design pane\'s), simulationTree (top, its test benches each its uut, by device, then place: bench, lib), simulationModules (what Simulate runs, the bench too), the files implementation and Try it read (flowFiles: constraints, memories); shared live (share_project): sharing, its mode, followers (p2p/relay); documents: its documents\' formats.',
    inputSchema: { type: 'object', properties: { project: PROJECT }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name }) {
      const pj = await readProject(name);
      // (a design and simulation project, #3780: its HDL not shown, nor its internal device)
      // (shared live by share_project, #4643: its mode, its followers and their paths)
      // (where it is kept and its last back-up, #4971: the application's own, as its Start page's)
      // (a file its device does not take: said, as the interface says it when the project opens, left as it is, #7863)
      const sources = await P.readSources(name).catch(() => null);   // (once for the views below, #9842)
      const G = await import('../core/source-guard.js'), misplaced = await G.guardContext(P, name).then(async ({ pj: p, ...g }) => [...G.misplacedSources(p, g), ...benchTopWarnings(p, sources ?? [], g.files, readBenchModel(g.texts[BENCH_PATH] ?? '', { path: BENCH_PATH, project: name }).system?.nodes)].map(w => `WARNING: ${w}`));
      const said = r => (misplaced.length ? Object.assign(r, { text: [r.text, ...misplaced].join('\n'), data: Object.assign(r.data, { misplaced }) }) : r);
      const shared = async r => (await import('./mcp-collab.js')).withSharing(name, withBackup(name, await withFormats(name, pj, said(r))));
      // (its nodes, #5414, #5416: one for an FPGA or a design project, a System's node like any other, #7200; a System's, each with its files; and its
      // System, the model of a System document, implicit for those: #5416's phase 3)
      // (its benches, #6314, #6466: a circuit holding its boards, the devices on it)
      const { system, nodes, benches, tree } = await systemOf(name, pj);
      if (noDevice(pj)) {
        const r = designProjectInfo(name, pj, await P.fileTree(name));
        Object.assign(r.data, { devices: devicesOf(pj), ...benchKeys(nodes, system), benches, ...(tree ? { tree } : {}) });
        if (tree) r.text = [r.text, '  tree (the rows of the Design pane: its bench its top, #6834):', ...treeLines(tree, name)].join('\n');
        // (its instances as the Design pane's rows, #8223: its bench's chips, then its modules no chip uses, the Library's none)
        const { inBench, inLibrary } = await import('../core/bench-layout.js');
        const { compileForList } = await import('../core/uvm-outline.js');
        let lib = null;
        try { lib = compileForList(await viewSourcesOf(name, pj, false, null, { list: true, sources })); } catch { lib = null; }
        const roots = (await hierarchyOf(name, pj, false, sources)).filter((m) => !inLibrary(lib?.modules.get(String(m).toLowerCase())?.file ?? '') && !/(^|\/)bench\.circ\.json$/.test(lib?.modules.get(String(m).toLowerCase())?.file ?? ''));
        const { instances, libNames } = tree ? await moduleViews(name, pj, nodes, tree, roots, sources) : {};
        if (instances) { r.data.instances = instances; r.text = [r.text, '  instances (the Design pane\'s Hierarchy):', ...instanceLines(instances, name, libNames)].join('\n'); }
        // (its Simulation tab's test benches, each with the module it tests, as a device's, #8875)
        const states = await simStates(name, pj, { sources }), simTree = await simTreeOf(name, pj, [], sources, states);
        if (Object.keys(states).length) r.data.simulations = states;   // (as a device's, #11307)
        if (simTree) { r.data.simulationTree = simTree; r.text = [r.text, SIM_TREE_LINE, ...simBenchLines(simTree.benches, { top: simTree.top }).map(l => `    ${l}`)].join('\n'); }
        const simModules = await simModulesOf(name, pj, sources);
        if (simModules?.length) { r.data.simulationModules = simModules; r.text = [r.text, simModulesLine(simModules)].join('\n'); }
        return shared(r);
      }
      const files = (pj.files || []).map(f => ({ path: f.path, lang: f.lang, role: f.role || 'design' }));
      const all = (await P.fileTree(name)).filter(f => !/^build\//.test(f));
      const hierarchy = { implementation: await hierarchyOf(name, pj, false, sources), simulation: await hierarchyOf(name, pj, true, sources) };
      // (the Simulation tab's: its test benches, each with the module it tests, #8875)
      const states = await simStates(name, pj, { sources }), simTree = await simTreeOf(name, pj, nodes, sources, states);
      const simModules = await simModulesOf(name, pj, sources);
      // (the files the implementation and the emulator read, as the Implementation view lists them under the top, #4591)
      const flow = flowFiles(pj, all);
      // (a processor board's single device project, #6110: its board and its microcontroller, no FPGA device, top nor constraints)
      const own = processorBoardOf(pj), mcu = own ? nodeMcuBoard((system?.nodes ?? []).find(n => n.board === own) ?? { board: own }) : null;
      // (a project that synthesized with XST, which Silinx no longer runs, #6940: the interface's note when it opens)
      const retired = mcu ? null : (await import('../core/family-profile.js')).retiredToolchainNote({ ...pj, name });
      // (its modules with their uses, its instances under its bench: the Design pane's Modules and Hierarchy, #7198)
      const views = await moduleViews(name, pj, nodes, tree, null, sources);
      const data = { devices: devicesOf(pj, await benchNames(name)), ...benchKeys(nodes, system), benches, ...(tree ? { tree } : {}), modules: views.modules, instances: views.instances, ...(Object.keys(states).length ? { simulations: states } : {}), project: name, top: pj.top || null, simTop: pj.simTop || null, device: mcu || devicesApart(pj) ? null : pj.device || null, board: pj.board || null, constraints: pj.constraints || null, synthTool: pj.synthTool || null, ...(retired ? { note: retired } : {}), files, otherFiles: all.filter(f => !files.some(x => x.path === f) && f !== 'silinx.json'), hierarchy, ...(simTree ? { simulationTree: simTree } : {}), ...(simModules?.length ? { simulationModules: simModules } : {}), flowFiles: flow };
      // (a multi-device one's: its devices on its bench, no board nor device of its own, #7631)
      return shared({ text: [mcu ? `${name}: one device on its bench, the ${boardWithChip(mcu)}` : devicesApart(pj) && !processorBoardOf(pj) ? `${name}: several devices on its bench, test bench ${data.simTop || '(none)'}` : `${name}: top ${data.top || '(none)'}, test bench ${data.simTop || '(none)'}, ${data.board || 'no board'} (${data.device ? `${data.device.part}${data.device.package}${data.device.speed}` : 'no device'}), constraints ${data.constraints || '(none)'}`,
        ...(retired ? [`  note: ${retired}`] : []),
        ...files.map(f => `  ${f.path} (${f.lang}, ${f.role})`), ...(data.otherFiles.length ? [`  other files: ${data.otherFiles.join(', ')}`] : []),
        ...Object.entries(hierarchy).filter(([, r]) => r.length).map(([v, r]) => `  ${v} hierarchy: ${r.join(', ')}`),
        ...(simTree ? [SIM_TREE_LINE, ...simBenchLines(simTree.benches, { top: simTree.top }).map(l => `    ${l}`)] : []), ...deviceRunLines(states),
        ...(simModules?.length ? [simModulesLine(simModules)] : []),
        ...(flow.length ? [`  implementation and Try it files: ${flow.map(f => `${f.path} (${f.kind})`).join(', ')}`] : []),
        ...(devicesApart(pj) ? [`  devices: ${nodes.map(nodeText).join('; ') || '(none)'}`] : []),
        ...(benches.length ? [`  benches: ${benches.map(benchText).join('; ')}`] : []),
        ...(tree ? ['  tree (the rows of the Design pane and of Simulate and Implement):', ...treeLines(tree, name)] : []),
        // (the Library's modules apart, its row's in the Design pane, #7429; the devices' and the bench's own)
        ...(views.modules.some((u) => u.library) ? [`  library (lib/, its modules' uses): ${views.modules.filter((u) => u.library).map(usesLine).join('; ')}`] : []),
        ...(views.modules.some((u) => u.bench) ? [`  bench (src/, its own modules' uses): ${views.modules.filter((u) => u.bench).map(usesLine).join('; ')}`] : []),
        ...(views.modules.some((u) => !u.library && !u.bench) ? [`  modules (their uses): ${views.modules.filter((u) => !u.library && !u.bench).map(usesLine).join('; ')}`] : []),
        ...(views.instances ? ['  instances (the Design pane\'s Hierarchy):', ...instanceLines(views.instances, name, views.libNames)] : [])].join('\n'), data,
      // (its silinx.json's fields and its files' names: the project's own text, #3528)
      untrusted: 'the project\'s settings and files\' names' });
    },
  },
  {
    name: 'read_file', title: 'Read a file of a project',
    description: 'The text of a file of a project (a source, the constraints, a drawing\'s JSON, a report of build/…), 20,000 characters at a time: a longer one says where its next part starts (start).',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The file\'s path in the project, e.g. src/top.vhd.'), start: { type: 'integer', minimum: 0, description: 'A long file\'s next part: its first character\'s position (default 0).' } }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ project: name, path: rel, start = 0 }) {
      await readProject(name);
      const full = await projectPath(name, rel);
      let text;
      // (the file opened checked too, #4744)
      try { text = textOfBytes(await readWithin(P.projectDir(name), full)); } catch (e) { throw toolError(e.status === 400 ? `'${rel}' is outside the project '${name}'` : `no file '${rel}' in the project '${name}'`); }
      // (a report or a log of build/ redacted as get_report's: the ISE machine's address never in a result, #3418)
      const inBuild = /^build\//i.test(P.relKey(P.projectDir(name), full));
      if (inBuild) text = (await redactor())(text);
      if (start > text.length) throw toolError(`start: ${start} is past the end of '${rel}' (${text.length} characters)`);
      // (a part of it, never ended in the middle of a character of two units)
      let end = Math.min(text.length, start + MAX_TEXT);
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      if (!inBuild) readBy(full, text, start, end);   // (what a later write_file may replace, #9426: never a text redacted)
      const next = end < text.length ? end : null;
      return { text: next === null ? text.slice(start) : `${text.slice(start, end)}\n… (${text.length - end} more characters: the next part with start: ${next})`,
        data: { project: name, path: rel, length: text.length, ...(start ? { start } : {}), ...(next === null ? {} : { next }) }, untrusted: `the file ${rel}` };
    },
  },
  {
    name: 'write_file', title: 'Write a file of a project',
    description: 'Write (create or replace) a project file. One already there: read_file it first; refused when it changed since. A new HDL file is added (in sim/ or named tb_…: a simulation source). A drawing (.sch, .asm, .fsm, .tt, .bool, .pn .json) makes its HDL (a device\'s in C: its C) again; with errors it leaves it as it was; its HDL file taken, none (said). A truth table\'s "kmapOrder": "rows" lays its Karnaugh maps\' variables out MSB → LSB by rows, then columns (default: columns, then rows). A state diagram\'s transition "bend" (px, signed) and self-loop "angle" (degrees) change no HDL. A schematic instance with an empty "name" gets the next free inst_n. An open editor keeps its text until reopened.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The file\'s path in the project, e.g. basys2/src/counter.vhd (a device\'s folder; src/ is the bench\'s, no FPGA\'s top there).'), text: STR('The whole text of the file.') }, required: ['project', 'path', 'text'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    async run({ project: name, path: rel, text }) {
      await readProject(name);
      if (typeof text !== 'string') throw toolError('text: the whole text of the file');
      // the path as the project lists it: ./silinx.json is silinx.json (#1233)
      const full = await projectPath(name, rel, 'written');
      const key = P.relKey(P.projectDir(name), full);
      const low = P.foldName(key);   // (ſilinx.json is silinx.json on a case-insensitive file system, #2956)
      if (await P.isProjectFileAt(P.projectDir(name), full) || low === 'build' || low.startsWith('build/')) throw toolError(`'${rel}' is written by Silinx itself`);
      // what an assistant writes comes from outside: through the import gate (#2830), as a file added to a project
      const { GateError, gateFile } = await import('../core/import-gate.js');
      let gated;
      try { gated = gateFile(key, text); } catch (e) { throw e instanceof GateError ? toolError(`${e.path}: not written: ${e.reason}`) : e; }
      rel = key;
      // a schematic's instance with an empty name: its automatic name, inst_n, as the editor gives it (#3300)
      const named = /\.sch\.json$/i.test(rel) ? nameInstances(text) : null;
      if (named) text = named.text;
      const existed = (await P.fileTree(name)).includes(rel);
      // (a new file of a kind its device does not take, #7863, the guard's words first, as the interface's, #8952; one there
      // already is written as it was)
      const why = existed ? null : await (await import('../core/source-guard.js')).storeRefusal(P, name, rel);
      if (why) throw toolError(why);
      // (a schematic, a circuit, a register map: hardware, refused in a CPU node, #5486)
      const refusal = await cpuRefusal(name, rel);
      if (refusal) throw toolError(refusal);
      // (one changed since the assistant last read or wrote it, or never read, not replaced, #9426; nor one changed as it is written)
      const { converted, refusal: unread } = await writeWhole(name, rel, text);
      if (unread) throw toolError(unread);
      const added = !existed && (await P.readProject(name)).files.some(f => f.path === rel);
      // a drawing: its HDL file made again from it (#2674), as its editor does when it is saved
      const { adoptDrawing, syncDrawing } = await import('./drawing-sync.js');
      // (one with no HDL file yet gets it, #3184)
      const sync = await syncDrawing(P, name, rel) || await adoptDrawing(P, name, rel);
      return { text: [...(gated.warning ? [`WARNING: ${gated.warning}`] : []), `${existed ? 'Wrote' : 'Created'} ${rel} (${text.length} characters)${added ? ', added to the project' : ''}.`, ...(converted ? [convertedLine(rel, converted)] : []),
        ...(named?.names || []).map(n => `The instance ${n.id}, its name empty, named ${n.name} (an automatic name, not drawn).`), ...(sync?.messages || [])].join('\n'),
        data: { project: name, path: rel, created: !existed, addedToProject: added, ...(named ? { named: named.names } : {}), ...(sync ? { hdl: { file: sync.target, written: !!sync.written, removed: sync.removed, stale: sync.stale, ...(sync.clash ? { clash: { kind: sync.clash.kind, file: sync.clash.file } } : {}) } } : {}) } };
    },
  },
];

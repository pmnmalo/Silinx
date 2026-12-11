// The Processes pane of a multi-device project's rows (#5414, #5416's phase 2): its System's row (View/Edit, Check, Emulate
// System, as the row's menu) and each node's (its bench; an FPGA node's module checked and its RTL
// schematic; its Synthesize, Implement Design and Generate Programming File on its own board, #5446), and its FPGA nodes'
// modules' (#5443: the same, no flow on the project's default device); the System's Implement Bench; a processor node's
// Build, View Memory Report and Program (#5503, #6542: web/js/system-implement-tree.js's); the System's Build Plan and Build All
// (#5489: the nodes not up to date built, the FPGAs first), Connected Boards and Program All; an FPGA node's
// Program Node (#5489's part 3, #5447: on its board, matched by its USB id). Emulate Bench runs the nodes its Emulation
// Properties tick, a node's Emulate Node that node alone (#5581), a processor board's with its bench (#5898). A Board
// project's rows have no View/Edit Bench (#6322: its System is its storage), its Bench's row its bench and the board's
// Simulate Node and Emulate Node.
import { S, openFile } from './app.js';
import { isSystemFile } from '/core/system-doc.js';
import { systemTop, shownSystem } from './design-system.js';
import { openView } from './drawings.js';
import { RUN_KINDS } from '/core/system-alone.js';
import { nodeConstraintsProcs } from './system-constraints-ui.js';
import { nodeModelProcs } from './system-emulate-ui.js';
import { buildRow, canBuild, programRow, unprogrammed, planEntry } from './system-implement-tree.js';
import { psProcesses } from './zynq-ps-ui.js';
import { nodeStepReports, nodeSummaryRow } from './system-node-reports.js';
import { withShield } from '/core/processor-shield.js';
import { MODEL_NAMES, nodeModels } from '/core/system-models.js';
import { processorBoardOf } from '/core/processor-board.js';
import { canAddShield, addShieldUi } from './processor-shield-ui.js';

// the node of a node's row, as its System describes it
const nodeOf = sel => shownSystem()?.system?.nodes.find(n => n.id === sel.node) || { id: sel.node, kind: sel.kind, board: sel.board, lang: sel.lang };
// the nodes a node's Emulate Node and Simulate Node run: a processor board's with its shield (#5898), any other alone
const runIds = sel => (shownSystem()?.system ? withShield(shownSystem().system, sel.node) : [sel.node]);

// a node's (or the System's, '*') implementation on its own board, #5446: web/js/system-implement-ui.js
const impl = (node, steps, label) => async () => (await import('./system-implement-ui.js')).runNodeImpl(node, steps, label);
const FLOW = [['node-synth', 'Synthesize', ['synth']], ['node-impl', 'Implement Design', ['synth', 'translate', 'map', 'par']], ['node-bitgen', 'Generate Programming File', ['synth', 'translate', 'map', 'par', 'trce', 'bitgen']]];

// a node's (or every node's, '*') Program on its board, #5489: web/js/system-program-ui.js
const program = node => async () => (await import('./system-program-ui.js')).runProgramNodes(node);

// (View/Edit Bench, #6633: the bench, the System's storage; an old System document, not migrated yet, as a text file, #6678)
const editSystem = file => ({ id: 'sys-open', label: 'View/Edit Bench', ico: 'circuit', run: () => (isSystemFile(file) ? openFile(file) : openView(file)) });
// (a single device project's: none, #6322)
const boardProject = () => !!processorBoardOf(S.project);
// a device's Try it (#7785): the device on its board, on one of its models (an FPGA's: its RTL, those its board's
// toolchain makes, #5612), as its menu's (web/js/device-try.js)
const DEVICE_KINDS = ['fpga', 'mcu'];
const tryIt = (sel, model) => async () => (await import('./device-try.js')).tryDevice(nodeOf(sel), { model });
// (the models a device is tried on, by its kind: an FPGA's, #5612)
const TRY_MODELS = { fpga: sel => ['rtl', ...nodeModels({ id: sel.node, kind: sel.kind, board: sel.board, variant: sel.variant })] };
const deviceTry = sel => {
  const models = TRY_MODELS[sel.kind]?.(sel) ?? [];
  return { id: 'node-try', label: 'Try it', ico: 'board', run: tryIt(sel, null),
    ...(models.length ? { children: models.map(m => ({ id: `node-try-${m}`, label: m === 'rtl' ? 'Behavioral Model (RTL)' : `${MODEL_NAMES[m]} Model`, ico: 'board', run: tryIt(sel, m) })) } : {}) };
};
// a node's Try it, Simulate Node and Emulate Node (`sel` its row's selection): the node with its bench, a processor board's
const runProcs = sel => [
  // (its Try it, #7785: a device's, the device on its board (web/js/device-try.js), an FPGA's models under it (#5612); a
  // circuit's, its circuit's live simulation, #6651: web/js/node-try-ui.js)
  ...(DEVICE_KINDS.includes(sel.kind) ? [deviceTry(sel)] : RUN_KINDS.includes(sel.kind) ? [{ id: 'node-try', label: 'Try it', ico: 'sim', run: async () => (await import('./node-try-ui.js')).tryNode(nodeOf(sel)) }] : []),
  // (the node alone in its Simulate document, #5581)
  ...(RUN_KINDS.includes(sel.kind) ? [{ id: 'node-simulate', label: 'Simulate Node', ico: 'sim', run: async () => (await import('./system-simulate-ui.js')).simulateNodes(sel.file, runIds(sel)) }] : []),
  // (an FPGA node's models under it, #5612: web/js/system-emulate-ui.js nodeModelProcs; a terminal runs with what it is
  // linked to)
  ...(RUN_KINDS.includes(sel.kind) ? [{ ...(sel.kind === 'fpga' ? { children: nodeModelProcs(sel.file, { id: sel.node, kind: sel.kind, board: sel.board, variant: sel.variant }) } : {}), id: 'node-emulate', label: 'Emulate Node', ico: 'emulate', run: async () => (await import('./system-emu-open.js')).openSystemEmulator(sel.file, null, { nodes: runIds(sel) }) }] : []),
];

/** The processes of the selection `sel` if it is a System's row or a node's ({ type: 'file', system } or { type:
 *  'node' }), else null; `check` and `rtl` an FPGA node's module's Check Syntax and RTL schematic. */
export function systemProcesses(sel, view, { check, rtl }) {
  // (a module of a System's FPGA node, its System the project's top, #5443: what works on its node now; implementing it on
  // its node's board is docs/SYSTEMS.md's phase 3, not the project's default device's flow)
  if (sel.type === 'module' && view !== 'sim' && systemTop()) return [
    ...(sel.sch ? [{ id: 'sch-open', label: 'View/Edit Drawing', ico: 'schematic', run: () => openView(sel.sch) }] : []),
    { id: 'check', label: 'Check Syntax', ico: 'process', run: () => check(sel.module) },
    { id: 'rtl', label: 'View RTL Schematic', ico: 'schematic', run: () => rtl(sel.module) },
  ];
  if (sel.type === 'file' && sel.system) return [
    editSystem(sel.file),
    { id: 'sys-check', label: 'Check Bench', ico: 'process', run: async () => (await import('./system-open.js')).checkBench(sel.file) },
    // (its Try it on its own drawing, #7785: web/js/circuit-try-bench.js)
    { id: 'sys-try', label: 'Try it', ico: 'board', run: async () => (await import('./try-it.js')).tryIt({ bench: true }) },
    // (the nodes its Simulation Properties tick, for their time, their stimulus file applied, #5581: web/js/system-simulate-ui.js)
    { id: 'sys-simulate', label: 'Simulate Bench', ico: 'sim', run: async () => (await import('./system-simulate-ui.js')).simulateSystem() },
    { id: 'sys-sim-props', label: 'Simulation Properties…', ico: 'process', run: async () => (await import('./system-simulate-ui.js')).simulationProperties() },
    // (the nodes its Emulation Properties tick, #5581: web/js/system-emulate-ui.js)
    { id: 'sys-emulate', label: 'Emulate Bench', ico: 'emulate', run: async () => (await import('./system-emulate-ui.js')).emulateSystem() },
    { id: 'sys-emu-props', label: 'Emulation Properties…', ico: 'process', run: async () => (await import('./system-emulate-ui.js')).emulationProperties() },
    { id: 'sys-impl', label: 'Implement Bench', ico: 'process', run: impl('*', FLOW[2][2], 'Implement Bench') },
    // (its build plan and Build All, the FPGA nodes first, #5489: web/js/system-build-ui.js)
    { id: 'sys-plan', label: 'Build Plan', ico: 'process', run: async () => (await import('./system-build-ui.js')).runBuildPlan() },
    { id: 'sys-build', label: 'Build All', ico: 'process', run: async () => (await import('./system-build-ui.js')).runBuildAll(sel.file) },
    // (its nodes' boards by their USB id, #5489's part 2)
    { id: 'sys-boards', label: 'Connected Boards', ico: 'board', run: async () => (await import('./system-build-ui.js')).runConnectedBoards() },
    // (every node on its board, the FPGAs first, #5489: web/js/system-program-ui.js)
    { id: 'sys-program', label: 'Program All', ico: 'board', run: program('*') },
  ];
  // (a single device project's Bench, #6322, #6466: its bench opened; its board run with it, as the board's row's)
  if (sel.type === 'circ' && sel.node && boardProject()) {
    const s = shownSystem(), board = s?.system?.nodes.find(n => n.board === processorBoardOf(S.project));
    return [{ id: 'asm-open', label: 'Open Bench', ico: 'circuit', run: () => openView(sel.file) },
      ...(board ? runProcs({ type: 'node', file: s.file, node: board.id, kind: board.kind, board: board.board }) : [])];
  }
  if (sel.type !== 'node') return null;
  return [
    ...(boardProject() ? [] : [editSystem(sel.file)]),
    // (its I/O Pin Planning: its constraints file, #5581, #5642)
    ...(sel.kind === 'fpga' ? [nodeConstraintsProcs({ id: sel.node })] : []),
    ...(sel.kind === 'fpga' && sel.module ? [
      nodeSummaryRow(sel.node, 'summary'),   // (its Design Summary, the project's in its place, #5632: web/js/system-node-reports.js)
      { id: 'check', label: 'Check Syntax', ico: 'process', run: () => check(sel.module) },
      { id: 'rtl', label: 'View RTL Schematic', ico: 'schematic', run: () => rtl(sel.module) },
      // (its Design Summary and its steps' reports under them, #5632: web/js/system-node-reports.js)
      ...FLOW.map(([id, label, steps]) => ({ id, label, ico: 'process', run: impl(sel.node, steps, label), children: nodeStepReports(sel.node, id.replace(/^node-/, '')) })),
      { id: 'node-program', label: 'Program Node', ico: 'board', run: program(sel.node) },   // (on its board over JTAG, #5447)
    ] : []),
    // (a Zynq node's PS program, #4687: web/js/zynq-ps-ui.js)
    ...psProcesses(sel),
    // (a processor's Implement, #6542: its Build (an Arduino's C, C++ or assembly, #5503; a PIC24's, #5482; a Python node's
    // program checked) with its View Memory Report under it, and its Program (an Arduino's .hex by arduino-cli upload,
    // #5489; a CircuitPython node's copied to its CIRCUITPY drive, #5697; a PIC24's or a MicroPython node's not programmed
    // by Silinx yet, disabled, said why, #5581's part 4): web/js/system-implement-tree.js's rows)
    ...(sel.kind === 'mcu' && canBuild(nodeOf(sel)) ? [buildRow(nodeOf(sel), sel.file, { id: 'node-firmware', report: 'node-memrep' })] : []),
    ...(sel.kind === 'mcu' ? [programRow(sel.node, 'node-program', unprogrammed(nodeOf(sel), planEntry(sel.node)))] : []),
    // (a processor board's bench, #5898, #6322, #6466: web/js/processor-shield-ui.js)
    ...(sel.kind === 'mcu' && canAddShield(sel.node) ? [{ id: 'node-shield', label: 'Add Bench', ico: 'circuit', run: addShieldUi }] : []),
    ...runProcs(sel),
  ];
}

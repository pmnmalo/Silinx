// The Implementation tab of a multi-device project (Design's, #8388: the Implement task's before; #5581's part 4,
// docs/SPECIFICATION.md, Implementation together): its tree
// (web/js/processes.js draws it, as Emulate's and Simulate's): the System's row, its Build Plan, Connected Boards, Build
// All and Program All (#5489: the FPGA nodes first, then the microcontrollers); a row per node of the plan, its build
// plan's state its mark (✓ up to date or given, ! out of date) and its plan's line its tip; an FPGA node's User
// Constraints, Synthesize, Implement Design and Generate Programming File (its Build Node, #5446) and Program Device; a
// processor node's Build (#5503, #6542: an Arduino's or a PIC24's program to its .hex, a Python node's checked), its View
// Memory Report under it, and Program (a PIC24's by MPLAB IPE's ipecmd, #8492).
// The plan is the local server's (GET /projects/:p/build-plan) or, in the browser edition, the page's (#7988:
// web/js/api-local-build.js), asked again once the design or a build changed it.
import { S, app } from './app.js';
import { api } from './api.js';
import { nodeNamed, shownSystem, systemTaskTree } from './design-bench.js';
import { nodeConstraintsProcs } from './bench-constraints-ui.js';
import { mcuBoard, nodeArch } from '/core/bench-doc.js';
import { pickitOf } from '/core/boards-mcu.js';
import { runsPython } from '/core/device-classes.js';
import { PLAN_KINDS, planLine, programRefusal } from '/core/bench-plan.js';
import { psAlone } from '/core/project-devices.js';
import { firmwareRefusal } from '/core/avr-compile.js';
import { nodeStepReports, nodeSummaryRow } from './bench-device-reports.js';

// a node's (or the System's, '*') steps, as the Processes panel's (web/js/bench-processes.js)
const FLOW = [['synth', 'Synthesize', ['synth']], ['impl', 'Implement Design', ['synth', 'translate', 'map', 'par']], ['bitgen', 'Generate Programming File', ['synth', 'translate', 'map', 'par', 'trce', 'bitgen']]];
const impl = (node, steps, label) => async () => (await import('./bench-implement-ui.js')).runNodeImpl(node, steps, label);
const program = node => async () => (await import('./bench-program-ui.js')).runProgramNodes(node);
const build = async () => (await import('./bench-build-ui.js'));

// the plan of the open project, as it was last said: { project, nodes } (nodes null: not asked yet, or failed); the
// question asked now, { project }, or null
let plan = { project: null, nodes: null }, asking = null;

/** The plan to be asked again (the design or a build changed it: an answer still to come is of before, dropped, #7988;
 *  `draw`: the tree drawn again now, then once it is). */
export function planChanged({ draw = false } = {}) { plan = { project: null, nodes: null }; asking = null; if (draw) app.renderProcesses(); }
// (drawn again when it was drawn with its plan: the page draws the tree before it says the change, #7988)
addEventListener('silinx:design-changed', () => planChanged({ draw: !!(plan.project || asking) }));
addEventListener('silinx:project-opened', () => planChanged());

// the plan's entries of the open project ({ id: entry }), asked for once (the tree drawn again then), or {} meanwhile
function entries() {
  const name = S.project?.name;
  if (!name) return {};
  if (plan.project === name) return Object.fromEntries((plan.nodes || []).map(e => [e.id, e]));
  if (asking?.project !== name) {
    const mine = asking = { project: name };
    api.buildPlan(name).then(p => p.nodes, () => null).then(nodes => {
      if (asking !== mine) return;
      asking = null;
      plan = { project: name, nodes };
      if (S.project?.name === name) app.renderProcesses();
    });
  }
  return {};
}

/** The plan's entry of the open project's node `id` (asked for once: undefined meanwhile), a board row's Program's (#6646). */
export const planEntry = id => entries()[id];

// a plan's state as its node's mark (#5581: ✓ up to date, ! out of date)
const MARK = { 'up to date': 'ok', given: 'ok', 'out of date': 'stale' };

// what a microcontroller node is programmed by: its plan's entry's programmer, else its board's and language's
const programmerOf = (n, e) => e?.programmer || (mcuBoard(n.board)?.port === 'microbit' ? 'microbit' : n.runtime === 'circuitpython' ? 'circuitpy' : runsPython(nodeArch(n)) ? 'repl' : mcuBoard(n.board)?.programmer || (mcuBoard(n.board)?.arch === 'pic24' ? 'pickit' : 'avrdude'));

/** Whether the node `n` has a processor's Build (#6542: on a processor board): an Arduino's or a PIC24's program
 *  compiled, a Python node's checked. */
export const canBuild = n => !!mcuBoard(n?.board) && (['repl', 'circuitpy', 'microbit'].includes(programmerOf(n)) || !firmwareRefusal(n));
/** A processor node's Build row (#6542: the FPGA's shape; `n` the node, `file` its System document, `id` the row's,
 *  `report` its View Memory Report's, under it: web/js/memory-report-ui.js, loaded on first use). */
export const buildRow = (n, file, { id, report }) => ({ id, label: 'Build', ico: 'process',
  run: async () => (await import('./bench-firmware-ui.js')).runNodeFirmware(n.id, file, n.board),
  children: [{ id: report, label: 'View Memory Report', ico: 'summary', run: async () => (await import('./memory-report-ui.js')).openMemoryReport(n.id) }] });
/** A processor node's Program row (`node` its id, `id` the row's): disabled, its tip `refused`, when Silinx does not
 *  program it yet. */
export const programRow = (node, id, refused = null) => ({ id, label: 'Program', ico: 'board',
  ...(refused ? { disabled: true, title: refused } : { run: async () => (await import('./bench-program-ui.js')).runProgramNodes(node, 'Program') }) });

/** Why Silinx does not program the node `n` (a micro:bit's or a MicroPython node's with no program: core/bench-plan.js),
 *  its plan's entry `e` if known, or null: its Program Device disabled, its tip this. A PIC24's is programmed since #8492. */
export function unprogrammed(n, e) {
  const by = n.kind === 'mcu' ? programmerOf(n, e) : 'jtag';
  // (a micro:bit's, #6646, and a MicroPython node's, #8945: its plan's refusal, its .hex not built yet, no program; a PIC16's,
  // programmed outside Silinx, #5506)
  if (by === 'ipe' && !e) return `${n.id}: Silinx does not program its board: use MPLAB IPE, ${pickitOf(mcuBoard(n.board))}`;   // (its plan not read yet)
  if (['microbit', 'repl', 'ipe'].includes(by)) return e && programRefusal(e) ? `${n.id}: ${programRefusal(e)}` : null;
  return null;
}

// a node's processes in Implement: its build's and its programming's
function nodeProcesses(file, n, e) {
  const id = n.id;
  const by = n.kind === 'mcu' ? programmerOf(n, e) : 'jtag';
  // (a node Silinx does not program yet: its Program Device disabled, said why)
  const refused = unprogrammed(n, e);
  const given = e ? (e.state === 'given' && !e.build ? e.image : null) : by === 'pickit' ? n.firmware || null : null;
  const kids = [
    // (its Design Summary and its steps' reports under them, #5632: web/js/bench-device-reports.js)
    ...(n.kind === 'fpga' ? [...(n.module || psAlone(n) ? [nodeSummaryRow(id)] : []), nodeConstraintsProcs(n), ...(n.module || psAlone(n) ? FLOW.map(([step, label, steps]) => ({ id: `impl-${step}-${id}`, label, ico: 'process', run: impl(id, steps, label), children: nodeStepReports(id, step) })) : [])] : []),
    // (a firmware given, made outside Silinx: nothing to build, its file said; else an Arduino's sketch compiled, a PIC24's C, #5482)
    // (a processor's Build and Program, its View Memory Report under Build, #6542)
    ...(given ? [{ id: `impl-given-${id}`, label: `Firmware: ${given.split('/').pop()}`, ico: 'process', disabled: true, title: `${id}: its firmware ${given}, made outside Silinx: nothing to build` }]
      : canBuild(n) ? [buildRow(n, file, { id: `impl-firmware-${id}`, report: `impl-memrep-${id}` })] : []),
    mcuBoard(n.board) ? programRow(id, `impl-program-${id}`, refused)
      : { id: `impl-program-${id}`, label: 'Program Device', ico: 'board', ...(refused ? { disabled: true, title: refused } : { run: program(id) }) },
  ];
  // (its device's menu, as an FPGA project's device's row, #5878: web/js/device-menu.js)
  return { id: `impl-n-${id}`, ...nodeNamed(n), ico: n.kind === 'fpga' ? 'chip' : 'board', children: kids,
    menu: ev => import('./device-menu.js').then(m => m.deviceMenu(ev, { node: n })),
    ...(e ? { status: MARK[e.state] || null, title: planLine(e) } : {}) };
}

/** The Implement panel's tree of the open multi-device project, or null (no System read): the Design pane's rows, in its order
 *  (#6537, web/js/system-task-tree.js: the Build Plan says the build's, the FPGAs first); a single device project's Build Plan and
 *  Connected Boards under its top (its board's Build Node and Program Device the whole project's). */
export function systemImplementProcesses() {
  const s = shownSystem();
  if (!s?.system) return null;
  const plan = entries();
  const info = [{ id: 'impl-plan', label: 'Build Plan', ico: 'process', run: async () => (await build()).runBuildPlan() },
    { id: 'impl-boards', label: 'Connected Boards', ico: 'board', run: async () => (await build()).runConnectedBoards() }];
  // (its menu: Build All and Program All, the bar's above the tree before #5939)
  return systemTaskTree('impl', { menu: e => import('./device-menu.js').then(m => m.systemTaskMenu(e, 'impl')), boardRuns: info, runs: [...info,
    { id: 'impl-build', label: 'Build All', ico: 'process', run: () => buildAll(s.file) },   // (the project read again after it: its plan too)
    { id: 'impl-program', label: 'Program All', ico: 'board', run: () => programAll() },
  ], node: n => (PLAN_KINDS.includes(n.kind) ? nodeProcesses(s.file, n, plan[n.id]) : 'has nothing to implement') });
}

/** Build All: every node not up to date, the FPGAs first (the Implement bar's and the tree's). */
export const buildAll = async (file = shownSystem()?.file) => (await build()).runBuildAll(file);
/** Program All: every node on its board, the FPGAs first. */
export const programAll = () => program('*')();

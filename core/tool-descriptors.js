// The tool descriptors (#2311, the plan #2315): what each back end does, as data. One per back end (ISE's gone with XST, #6940): the Silinx
// toolchain on the Xilinx families, the Silinx toolchain on the iCE40, the ECP5 and the Gowin (nextpnr); and an experimental family's, none yet
// (#3142: the 7-series, its flows to come, Vivado #1649 and the Silinx toolchain #3146). Each says
// - steps: its steps (id, label, needs: the back end's own list) and what each produces, `{top}` the top module;
// - reports: the reports of the Design Summary, each of a step;
// - constraints: its constraints' format;
// - messages: how the lines of its log are read;
// - program: how a board is programmed;
// - tree: the implementation's part of the process tree (buildProcesses gives its nodes what they run);
// - tasks: the tasks of the Tasks interface, each with its main action and its state dot's processes.
// What a tool does not have is not in its descriptor, and so not in the interface. No DOM here: unit tested
// (test/tool-descriptors.test.js).
import { familyTool } from './device-classes.js';
import { bitstreamExtOf, constraintsFormat, constraintsFormatOf, deviceFamily, experimentalDevice, openFlowDevice, quartusDevice, vivadoDevice } from '../packages/silinx-fpga/src/parts.js';

export const OPEN_SYNTH = 'Synthesize - Yosys';
// optional steps of the ISE flow: process label (ISE names) and what they produce
export const EXTRA_STEPS = {
  postsynth: 'Generate Post-Synthesis Simulation Model', posttrans: 'Generate Post-Translate Simulation Model',
  postmap: 'Generate Post-Map Simulation Model', postpar: 'Generate Post-Place & Route Simulation Model',
  pin2ucf: 'Back-annotate Pin Locations', xpwr: 'Generate Text Power Report', trce: 'Generate Post-Place & Route Static Timing',
  fpgaview: 'View Implemented Design (FPGA)',
};
// the implementation runs (one build directory: exclusive), and every process whose mark is kept in the build folder
export const FLOW_PROCS = ['synth', 'impl', 'translate', 'map', 'par', 'bitgen'];
export const IMPL_IDS = ['synth', 'translate', 'map', 'par', 'impl', 'bitgen', 'postsynth', 'posttrans', 'postmap', 'postpar', 'pin2ucf', 'xpwr', 'trce', 'fpgaview'];

// a run is the chain up to its last step (a list without Map maps in its Place & Route: open-steps.js orderSteps)
const CHAIN = ['synth', 'translate', 'map', 'par', 'bitgen'];
const upTo = step => CHAIN.slice(0, CHAIN.indexOf(step) + 1);

// the tree of the Xilinx flow, ISE's names. A node: `flow`, the steps it runs; `part`, a part of the interface's own
// (the Design Summary, the User Constraints, the Board Emulator); else what it runs is the action of its id; `optional`,
// not every source or interface has that action (the node is left out then).
const proc = (id, label, more = {}, children) => ({ id, label, ico: 'process', ...more, ...(children && { children }) });
const simModel = id => proc(id, EXTRA_STEPS[id], { optional: true });
const XILINX_TREE = [
  { part: 'summary' },
  { part: 'constraints' },
  proc('synth', 'Synthesize', { flow: upTo('synth') }, [
    proc('rtl', 'View RTL Schematic', { ico: 'schematic' }),
    proc('tech', 'View Technology Schematic', { ico: 'schematic' }),
    proc('check', 'Check Syntax'),
    proc('cmodel', 'View C Model', { optional: true }),
    simModel('postsynth'),
  ]),
  proc('impl', 'Implement Design', { flow: upTo('par') }, [
    proc('translate', 'Translate', { flow: upTo('translate') }, [simModel('posttrans')]),
    proc('map', 'Map', { flow: upTo('map') }, [simModel('postmap')]),
    proc('par', 'Place & Route', { flow: upTo('par') }, [
      proc('trce', EXTRA_STEPS.trce),
      proc('xpwr', EXTRA_STEPS.xpwr),
      simModel('postpar'),
      proc('pin2ucf', EXTRA_STEPS.pin2ucf),
      proc('fpgaview', EXTRA_STEPS.fpgaview, { ico: 'chip' }),
    ]),
  ]),
  proc('bitgen', 'Generate Programming File', { flow: upTo('bitgen') }),
  // (no Try it: the device's menu's and the toolbar's, not the Implementation tab's, #8444; a row here before, #8051)
  proc('config', 'Configure Target Device', { ico: 'impact' }, [
    proc('impact', 'Manage Configuration Project (iMPACT)', { ico: 'impact' }),
    // the logic analyzer (#3176: the Silinx toolchain's, which inserts its core at Implement; ISE's tree has ChipScope)
    proc('capture', 'Analyze Design Using the Logic Analyzer', { ico: 'wave' }, [
      proc('capture-settings', 'Logic Analyzer Settings', { ico: 'process' }),
      proc('capture-view', 'View the Last Capture', { ico: 'wave' }),
    ]),
  ]),
];
/** A tree with the nodes `absent` left out and the nodes `change` ({ id: fields }) changed. */
function treeOf(absent, change = {}) {
  const conv = n => {
    if (absent.includes(n.id)) return null;
    return { ...n, ...change[n.id], ...(n.children && { children: n.children.map(conv).filter(Boolean) }) };
  };
  return XILINX_TREE.map(conv).filter(Boolean);
}
const SILINX_TIP = 'Silinx toolchain (no ISE)';
const SILINX_CHANGE = { synth: { label: OPEN_SYNTH, title: SILINX_TIP }, impl: { title: SILINX_TIP }, bitgen: { title: SILINX_TIP } };

// The tasks of a lab session (#782): every tool's so far. step: the design-flow button of the Silinx toolbar (web/js/menus.js,
// data-step); action: its name; dots: the processes that say the task's state; page: a page of Design's side panel, not a
// task of the task bar (Implement's, #8388).
const LAB_TASKS = [
  // (the first task is Design, its id 'edit' kept: the kept state, the documents; 'Projetar' in Portuguese, #1046, #4953)
  { id: 'edit', label: 'Design', step: 'check', action: 'Check', hint: 'Open a source from the Design panel.', dots: ['check'] },   // (no Check here: Check Design is under the tree, #1349)
  // (Simulate a task no more, #8545: a page, the side panel's Simulation tab, between its Design and Implementation tabs; the
  // task bar's Simulate brings it forward)
  { id: 'sim', page: true, label: 'Simulate', step: 'simulate', action: 'Simulate', hint: 'Simulate the design: its waves open here.', dots: ['sim-check'] },
  // (Emulate a task no more, #8051: Try it runs a design on its board, from the Design pane, its toolbar and the bench)
  // (Implement a task no more, #8388: page, Design's Implementation tab, between its Design and Files tabs; a tool without
  // it has no such tab)
  { id: 'impl', page: true, label: 'Implement', step: 'implement', action: 'Implement', hint: 'Implement the design: synthesis, place & route and the programming file.', dots: ['synth', 'translate', 'map', 'par', 'bitgen'] },
];

// The log's lines, every tool's so far (run.sh's and the Silinx toolchain's): "ERROR:Tool:123 - msg", "WARNING:Tool - msg",
// "ERROR: msg", "WARNING: msg"; a step's start and end said by the markers.
export const MESSAGE_LINE = /^\s*(INTERNAL_ERROR|FATAL_ERROR|ERROR|WARNING|FATAL|CRITICAL WARNING)\s*:\s*(?:([A-Za-z][\w-]*(?::\d+)?)\s+-\s+)?(.*)$/i;
const LOG_MESSAGES = { line: MESSAGE_LINE, stepStart: '=== SILINX STEP', stepFailed: '=== SILINX FAILED', done: '=== SILINX DONE ===' };

// the back ends' lists of steps (the toolchain's open-steps.js XILINX_STEPS, open-flow-ice40.js ICE40_STEPS, open-flow-ecp5.js ECP5_STEPS, open-flow-gowin.js GOWIN_STEPS, open-flow-gatemate.js GATEMATE_STEPS: the same,
// test/tool-descriptors.test.js; the interface loads none of the toolchain behind them, #1678)
const step = (id, label, needs = []) => ({ id, label, needs });
const XILINX_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('posttrans', 'Generate Post-Translate Simulation Model', ['translate']),
  step('map', 'Map', ['translate']),
  step('postmap', 'Generate Post-Map Simulation Model', ['map']),
  step('par', 'Place & Route', ['map']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('postpar', 'Generate Post-Place & Route Simulation Model', ['par']),
  step('pin2ucf', 'Back-annotate Pin Locations', ['par']),
  step('xpwr', 'Generate Text Power Report', ['par']),
  step('bitgen', 'Generate Programming File', ['par']),
  step('prombit', 'Generate PROM File', ['par']),
  step('fpgaview', 'View Implemented Design (FPGA)', ['par']),
];
const ICE40_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('postpar', 'Generate Post-Place & Route Simulation Model', ['par']),
  step('bitgen', 'Generate Programming File - icepack', ['par']),
];
// (the 7-series', open-flow-xc7.js XC7_STEPS, #3146)
const XC7_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('postpar', 'Generate Post-Place & Route Simulation Model', ['par']),
  step('bitgen', 'Generate Programming File', ['par']),
];
const ECP5_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('postpar', 'Generate Post-Place & Route Simulation Model', ['par']),
  step('bitgen', 'Generate Programming File - ecppack', ['par']),
];
const GOWIN_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('postpar', 'Generate Post-Place & Route Simulation Model', ['par']),
  step('bitgen', 'Generate Programming File - gowin_pack', ['par']),
];
// (the GateMate's, open-flow-gatemate.js GATEMATE_STEPS, #2431)
const GATEMATE_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('bitgen', 'Generate Programming File - gmpack', ['par']),
];
// (the MachXO2's and MachXO3's, open-flow-machxo2.js MACHXO2_STEPS, #6184: no simulation models yet)
const MACHXO2_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('bitgen', 'Generate Programming File - ecppack', ['par']),
];
// (the Lattice Nexus's, open-flow-nexus.js NEXUS_STEPS, #9212: the post-synthesis simulation model only)
const NEXUS_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('postsynth', 'Generate Post-Synthesis Simulation Model'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('bitgen', 'Generate Programming File - prjoxide', ['par']),
];
// (the Cyclone V's, open-flow-mistral.js MISTRAL_STEPS, #5377: nextpnr-mistral writes the .rbf)
const MISTRAL_STEPS = [
  step('synth', 'Synthesize - Yosys'),
  step('translate', 'Translate', ['synth']),
  step('par', 'Place & Route - nextpnr', ['translate']),
  step('trce', 'Generate Post-Place & Route Static Timing', ['par']),
  step('bitgen', 'Generate Programming File - nextpnr-mistral', ['par']),
];
const withProducts = (steps, products) => steps.map(s => ({ ...s, produces: products[s.id] || [] }));

// a tool's constraints format: { format, ext, label } (the formats' registry's, #6070)
const formatOf = id => { const f = constraintsFormat(id); return { format: f.id, ext: f.ext, label: f.label }; };
const [UCF, PCF, LPF, CST, CCF, XDC, QSF, PDC] = ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc', 'qsf', 'pdc'].map(formatOf);

/** The Silinx toolchain on the Xilinx families: ISE's steps and names, Yosys its synthesis. */
export const SILINX = {
  id: 'silinx', name: 'Silinx toolchain', open: true,
  steps: withProducts(XILINX_STEPS, {
    synth: ['open/{top}.json', 'open/{top}_stat.txt'], postsynth: ['netgen/synthesis/{top}_synthesis.vhd'],
    posttrans: ['netgen/translate/{top}_translate.vhd'], postmap: ['netgen/map/{top}_map.vhd'], postpar: ['netgen/par/{top}_timesim.vhd'],
    par: ['open/placed.xdl', 'open/routed.xdl'], trce: ['open/timing.txt', 'open/paths.json'],
    pin2ucf: ['{top}_pins.ucf'], xpwr: ['{top}.pwr'], bitgen: ['{top}.bit'], prombit: ['{top}_prom.bit'],
  }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'placed', label: 'Placed Design (XDL)', step: 'par', file: 'open/placed.xdl' },
    { id: 'routed', label: 'Routed Design (XDL)', step: 'par', file: 'open/routed.xdl' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: UCF,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'impact', title: 'iMPACT', target: 'jtag', file: '{top}.bit', prom: '{top}_prom.bit' },
  tree: treeOf([], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the iCE40 (#2295), with nextpnr and icepack: nextpnr maps in its Place & Route, its report gives
 *  the timing, and the simulation models, the views and the wizards of the UCF read Xilinx's cells. */
export const SILINX_ICE40 = {
  id: 'silinx-ice40', name: 'Silinx toolchain (iCE40)', open: true,
  steps: withProducts(ICE40_STEPS, {
    synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.asc', 'open/routed.json', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.bin'],
    postsynth: ['netgen/synthesis/{top}_synthesis.v'], postpar: ['netgen/par/{top}_timesim.v'],
  }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (ASC)', step: 'par', file: 'open/routed.asc' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: PCF,
  messages: LOG_MESSAGES,
  // (#2298: no JTAG chain and no PROM; the .bin written into the board's SPI flash: openFPGALoader in the local server, WebUSB
  // in the browser edition; the page web/js/program-open.js, as the ECP5's and the Gowin's)
  program: { process: 'config', page: 'program-open', title: 'Program Flash', target: 'spi-flash', file: '{top}.bin' },
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'pin2ucf', 'fpgaview', 'tech', 'capture'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the 7-series (#3146, an experimental family: the Artix-7 of the Basys 3), with nextpnr and the bitstream
 *  from its FASM: nextpnr maps in its Place & Route, its timing is nextpnr's estimate; the Post-Synthesis and Post-Place & Route simulation
 *  models (#4362: Yosys's netlist of UNISIM's cells, nextpnr's routed design made of them again), no views of the routed design; Emulate, the board's emulator on the HDL and the XDC's pins (#3704); the board programmed as Vivado's .bit is (iMPACT's page).
 *  The local server's only: the browser edition has NO_FLOW. */
export const SILINX_XC7 = {
  id: 'silinx-xc7', name: 'Silinx toolchain (7-series, on trial)', open: true,
  steps: withProducts(XC7_STEPS, {
    synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.fasm', 'open/routed.json', 'open/nextpnr-report.json'], trce: ['open/timing.txt'], bitgen: ['{top}.bit'],
    postsynth: ['netgen/synthesis/{top}_synthesis.v'], postpar: ['netgen/par/{top}_timesim.v'],
  }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (FASM)', step: 'par', file: 'open/routed.fasm' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: XDC,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'impact', title: 'iMPACT', target: 'jtag', file: '{top}.bit' },
  // (the logic analyzer: Implement inserts its core with a BSCANE2, #3767)
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'pin2ucf', 'fpgaview', 'tech'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the ECP5 (#2302), with nextpnr-ecp5 and ecppack (Project Trellis): as the iCE40's, its bitstream
 *  ecppack's .bit, loaded into the FPGA's SRAM by Configure Target Device (#2298: no JTAG chain, the board's); Emulate on the
 *  LPF's pins (#3704). */
export const SILINX_ECP5 = {
  id: 'silinx-ecp5', name: 'Silinx toolchain (ECP5)', open: true,
  steps: withProducts(ECP5_STEPS, {
    synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.config', 'open/routed.json', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.bit'],
    postsynth: ['netgen/synthesis/{top}_synthesis.v'], postpar: ['netgen/par/{top}_timesim.v'],
  }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (Trellis configuration)', step: 'par', file: 'open/routed.config' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: LPF,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.bit' },
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'pin2ucf', 'fpgaview', 'tech', 'capture'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the Gowin (#2303), with nextpnr-himbaechel-gowin (Project Apicula) and gowin_pack (Silinx's port of
 *  Apicula's): its bitstream the .fs, loaded into the FPGA's SRAM by Configure Target Device (#2298); Emulate on the CST's pins
 *  (#3704). */
export const SILINX_GOWIN = {
  id: 'silinx-gowin', name: 'Silinx toolchain (Gowin)', open: true,
  steps: withProducts(GOWIN_STEPS, { synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.json', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.fs'],
    postsynth: ['netgen/synthesis/{top}_synthesis.v'], postpar: ['netgen/par/{top}_timesim.v'] }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (nextpnr JSON)', step: 'par', file: 'open/routed.json' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: CST,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.fs' },
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'pin2ucf', 'fpgaview', 'tech', 'capture'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the GateMate (#2431), with nextpnr-himbaechel-gatemate and gmpack (Project Peppercorn): as the ECP5's,
 *  its bitstream gmpack's .bit, its post-synthesis model Yosys's netlist; its board not programmed from Silinx (openFPGALoader's, no GateMate's JTAG in Silinx: no
 *  Configure Target Device); Emulate on the CCF's pins (#3704). */
export const SILINX_GATEMATE = {
  id: 'silinx-gatemate', name: 'Silinx toolchain (GateMate)', open: true,
  steps: withProducts(GATEMATE_STEPS, { synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.cfg', 'open/routed.json', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.bit'],
    postsynth: ['netgen/synthesis/{top}_synthesis.v'] }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (Peppercorn configuration)', step: 'par', file: 'open/routed.cfg' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: CCF,
  messages: LOG_MESSAGES,
  program: null,
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'postpar', 'pin2ucf', 'fpgaview', 'tech', 'config'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the MachXO2 and the MachXO3 (#6184), with nextpnr-machxo2 and ecppack (Project Trellis): as the
 *  ECP5's, its bitstream ecppack's .bit, loaded into the FPGA's SRAM by Configure Target Device (#6200: openFPGALoader on the
 *  local server, WebUSB in the browser edition); no simulation models yet (no models of its cells); Emulate on the LPF's pins (#3704). */
export const SILINX_MACHXO2 = {
  id: 'silinx-machxo2', name: 'Silinx toolchain (MachXO2 / MachXO3)', open: true,
  steps: withProducts(MACHXO2_STEPS, { synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.config', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.bit'] }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (Trellis configuration)', step: 'par', file: 'open/routed.config' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: LPF,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.bit' },
  tree: treeOf(['map', 'xpwr', 'postsynth', 'posttrans', 'postmap', 'postpar', 'pin2ucf', 'fpgaview', 'tech', 'capture'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the Lattice Nexus, the CrossLink-NX and the Certus-NX (#9212), with nextpnr-nexus and Project Oxide's
 *  prjoxide: as the MachXO2's, its bitstream prjoxide's .bit, its constraints Lattice Radiant's PDC; its .bit loaded into
 *  the FPGA's SRAM by Configure Target Device (openFPGALoader on the local server, WebUSB in the browser edition); its Post-Synthesis simulation model only; Emulate on the PDC's pins (#3704). */
export const SILINX_NEXUS = {
  id: 'silinx-nexus', name: 'Silinx toolchain (CrossLink-NX / Certus-NX)', open: true,
  steps: withProducts(NEXUS_STEPS, { synth: ['open/{top}.json', 'open/{top}_stat.txt'], postsynth: ['netgen/synthesis/{top}_synthesis.v'], par: ['open/routed.fasm', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.bit'] }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'routed', label: 'Routed Design (Project Oxide FASM)', step: 'par', file: 'open/routed.fasm' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: PDC,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.bit' },
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'postpar', 'pin2ucf', 'fpgaview', 'tech', 'capture'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** An experimental family's (#3142): its constraints (XDC) and the design's checks, no implementation, no programming yet:
 *  no step, no report, and the tasks without Implement; Try it, which needs no flow (the HDL on the board's pins, #3704),
 *  the device's menu's (no row of the tree since #8444). */
export const NO_FLOW = {
  id: 'no-flow', name: 'No implementation flow yet (experimental family)', open: false,
  steps: [], reports: [],
  constraints: XDC,
  messages: LOG_MESSAGES,
  program: null,
  tree: [{ part: 'summary' }, { part: 'constraints' }, proc('rtl', 'View RTL Schematic', { ico: 'schematic' }), proc('check', 'Check Syntax')],
  tasks: LAB_TASKS.filter(t => t.id !== 'impl'),
};
/** The Intel families' (#5376): NO_FLOW's, their constraints QSF. */
const NO_FLOW_QSF = { ...NO_FLOW, constraints: QSF };
/** An ISE family's device the Silinx toolchain does not implement (the Spartan-3, the Virtex-5…, #6940): NO_FLOW's, its
 *  constraints UCF; XST implemented it alone, which Silinx no longer runs. */
const NO_FLOW_UCF = { ...NO_FLOW, name: 'No implementation flow (Xilinx ISE\'s XST no more)', constraints: UCF };

/** A design and simulation project's (#3780, core/project-devices.js: no FPGA): no flow, no constraints, no board, no programming;
 *  its tree Check Syntax alone (#7892: its HDL shown), its tasks Design and Simulate. */
export const DESIGN_ONLY = {
  id: 'design-only', name: 'Design and simulation only (no FPGA)', open: false,
  steps: [], reports: [],
  constraints: null,
  messages: LOG_MESSAGES,
  program: null,
  tree: [proc('check', 'Check Syntax')],
  // (every task, #8129: nothing hidden by what the bench holds; an FPGA's items there disabled with the reason, web/js/device-menu.js)
  tasks: LAB_TASKS,
};

/** AMD Vivado on the 7-series (#1649, server/vivado.js): ISE's step names, each a Vivado command (synth_design, opt_design as
 *  Map, place_design and route_design, report_timing_summary, report_io, report_power, write_bitstream), no simulation models,
 *  no technology schematic, no FPGA view; its reports Vivado's; the board programmed with openFPGALoader (iMPACT's page);
 *  Emulate, the board's emulator on the HDL and the XDC's pins (#3704). The local server's only: the browser edition has NO_FLOW. */
export const VIVADO = {
  id: 'vivado', name: 'AMD Vivado', open: false,
  steps: withProducts([step('synth', 'Synthesize - Vivado'), step('translate', 'Translate', ['synth']), step('map', 'Map', ['translate']), step('par', 'Place & Route', ['map']),
    step('trce', EXTRA_STEPS.trce, ['par']), step('pin2ucf', EXTRA_STEPS.pin2ucf, ['par']), step('xpwr', EXTRA_STEPS.xpwr, ['par']), step('bitgen', 'Generate Programming File', ['par'])], {
    synth: ['post_synth.dcp', '{top}_synth_util.rpt'], map: ['post_opt.dcp'], par: ['post_route.dcp', '{top}_route.rpt', '{top}_drc.rpt', '{top}_util.rpt'],
    trce: ['{top}_timing.rpt'], pin2ucf: ['{top}_io.rpt'], xpwr: ['{top}_power.rpt'], bitgen: ['{top}.bit'],
  }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Utilization Report', step: 'synth', file: '{top}_synth_util.rpt' },
    { id: 'map', label: 'Utilization Report', step: 'par', file: '{top}_util.rpt' },
    { id: 'par', label: 'Route Status Report', step: 'par', file: '{top}_route.rpt' },
    { id: 'drc', label: 'DRC Report', step: 'par', file: '{top}_drc.rpt' },
    { id: 'timing', label: 'Timing Summary Report', step: 'trce', file: '{top}_timing.rpt' },
  ],
  constraints: XDC,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'impact', title: 'iMPACT', target: 'jtag', file: '{top}.bit' },
  tree: treeOf(['tech', 'postsynth', 'posttrans', 'postmap', 'postpar', 'fpgaview', 'capture'], { synth: { label: 'Synthesize - Vivado', title: 'AMD Vivado' }, impl: { title: 'AMD Vivado' }, bitgen: { title: 'AMD Vivado' } }),
  tasks: LAB_TASKS,
};

/** The Silinx toolchain on the Cyclone V (#5377), with nextpnr-mistral (the Mistral project's database), its parts of Mistral's e50f
 *  and sx120f: as the GateMate's, its bitstream nextpnr-mistral's .rbf, which openFPGALoader loads into the board's FPGA (#5379); no
 *  simulation models (no models of the MISTRAL_ cells yet); Emulate on the QSF's pins. On the local server when the project's
 *  synthesis tool is Silinx, and in the browser edition. */
export const SILINX_MISTRAL = {
  id: 'silinx-mistral', name: 'Silinx toolchain (Cyclone V)', open: true,
  steps: withProducts(MISTRAL_STEPS, { synth: ['open/{top}.json', 'open/{top}_stat.txt'], par: ['open/routed.rbf.b64', 'open/routed.json', 'open/nextpnr-report.json'], trce: ['open/timing.txt', 'open/paths.json'], bitgen: ['{top}.rbf'] }),
  reports: [
    { id: 'synthesis', label: 'Synthesis Report (Yosys)', step: 'synth', file: 'open/{top}_stat.txt' },
    { id: 'timing', label: 'Static Timing Report', step: 'trce', file: 'open/timing.txt' },
  ],
  constraints: QSF,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.rbf' },
  tree: treeOf(['map', 'xpwr', 'posttrans', 'postmap', 'postsynth', 'postpar', 'pin2ucf', 'fpgaview', 'tech', 'capture'], SILINX_CHANGE),
  tasks: LAB_TASKS,
};

/** Intel Quartus Prime on the Intel FPGAs (#5378, server/quartus.js): ISE's step names, each a Quartus tool (quartus_map as the
 *  synthesis, quartus_fit as Place & Route, quartus_sta as the timing, quartus_asm as the programming file, the .sof); no simulation
 *  models, no technology schematic, no FPGA view; its reports Quartus's summaries; the board's FPGA loaded with the .rbf quartus_cpf makes
 *  of the .sof (the MAX 10's: an .svf, QUARTUS_SVF), by openFPGALoader over its USB-Blaster (#5379); Emulate on the QSF's pins. The local server's only: the browser edition has NO_FLOW_QSF. */
const QUARTUS = {
  id: 'quartus', name: 'Intel Quartus Prime', open: false,
  steps: withProducts([step('synth', 'Synthesize - Quartus'), step('par', 'Place & Route', ['synth']), step('trce', EXTRA_STEPS.trce, ['par']), step('bitgen', 'Generate Programming File', ['par'])], {
    synth: ['output_files/{top}.map.summary'], par: ['output_files/{top}.fit.summary'], trce: ['output_files/{top}.sta.summary'], bitgen: ['output_files/{top}.sof', '{top}.rbf'],
  }),
  reports: [
    { id: 'synthesis', label: 'Analysis & Synthesis Report', step: 'synth', file: 'output_files/{top}.map.rpt' },
    { id: 'map', label: 'Fitter Report', step: 'par', file: 'output_files/{top}.fit.rpt' },
    { id: 'timing', label: 'Timing Analyzer Report', step: 'trce', file: 'output_files/{top}.sta.rpt' },
  ],
  constraints: QSF,
  messages: LOG_MESSAGES,
  program: { process: 'config', page: 'program-open', title: 'Program FPGA', target: 'sram', file: '{top}.rbf' },
  tree: treeOf(['tech', 'postsynth', 'translate', 'map', 'xpwr', 'postpar', 'pin2ucf', 'fpgaview'],
    { synth: { label: 'Synthesize - Quartus', title: 'Intel Quartus Prime' }, impl: { title: 'Intel Quartus Prime' }, bitgen: { title: 'Intel Quartus Prime' } }),
  tasks: LAB_TASKS,
};

/** The MAX 10's (#5379): its SRAM loaded only as an SVF. */
const QUARTUS_SVF = { ...QUARTUS, steps: QUARTUS.steps.map(s => (s.id === 'bitgen' ? { ...s, produces: ['output_files/{top}.sof', '{top}.svf'] } : s)),
  program: { ...QUARTUS.program, file: '{top}.svf' } };

// (the tools that implement with every task of a lab session: NO_FLOW's, VIVADO's and SILINX_XC7's are some of theirs)
export const TOOLS = [SILINX, SILINX_ICE40];
// the Silinx toolchain's back ends, by their ids: a family's is its row's `tool` (core/device-classes.js, #7899)
const OPEN_TOOLS = Object.fromEntries([SILINX, SILINX_ICE40, SILINX_XC7, SILINX_ECP5, SILINX_GOWIN, SILINX_GATEMATE, SILINX_MACHXO2, SILINX_NEXUS, SILINX_MISTRAL].map(t => [t.id, t]));
const openTool = device => OPEN_TOOLS[familyTool(deviceFamily(device))] || SILINX;
/** The tool of a project device: a 7-series one's AMD Vivado on the local server (#1649), or the Silinx toolchain there when
 *  `open` (the project's synthesis tool Silinx, #3146), and always in the browser edition (`standalone`, #3143), the Artix-7's
 *  only: a Vivado-only family's (the Kintex-7, the Spartan-7's but the XC7S50, #3895, #6842) none there; another experimental family's
 *  none yet; `iseOnly`, an ISE family's device the Silinx toolchain does not implement (core/family-profile.js iseOnlyDevice,
 *  #6940), none; the others the Silinx toolchain, its back end by the family (Xilinx ISE's no more, #6940); a project with no device on its
 *  bench (`noDevice`, #3780, #7892) DESIGN_ONLY whatever its device; an Intel device's Intel Quartus Prime on the local server (#5378), a
 *  Cyclone V part of nextpnr-mistral's the Silinx toolchain when `open` and in the browser edition (#5377). */
export const toolOf = (device, open, { standalone = false, noDevice = false, iseOnly = false } = {}) => (noDevice ? DESIGN_ONLY
  : vivadoDevice(device) ? (!openFlowDevice(device) ? (standalone ? NO_FLOW : VIVADO) : open || standalone ? openTool(device) : VIVADO)
  : quartusDevice(device) ? (openFlowDevice(device) && (open || standalone) ? openTool(device) : standalone ? NO_FLOW_QSF : bitstreamExtOf(device) === '.svf' ? QUARTUS_SVF : QUARTUS)
  : experimentalDevice(device) ? (constraintsFormatOf(device) === 'qsf' ? NO_FLOW_QSF : NO_FLOW)
  : iseOnly ? NO_FLOW_UCF : openTool(device));

/** Every tool's tasks, in their order: the kept state's and the switchers'. */
export const allTasks = (tools = TOOLS) => [...new Map(tools.flatMap(t => t.tasks).map(t => [t.id, t])).values()];
export const hasTask = (tool, id) => tool.tasks.some(t => t.id === id);
/** The tasks of the task bar (#8388): every tool's tasks but the pages of the side panel (Implement's, #8388; Simulate's, #8545):
 *  Design's alone. */
export const barTasks = (tools = TOOLS) => allTasks(tools).filter(t => !t.page);
/** The simulation models a tool generates, its tree's (#3704: the emulator's models, none in the flows with no netgen):
 *  ['postsynth', 'posttrans', 'postmap', 'postpar'] or some of them. */
export const simModelsOf = (tool) => {
  const ids = new Set(), walk = ns => ns.forEach(n => { if (n.id) ids.add(n.id); if (n.children) walk(n.children); });
  walk(tool.tree);
  return ['postsynth', 'posttrans', 'postmap', 'postpar'].filter(id => ids.has(id));
};

/** The steps a run of the process `id` of a tool's tree runs (#4751: the MCP server's run_process, as the interface's
 *  process): its own flow, else its parent's flow and then itself (a step of its own, EXTRA_STEPS', after its stage: a
 *  simulation model, the timing, the power, the pins); null when the tree has no such process or it runs no step. */
export function processSteps(tool, id) {
  const find = (ns, flow) => {
    for (const n of ns) {
      if (n.id === id) return n.flow || (flow && EXTRA_STEPS[id] ? [...flow, id] : null);
      const r = n.children && find(n.children, n.flow || flow);
      if (r !== undefined) return r;
    }
    return undefined;
  };
  return find(tool.tree, null) ?? null;
}

/**
 * The process tree of a tool: its descriptor's nodes with what they run.
 * parts: the interface's own ({ summary, constraints }: process definitions); actions: { <id>: run } of the nodes
 * with neither `flow` nor `part`; runFlow(steps): what a `flow` node runs. A node with no action throws, but an `optional` one.
 */
export function buildProcesses(tool, { parts = {}, actions = {}, runFlow }) {
  const conv = ({ part, flow, optional, children, ...n }) => {
    if (part) return parts[part];
    const run = flow ? () => runFlow(flow) : actions[n.id];
    if (!run) { if (optional) return null; throw new Error(`${tool.id}: no action for the process ${n.id}`); }
    return { ...n, run, ...(children && { children: children.map(conv).filter(Boolean) }) };
  };
  return tool.tree.map(conv).filter(Boolean);
}

// ---- an FPGA's rows on the Implementation tab (#11281, the maintainer's rule: a device has the same list alone on the bench or
// beside others, made by this one function)

/** The rows a device of a bench of several does not have yet, by their id: the part of #11281 that brings each. */
export const OWED_ROWS = { translate: 2, map: 2, pin2ucf: 2, capture: 4, 'capture-settings': 4, 'capture-view': 4 };
// a module's source's, ports' or models' processes, left out of a Zynq's with no module of its own (#9657)
const MODULE_ROWS = new Set(['pins', 'rtl', 'check', 'cmodel', 'pin2ucf', 'capture', 'capture-settings', 'capture-view', 'postsynth', 'posttrans', 'postmap', 'postpar']);
// the steps' reports, under their step (#5632): [the row, its label, its step's row, the tool's report]
const REPORT_ROWS = [['synrep', 'View Synthesis Report', 'synth', 'synthesis'], ['timrep', 'View Static Timing Report', 'impl', 'timing']];
/** The id of the device `node`'s row `id` (its mark's too), the row's own for a device alone (`node` null). A row's id may have a
 *  hyphen, a device's has none (core/ident.js isName): what follows the last one is the device's. */
export const rowId = (id, node = null) => (node == null ? id : `impl-${id}-${node}`);

/**
 * An FPGA's rows on the Implementation tab: its tool's tree (buildProcesses: `parts`, `actions`, `runFlow` as there) with its
 * steps' reports (`report(label, r)` opens the tool's report `r`). `node`: the device's id on a bench of several, null alone;
 * `module` false: a Zynq's with no module of its own; `mark(id)`: a row's state (a bench's device's), its `status`.
 */
export function fpgaRows(tool, { parts, actions, runFlow, report, node = null, module = true, mark = null }) {
  const reports = Object.fromEntries(REPORT_ROWS.flatMap(([id, label, , of]) => {
    const r = tool.reports.find(x => x.id === of);
    return r ? [[id, { id, label, ico: 'summary', run: () => report(label, r) }]] : [];
  }));
  const conv = p => {
    if (!module && MODULE_ROWS.has(p.id)) return [];
    if (node != null && OWED_ROWS[p.id]) return [];
    const own = REPORT_ROWS.filter(([id, , step]) => step === p.id && reports[id]).map(([id]) => reports[id]);
    const kids = p.children || own.length ? [...(p.children || []), ...own].flatMap(conv) : null;
    return [{ ...p, id: rowId(p.id, node), ...(kids ? { children: kids } : {}), ...(mark ? { status: mark(p.id) } : {}) }];
  };
  return buildProcesses(tool, { parts, actions, runFlow }).flatMap(conv);
}

const RANK = { ok: 0, warn: 1, err: 2 };
/** The worst of some marks ('ok', 'warn', 'err'). */
export const worstMark = (...xs) => xs.filter(Boolean).reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');
/** The steps' marks a build's reports say (build/reports.json's shape): { synth, translate, map, par, impl, bitgen }. */
export function reportMarks(rep) {
  const sum = rep?.summary, out = {}, w = n => (n ? 'warn' : 'ok');
  if (!sum) return out;
  if (sum.synthesized) out.synth = w(rep.synthesis?.warnings);
  if (sum.mapped) { out.translate = 'ok'; out.map = w((rep.map?.utilization || []).find(u => /warnings/i.test(u.name))?.used); }
  if (sum.routed) { out.par = sum.timingMet === false ? 'warn' : 'ok'; out.impl = worstMark(out.translate, out.map, out.par); }
  if (sum.bitstream) out.bitgen = 'ok';
  return out;
}
/** The mark of a bench's device's row: `now` this session's, `built` its build's reports' (reportMarks), `state` its build plan's
 *  ('up to date', 'out of date'…): a run's while it runs; an older failure gone once its build is up to date; a done one out
 *  of date with its build. */
export function deviceMark(now, built, state) {
  if (now === 'running') return now;
  const m = state === 'up to date' && built && ['err', 'stale'].includes(now) ? built : now || built;
  return state === 'out of date' && ['ok', 'warn'].includes(m) ? 'stale' : m || null;
}

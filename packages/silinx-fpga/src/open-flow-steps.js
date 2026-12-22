// Silinx toolchain - the open back ends' parts and steps, data alone (#5093): what the IDE's family profiles
// (core/family-profile.js) read at the page's start, without the back ends' flows (open-flow-<family>.js re-exports them).
import { FAMILY_INFO } from './family.js';

// (open-flow-ice40.js)
/** The iCE40's parts, as nextpnr-ice40 names them (its --<part> option): ice40up5k, ice40hx8k… */
export const ICE40_PARTS = ['lp384', 'lp1k', 'lp4k', 'lp8k', 'hx1k', 'hx4k', 'hx8k', 'up3k', 'up5k', 'u1k', 'u2k', 'u4k'];

/** The iCE40's steps, as runFlow runs them (open-steps.js XILINX_STEPS' shape). */
export const ICE40_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  // (the simulation models, #2299: Yosys's netlist and nextpnr's routed design, core/flow-models-nextpnr.js)
  { id: 'postsynth', label: 'Generate Post-Synthesis Simulation Model', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'postpar', label: 'Generate Post-Place & Route Simulation Model', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - icepack', needs: ['par'] },
];

// (open-flow-ecp5.js)
/** The ECP5's parts as nextpnr-ecp5 names them (its --<part> option), by Lattice's names: lfe5u-85f -> 85k, lfe5um5g-45f -> um5g-45k. */
export const ECP5_PARTS = { 'lfe5u-12f': '12k', 'lfe5u-25f': '25k', 'lfe5u-45f': '45k', 'lfe5u-85f': '85k',
  'lfe5um-25f': 'um-25k', 'lfe5um-45f': 'um-45k', 'lfe5um-85f': 'um-85k', 'lfe5um5g-25f': 'um5g-25k', 'lfe5um5g-45f': 'um5g-45k', 'lfe5um5g-85f': 'um5g-85k' };

/** The ECP5's steps, as runFlow runs them (open-steps.js XILINX_STEPS' shape). */
export const ECP5_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  // (the simulation models, #2299: Yosys's netlist and nextpnr's routed design, core/flow-models-nextpnr.js)
  { id: 'postsynth', label: 'Generate Post-Synthesis Simulation Model', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'postpar', label: 'Generate Post-Place & Route Simulation Model', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - ecppack', needs: ['par'] },
];

// (open-flow-gowin.js)
/** The Gowin's parts, packages and speeds nextpnr-himbaechel-gowin takes: `${part}/${package}${speed}` -> its --device and family; vopts,
 *  nextpnr's --vopt options; pack, gowin_pack's (the GW5A-25A's SSPI pins as GPIO, as gowin_pack forces them, and its CPU pins: Apicula's
 *  Tang Primer 25K's; its READY and DONE pins too, the Dock's LEDs, as LiteX's ready_as_gpio and done_as_gpio, #6642). */
export const GOWIN_DEVICES = {
  'gw1nr-9c/qn88-6': { device: 'GW1NR-LV9QN88PC6/I5', family: 'GW1N-9C' },
  // (#6641: the Tang Nano 20K's, Apicula's GW2A-18C database)
  'gw2ar-18c/qn88-8': { device: 'GW2AR-LV18QN88C8/I7', family: 'GW2A-18C' },
  // (#6642: the Tang Primer 20K's)
  'gw2a-18c/pg256-8': { device: 'GW2A-LV18PG256C8/I7', family: 'GW2A-18C' },
  // (#6864: the Tang Primer 25K's)
  'gw5a-25a/mg121-1': { device: 'GW5A-LV25MG121NC1/I0', family: 'GW5A-25A', vopts: ['sspi_as_gpio'], pack: { sspi: true, cpu: true, ready: true, done: true } },
  // (#6961: the Tang Nano 4K's, Apicula's GW1NS-4 database)
  'gw1nsr-4c/qn48-6': { device: 'GW1NSR-LV4CQN48PC6/I5', family: 'GW1NS-4' },
  // (#6984: the Tang Nano 1K's, Apicula's GW1NZ-1 database; its READY and DONE pins as GPIO, on its header P4, as the Tang Primer
  // 25K's)
  'gw1nz-1/qn48-6': { device: 'GW1NZ-LV1QN48C6/I5', family: 'GW1NZ-1', pack: { ready: true, done: true } },
};
/** The Gowin's parts of nextpnr's chip databases here. */
export const GOWIN_PARTS = [...new Set(Object.keys(GOWIN_DEVICES).map(k => k.split('/')[0]))];

/** The Gowin's steps, as runFlow runs them. */
export const GOWIN_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  // (the simulation models, #2299, #4362: Yosys's netlist and nextpnr's routed design, core/flow-models-nextpnr.js)
  { id: 'postsynth', label: 'Generate Post-Synthesis Simulation Model', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'postpar', label: 'Generate Post-Place & Route Simulation Model', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - gowin_pack', needs: ['par'] },
];

// (open-flow-gatemate.js)
/** The GateMate's parts nextpnr-himbaechel-gatemate has a chip database for (YoWASP's package: the CCGM1A1 and CCGM1A2), by
 *  Silinx's names: its --device, the router it is routed by (null: nextpnr's, router2) and its options (--vopt). */
export const GATEMATE_PARTS = { ccgm1a1: { device: 'CCGM1A1', router: null, vopts: [] }, ccgm1a2: { device: 'CCGM1A2', router: 'router1', vopts: ['no-cpe-cp'] } };
/** The GateMate's steps, as runFlow runs them. */
export const GATEMATE_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  // (the post-synthesis simulation model, #2299: Yosys's netlist of the CC_ cells, core/flow-models-nextpnr.js; no post-place &
  // route one: nextpnr's routed design's CPEs are not modelled)
  { id: 'postsynth', label: 'Generate Post-Synthesis Simulation Model', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - gmpack', needs: ['par'] },
];

// (open-flow-machxo2.js)
/** The MachXO2's and MachXO3's parts nextpnr-machxo2 has a chip database for (YoWASP's package: the 1200 and the 6900 dies), by
 *  Silinx's names, with the packages it takes for each (#6184: every part, package and speed tried on its 0.11.825); its
 *  --device is the part, the speed, the package and the grade (LCMXO2-1200HC-4TG100C). */
export const MACHXO2_PARTS = {
  'lcmxo2-640uhc': ['tg144'], 'lcmxo2-1200hc': ['sg32', 'tg100', 'tg144', 'mg132'], 'lcmxo2-1200ze': ['uwg25', 'sg32', 'tg100', 'tg144', 'mg132'],
};
export const MACHXO3_PARTS = {
  'lcmxo3l-4300c': ['bg400'], 'lcmxo3lf-4300c': ['bg400'], 'lcmxo3l-6900c': ['bg256', 'bg324', 'bg400'], 'lcmxo3lf-6900c': ['bg256', 'bg324', 'bg400'],
  'lcmxo3lf-6900e': ['mg256', 'mg324'],
};
/** The MachXO2's and MachXO3's steps, as runFlow runs them (the ECP5's: Project Trellis's ecppack packs its bitstream; no
 *  simulation models yet: Silinx has no models of its cells, CCU2D, DP8KC, OSCH…). */
export const MACHXO2_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - ecppack', needs: ['par'] },
];

// (open-flow-nexus.js)
/** The Lattice Nexus's parts nextpnr-nexus has a chip database for (YoWASP's package: the LIFCL dies'), by Silinx's names, with
 *  the packages it takes for each (#9212: every part and package tried on its 0.11.825, scripts/nexus-measure.mjs --parts); its
 *  --device is the part, the speed, the package and the grade (LIFCL-40-9BG400C). The CrossLink-NX's (LIFCL), the Certus-NX's
 *  (LFD2NX: not its -17). */
export const CROSSLINKNX_PARTS = { 'lifcl-17': ['mg121', 'uwg72', 'sg72', 'bg256'], 'lifcl-40': ['mg121', 'sg72', 'bg256', 'mg289', 'bg400'] };
export const CERTUSNX_PARTS = { 'lfd2nx-40': ['mg121', 'bg196', 'bg256'] };
/** Their speed grades, nextpnr-nexus's every part's. */
export const NEXUS_SPEEDS = ['-7', '-8', '-9'];
/** The Lattice Nexus's steps, as runFlow runs them (prjoxide packs the bitstream from nextpnr-nexus's FASM). */
export const NEXUS_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  // (the post-synthesis simulation model, phase 4: Yosys's netlist of the Nexus's cells, core/flow-models-nextpnr.js; no
  // post-place & route one: nextpnr's routed design's OXIDE_ cells are not modelled)
  { id: 'postsynth', label: 'Generate Post-Synthesis Simulation Model', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - prjoxide', needs: ['par'] },
];

// (open-flow-mistral.js)
/** The Cyclone V's parts whose routing data @silinx/nextpnr-mistral has (Mistral's e50f: the E A2 / A4; its sx120f: the SE /
 *  SX / ST A5 / A6), by Silinx's part names: the family's openParts (family.js). */
export const MISTRAL_PARTS = FAMILY_INFO.cyclone5.openParts;

/** The Cyclone V's steps, as runFlow runs them: nextpnr-mistral's place and route writes the .rbf, Generate Programming File
 *  makes it the project's. */
export const MISTRAL_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File - nextpnr-mistral', needs: ['par'] },
];

// (open-flow-xc7.js)
/** The 7-series' steps, as runFlow runs them (open-steps.js XILINX_STEPS' shape): nextpnr packs in its Place & Route. */
export const XC7_STEPS = [
  { id: 'synth', label: 'Synthesize - Yosys', needs: [] },
  // (the simulation models, #4362, core/flow-models-nextpnr.js: the post-synthesis one Yosys's netlist of UNISIM's cells, the
  // post-place & route one nextpnr's routed design, its --write JSON, its sites' cells made UNISIM's again)
  { id: 'postsynth', label: 'Generate Post-Synthesis Simulation Model', needs: [] },
  { id: 'translate', label: 'Translate', needs: ['synth'] },
  { id: 'par', label: 'Place & Route - nextpnr', needs: ['translate'] },
  { id: 'trce', label: 'Generate Post-Place & Route Static Timing', needs: ['par'] },
  { id: 'postpar', label: 'Generate Post-Place & Route Simulation Model', needs: ['par'] },
  { id: 'bitgen', label: 'Generate Programming File', needs: ['par'] },
];

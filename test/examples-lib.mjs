// The example projects (examples/*): their sources, and the UCF Silinx's board pin assignment writes
// for them on a board (what the New Project wizard and Update Constraints do), for every device the
// examples run on.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, elaborate } from '../core/compile.js';
import { EXAMPLE_ORDER } from '../core/examples.js';
import { S3E_TARGETS, example } from '../scripts/example-project.mjs';

// (an example's project, its constraints and its targets' names: the tools' too, outside test/, #6371)
import { s3eHeaderWarnings } from './s3e-header-warnings.mjs';
export { S3E_TARGETS, targetName, example, exampleUcf, exampleProject } from '../scripts/example-project.mjs';
export { exampleDesign } from '../scripts/example-project.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLES = EXAMPLE_ORDER;   // gates-fpga, traffic-fpga, blinky-fpga, pong-fpga, stopwatch-fpga, clock-fpga, vga-fpga, isqrt-fpga, uart-fpga, micro80-fpga, lock-fpga, selftest-fpga
// the examples of the ISE records made before isqrt (#1966): the Spartan-6's night 1 (packages/silinx-fpga/research/s6/
// measured), XPower's fit (scripts/data/xpower-examples.json); isqrt, uart (#2537), micro80 (#2544) are checked against
// ISE in test/ise/examples.test.js (lock, #5111, and selftest, #7983, too)
export const ISE_RECORDED = EXAMPLES.filter(n => n !== 'isqrt-fpga' && n !== 'uart-fpga' && n !== 'micro80-fpga' && n !== 'lock-fpga' && n !== 'selftest-fpga');
export const S6_TARGETS = [{ board: 'nexys3' }, { board: 'atlys' }, { board: 'mimas-v2' }, { board: 'edge-spartan6' }];   // (the Mimas V2's XC6SLX9-2, #7066; the EDGE Spartan 6's in TQG144, #7364)
export const TARGETS = [...S3E_TARGETS, ...S6_TARGETS];
// the warnings of a board with fewer pins than the examples' ports (#7337): the Mimas V2's display has three digits, its
// fourth's enable (an<3>) on a header pin, as uart's rx (no serial pin of the FPGA's own): the board's constraints say so
const NO_PIN = (port, pin) => `WARNING: ${port}: the mimas-v2 has no pin for it; it is on the header pin ${pin} (the board's constraints)`;
export const BOARD_WARNINGS = {
  'mimas-v2': Object.fromEntries(['traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga', 'clock-fpga', 'isqrt-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga']
    .map(n => [n, [NO_PIN('an<3>', 'io_p6<0>')]]).concat([['uart-fpga', [NO_PIN('rx', 'io_p6<0>'), NO_PIN('an<3>', 'io_p6<1>')]]])),
  // (#8997: what the Starter Kit has no pin for, on its headers)
  's3e-starter': Object.fromEntries(EXAMPLES.map(n => [n, s3eHeaderWarnings(n).map(w => `WARNING: ${w}`)])),
};
/** The examples that do not meet their board's clock, each with its issue: exactly this constraint, needing about this period (ns),
 * as { 'mimas-v2': { 'micro80-fpga': { issue: '#9940', required: 10, port: 'clk', period: 10.69, within: 0.15 } } } was until #10332. */
const NOT_MET = {};
/**
 * The timing step's outcome of an example on a board, checked in its log's lines, and every warning it has, in order (the
 * board's, then the timing's): all constraints met, but for a NOT_MET one, whose warning must be there, alone and as
 * expected (notMet: the tests' own entries). That one met one day fails too: its entry is then taken out and its issue closed.
 */
export function expectedWarnings(name, board, lines, notMet = NOT_MET) {
  const warnings = BOARD_WARNINGS[board]?.[name] ?? [], known = notMet[board]?.[name];
  if (!known) return warnings;
  const { issue, required, port, period, within } = known;
  const missed = lines.filter(l => /not met/i.test(l) && !/^constraint /.test(l)), what = `${name} on the ${board}, ${issue}`;
  assert.ok(missed.length, `${what}: its constraint is met now: take its entry out of NOT_MET and close the issue`);
  const needs = +new RegExp(`^WARNING:Timing - constraint PERIOD ${required} ns on ${port} not met: the clock needs (\\d+\\.\\d{3}) ns$`).exec(missed[0])?.[1];
  assert.ok(needs > required && Math.abs(needs - period) <= within, `${what}: about ${period} ns expected: ${missed[0]}`);
  assert.deepEqual(missed.slice(1), ['1 constraint(s) not met.'], what);
  return [...warnings, missed[0]];
}
export const isNotMet = (name, board) => !!NOT_MET[board]?.[name];
// the examples the Spartan-6 builds: all of them since micro80's (its ALU's carry chain, #2638; the post-synthesis model of
// its distributed RAM, #2639; the bitstream of its two block RAMs, #2679), and selftest's since #7985 (its step counter's
// carry out and sum of one stage both leaving their slice beside a gate: both Maps make it a gate too)
export const S6_EXAMPLES = EXAMPLES;
// selftest-fpga's one warning in ISE on the Spartan-3E and the Spartan-3A (#8431): XST makes its mode register a state
// machine of four one-hot states and trims the fourth, the count's, left to `when others` (neither fsm_encoding "user",
// #8028, nor fsm_extract "no", #8326, kept it from it); the Spartan-6's XST does not. Expected by test/ise/examples.test.js
// and test/ise/xise-interop.test.js
export const SELFTEST_S3_ISE_WARNINGS = ['WARNING:Xst:2677 - Node <mode_3> of sequential type is unconnected in block <selftest>.'];
// ISE's one warning on the examples with the Atlys's eight switches (#10539): SW7 is on the DDR2's bank, at 1.8 V, the others
// at 3.3 V (#10522), so their UCF gives the bus sw two I/O standards, as the board has them. The line the ISE tests read; the
// bus's pins, which ISE lists under it, are not compared
export const ATLYS_SW_ISE_WARNINGS = ['WARNING:Place:838 - An IO Bus with more than one IO standard is found.'];
export const ATLYS_SW_EXAMPLES = ['isqrt-fpga', 'micro80-fpga', 'selftest-fpga'];
// the Spartan-3E Starter Kit (#8958, its XC3S500E-FG320, the Nexys2-500's part): the seven-segment display it has not on its
// headers J1, J2 and J4, its upper switches on its FX2 connector (#8997); built in test/examples-s3e-kit.test.js
export const S3E_KIT_TARGETS = [{ board: 's3e-starter' }];
export const targetsOf = name => (S6_EXAMPLES.includes(name) ? TARGETS : S3E_TARGETS);
// the iCE40's board (#2517): the examples on the iCEBreaker, the display and the switches on its Pmods; vga on its
// PmodVGA, a board of its own (icebreaker-vga). Its ports with no pin on the board, warned (btn<3>, led<5..7>…). The
// iCEstick (#6637, its HX1K): every example fits its 1280 LUTs; the display on its Pmod, the switches and the buttons on its
// headers J1 and J3, vga on the icestick-vga; only led<5..7> warned (its 5 LEDs). The UPduino v3 (#6638): its LEDs,
// switches, buttons and display on its headers (a breadboard, #10933), vga on the upduino-vga (#10936)
export const ICE40_TARGETS = [{ board: 'icebreaker' }, { board: 'icestick' }, { board: 'upduino' }];
/** The targets an example runs on: those of the list that build it. */
export const targetsFor = (name, targets) => targets.filter(t => !t.examples || t.examples.includes(name));
// the ECP5's board (#2302): the examples on the ULX3S (its 85F), the display on its GPIO header; vga on its header too, a
// board of its own (ulx3s-vga). Its ports with no pin on the board, warned (sw<4..7>). The OrangeCrab (#6639, its 25F): the
// display, LEDs, switches and buttons on its Feather headers' 20 pins, vga on the orangecrab-vga; led<3..7> warned (not
// traffic's nor isqrt's), selftest's sw<4..7> too: the others on pins the example leaves free (#10934). The Colorlight i5 (#6640, its 25F): the examples' LEDs on its extension board's Pmod P5, their
// display, switches, buttons and VGA on its other Pmods (#3709), every port on a pin, no warning
// The ULX3S's other sizes (#8958): its 12F, 25F and 45F, the same board and pins, every example built (the 12F's die the 25F's,
// its bitstream as long)
export const ECP5_TARGETS = [{ board: 'ulx3s' }, { board: 'orangecrab' }, { board: 'colorlight-i5' },
  { board: 'ulx3s', variant: '12f' }, { board: 'ulx3s', variant: '25f' }, { board: 'ulx3s', variant: '45f' }];
// the Gowin's board (#2303): the examples on the Tang Nano 9K, every port on a pin of its headers (nextpnr-himbaechel-gowin places
// none without one); vga on the tangnano9k-vga; to its .fs through gowin_pack (Silinx's port)
// The Tang Nano 20K (#6641, its GW2AR-18C): every example, vga on the tangnano20k-vga (#10936), the display's anodes on its
// J5 (#8770), its LEDs its own six then J5's, its switches and buttons on its headers J5 and J6 and its S1, S2 (micro80 since #6847).
// The Tang Primer 20K (#6642, its GW2A-18C): every port on its Dock's Pmods; vga on the tangprimer20k-vga. The Tang Primer 25K
// (#6642, its GW5A-25A): every port on its Dock's headers, vga on the tangprimer25k-vga (micro80 since #6847).
// The Tang Nano 4K (#6961, its GW1NSR-4C): every port on its headers P6 and P7 and its keys, vga on the tangnano4k-vga; not isqrt
// nor micro80 nor selftest (8 switches: 4 on its headers), nor uart (no UART on the board). The Tang Nano 1K (#6984, its GW1NZ-1): the same
// ones (stopwatch since #9541), on its headers P4 and P5 and its keys, the display's AN0..AN2 its RGB LED's lines; vga on the tangnano1k-vga
export const GOWIN_TARGETS = [{ board: 'tangnano9k' }, { board: 'tangnano20k' }, { board: 'tangprimer20k' },
  { board: 'tangprimer25k' },
  { board: 'tangnano4k', examples: EXAMPLES.filter(n => !['isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'selftest-fpga'].includes(n)) },
  { board: 'tangnano1k', examples: EXAMPLES.filter(n => !['isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'selftest-fpga'].includes(n)) }];
// the GateMate's board (#2431): the examples on Cologne Chip's evaluation board (its CCGM1A1), the LEDs, switches and buttons on
// its headers, the display on its Pmods; vga on the gatemate-evb-vga; to its .bit through nextpnr-himbaechel-gatemate and gmpack
export const GATEMATE_TARGETS = [{ board: 'gatemate-evb' }];
// the MachXO2's and MachXO3's boards (#6184): the examples on the STEP-MXO2 V1.1 (its LCMXO2-1200HC) and Lattice's MachXO3LF
// Starter Kit (its LCMXO3LF-6900C), the LEDs, switches, buttons and display on their headers; vga on the -vga boards; to their
// .bit through nextpnr-machxo2 and ecppack; the MachXO3L Starter Kit (#8958), the kit's variant with the LCMXO3L-6900C (NVCM)
export const MACHXO_TARGETS = [{ board: 'step-mxo2' }, { board: 'machxo3-sk' }, { board: 'machxo3-sk', variant: 'l' }];
// the Lattice Nexus's boards (#9212): the examples on Lattice's Certus-NX Versa (its LFD2NX-40-8BG256C: its own switches,
// buttons and UART, the rest on its Pmods) and CrossLink-NX Evaluation Board (its LIFCL-40-9BG400C), the LEDs,
// switches and buttons on its Raspberry Pi header JP5, the display and the UART on its Pmods; vga on the -vga board; to its .bit
// through nextpnr-nexus and prjoxide
export const NEXUS_TARGETS = [{ board: 'crosslink-nx-evn' }, { board: 'certus-nx-versa' }];
// the 7-series' boards (#3142): an experimental family, its constraints XDC; every example built by the Silinx toolchain
// (test/open-flow-xc7-server.test.js, #3147) and by Vivado (#1649); not in TARGETS (ISE's). The Arty A7's -35 and -100 (#6635):
// the examples' display, LEDs and switches the board lacks on its Pmods (#3709); built in test/open-flow-arty-a7-server.test.js. The Cmod A7-35T (#6636): the examples'
// display, LEDs, switches and buttons past its own on its DIP pins (#3709); built in test/open-flow-cmod-a7-server.test.js (its
// -15T's XC7A15T AMD Vivado's alone). The Spartan-7's XC7S50 boards (#6842): the Arty S7-50 (its 12 MHz oscillator), RealDigital's
// Boolean Board (-1) and Urbana (-2, its bank 35 at 2.5 V); built in test/open-flow-spartan7-server.test.js (the Arty S7-25's
// XC7S25 AMD Vivado's alone)
export const XC7_TARGETS = [{ board: 'basys3' }, { board: 'nexys-a7' }, { board: 'arty-a7', variant: '35' }, { board: 'arty-a7', variant: '100' }, { board: 'cmod-a7', variant: '35' },
  { board: 'arty-s7', variant: '50' }, { board: 'boolean' }, { board: 'urbana' }];
/** The Spartan-7's boards of XC7_TARGETS (#6842). */
export const SPARTAN7_BOARDS = ['arty-s7', 'boolean', 'urbana'];
// the Zynq-7000's boards (#4681, #4682): the Zybo Z7-20's and Z7-10's, the Arty Z7-20's and Z7-10's programmable logic (no processing system set up) through the
// Silinx toolchain's 7-series back end (#4680); the examples' display, LEDs and switches the board lacks on its Pmods
// (#3709); Vivado's builds too (VIVADO_TARGETS). The PYNQ-Z1's (#4692) are the Arty Z7-20's: the same part, the same
// constraints for every example (test/boards-pynq-z1.test.js), as the PYNQ-Z2's; the Cora Z7-10's its own, its pins others, and the Z7-07S's
// the Z7-10's on a part with fewer resources
export const ZYNQ_TARGETS = [{ board: 'zybo-z7', variant: '20' }, { board: 'zybo-z7', variant: '10' }, { board: 'arty-z7', variant: '20' },
  { board: 'arty-z7', variant: '10' }, { board: 'cora-z7', variant: '10' }, { board: 'cora-z7', variant: '07s' }];
// the boards of Vivado ML Standard's other 7-series (#3895): the Arty S7 (a Spartan-7), the Zybo Z7, the Arty Z7 and the PYNQ-Z1 (#4682, #4692, a
// Zynq-7000's PL); Vivado's
// (the Arty S7's -50 the Silinx toolchain's too, XC7_TARGETS, #6842; the Zybo Z7's: ZYNQ_TARGETS); the examples' display, LEDs and switches the boards lack on their Pmods (#3709);
// RealDigital's Boolean Board and Urbana (#6643, Spartan-7: the Silinx toolchain's too, XC7_TARGETS, #6842), the examples
// on their own display (DISP1), LEDs and switches, vga on their Pmods
export const VIVADO_TARGETS = [{ board: 'arty-s7' }, { board: 'zybo-z7' }, { board: 'arty-z7' }, { board: 'pynq-z1' }, { board: 'pynq-z2' }, { board: 'cora-z7' }, { board: 'boolean' }, { board: 'urbana' }];
// the Intel (Altera) boards (#5380): Terasic's DE boards, their constraints QSF, built by Intel Quartus Prime on the local server
// (#5378) and programmed with openFPGALoader (#5379); the examples' 4-digit display (seg, an, dp) on the GPIO header (an external
// display, as the other boards' Pmods), their HEX displays not used; their buttons the KEYs (active low: BTN_LOW)
export const INTEL_TARGETS = [{ board: 'de10-lite' }, { board: 'de0-cv' }, { board: 'de1-soc' }, { board: 'de10-nano' }, { board: 'de0-nano' }, { board: 'de2-115' }];
// the ones the Silinx toolchain builds too (#5377): the Cyclone V's of Mistral's database, through nextpnr-mistral
export const MISTRAL_TARGETS = [{ board: 'de0-cv' }, { board: 'de1-soc' }, { board: 'de10-nano' }];
/** The board an example runs on for a target: vga on the iCEBreaker with its PmodVGA, on the ULX3S with its VGA. */
const VGA_BOARDS = { 'certus-nx-versa': 'certus-nx-versa-vga', icebreaker: 'icebreaker-vga', icestick: 'icestick-vga', upduino: 'upduino-vga', ulx3s: 'ulx3s-vga', orangecrab: 'orangecrab-vga', tangnano9k: 'tangnano9k-vga', tangnano20k: 'tangnano20k-vga', tangprimer20k: 'tangprimer20k-vga', tangprimer25k: 'tangprimer25k-vga', tangnano4k: 'tangnano4k-vga', tangnano1k: 'tangnano1k-vga', 'gatemate-evb': 'gatemate-evb-vga', 'machxo3-sk': 'machxo3-sk-vga', 'step-mxo2': 'step-mxo2-vga', 'crosslink-nx-evn': 'crosslink-nx-evn-vga' };
export const exampleBoard = (name, t) => (name === 'vga-fpga' && VGA_BOARDS[t.board] ? { ...t, board: VGA_BOARDS[t.board] } : t);
// the simulated time an example's testbench may take (ps; 5 ms if not here): vga's looks at two whole frames
const SIM_TIME = { 'vga-fpga': 30e9 };

/** Runs an example's self-checking testbench in Silinx's simulator: { passed, log, now }.
 *  edit: { path: text } replaces sources (a mutated design: the testbench must then fail). */
export async function runTestbench(name, { until = SIM_TIME[name] || 5e9, edit = {} } = {}) {
  const { Simulator } = await import('../core/simulator.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const ex = example(name);
  const all = ex.sources.map(s => (s.path in edit ? { ...s, text: edit[s.path] } : s));
  const lib = compile([...primitiveSources(all), ...all]);
  const errs = lib.errors.filter(e => e.severity === 'error');
  if (errs.length) throw new Error(`${name}: ${errs.map(e => `${e.file}:${e.line} ${e.message}`).join('; ')}`);
  const des = elaborate(lib, ex.project.simTop);
  const eerr = des.diags.filter(e => e.severity === 'error');
  if (eerr.length) throw new Error(`${name}: ${eerr.map(e => `${e.file}:${e.line} ${e.message}`).join('; ')}`);
  const sim = new Simulator(des, { files: new Map(all.map(s => [s.path, s.text])) });
  for (const s of des.signals) s.wave = null;
  const chunk = until / 200;
  let st;
  for (let t = chunk; ; t += chunk) {
    st = sim.run(Math.min(t, until));
    if (st.finished || t >= until || sim.log.some(e => /Simulation finished OK|ERROR/.test(e.text))) break;
  }
  const log = sim.log.map(e => e.text);
  return { passed: log.some(l => /Simulation finished OK/.test(l)) && !log.some(l => /ERROR/.test(l)) && !sim.log.some(e => e.kind === 'error'), log, now: st.now, warnings: [...des.diags.filter(e => e.severity === 'warning').map(e => e.message), ...sim.log.filter(e => e.kind === 'warning').map(e => e.text)] };
}

/** An example as a project folder for a target (its board's device and UCF), in `into`. */
/** The Silinx toolchain's whole flow on a project folder, as the application runs it: the job. */
export async function silinxFlow(dir, project, steps = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen']) {
  const { createJob } = await import('../server/jobs.js');
  const { runOpenImplementation } = await import('../server/open-flow.js');
  const job = createJob('example', j => runOpenImplementation(j, { project, projectDir: dir, steps }));
  while (job.status === 'running') await new Promise(r => setTimeout(r, 200));
  return job;
}

/** The bench of the example `name` with its cables through no level shifter (#5498): their levels compared, its text. */
export function bareBench(name) {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', name, 'bench/bench.circ.json'), 'utf8'));
  return `${JSON.stringify({ ...m, cables: m.cables.map(({ shifter, ...c }) => c) }, null, 2)}\n`;
}

// The example projects (examples/*): their sources, and the UCF Silinx's board pin assignment writes
// for them on a board (what the New Project wizard and Update Constraints do), for every device the
// examples run on.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, elaborate } from '../core/compile.js';
import { boardAutoAssign } from '../packages/silinx-fpga/src/ucf.js';
import { boardConstraintsText } from '../packages/silinx-fpga/src/board-constraints.js';
import { constraintsExtOf } from '../packages/silinx-fpga/src/family.js';
import { resolveBoard } from '../server/devices.js';
import { EXAMPLE_ORDER } from '../core/examples.js';
import { isCSource, viewHdl } from '../core/view-hdl.js';
import { topForBoard } from '../core/board-generics.js';
import { synthesisSources } from '../core/translate-off.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLES = EXAMPLE_ORDER;   // gates-fpga, breadboard-fpga, traffic-fpga, blinky-fpga, pong-fpga, stopwatch-fpga, clock-fpga, vga-fpga, isqrt-fpga, uart-fpga, micro80-fpga, lock-fpga
// the examples of the ISE records made before isqrt (#1966): the Spartan-6's night 1 (packages/silinx-fpga/research/s6/
// measured), XPower's fit (test/fixtures/power); isqrt, uart (#2537), micro80 (#2544) and breadboard (#3901) are checked against
// ISE in test/ise/examples.test.js (lock, #5111, too)
// the examples whose HDL is generated from a digital circuit (#3901): the circuit is their drawing, their modules
// (an entity per IC, two models each) no schematic's; Convert to Schematic of a circuit is #3901's phase 4c
export const CIRCUIT_EXAMPLES = ['breadboard-fpga'];
export const HDL_EXAMPLES = EXAMPLES.filter(n => !CIRCUIT_EXAMPLES.includes(n));
export const ISE_RECORDED = EXAMPLES.filter(n => n !== 'breadboard-fpga' && n !== 'isqrt-fpga' && n !== 'uart-fpga' && n !== 'micro80-fpga' && n !== 'lock-fpga');
// the boards (and variants) of the devices of the Silinx toolchain: the examples run on all of them; the Spartan-3E's
// also through ISE (test/ise/examples.test.js, the power estimates), the Spartan-6's (#732, no variants; the Atlys's
// seven-segment display and VGA on its VHDCI connector) checked against ISE in packages/silinx-fpga/research/s6 so far
export const S3E_TARGETS = [
  { board: 'basys2', variant: '100' }, { board: 'basys2', variant: '250' },
  { board: 'nexys2', variant: '500' }, { board: 'nexys2', variant: '1200' },
];
export const S6_TARGETS = [{ board: 'nexys3' }, { board: 'atlys' }];
export const TARGETS = [...S3E_TARGETS, ...S6_TARGETS];
// the examples the Spartan-6 builds: all of them since micro80's (its ALU's carry chain, #2638; the post-synthesis model of
// its distributed RAM, #2639; the bitstream of its two block RAMs, #2679)
export const S6_EXAMPLES = EXAMPLES;
export const targetsOf = name => (S6_EXAMPLES.includes(name) ? TARGETS : S3E_TARGETS);
// the iCE40's board (#2517): the examples on the iCEBreaker, the display and the switches on its Pmods; vga on its
// PmodVGA, a board of its own (icebreaker-vga). Its ports with no pin on the board, warned (btn<3>, led<5..7>…)
export const ICE40_TARGETS = [{ board: 'icebreaker' }];
// the ECP5's board (#2302): the examples on the ULX3S (its 85F), the display on its GPIO header; vga on its header too, a
// board of its own (ulx3s-vga). Its ports with no pin on the board, warned (sw<4..7>)
export const ECP5_TARGETS = [{ board: 'ulx3s' }];
// the Gowin's board (#2303): the examples on the Tang Nano 9K, every port on a pin of its headers (nextpnr-himbaechel-gowin places
// none without one); vga on the tangnano9k-vga; to its .fs through gowin_pack (Silinx's port)
export const GOWIN_TARGETS = [{ board: 'tangnano9k' }];
// the GateMate's board (#2431): the examples on Cologne Chip's evaluation board (its CCGM1A1), the LEDs, switches and buttons on
// its headers, the display on its Pmods; vga on the gatemate-evb-vga; to its .bit through nextpnr-himbaechel-gatemate and gmpack
export const GATEMATE_TARGETS = [{ board: 'gatemate-evb' }];
// the MachXO2's and MachXO3's boards (#6184): the examples on the STEP-MXO2 V1.1 (its LCMXO2-1200HC) and Lattice's MachXO3LF
// Starter Kit (its LCMXO3LF-6900C), the LEDs, switches, buttons and display on their headers; vga on the -vga boards; to their
// .bit through nextpnr-machxo2 and ecppack
export const MACHXO_TARGETS = [{ board: 'step-mxo2' }, { board: 'machxo3-sk' }];
// the 7-series' boards (#3142): an experimental family, its constraints XDC; every example built by the Silinx toolchain
// (test/open-flow-xc7-server.test.js, #3147) and by Vivado (#1649); not in TARGETS (ISE's)
export const XC7_TARGETS = [{ board: 'basys3' }, { board: 'nexys-a7' }];
// the Zynq-7000's boards (#4681, #4682): the Zybo Z7-20's and Z7-10's, the Arty Z7-20's and Z7-10's programmable logic (no processing system set up) through the
// Silinx toolchain's 7-series back end (#4680); the examples' display, LEDs and switches the board lacks on its Pmods
// (#3709); Vivado's builds too (VIVADO_TARGETS)
export const ZYNQ_TARGETS = [{ board: 'zybo-z7', variant: '20' }, { board: 'zybo-z7', variant: '10' }, { board: 'arty-z7', variant: '20' },
  { board: 'arty-z7', variant: '10' }];
// the boards of Vivado ML Standard's other 7-series (#3895): the Arty S7 (a Spartan-7), the Zybo Z7 and the Arty Z7 (#4682, a
// Zynq-7000's PL); Vivado's
// (the Arty S7's alone; the Zybo Z7's the Silinx toolchain's too: ZYNQ_TARGETS); the examples' display, LEDs and switches the boards lack on their Pmods (#3709)
export const VIVADO_TARGETS = [{ board: 'arty-s7' }, { board: 'zybo-z7' }, { board: 'arty-z7' }];
// the Intel (Altera) boards (#5380): Terasic's DE boards, their constraints QSF, built by Intel Quartus Prime on the local server
// (#5378) and programmed with openFPGALoader (#5379); the examples' 4-digit display (seg, an, dp) on the GPIO header (an external
// display, as the other boards' Pmods), their HEX displays not used; their buttons the KEYs (active low: BTN_LOW)
export const INTEL_TARGETS = [{ board: 'de10-lite' }, { board: 'de0-cv' }, { board: 'de1-soc' }, { board: 'de10-nano' }, { board: 'de0-nano' }, { board: 'de2-115' }];
// the ones the Silinx toolchain builds too (#5377): the Cyclone V's of Mistral's database, through nextpnr-mistral
export const MISTRAL_TARGETS = [{ board: 'de0-cv' }, { board: 'de1-soc' }, { board: 'de10-nano' }];
/** The board an example runs on for a target: vga on the iCEBreaker with its PmodVGA, on the ULX3S with its VGA. */
const VGA_BOARDS = { icebreaker: 'icebreaker-vga', ulx3s: 'ulx3s-vga', tangnano9k: 'tangnano9k-vga', 'gatemate-evb': 'gatemate-evb-vga', 'machxo3-sk': 'machxo3-sk-vga', 'step-mxo2': 'step-mxo2-vga' };
export const exampleBoard = (name, t) => (name === 'vga-fpga' && VGA_BOARDS[t.board] ? { ...t, board: VGA_BOARDS[t.board] } : t);
/** A target's name: 'basys2-250', 'nexys3'. */
export const targetName = t => t.variant ? `${t.board}-${t.variant}` : t.board;

export function example(name) {
  const dir = path.join(ROOT, 'examples', name);
  const project = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
  const sources = project.files.map(f => ({ ...f, text: fs.readFileSync(path.join(dir, f.path), 'utf8') }));
  // a C function's module (isqrt): its HDL made from the C, as the application makes it (core/view-hdl.js), no file of its own
  // (a System example has no src/: its nodes' folders, #5488; a microcontroller's C is its firmware, not HLS)
  const src = path.join(dir, 'src');
  for (const f of (fs.existsSync(src) ? fs.readdirSync(src) : []).filter(isCSource)) {
    const r = viewHdl(`src/${f}`, fs.readFileSync(path.join(src, f), 'utf8'), { lang: project.preferredLanguage });
    if (r.errors.length) throw new Error(r.errors.join('; '));
    sources.unshift({ path: `src/${f}.${r.lang === 'vhdl' ? 'vhd' : 'v'}`, lang: r.lang, role: 'design', text: r.text });
  }
  // (design: the sources as synthesis reads them, no translate_off region, as the flow's front end compiles them: a
  // digital circuit's digital model, its simulation's model behind the fence, #3901; sources: as the simulation reads them)
  return { dir, project, sources, design: synthesisSources(sources.filter(s => s.role === 'design')), sim: sources.filter(s => s.role === 'sim') };
}

const ucfPort = p => {
  const t = p.sig.t, bus = t.w > 1 || (t.kind === 'logic' && !t.scalar);
  return { name: p.name, dir: p.dir, width: t.w, msb: bus ? t.left : null, lsb: bus ? t.right : null };
};

/** The constraints of an example's top on a board (a UCF, a PCF on the iCE40, an LPF on the ECP5, a CST on the Gowin): { text, board: resolved, unmatched }. */
export function exampleUcf(name, { board, variant }) {
  const ex = example(name);
  const r = resolveBoard(board, { variant });
  const b = { name: `${r.board.name}${r.variant ? ` ${r.variant.name || r.variant.id}` : ''}`, device: r.device, resources: r.resources };
  const design = elaborate(compile(ex.design), ex.project.top);
  const ports = design.top.ports.map(ucfPort);
  const { assignments, clocks, unmatched } = boardAutoAssign(ports, b);
  const text = boardConstraintsText({ device: r.device, board: { ...r.board, resources: r.resources }, ports, assignments, clocks, header: `UCF for top '${ex.project.top}' on ${r.board.name} (${r.device.part}${r.device.speed}-${r.device.package}), generated by Silinx` });
  return { text, device: r.device, unmatched };
}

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
export function exampleProject(name, target, into) {
  const ex = example(name);
  const dir = path.join(into, `${name}-${targetName(target)}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.cpSync(ex.dir, dir, { recursive: true, filter: f => !/[\\/]build$/.test(f) });
  const { text, device } = exampleUcf(name, target);
  const project = { ...ex.project, device, board: target.board, boardVariant: target.variant };
  // (another board than the example's: its clock and its inputs' levels as the top's generics, as New Project does, #3710)
  if (target.board !== ex.project.board) {
    const top = topForBoard(ex.design, ex.project.top, resolveBoard(target.board, { variant: target.variant }));
    if (top) fs.writeFileSync(path.join(dir, top.path), top.text);
  }
  // (the iCE40's constraints are a PCF, #2517; the ECP5's an LPF, #2302; the 7-series' an XDC, #3142: the example's UCF not kept)
  const ext = constraintsExtOf(device);
  if (!project.constraints.endsWith(ext)) {
    fs.rmSync(path.join(dir, project.constraints), { force: true });
    project.constraints = project.constraints.replace(/\.ucf$/, ext);
  }
  fs.writeFileSync(path.join(dir, project.constraints), text);
  fs.writeFileSync(path.join(dir, 'silinx.json'), `${JSON.stringify(project, null, 2)}\n`);
  return { dir, project };
}

/** The Silinx toolchain's whole flow on a project folder, as the application runs it: the job. */
export async function silinxFlow(dir, project, steps = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen']) {
  const { createJob } = await import('../server/jobs.js');
  const { runOpenImplementation } = await import('../server/open-flow.js');
  const job = createJob('example', j => runOpenImplementation(j, { project, projectDir: dir, steps }));
  while (job.status === 'running') await new Promise(r => setTimeout(r, 200));
  return job;
}

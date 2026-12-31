// Silinx toolchain - the 7-series' back end (#3146), a family of open-flow-backends.js's: Yosys's synth_xilinx, nextpnr-
// himbaechel's xilinx micro-architecture (#3143) placing and routing into FASM (open/routed.fasm; its routed design, the
// Post-Place & Route simulation model's, in open/routed.json, #4362), and the bitstream written
// from the FASM by Silinx's own writer on Project X-Ray's database (fpga/xc7/, #3144); the constraints are XDC (xdc.js).
// nextpnr comes through io.nextpnr.xc7 { run(args, files, onLine) -> files, chipdb(part, log) -> Uint8Array, router? }
// (nextpnr-xc7-node.js: the package @silinx/nextpnr-himbaechel-xc7; router: 'router2' where memory is plenty, the local
// server's, else router1's 0.4-0.5 GB); the bit database through io.bitDb() (fpga/xc7/bitdb.js's).
// The timing is nextpnr's own estimate, with delays fitted to Vivado's (nextpnr-xc7 0.3.0, #3516, #3875): conservative
// against Vivado's (0.7-0.95 times its Fmax on the same netlist, nextpnr's placement less compact), so said wherever it
// is shown.
// The JTAG's user access (BSCANE2, the logic analyzer's link, #3767): the netlist hands nextpnr a BSCAN on the site of its
// chain (xc7BscanCells), and the FASM gets the chain's feature, which nextpnr does not write (xc7BscanFeatures). A shift register's
// cascade (SRLC32E's Q31), which nextpnr does not connect, is read from a Q (xc7-srl.js, #10354).
import { scriptSynthesis } from './synth-script.js';
import { PAD_CELLS } from './pad-cells.js';
import { DSP_FILES } from './synth-dsp.js';
import { xc7Steps } from './synth-rom.js';
import { XDC } from './xdc.js';
import { loadChipdb } from './nextpnr-io.js';
import { portBits, bitConstraints, lostClock } from './nextpnr-ports.js';
import { fasmToFrames } from './fpga/xc7/frames.js';
import { writeHighStarts } from './fpga/netlist.js';
import { bitstreamXc7 } from './fpga/xc7/bitstream.js';
import { xc7DbPart, xc7DieOf } from './fpga/xc7/die.js';
import { constrainedNets, clockLine } from './nextpnr-timing.js';
import { fromConstant, timedWideRams } from './xc7-wide-ram.js';
import { NEXTPNR_UNTIMED, besideCapture, metOnTimed, nextpnrUntimed, untimedLine, untimedBlockLines, untimedBlocks } from './timing-untimed.js';
import { otherNetlist } from './nextpnr-netlist.js';
import { XC7_STEPS } from './open-flow-steps.js';
import { LATCH_HINT, latchError, xc7Latches } from './xc7-latches.js';
import { xc7Srl31 } from './xc7-srl.js';
import { bestRun, logSeeds, seedsLine, seedsOfRuns } from './nextpnr-seeds.js';
export { XC7_STEPS };

/** What the timing of this back end is: nextpnr's estimate, not Vivado's (#3146). */
export const XC7_TIMING_MODEL = 'nextpnr\'s estimate (conservative against Vivado, #3875)';

// the synthesis's resources, from synth_xilinx's cells
const sum = (counts, re) => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
export const xc7Utilization = counts => ({
  luts: sum(counts, /^LUT[1-6]$/), flipFlops: sum(counts, /^FD[CPRS]E(_1)?$/), latches: sum(counts, /^LD[CP]E(_1)?$/), ios: sum(counts, /^(IBUF|IBUFG|OBUF|OBUFT|IOBUF)$/),
  carry: sum(counts, /^CARRY4$/), muxes: sum(counts, /^MUXF[78]$/), shiftRegisters: sum(counts, /^SRL(16E|C32E)$/), distributedRam: sum(counts, /^RAM(32|64|128|256)X1[SD]$|^RAM(32|64)M$/),
  blockRam: sum(counts, /^RAMB(18|36)E1$/), multipliers: sum(counts, /^DSP48E1$/), clockBuffers: sum(counts, /^BUFG/), dcms: sum(counts, /^(MMCME2|PLLE2)_/),
  cells: sum(counts, /./),
});
// (the lines of the synthesis's report: Vivado's names for those the part's resources do not name)
const NAMES = { luts: 'Slice LUTs', ffs: 'Slice Registers', ramb16: 'Block RAM Tiles', mult18x18: 'DSPs', bufgmux: 'BUFGCTRL', dcm: 'MMCME2_ADV / PLLE2_ADV', iob: 'Bonded IOB' };
// the tile of the four BSCAN sites in nextpnr's chip databases, its CFG_CENTER_MID's grid position (the xc7a50t's, which the
// xc7a35t takes, and the xc7a100t's: the same; the Spartan-7's XC7S50's too, #6842; the Zynq-7000's XC7Z010 and XC7Z020,
// #4680); the JTAG chain n's site BSCAN_X0Y<n - 1>, as Vivado's DRC asks (PDRC-2, #3767)
const XC7_BSCAN_TILES = { xc7z010: 'X67Y72', xc7z020: 'X123Y72' };
export const xc7BscanTile = part => XC7_BSCAN_TILES[/^xc7z0[12]0/i.exec(xc7DbPart(String(part)))?.[0].toLowerCase()] || 'X46Y124';

// the primitives of the 7-series the open toolchain has no site of (#9252): the XADC, which neither Project X-Ray's bit
// database nor nextpnr's chip databases describe; a design with one is Vivado's
const XC7_NO_SITE = { XADC: 'the XADC is implemented by Vivado only: the Silinx toolchain has no XADC site (the 7-series bit database has none)' };

/** Throws when Yosys's netlist (its text) has a primitive the open toolchain cannot place (XC7_NO_SITE), naming its cell. */
export function xc7Unplaceable(text) {
  if (!Object.keys(XC7_NO_SITE).some((t) => text.includes(`"${t}"`))) return;
  for (const m of Object.values(JSON.parse(text).modules))
    for (const [n, c] of Object.entries(m.cells || {})) if (XC7_NO_SITE[c.type]) throw new Error(`${n} (${c.type}): ${XC7_NO_SITE[c.type]}`);
}

/** What a netlist (its text) takes more of than a part on another's die has (die.js: nextpnr's chip database is the
 *  larger part's): its block RAMs (36 Kb; two RAMB18E1 one) and its DSPs, ['55 block RAMs of 50']; [] for a part with
 *  a die of its own. */
export function xc7OverDie(text, top, part) {
  const own = xc7DieOf(part);
  if (!own) return [];
  const n = {};
  for (const c of Object.values(JSON.parse(text).modules[top]?.cells || {})) n[c.type] = (n[c.type] || 0) + 1;
  const blockRams = (n.RAMB36E1 || 0) + Math.ceil((n.RAMB18E1 || 0) / 2), dsps = n.DSP48E1 || 0;
  return [...(blockRams > own.blockRams ? [`${blockRams} block RAMs of ${own.blockRams}`] : []), ...(dsps > own.dsps ? [`${dsps} DSPs of ${own.dsps}`] : [])];
}

/** Yosys's netlist (its text) with the 1 that an FDPE or an FDSE with no INIT starts at written in it: nextpnr takes one with
 *  none, or the synthesis's x, as 0 (#11740). (A latch never gets here: xc7Latches.) */
export function xc7HighStarts(text) {
  if (!/"FD[PS]E(_1)?"/.test(text)) return text;
  const j = JSON.parse(text);
  for (const m of Object.values(j.modules)) writeHighStarts(m);
  return JSON.stringify(j);
}

/** Yosys's netlist (its text) with each BSCANE2 as nextpnr's xilinx takes it: a BSCAN (its BELs' type) on the BEL of its
 *  JTAG chain (BSCAN_X0Y<chain - 1>) on the part's tile (an Artix-7's by default). Returns { text, chains: [the JTAG chains,
 *  1 … 4] }; the text unchanged with none. */
export function xc7BscanCells(text, part = '') {
  if (!/"BSCANE2"/.test(text)) return { text, chains: [] };
  const j = JSON.parse(text), chains = [];
  for (const m of Object.values(j.modules)) {
    for (const c of Object.values(m.cells || {})) {
      if (c.type !== 'BSCANE2') continue;
      // (Yosys writes a parameter as its 32 bits)
      const p = c.parameters?.JTAG_CHAIN, chain = p === undefined ? 1 : typeof p === 'number' ? p : parseInt(p, /^[01]{9,}$/.test(p) ? 2 : 10);
      if (!(chain >= 1 && chain <= 4)) throw new Error(`a BSCANE2's JTAG_CHAIN is 1 to 4, not ${p}`);
      if (chains.includes(chain)) throw new Error(`two BSCANE2s on the JTAG chain ${chain}`);
      chains.push(chain);
      c.type = 'BSCAN';
      c.attributes = { ...c.attributes, BEL: `${xc7BscanTile(part)}/BSCAN_X0Y${chain - 1}.BSCAN` };
    }
  }
  return { text: JSON.stringify(j), chains };
}

/** The FASM lines of the BSCANs' chains (Project X-Ray's CFG_CENTER_MID.BSCAN.JTAG_CHAIN_<n>), on the part's CFG_CENTER_MID
 *  tile (db: the bit database); '' with none. */
export function xc7BscanFeatures(db, chains) {
  if (!chains.length) return '';
  const tile = db.tiles().find(n => db.tile(n).type === 'CFG_CENTER_MID');
  if (!tile) throw new Error(`the ${db.part} has no CFG_CENTER_MID tile in the bit database`);
  return chains.map(c => `${tile}.BSCAN.JTAG_CHAIN_${c}\n`).join('');
}

// nextpnr's bels (its --report's utilization), named as the part's resources name them (resources.js: their `report`, the
// Design Summary's rows) or as Vivado's utilization report does, and how many the part has of each (counts: its resources'
// slices, luts, ffs, iob): the chip database of the xc7a35t is the xc7a50t's (#3143), whose counts nextpnr gives; a resource
// the part's do not count (block RAM, DSP), nextpnr's, or the part's own on another's die (own.blockRams, own.dsps: die.js). Its others (PSEUDO_GND, the pads' buffers…) left out; the LUTs and
// the slices are the FASM's (xc7FasmUtilization), not its LUT bels (a LUT6 and a LUT5 of a site are two).
const BELS = [
  [/^SLICE_FFX$/, { id: 'ffs', name: 'Slice Registers' }, r => r.ffs], [/^CARRY4$/, { name: 'CARRY4' }, r => r.slices],
  [/^F7MUX$/, { name: 'F7 Muxes' }, r => 2 * r.slices], [/^F8MUX$/, { name: 'F8 Muxes' }, r => r.slices], [/^RAMB18E1(_RAMB18E1)?$/, { name: 'RAMB18' }, r => 2 * r.blockRams],
  [/^RAMB36E1(_RAMB36E1)?$/, { name: 'RAMB36' }, r => r.blockRams], [/^DSP48E1(_DSP48E1)?$/, { name: 'DSPs' }, r => r.dsps], [/^BUFGCTRL$/, { name: 'BUFGCTRL' }],
  [/^(MMCME2_ADV|PLLE2_ADV)$/, { name: 'MMCME2_ADV / PLLE2_ADV' }], [/^PAD$/, { id: 'iob', name: 'Bonded IOB' }, r => r.iob], [/^BSCAN$/, { name: 'BSCANE2' }],
];

// a LUT's INIT that passes one input through (bit i is input k's value in i): nextpnr's feed-through LUTs, around the carry
// chains (#3160), or a buffer synthesis left
const passThrough = bits => {
  for (let k = 0; 1 << k < bits.length; k++) if ([...bits].every((b, j) => +b === (((bits.length - 1 - j) >> k) & 1))) return true;
  return false;
};

/** The LUT sites a FASM uses (each a LUT6, or a LUT6 and a LUT5, with an INIT): those with logic and those nextpnr made
 *  feed-throughs (one input passed through), and its slices: { luts, feedThroughs, slices }. A slice counts with a feature
 *  other than NOCLKINV: nextpnr writes both halves of every logic tile it uses (fasm.cc, write_logic), and an empty half
 *  gets only the FF block's default, NOCLKINV (#3683). */
export function xc7FasmUtilization(fasm) {
  const luts = new Map(), slices = new Set();
  for (const m of String(fasm).matchAll(/^([A-Z0-9_]+_X\d+Y\d+\.SLICE[LM]?_X[01])\.(?:([A-D])LUT\.INIT\[(\d+):0\]\s*=\s*\d+'b([01]+)|(NOCLKINV)\s*$)?/gm)) {
    if (!m[5]) slices.add(m[1]);
    if (m[2]) luts.set(`${m[1]}.${m[2]}`, passThrough(m[4].padStart(+m[3] + 1, '0')));
  }
  const feedThroughs = [...luts.values()].filter(Boolean).length;
  return { luts: luts.size - feedThroughs, feedThroughs, slices: slices.size };
}

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
// the model's bits are x<1> (UCF's), nextpnr's x[1]
const bracketed = name => name.replace(/<(\d+)>$/, '[$1]');

// (#9383, #9385) the drives, in mA, nextpnr's xilinx writes of each standard on the high-range banks, every bank of the open parts:
// another stops it
const DRIVES = { LVCMOS33: [4, 8, 12, 16], LVTTL: [4, 8, 12, 16, 24], LVCMOS25: [4, 8, 12, 16], LVCMOS18: [4, 8, 12, 16, 24], LVCMOS15: [4, 8, 12, 16], LVCMOS12: [4, 8, 12] };
const PULLTYPE = { up: 'PULLUP', down: 'PULLDOWN', keeper: 'KEEPER' };

// a port's DRIVE as nextpnr takes it: { drive (null: not written), warning? }
function driveOf(port, standard, drive) {
  const mA = DRIVES[standard];
  if (!mA) return { drive: null, warning: `the port ${port}'s DRIVE ${drive} is not applied: ${standard} has no drive strength to choose.` };
  if (!mA.includes(drive)) return { drive: null, warning: `the port ${port}'s DRIVE ${drive} is not applied: nextpnr-himbaechel writes ${standard} at ${mA.join(', ')} mA only; the pin keeps its default drive.` };
  return { drive };
}

/**
 * The XDC nextpnr reads (-o xdc=): each port's PACKAGE_PIN, IOSTANDARD, PULLTYPE, DRIVE and SLEW (#9383), those of a whole bus or a
 * pattern each bit's (#9384), each clock's create_clock -period, for the ports the netlist has (a line for another makes nextpnr warn);
 * nextpnr's xilinx reads no other property or option. file: the constraints file's name, in the warnings.
 * Returns { text, free: the ports with no pin, clocks: the create_clocks' [{ net, mhz }], lost: the create_clocks on no port of the
 * design (the model's, #9373), warnings: what is not applied, said, shared: the pins given to several ports, [{ pin, ports }] }.
 */
export function nextpnrXdc(model, bits, file = 'the XDC') {
  const bit = a => ({ ...a, net: bracketed(a.net) });
  const each = model ? bitConstraints({ ...model, assignments: Object.fromEntries(Object.entries(model.assignments || {}).map(([n, a]) => [bracketed(n), a])),
    netStatements: (model.netStatements || []).map(bit), clocks: (model.clocks || []).map(bit) }, bits, file) : { model: { assignments: {}, clocks: [] }, warnings: [] };
  // (the commands Silinx does not read, the model's other: said, #9400)
  const named = each.model, names = new Set(bits.map(b => b.name)), lines = [], warnings = [...each.warnings, ...(model?.other || []).map(l => `${file}: "${l}" is not read by the Silinx toolchain: it changes nothing.`)];
  const at = new Map();   // (a pin's ports: two on one stop nextpnr with neither named, #9405)
  for (const b of bits) { const pin = named.assignments[b.name]?.loc; if (pin) at.set(pin, [...(at.get(pin) || []), b.name]); }
  for (const b of bits) {
    const a = named.assignments[b.name];
    if (!a?.loc) continue;
    const standard = a.iostandard || 'LVCMOS33', d = a.drive ? driveOf(b.name, standard, a.drive) : { drive: null };
    if (d.warning) warnings.push(d.warning);
    const io = [PULLTYPE[a.pull] && `PULLTYPE ${PULLTYPE[a.pull]}`, d.drive && `DRIVE ${d.drive}`, a.slew && `SLEW ${a.slew.toUpperCase()}`].filter(Boolean);
    lines.push(`set_property -dict {${[`PACKAGE_PIN ${a.loc}`, `IOSTANDARD ${standard}`, ...io].join(' ')}} [get_ports {${b.name}}]`);
  }
  const clocks = named.clocks.filter(c => names.has(c.net) && c.period > 0);
  for (const c of clocks) lines.push(`create_clock -period ${(+c.period).toFixed(3)} [get_ports {${c.net}}]`);
  return { text: lines.length ? `${lines.join('\n')}\n` : '', free: bits.map(b => b.name).filter(n => !named.assignments[n]?.loc),
    clocks: clocks.map(c => ({ net: c.net, mhz: 1000 / c.period })), lost: named.clocks.filter(c => !names.has(c.net)), warnings,
    shared: [...at].filter(([, ports]) => ports.length > 1).map(([pin, ports]) => ({ pin, ports })) };
}

/** The resources nextpnr used (its --report's utilization; fasm: its FASM, for the LUTs and the slices) as rows { name, used,
 *  total, percent } (util: runFlow's), each total the part's own (resources: resources.js resourcesOf's) where the chip
 *  database is a larger part's; null, with no percentage, where neither says it (the LUTs and the slices of a flow run
 *  with no resources). own: the part's block RAMs and DSPs on another's die (die.js xc7DieOf). */
export function xc7PlacedUtilization(report, resources = [], util, fasm = null, own = null) {
  const counts = { ...own, ...Object.fromEntries(resources.filter(x => x.count).map(x => [x.id, x.count])) };
  const nameOf = (id, name) => resources.find(x => x.id === id)?.report || name;
  const rows = new Map();
  if (fasm != null) {
    const f = xc7FasmUtilization(fasm);
    if (f.luts) rows.set(nameOf('luts', 'Slice LUTs'), { used: f.luts, available: counts.luts });
    if (f.feedThroughs) rows.set('LUTs as feed-throughs (nextpnr)', { used: f.feedThroughs, available: counts.luts });
    if (f.slices) rows.set(nameOf('slices', 'Slices'), { used: f.slices, available: counts.slices });
  }
  for (const [bel, u] of Object.entries(report.utilization || {})) {
    const row = BELS.find(([re]) => re.test(bel));
    if (!row || !u.used) continue;
    const [, { id, name }, own] = row, key = nameOf(id, name), r = rows.get(key) || { used: 0, available: 0, own };
    rows.set(key, { ...r, used: r.used + u.used, available: r.available + u.available });
  }
  return [...rows].map(([name, u]) => {
    const total = (u.own && u.own(counts)) || u.available;
    return total ? util(name, u.used, total) : { name, used: u.used, total: null, percent: null };
  });
}

/** A row of the utilization in the log: "Slices: 77 out of 5200 1%", its use alone where its total is not known (#9719). */
export const xc7UtilizationLine = i => `  ${i.name}: ${i.used}${i.total != null ? ` out of ${i.total} ${i.percent}%` : ''}`;

// a clock net nextpnr names as synthesis left it ($abc$…$aiger$o292, the global buffer's output): the port of the only
// create_clock with its frequency (ports: [{ net, mhz }]), else its own name
const clockName = (net, mhz, ports) => {
  if (!net.startsWith('$')) return net;
  const same = ports.filter(p => Math.abs(p.mhz - mhz) < 0.01);
  return same.length === 1 ? same[0].net : net;
};

// nextpnr's target of a clock nothing constrains, in MHz: a clock at it has a constraint only when nextpnr says it constrains its net
// (report.constrained, kept in nextpnr-report.json; in one of before #9373, when a create_clock asks for that frequency)
const DEFAULT_MHZ = 12;
const constrains = (report, net, mhz, ports) => Math.abs(mhz - DEFAULT_MHZ) >= 0.01 || (report.constrained ? report.constrained.includes(net) : ports.some(p => Math.abs(p.mhz - mhz) < 0.01));

/** nextpnr's timing (its --report's fmax; clockPorts: the create_clocks' [{ net, mhz }], to name the clocks): { met (null when no
 *  constraint asks for any clock), timingErrors, minPeriodNs, maxFreqMHz, constraints, clocks (a constraint null: none, #9373),
 *  model, untimed (the pairs of clocks with paths between them nextpnr checks no constraint of, when any, #9903), untimedBlocks (the
 *  LUT memories, block RAMs, DSPs and IO registers it does not time in full, report.untimedBlocks, when any, #9916) }; null with no clock. */
export function xc7Timing(report, clockPorts = []) {
  const clocks = Object.entries(report.fmax || {}).map(([net, f]) => {
    const asked = constrains(report, net, f.constraint, clockPorts);
    return { clock: asked ? clockName(net, f.constraint, clockPorts) : net, achieved: +f.achieved.toFixed(2), constraint: asked ? +f.constraint.toFixed(2) : null };
  });
  if (!clocks.length) return null;
  const constraints = clocks.filter(c => c.constraint != null).map(c => ({ name: c.clock, constraint: `create_clock ${c.clock}: ${(1000 / c.constraint).toFixed(3)} ns (${c.constraint} MHz)`,
    timingErrors: c.achieved >= c.constraint ? 0 : 1, minPeriodNs: +(1000 / c.achieved).toFixed(3), maxFreqMHz: c.achieved }));
  const worst = clocks.reduce((a, c) => (c.achieved < a.achieved ? c : a));
  const timingErrors = constraints.reduce((n, c) => n + c.timingErrors, 0);
  // (a net's clock as named above; one with no path of its own, its net)
  const names = new Map(Object.keys(report.fmax).map((net, k) => [net, clocks[k].clock]));
  const untimed = constraints.length ? nextpnrUntimed(report, n => names.get(n) ?? n) : [];
  return { ...(untimed.length && { untimed }), ...(report.untimedBlocks && { untimedBlocks: report.untimedBlocks }), met: constraints.length ? !timingErrors : null, timingErrors, minPeriodNs: +(1000 / worst.achieved).toFixed(3), maxFreqMHz: worst.achieved, constraints, clocks, model: XC7_TIMING_MODEL };
}

/** The timing report's text (open/timing.txt). */
export function xc7TimingText(timing, part, seeds = null, blocks = timing?.untimedBlocks) {
  const out = [`Timing of ${part} after Place & Route: ${XC7_TIMING_MODEL}.`,
    'nextpnr\'s xilinx timing is conservative: its delays are Vivado\'s, its placement less compact, and on the same netlist it reports 0.7-0.95 times the maximum frequency Vivado gives; Vivado may meet a constraint it misses.', '',
    ...(seeds ? [seedsLine(seeds), ''] : [])];
  if (!timing && blocks) return [...out, ...untimedBlockLines(blocks), '', 'No clock timed: nextpnr times no path of the design on a clock.', ''].join('\n');
  if (!timing) return [...out, 'No clock constrained or timed: no create_clock in the XDC, and no path between flip-flops on a clock.', ''].join('\n');
  for (const c of timing.clocks) out.push(`Clock ${c.clock}: ${c.achieved} MHz (${(1000 / c.achieved).toFixed(3)} ns), ${c.constraint == null ? 'no constraint' : `constraint ${c.constraint} MHz: ${c.achieved >= c.constraint ? 'met' : 'NOT met'}`}`);
  if (timing.untimed || blocks) out.push('', ...(timing.untimed || []).map(p => untimedLine(p, NEXTPNR_UNTIMED)), ...untimedBlockLines(blocks));
  out.push('', timing.met == null ? 'No clock constraint.' : timing.met ? (timing.untimed ? `${metOnTimed(timing.untimed).slice(0, -1)} (nextpnr's estimate).` : blocks ? 'The constraints were met on the paths timed (nextpnr\'s estimate).' : 'All constraints met (nextpnr\'s estimate).') : `${timing.timingErrors} constraint(s) not met (nextpnr's estimate).`, '');
  return out.join('\n');
}

/** nextpnr's arguments for Place & Route (its files: chipdb.bin, netlist.json, design.xdc when xdc; out: routed.fasm,
 *  report.json), as the flow runs it and as scripts/xc7-timing-vivado.mjs runs it again for nextpnr's placement (#3803). */
export const xc7ParArgs = ({ part, router, seed, xdc }) => ['--device', part, '--chipdb', 'chipdb.bin', '--json', 'netlist.json', '-o', 'fasm=routed.fasm',
  '--write', 'routed.json', '--report', 'report.json', '--router', router, '--seed', String(seed || 1), '--timing-allow-fail', ...(xdc ? ['-o', 'xdc=design.xdc'] : [])];

function mountXc7(ctx) {
  const { io, spec, log, report, top, ms, now, constraints, netlistText, StepError } = ctx;
  const part = spec.part;
  let fasm = null, nreport = null;
  const fasmOrEarlier = () => {
    if (fasm == null) fasm = io.read('open/routed.fasm');
    if (fasm == null) throw new StepError('no routed design: run Place & Route first', [], '');
    return fasm;
  };
  const reportOrEarlier = () => {
    if (nreport == null) { const t = io.read('open/nextpnr-report.json'); nreport = t == null ? null : JSON.parse(t); }
    if (nreport == null) throw new StepError('no routed design: run Place & Route first', [], '');
    return nreport;
  };
  const tool = () => {
    if (!io.nextpnr?.xc7) throw new StepError('nextpnr-himbaechel-xc7 is not in this installation (io.nextpnr.xc7)', [], 'Install it: npm install @silinx/nextpnr-himbaechel-xc7');
    return io.nextpnr.xc7;
  };
  const timingOf = r => {
    const timing = xc7Timing(r, r.clockPorts);
    report.files.timing = io.write('open/timing.txt', xc7TimingText(timing, part, r.seeds || null, r.untimedBlocks));
    // (the report and the console: not the logic analyzer's own pair, #9936)
    if (timing?.untimed) { const said = besideCapture(timing.untimed, spec.capture); if (said.length) timing.untimed = said; else delete timing.untimed; }
    report.timing = timing ? { ...timing, clocks: undefined } : { ...(r.untimedBlocks && { untimedBlocks: r.untimedBlocks }), met: null, timingErrors: 0, constraints: [], model: XC7_TIMING_MODEL };
    return timing;
  };

  // one placement and routing with nextpnr's seed (run: nextpnr's run, in this thread or apart; args: its arguments of a
  // seed): { seed, lines, out, nreport, fmax } (fmax: the slowest clock's, nextpnr's estimate; null with no clock), or { seed, lines, error }
  const placeRoute = async (run, seed, args, files, clockPorts) => {
    const lines = [];
    try {
      const out = await run(args(seed), files, l => lines.push(l));
      const nets = constrainedNets(lines), said = JSON.parse(text(out['report.json']));
      const timed = fromConstant(said) && out['routed.json'] ? timedWideRams(said, text(out['routed.json']), net => nets.get(net) ?? DEFAULT_MHZ) : said;
      const nr = { ...timed, clockPorts, constrained: [...nets.keys()] };   // (the clocks' ports, to name them)
      return { seed, lines, out, nreport: nr, fmax: xc7Timing(nr, clockPorts)?.maxFreqMHz ?? null };
    } catch (error) { return { seed, lines, error }; }
  };

  async function runPar() {
    const t = now();
    const bits = portBits(netlistText(), top);
    const xdc = nextpnrXdc(constraints(), bits, io.ucfName || 'the XDC');
    for (const w of xdc.warnings) log(`WARNING:Place - ${w}`);
    for (const p of xdc.free) log(`WARNING:Place - the port ${p} has no pin (PACKAGE_PIN in the XDC): nextpnr places it anywhere.`);
    for (const c of xdc.lost) log(`WARNING:Place - ${lostClock(c, io.ucfName || 'the XDC')}`);
    if (xdc.shared.length) throw new StepError(xdc.shared.map(x => `the pin ${x.pin} is given to ${x.ports.length} ports: ${x.ports.join(', ')}`).join('; '), [], 'Give each port a pin of its own (PACKAGE_PIN in the XDC).');
    // (a primitive with no site: refused before nextpnr is looked for, #9252)
    try { xc7Unplaceable(netlistText()); } catch (e) { throw new StepError(e.message, [], ''); }
    const more = xc7OverDie(netlistText(), top, part);
    if (more.length) throw new StepError(`the design takes more than the ${spec.device} has: ${more.join(', ')}`, [], 'Choose a larger device (Design Properties).');
    const latches = latchError(xc7Latches(netlistText(), t => io.read(`open/${t}_syn.v`), top));
    if (latches) throw new StepError(latches, [], LATCH_HINT);
    const nextpnr = tool();
    const dbPart = xc7DbPart(part);   // (the databases' part: the XC7Z010's for the XC7Z007S, #4692)
    const chipdb = await loadChipdb(nextpnr, dbPart, log, StepError);
    const router = nextpnr.router || 'router1';
    let netlist;
    const srl = xc7Srl31(xc7HighStarts(netlistText()));
    try { netlist = xc7BscanCells(srl.text, part); } catch (e) { throw new StepError(e.message, [], ''); }
    const args = seed => xc7ParArgs({ part: dbPart, router, seed, xdc: !!xdc.text });
    const files = { 'chipdb.bin': chipdb, 'netlist.json': netlist.text, ...(xdc.text && { 'design.xdc': xdc.text }) };
    // the best of 3 seeds (#3825, Process Properties): each placed and routed, apart and at once where nextpnr's io can
    // (the local server's), else one after another; the best Fmax kept, and only its warnings said
    const first = spec.seed || 1, seeds = Array.from({ length: spec.xc7Seeds === 3 ? 3 : 1 }, (_, k) => first + k);
    log(`nextpnr-himbaechel (xilinx) places and routes <${top}> on the ${part} (${router}${seeds.length > 1 ? `; seeds ${seeds.join(', ')}, the best kept` : ''}).`);
    if (srl.added) log(`${srl.added} SRLC32E(s) added: nextpnr does not connect a shift register's cascade output (Q31), so where its Q is read too a second one gives stage 31.`);
    let runs;
    if (seeds.length > 1 && nextpnr.runApart && (nextpnr.parallel || 1) >= seeds.length) runs = await Promise.all(seeds.map(s => placeRoute(nextpnr.runApart, s, args, files, xdc.clocks)));
    else {
      runs = [];
      for (const s of seeds) runs.push(await placeRoute(nextpnr.run, s, args, files, xdc.clocks));
    }
    const best = bestRun(runs);
    if (!best) throw new StepError(`nextpnr failed: ${runs[0].error.message}`, runs[0].lines.filter(l => /^ERROR:/.test(l)), '');
    if (seeds.length > 1) logSeeds(runs, best, log);
    const warnings = best.lines.filter(l => /^Warning:/.test(l));
    for (const l of warnings) log(`WARNING:Place - ${l.replace(/^Warning:\s*/, '')}`);
    const blocks = untimedBlocks(netlist.text, top);
    nreport = { ...best.nreport, ...(blocks && { untimedBlocks: blocks }), ...(seeds.length > 1 && { seeds: seedsOfRuns(runs, best) }) };
    // (the BSCANs' chains: features nextpnr's FASM does not write)
    fasm = text(best.out['routed.fasm']) + xc7BscanFeatures(io.bitDb(), netlist.chains);
    report.files.routed = io.write('open/routed.fasm', fasm);
    // (nextpnr's routed design, its JSON: the Post-Place & Route model's, #4362)
    if (best.out['routed.json']) {
      ctx.setRouted?.(text(best.out['routed.json']));
      io.write('open/routed.json', text(best.out['routed.json']));
    }
    io.write('open/nextpnr-report.json', JSON.stringify(nreport, null, 2) + '\n');
    const items = xc7PlacedUtilization(nreport, spec.resources, ctx.util, fasm, xc7DieOf(part));
    // (the xc7a35t's chip database is the xc7a50t's, #3143: nextpnr does not hold it to the part's own resources)
    const over = items.filter(i => i.total && i.used > i.total);
    report.map = { utilization: items, warnings: warnings.length, errors: over.length };
    log(`Device utilization (nextpnr, ${part}):`);
    for (const i of items) log(xc7UtilizationLine(i));
    if (over.length) throw new StepError(`the design takes more than the ${spec.device} has: ${over.map(i => `${i.used} ${i.name} of ${i.total}`).join(', ')}`, [], 'Choose a larger device (Design Properties).');
    const timing = timingOf(nreport);
    for (const c of timing?.clocks || []) log(clockLine(c, '; nextpnr\'s estimate'));
    report.par = { routed: true, unroutedSignals: 0, done: true, engine: 'nextpnr', router, seed: best.seed, ...(nreport.seeds && { seeds: nreport.seeds }), fmax: timing?.clocks || [], constraintsMet: timing?.met ?? true };
    log(`Placed and routed by nextpnr in ${ms(t)}: ${report.files.routed}`);
  }

  function runTiming() {
    const placed = reportOrEarlier(), timing = timingOf(placed);
    log(timing ? `Timing (${XC7_TIMING_MODEL}): ${timing.met == null ? 'no clock constraint' : timing.met ? (timing.untimed || timing.untimedBlocks ? 'the constraints met on the paths timed' : 'all constraints met') : `${timing.timingErrors} constraint(s) not met`}, minimum period ${timing.minPeriodNs} ns (${timing.maxFreqMHz} MHz).`
      : placed.untimedBlocks ? 'Timing: no clock timed.' : 'Timing: no clock constrained or timed.');
    if (timing?.met === false) for (const c of timing.clocks.filter(c => c.constraint != null && c.achieved < c.constraint)) log(`WARNING:Timing - the clock ${c.clock} reaches ${c.achieved} MHz, not the ${c.constraint} MHz of its constraint (nextpnr's estimate).`);
    for (const p of timing?.untimed || []) log(untimedLine(p, NEXTPNR_UNTIMED));
    for (const l of untimedBlockLines(placed.untimedBlocks)) log(l);
    log(`Timing report: ${report.files.timing}`);
  }

  function runBitgen() {
    const db = io.bitDb();
    const routed = fasmOrEarlier();
    let frames;
    try {
      ({ frames } = fasmToFrames(db, routed));
    } catch (e) {
      throw new StepError(`the routed design's FASM cannot be written as a bitstream: ${e.message}`, [], '');
    }
    // (the header's part as Vivado and ISE write it, 7a35tcpg236: the programmer's check of the board's device reads it)
    // (the XDC's BITSTREAM.GENERAL.COMPRESS, the Digilent boards' configuration: repeated frames written once, #3876)
    const compress = /^true$/i.test(constraints()?.config?.['BITSTREAM.GENERAL.COMPRESS'] ?? '');
    const bytes = bitstreamXc7(frames, db, { source: top, generator: 'silinx-fpga', part: `${String(spec.device).replace(/^xc/, '')}${spec.pkg}`, compress });
    report.bit = { path: io.write(`${top}.bit`, bytes), size: bytes.length, compressed: compress };
    log(`Bitstream: build/${top}.bit (${bytes.length} bytes${compress ? ', compressed' : ''}, from nextpnr's FASM on Project X-Ray's database)`);
  }

  return { steps: { translate: ctx.readNetlist, par: runPar, trce: runTiming, bitgen: runBitgen }, placeRouteNetlist: otherNetlist(mountXc7, ctx) };
}

export const XC7 = {
  id: 'artix7', mount: mountXc7, steps: XC7_STEPS, constraints: XDC,
  synth: scriptSynthesis({ script: (top, { text } = {}) => xc7Steps(`synth_xilinx -flatten -arch xc7 -top ${top}`, text), files: DSP_FILES, utilization: xc7Utilization, pads: PAD_CELLS.xc7 }),
  synthName: (id, resource) => resource?.report || NAMES[id] || id,
};

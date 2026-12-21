#!/usr/bin/env node
// The Lattice Nexus's measurement (#9212, phase 0): what of the examples builds on a Nexus part (CrossLink-NX, LIFCL;
// Certus-NX, LFD2NX) with the open tools, before the family is added to Silinx. Each example is made a project for the
// ULX3S (the ECP5's board: its clock, 25 MHz, as the top's generics) and synthesised by the Silinx toolchain to its flat
// Verilog (open/<top>_syn.v); then Yosys's synth_nexus, nextpnr-nexus and Project Oxide's prjoxide, the two of YoWASP's
// @yowasp/nextpnr-nexus (a development dependency: nextpnr-nexus, prjoxide with its bit database, the LIFCL chip
// database). nextpnr-nexus places no port itself ('Found unconstrained IO …, these are currently unsupported'): each port
// is given a pin of the package (PINS: clk a primary clock pin, the others in order, the 3.3 V banks first), its I/O type
// its bank's (LVCMOS33 on the wide-range banks 0, 1, 2, 6, 7; LVCMOS18H on the high-performance 3, 4, 5); a board's PDC is
// the next phase. The board's clock is asked of nextpnr in the same PDC (create_clock, from the ULX3S's LPF's FREQUENCY)
// and as --freq: nextpnr-nexus keeps the PDC's clock on the port's net, not past its input buffer (clk_IB_I_O, the net it
// times), and times the design at its default 12 MHz.
// The bitstream is read back (prjoxide unpack) and packed again, the same bytes asked (prjoxide unpack's FASM names the
// routing by other pips than nextpnr's and lists the defaults, so the two FASMs are not compared line by line).
//   node scripts/nexus-measure.mjs [--device LIFCL-40-9BG400C]... [--examples gates-fpga,blinky-fpga] [--seed 1] [--json out.json]
//   node scripts/nexus-measure.mjs --parts      (gates-fpga on every part and package nextpnr-nexus lists, one speed each)
// prints a Markdown table per device: synthesis, place and route, bitstream, warnings, size.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAMPLES, ECP5_TARGETS, exampleBoard, exampleProject, silinxFlow } from '../test/examples-lib.mjs';

/** The parts measured: the CrossLink-NX Evaluation Board's LIFCL-40, a LIFCL-17, the Certus-NX's LFD2NX-40. */
export const DEVICES = ['LIFCL-40-9BG400C', 'LIFCL-17-8BG256C', 'LFD2NX-40-8BG256C'];

/** Each package's pins given the ports, 'pin:bank': its first a primary clock input (PCLKT…), then 32 others, the wide-range
 *  banks' first, those with no special function first. From Project Oxide's database (gatecat/prjoxide-db at
 *  8d8174509356fa5bde12db614c230f7c425f9d2b, LIFCL/<die>/iodb.json: each pad's bank, functions and pin by package), each
 *  list tried with nextpnr-nexus on a design using every pin, the pins it refuses ('not a general purpose IO pin') left out:
 *  the LIFCL-40's SG72 50 and MG121 A1; the LIFCL-17's MG121 K9 and A1, UWG72 C2, SG72 50, BG256 R2 and D10 (JTAG_EN); the
 *  LFD2NX-40's BG256 D10, BG196 A13 and MG121 A1. */
export const PINS = {
  'LIFCL-40-BG400': 'E13:0 D17:0 E18:0 L19:1 L15:1 L14:1 G14:1 G15:1 F18:1 F16:1 F14:1 F13:1 G13:1 E17:1 W19:2 Y19:2 V18:2 V19:2 T18:2 U18:2 W20:2 V20:2 U20:2 T20:2 R17:2 R18:2 P17:2 P18:2 P19:2 P20:2 N20:2 M20:2 M18:2',
  'LIFCL-40-MG289': 'C14:0 B17:0 A16:0 G10:1 G12:1 G15:1 F16:1 F17:1 E14:1 E16:1 E15:1 D17:1 L13:2 L12:2 L11:2 L10:2 K11:2 K10:2 K17:2 K16:2 J17:2 J16:2 J15:2 J14:2 J12:2 J10:2 H12:2 H13:2 H14:2 H15:2 H16:2 G17:2 H17:2',
  'LIFCL-40-SG72': '56:0 53:0 52:0 55:0 51:0 57:0 58:0 59:0 60:0 61:0 41:1 43:1 42:1 44:1 45:1 46:1 48:1 22:3 23:3 24:3 25:3 27:3 28:3 30:3 31:3 33:3 34:3 36:3 37:3 14:5 13:5 16:5 15:5',
  'LIFCL-40-MG121': 'E6:0 C3:0 B3:0 E2:1 E3:0 E4:0 D5:0 E5:0 D6:0 D7:0 E7:0 D8:0 E8:0 F1:1 F2:1 E1:1 C1:1 D1:1 B2:1 C2:1 A2:1 A3:1 B1:1 K9:4 H8:4 H7:4 G7:4 G8:4 L8:4 L7:4 K7:4 J7:4 L6:4',
  'LIFCL-40-BG256': 'C15:0 E16:0 E15:0 G16:1 G14:1 G11:1 G12:1 E13:1 F10:1 E12:1 E9:1 E10:1 F9:1 K11:2 K12:2 J11:2 J12:2 J15:2 H12:2 H10:2 H15:2 H14:2 H16:2 H6:6 H5:6 H4:6 H3:6 H1:6 H2:6 J5:6 J2:6 K2:6 K4:6',
  'LIFCL-17-MG121': 'E6:0 B3:0 C3:0 E4:0 E3:0 E5:0 D5:0 D6:0 E7:0 D7:0 E8:0 D8:0 F2:1 F1:1 E2:1 E1:1 D1:1 C1:1 B2:1 C2:1 A3:1 A2:1 B1:1 H8:4 H7:4 G7:4 G8:4 F5:4 G5:4 L7:5 L8:5 L6:5 K6:5',
  'LIFCL-17-UWG72': 'A3:0 B2:0 C4:0 B3:0 B5:0 B4:0 A5:0 A4:0 E2:1 D2:1 E3:1 D1:1 C3:1 D3:1 B1:1 E7:5 F6:5 G4:3 F4:3 E5:3 F5:3 E4:3 G3:3 F3:3 F2:3 H2:3 H1:3 G2:3 G1:3 E9:5 G9:5 E8:5 F9:5',
  'LIFCL-17-SG72': '56:0 52:0 53:0 51:0 55:0 57:0 59:0 58:0 61:0 60:0 43:1 41:1 42:1 44:1 46:1 45:1 48:1 22:3 23:3 24:3 25:3 27:3 30:3 28:3 31:3 33:3 36:3 34:3 37:3 14:5 16:5 13:5 15:5',
  'LIFCL-17-BG256': 'C15:0 E15:0 E16:0 D12:0 C13:0 D16:0 D15:0 C14:0 C16:0 B16:0 D11:0 C12:0 F16:1 G15:1 G11:1 G13:1 F15:1 F14:1 G9:1 G10:1 F11:1 E14:1 E11:1 T3:4 T4:4 R5:4 P5:4 P6:4 P7:4 L4:5 L5:5 M3:5 L3:5',
  'LFD2NX-40-BG256': 'C15:0 E16:0 E15:0 G16:1 G14:1 G11:1 G12:1 F15:1 E10:1 C13:0 D12:0 D15:0 D16:0 C14:0 B16:0 C16:0 C12:0 D11:0 G15:1 A3:1 F16:1 G13:1 F14:1 G9:1 G10:1 E13:1 E14:1 F10:1 F11:1 E12:1 E11:1 E9:1 F9:1',
  'LFD2NX-40-BG196': 'B4:0 A8:0 B8:0 A12:1 B9:1 A7:0 B7:0 A6:0 A5:0 A4:0 A3:0 B3:0 A2:0 B2:0 B13:1 B14:1 B12:1 A10:1 A11:1 D13:1 C13:1 C10:1 D10:1 C9:1 D9:1 D8:1 E8:1 A9:1 C8:1 F11:2 G12:2 G10:2 F10:2',
  'LFD2NX-40-MG121': 'D7:0 C3:0 B3:0 E2:1 D1:1 D8:0 C9:0 C5:0 D5:0 D6:0 D10:0 D11:0 C4:0 B4:0 F1:1 E3:1 E1:1 C1:1 B2:1 C2:1 A2:1 A3:1 B1:1 K11:4 H11:4 H10:4 L10:4 L11:4 L8:4 K8:4 G9:4 G8:4 L9:4',
};
const HP_BANKS = [3, 4, 5];

/** A netlist's top ports bit by bit, as nextpnr names them (led[0], clk), Yosys's JSON's order. */
export function portBits(json, top) {
  const ports = JSON.parse(json).modules[top]?.ports || {};
  return Object.entries(ports).flatMap(([name, p]) => (p.bits.length === 1 && p.offset == null ? [name]
    : p.bits.map((_, i) => `${name}[${p.upto ? (p.offset || 0) + p.bits.length - 1 - i : (p.offset || 0) + i}]`)));
}

/** The PDC given nextpnr-nexus: the clocks', then each port on a pin of the device's package (clk on the clock pin), its I/O
 *  type its bank's; null if the package has too few pins in PINS. */
/** The frequency in MHz of a PDC's first create_clock (its -period in ns), null if it has none: nextpnr-nexus's --freq. */
export function pdcFreq(pdc) {
  const m = /^\s*create_clock\b.*?-period\s+([\d.]+)/m.exec(pdc || '');
  return m ? +(1000 / +m[1]).toFixed(3) : null;
}

export function devicePdc(clocks, ports, device) {
  const p = parsePart(device);
  const pins = (PINS[`${p?.die}-${p?.pkg}`] || '').split(' ').filter(Boolean).map(x => x.split(':'));
  if (!pins.length) return null;
  const [clockPin, ...rest] = pins;
  const others = ports.filter(n => n !== 'clk');
  if (others.length > rest.length) return null;
  const lines = clocks ? [clocks] : [];
  const put = (port, [site, bank]) => lines.push(`ldc_set_location -site {${site}} [get_ports {${port}}]`,
    `ldc_set_port -iobuf {IO_TYPE=${HP_BANKS.includes(+bank) ? 'LVCMOS18H' : 'LVCMOS33'}} [get_ports {${port}}]`);
  if (ports.includes('clk')) put('clk', clockPin);
  others.forEach((n, i) => put(n, rest[i]));
  return lines.join('\n');
}

const text = v => (typeof v === 'string' ? v : new TextDecoder().decode(v));
const sum = (cells, re) => Object.entries(cells).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);

/** A part's name split: LIFCL-40-9BG400C -> { die: 'LIFCL-40', speed: '9', pkg: 'BG400', grade: 'C' }; null if not a Nexus part. */
export function parsePart(name) {
  const m = /^(LIFCL-\d+|LFD2NX-\d+|LFCPNX-\d+)-(\d)([A-Z]+\d+)([CI])(ES2?)?$/i.exec(String(name));
  return m ? { die: m[1].toUpperCase(), speed: m[2], pkg: m[3].toUpperCase(), grade: m[4].toUpperCase(), es: (m[5] || '').toUpperCase() } : null;
}

/** nextpnr-nexus's --list-devices: its production parts (the engineering samples, ES and ES2, left out) by die and package. */
export function partsOf(listing) {
  const parts = {};
  for (const name of text(listing).split(/\s+/)) {
    const p = parsePart(name);
    if (!p || p.es) continue;
    const pkgs = (parts[p.die] ||= {});
    const sp = (pkgs[p.pkg] ||= []);
    if (!sp.includes(p.speed)) sp.push(p.speed);
  }
  for (const pkgs of Object.values(parts)) for (const s of Object.values(pkgs)) s.sort();
  return parts;
}

/** The netlist's cells by type, Yosys's JSON's top module's ({ LUT4: 127, … }). */
export function cellCounts(json, top) {
  const m = JSON.parse(json).modules[top];
  const counts = {};
  for (const c of Object.values(m?.cells || {})) counts[c.type] = (counts[c.type] || 0) + 1;
  return counts;
}

const KNOWN = /^(LUT4|INV|FD1P3[BDIJ]X|FD1S3[BDIJ]X|CCU2|WIDEFN9|DPR16X4|DP16K|PDPSC16K|SP16K|PDP16K|DPSC512K|SP512K|PDPSC512K|MULT\w*|IB|OB|OBZ|BB|VLO|VHI)$/;
/** synth_nexus's size: LUT4s, inverters (INV), flip-flops, carries (CCU2), wide functions, distributed and block RAM, multipliers, the other cells. */
export const synthSize = cells => ({
  luts: sum(cells, /^LUT4$/), inv: sum(cells, /^INV$/), ffs: sum(cells, /^FD1[PS]3[BDIJ]X$/), carry: sum(cells, /^CCU2$/), wide: sum(cells, /^WIDEFN9$/),
  dram: sum(cells, /^DPR16X4$/), bram: sum(cells, /^(DP16K|PDPSC16K|SP16K|PDP16K)$/), lram: sum(cells, /^(DPSC512K|SP512K|PDPSC512K)$/),
  mult: sum(cells, /^MULT/), other: Object.keys(cells).filter(t => !KNOWN.test(t)).sort(),
});

/** nextpnr's warnings split: the ports it placed itself (no pin in the PDC) and the others, as they are. */
export function splitWarnings(lines) {
  const unpinned = [], other = [];
  for (const l of lines.filter(x => /^Warning:/.test(x))) {
    const m = /^Warning: IO '(.+)' is not constrained to a pin and will be automatically placed$/.exec(l)
      || /^Warning: IO (?:port )?'?([^' ]+)'? (?:is )?unconstrained/.exec(l);
    if (m) unpinned.push(m[1]); else other.push(l.replace(/^Warning:\s*/, ''));
  }
  return { unpinned, other };
}

/** The PDC of the ULX3S's LPF's clocks (FREQUENCY PORT "clk" 25 MHZ -> create_clock -period 40): nextpnr-nexus is asked the
 *  board's clock, the pins left. */
export function clockPdc(lpf) {
  const out = [];
  for (const l of lpf.split(/\r?\n/)) {
    const m = /^\s*FREQUENCY\s+PORT\s+"([^"]+)"\s+([\d.]+)\s*MHZ\s*;/i.exec(l);
    if (m) out.push(`create_clock -name {${m[1]}} -period ${+(1000 / +m[2]).toFixed(3)} [get_ports ${m[1]}]`);
  }
  return out.join('\n');
}

/** The carry chains' feed-in CCU2s (INIT0 0xFFFF: their CIN a don't care) with their CIN cut, as nextpnr-nexus does since
 *  YosysHQ/nextpnr's 'nexus: Disconnect CCU2 CIN when it's a don't care' (2026-08-11), after YoWASP's 0.11.825: Yosys's
 *  synth_lattice (0.71) ties the feed-in's undriven CIN to 0 (opt_expr -undriven, then a VLO), which 0.11.825 refuses
 *  ('CCU2 … CIN net … driven by non-CCU2 cell …'). Returns the JSON and how many were cut. */
export function cutConstantCarryIn(json, top) {
  const d = JSON.parse(json);
  let cut = 0;
  for (const c of Object.values(d.modules[top]?.cells || {})) {
    if (c.type === 'CCU2' && c.parameters?.INIT0 === '0xFFFF' && c.connections.CIN) { delete c.connections.CIN; cut++; }
  }
  return { json: cut ? JSON.stringify(d) : json, cut };
}

/** A Nexus bitstream's IDCODE, from its VERIFY_ID command (0xE2, three zero bytes, the IDCODE): 0x110f1043 the LIFCL-40's;
 *  null if it has none. */
export function bitIdcode(bit) {
  const b = Buffer.from(bit);
  for (let i = 0; i + 8 <= b.length; i++) if (b[i] === 0xe2 && !b[i + 1] && !b[i + 2] && !b[i + 3]) return `0x${b.subarray(i + 4, i + 8).toString('hex')}`;
  return null;
}

let tools = null;
async function load() {
  if (tools) return tools;
  const { runYosys } = await import('@yowasp/yosys');
  const { runNextpnrNexus, runPrjoxide } = await import('@yowasp/nextpnr-nexus');
  return (tools = { runYosys, runNextpnrNexus, runPrjoxide });
}

// a YoWASP tool's run: its output files and its lines, or its error and its lines. A null is a flush, not the end of
// a line: Yosys flushes between "Warning: " and the warning's text (#4479)
export async function run(fn, args, files) {
  const lines = [];
  let rest = '';
  const out = b => {
    if (b === null) return;
    const ls = (rest + new TextDecoder().decode(b)).replace(/\x1b\[[0-9;]*m/g, '').split('\n');   // (Yosys's colours)
    rest = ls.pop();
    lines.push(...ls);
  };
  try {
    const files2 = await fn(args, files, { stdout: out, stderr: out, decodeASCII: false, fetchProgress: () => {} });
    if (rest) lines.push(rest);
    return { files: files2, lines };
  } catch (e) {
    if (rest) lines.push(rest);
    const error = lines.filter(l => /^ERROR:|^Error:/.test(l)).pop() || (e?.code != null ? `exit code ${e.code}` : String(e?.message || e));
    return { error, lines };
  }
}

/** nextpnr-nexus's parts, from its --list-devices. */
export async function listParts() {
  const { runNextpnrNexus } = await load();
  const r = await run(runNextpnrNexus, ['--list-devices'], {});
  return partsOf(r.lines.join('\n'));
}

/** The Nexus part's back half on a synthesised flat Verilog: { synth, par, bit }, each { ok, … } or { ok: false, error }. */
export async function measureNetlist({ syn, top, pdc: clocks = '', device, seed = 1 }) {
  const { runYosys, runNextpnrNexus, runPrjoxide } = await load();
  const r = { device, synth: { ok: false }, par: { ok: false }, bit: { ok: false } };
  const y = await run(runYosys, ['-q', '-p', `read_verilog -sv top_syn.v; synth_nexus -top ${top}; write_json netlist.json`], { 'top_syn.v': syn });
  r.synth.warnings = y.lines.filter(l => /^Warning:/.test(l)).map(l => l.replace(/^Warning:\s*/, ''));
  if (y.error) return { ...r, synth: { ...r.synth, error: y.error } };
  const { json, cut } = cutConstantCarryIn(text(y.files['netlist.json']), top);
  const cells = cellCounts(json, top);
  r.synth = { ...r.synth, ok: true, cells, size: synthSize(cells), carryInCut: cut };
  const pdc = devicePdc(clocks, portBits(json, top), device);
  if (pdc == null) return { ...r, par: { ...r.par, error: `${device}: no pins of its package for ${portBits(json, top).length} ports` } };
  const args = ['--device', device, '--json', 'netlist.json', '--fasm', 'routed.fasm', '--report', 'report.json', '--seed', String(seed),
    '--timing-allow-fail', '--pdc', 'design.pdc', ...(pdcFreq(clocks) ? ['--freq', String(pdcFreq(clocks))] : [])];
  const n = await run(runNextpnrNexus, args, { 'netlist.json': json, 'design.pdc': pdc });
  r.par.warnings = splitWarnings(n.lines);
  if (n.error) return { ...r, par: { ...r.par, error: n.error } };
  const rep = JSON.parse(text(n.files['report.json']));
  const util = Object.fromEntries(Object.entries(rep.utilization || {}).filter(([, u]) => u.used).map(([k, u]) => [k, [u.used, u.available]]));
  const fmax = Object.entries(rep.fmax || {}).map(([clock, f]) => ({ clock: clock.replace(/\$.*$/, ''), achieved: +f.achieved.toFixed(1), constraint: +f.constraint.toFixed(1) }));
  r.par = { ...r.par, ok: true, util, fmax };
  const fasm = n.files['routed.fasm'];
  const p = await run(runPrjoxide, ['pack', 'routed.fasm', 'design.bit'], { 'routed.fasm': fasm });
  if (p.error) return { ...r, bit: { ok: false, error: p.error, lines: p.lines.slice(-5) } };
  const bit = p.files['design.bit'];
  r.bit = { ok: true, size: bit.length, idcode: bitIdcode(bit), warnings: p.lines.filter(l => /warning/i.test(l)) };
  // the bitstream read back by prjoxide unpack and packed again: the same bytes (Project Oxide's database knows every bit it set)
  const u = await run(runPrjoxide, ['unpack', 'design.bit', 'unpacked.fasm'], { 'design.bit': bit });
  const again = !u.error && await run(runPrjoxide, ['pack', 'unpacked.fasm', 'again.bit'], { 'unpacked.fasm': u.files['unpacked.fasm'] });
  r.bit.roundTrip = !!again && !again.error && Buffer.compare(Buffer.from(again.files['again.bit']), Buffer.from(bit)) === 0;
  return r;
}

/** An example's flat Verilog, by the Silinx toolchain's synthesis on the ULX3S (the ECP5's board): { syn, top, pdc } or { error }. */
export async function exampleNetlist(name, into) {
  const { dir, project } = exampleProject(name, exampleBoard(name, ECP5_TARGETS[0]), into);
  const job = await silinxFlow(dir, project, ['synth']);
  if (job.status !== 'ok') return { error: job.lines.filter(l => /error/i.test(l)).slice(-3).join(' | ') || job.status };
  const top = project.top;
  return { top, syn: fs.readFileSync(path.join(dir, 'build', 'open', `${top}_syn.v`), 'utf8'), pdc: clockPdc(fs.readFileSync(path.join(dir, project.constraints), 'utf8')) };
}

const bitCell = b => (b.ok ? `${b.size} bytes${b.roundTrip ? '' : ' (not read back the same)'}` : b.error ? `no: ${b.error}` : '-');
/** A device's results as a Markdown table. */
export function table(results) {
  const rows = ['| Example | Synthesis (LUT4 / FF / CCU2 / RAM) | Place & route (LUTs, FFs, IOs) | Fmax at 25 MHz | Bitstream | Warnings |', '|---|---|---|---|---|---|'];
  for (const r of results) {
    const s = r.synth?.size;
    const ram = s ? [s.dram && `${s.dram} DPR16X4`, s.bram && `${s.bram} EBR`, s.lram && `${s.lram} LRAM`].filter(Boolean).join(', ') || '0' : '';
    const u = re => { const k = Object.keys(r.par.util || {}).find(x => re.test(x)); return k ? `${r.par.util[k][0]}/${r.par.util[k][1]}` : '0'; };
    const warn = [...(r.synth?.warnings || []).map(w => `Yosys: ${w}`), ...(r.par?.warnings?.other || []).map(w => `nextpnr: ${w}`),
      ...(r.bit?.warnings || []).map(w => `prjoxide: ${w}`)];
    rows.push(`| ${r.name} | ${r.error ? `no: ${r.error}` : r.synth.ok ? `${s.luts} / ${s.ffs} / ${s.carry} / ${ram}` : `no: ${r.synth.error}`} | ${
      r.par.ok ? `${u(/COMB$/)}, ${u(/_FF$/)}, ${u(/^SEIO33/)}` : r.par.error ? `no: ${r.par.error}` : '-'} | ${
      r.par.fmax?.length ? r.par.fmax.map(f => `${f.achieved} MHz`).join(', ') : r.par.ok ? '(no clock)' : '-'} | ${
      bitCell(r.bit)} | ${warn.length ? warn.length === 1 ? warn[0] : `${warn.length}: ${[...new Set(warn)].slice(0, 3).join('; ')}` : 'none'} |`);
  }
  return rows.join('\n');
}

async function main(argv) {
  const opt = (name, def) => { const i = argv.indexOf(name); return i < 0 ? def : argv[i + 1]; };
  let devices = argv.flatMap((a, i) => (a === '--device' ? [argv[i + 1]] : []));
  let names = (opt('--examples', '') || EXAMPLES.join(',')).split(',');
  if (argv.includes('--parts')) {
    const parts = await listParts();
    console.log(`nextpnr-nexus's parts: ${JSON.stringify(parts)}`);
    devices = Object.entries(parts).flatMap(([die, pkgs]) => Object.entries(pkgs).map(([pkg, sp]) => `${die}-${sp[0]}${pkg}C`));
    names = ['gates-fpga'];
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-nexus-'));
  process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
  const all = {};
  try {
    const nets = {};
    for (const name of names) nets[name] = await exampleNetlist(name, tmp);
    for (const device of devices.length ? devices : DEVICES) {
      const results = [];
      for (const name of names) {
        const t = Date.now();
        const n = nets[name];
        const r = n.error ? { name, error: n.error, synth: {}, par: {}, bit: {} } : { name, ...(await measureNetlist({ ...n, device, seed: +opt('--seed', 1) })) };
        r.seconds = Math.round((Date.now() - t) / 1000);
        results.push(r);
        process.stderr.write(`${device} ${name}: ${r.bit.ok ? `${r.bit.size} bytes` : 'failed'} (${r.seconds} s)\n`);
      }
      all[device] = results;
      console.log(`\n### ${device}\n\n${table(results)}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const out = opt('--json');
  if (out) fs.writeFileSync(out, `${JSON.stringify(all, null, 1)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));

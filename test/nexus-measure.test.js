// The Lattice Nexus's measurement (#9212, phase 0, scripts/nexus-measure.mjs): its parts (a part's name, nextpnr-nexus's
// list of parts, the size of a netlist's cells, nextpnr's warnings split, the ULX3S's clock made a PDC, the ports' pins of a
// package, the carry chains' feed-in CIN cut, the bitstream's IDCODE, the table), then through Yosys's synth_nexus,
// nextpnr-nexus and prjoxide on the CrossLink-NX Evaluation Board's LIFCL-40-9BG400C: the examples gates (no clock) and
// blinky (its 25 MHz met), the Nexus's oscillator (OSCA) and a block RAM (DP16K), each to its bitstream, read back and
// packed again the same, no warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parsePart, partsOf, cellCounts, synthSize, splitWarnings, clockPdc, portBits, devicePdc, pdcFreq, cutConstantCarryIn, bitIdcode,
  table, run, measureNetlist, exampleNetlist, listParts, DEVICES, PINS } from '../scripts/nexus-measure.mjs';

test('a Nexus part\'s name: its die, speed, package and grade; an engineering sample marked; another family\'s none', () => {
  assert.deepEqual(parsePart('LIFCL-40-9BG400C'), { die: 'LIFCL-40', speed: '9', pkg: 'BG400', grade: 'C', es: '' });
  assert.deepEqual(parsePart('lfd2nx-40-7mg121i'), { die: 'LFD2NX-40', speed: '7', pkg: 'MG121', grade: 'I', es: '' });
  assert.deepEqual(parsePart('LIFCL-17-8UWG72CES2'), { die: 'LIFCL-17', speed: '8', pkg: 'UWG72', grade: 'C', es: 'ES2' });
  assert.equal(parsePart('LCMXO2-1200HC-4TG100C'), null);
  assert.equal(parsePart('LIFCL-40'), null);
  assert.ok(DEVICES.every(parsePart));
});

test('nextpnr-nexus\'s list of parts: by die and package, its speeds, the engineering samples left out', () => {
  assert.deepEqual(partsOf('Supported devices:\n    LIFCL-40-9BG400C\n    LIFCL-40-7BG400C  LIFCL-40-7BG400CES\n LIFCL-40-7BG400I\n    LFD2NX-40-8BG256CES2\n'),
    { 'LIFCL-40': { BG400: ['7', '9'] } });
  assert.deepEqual(partsOf(''), {});
});

test('a netlist\'s cells counted by type, and its size: LUT4s, inverters, flip-flops, carries, RAM, the other cells by name', () => {
  const json = JSON.stringify({ modules: { top: { cells: { a: { type: 'LUT4' }, b: { type: 'LUT4' }, c: { type: 'FD1P3IX' }, d: { type: 'CCU2' },
    e: { type: 'DP16K' }, f: { type: 'DPR16X4' }, g: { type: 'IB' }, h: { type: 'OSCA' }, i: { type: 'WIDEFN9' }, j: { type: 'FD1P3JX' },
    k: { type: 'INV' }, l: { type: 'SP512K' }, m: { type: 'VLO' } } }, other: { cells: { x: { type: 'LUT4' } } } } });
  const cells = cellCounts(json, 'top');
  assert.deepEqual(synthSize(cells), { luts: 2, inv: 1, ffs: 2, carry: 1, wide: 1, dram: 1, bram: 1, lram: 1, mult: 0, other: ['OSCA'] });
  assert.deepEqual(cellCounts(json, 'none'), {});
});

test('nextpnr\'s warnings: the ports it placed itself apart, the others as they are, its other lines left out', () => {
  assert.deepEqual(splitWarnings(['Info: Packing IOs..', 'Warning: something else', 'ERROR: not a warning']), { unpinned: [], other: ['something else'] });
  assert.deepEqual(splitWarnings([]), { unpinned: [], other: [] });
});

test('the ULX3S\'s LPF\'s clocks made a PDC\'s create_clock, its pins left', () => {
  assert.equal(clockPdc('LOCATE COMP "clk" SITE "G2";\nIOBUF PORT "clk" IO_TYPE=LVCMOS33;\nFREQUENCY PORT "clk" 25 MHZ;\r\n  frequency port "x" 12 MHZ;\n'),
    'create_clock -name {clk} -period 40 [get_ports clk]\ncreate_clock -name {x} -period 83.333 [get_ports x]');
  assert.equal(clockPdc('LOCATE COMP "a" SITE "B1";\n'), '');
});

test('a PDC\'s clock frequency, nextpnr-nexus\'s --freq: its first create_clock\'s period; none without one', () => {
  assert.equal(pdcFreq('create_clock -name {clk} -period 40 [get_ports clk]\ncreate_clock -period 10 [get_ports x]'), 25);
  assert.equal(pdcFreq('  create_clock -period 83.333 [get_ports clk]'), 12);
  assert.equal(pdcFreq('ldc_set_location -site {E13} [get_ports {clk}]'), null);
  assert.equal(pdcFreq(''), null);
});

test('a netlist\'s ports bit by bit, as nextpnr names them: a scalar by its name, a vector\'s bits by their index, its order', () => {
  const json = JSON.stringify({ modules: { top: { ports: { clk: { direction: 'input', bits: [2] }, led: { direction: 'output', bits: [3, 4, 5], offset: 0 },
    q: { direction: 'output', bits: [6, 7], offset: 4, upto: 1 }, one: { direction: 'output', bits: [8], offset: 0 } } } } });
  assert.deepEqual(portBits(json, 'top'), ['clk', 'led[0]', 'led[1]', 'led[2]', 'q[5]', 'q[4]', 'one[0]']);
});

test('the PDC given nextpnr-nexus: clk on the package\'s clock pin, each other port on a pin in order, its I/O type its bank\'s', () => {
  const pdc = devicePdc('create_clock -name {clk} -period 40 [get_ports clk]', ['led[0]', 'clk', 'led[1]'], 'LIFCL-40-9BG400C');
  assert.equal(pdc, ['create_clock -name {clk} -period 40 [get_ports clk]',
    'ldc_set_location -site {E13} [get_ports {clk}]', 'ldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {clk}]',
    'ldc_set_location -site {D17} [get_ports {led[0]}]', 'ldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {led[0]}]',
    'ldc_set_location -site {E18} [get_ports {led[1]}]', 'ldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {led[1]}]'].join('\n'));
  // (a high-performance bank's pin, the first of bank 3 of the LIFCL-17's QFN72: LVCMOS18H)
  const qfn = PINS['LIFCL-17-SG72'].split(' ').slice(1);
  const hp = qfn.findIndex(x => x.endsWith(':3'));
  const ports = Array.from({ length: hp + 1 }, (_, i) => `p[${i}]`);
  assert.ok(devicePdc('', ports, 'LIFCL-17-8SG72C').endsWith(`ldc_set_location -site {${qfn[hp].split(':')[0]}} [get_ports {p[${hp}]}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS18H} [get_ports {p[${hp}]}]`));
  assert.equal(devicePdc('', Array.from({ length: 33 }, (_, i) => `p[${i}]`), 'LIFCL-40-9BG400C'), null);   // (32 pins besides the clock's)
  assert.equal(devicePdc('', ['a'], 'LIFCL-40-9CABGA999C'), null);
  assert.equal(devicePdc('', ['a'], 'LCMXO2-1200HC-4TG100C'), null);
  // each package's pins: 33, none twice, its first a clock pin of its bank
  for (const [k, v] of Object.entries(PINS)) {
    const pins = v.split(' ').map(x => x.split(':')[0]);
    assert.equal(pins.length, 33, k);
    assert.equal(new Set(pins).size, 33, k);
  }
});

test('the carry chains\' feed-in CCU2s (INIT0 0xFFFF): their CIN cut, as upstream nextpnr-nexus does; the others kept', () => {
  const ccu = (INIT0, connections) => ({ type: 'CCU2', parameters: { INIT0, INIT1: '0x00AA' }, connections });
  const json = JSON.stringify({ modules: { top: { cells: {
    lo: { type: 'VLO', connections: { Z: [9] } },
    feed: ccu('0xFFFF', { CIN: [9], COUT: [10] }),
    next: ccu('0x96AA', { CIN: [10], COUT: [11] }),
    zero: ccu('0xFFFF', { CIN: ['0'], COUT: [12] }),
    open: ccu('0xFFFF', { COUT: [13] }),
    low: ccu('0x96AA', { CIN: [9], COUT: [14] }) } } } });
  const { json: out, cut } = cutConstantCarryIn(json, 'top');
  assert.equal(cut, 2);
  const cells = JSON.parse(out).modules.top.cells;
  assert.deepEqual([cells.feed, cells.next, cells.zero, cells.open, cells.low].map(c => c.connections),
    [{ COUT: [10] }, { CIN: [10], COUT: [11] }, { COUT: [12] }, { COUT: [13] }, { CIN: [9], COUT: [14] }]);   // (low: nextpnr's error stays)
  const none = JSON.stringify({ modules: { top: { cells: { a: ccu('0x96AA', { CIN: [3] }) } } } });
  assert.deepEqual(cutConstantCarryIn(none, 'top'), { json: none, cut: 0 });
});

test('a bitstream\'s IDCODE: the word after its VERIFY_ID command; none in a bitstream without one', () => {
  assert.equal(bitIdcode(Uint8Array.from([0x4c, 0x53, 0x43, 0x43, 0xff, 0xe2, 0, 0, 0, 0x11, 0x0f, 0x10, 0x43, 0x22])), '0x110f1043');
  assert.equal(bitIdcode(Uint8Array.from([0xe2, 0, 0, 1, 2, 3, 4, 5])), null);
  assert.equal(bitIdcode(new Uint8Array(0)), null);
});

test('the table: one row per example, what failed and why, the warnings counted', () => {
  const ok = { name: 'blinky', synth: { ok: true, warnings: [], size: { luts: 84, ffs: 92, carry: 35, dram: 0, bram: 1, lram: 0 } },
    par: { ok: true, warnings: { unpinned: [], other: [] }, util: { OXIDE_COMB: [183, 32256], OXIDE_FF: [92, 32256], SEIO33_CORE: [27, 111] }, fmax: [{ clock: 'clk', achieved: 310.9, constraint: 25 }] },
    bit: { ok: true, size: 807832, warnings: [], roundTrip: true } };
  const bad = { name: 'micro80', synth: { ok: true, warnings: ['w1'], size: { luts: 1, ffs: 1, carry: 0, dram: 2, bram: 0, lram: 0 } },
    par: { ok: false, warnings: { unpinned: [], other: ['w2'] }, error: 'ERROR: too big' }, bit: { ok: false } };
  const unread = { ...ok, name: 'pong', bit: { ...ok.bit, roundTrip: false } };
  const lines = table([ok, bad, { name: 'x', error: 'synthesis failed', synth: {}, par: {}, bit: {} }, unread]).split('\n');
  assert.equal(lines.length, 6);
  assert.equal(lines[2], '| blinky | 84 / 92 / 35 / 1 EBR | 183/32256, 92/32256, 27/111 | 310.9 MHz | 807832 bytes | none |');
  assert.equal(lines[3], '| micro80 | 1 / 1 / 0 / 2 DPR16X4 | no: ERROR: too big | - | - | 2: Yosys: w1; nextpnr: w2 |');
  assert.equal(lines[4], '| x | no: synthesis failed | - | - | - | none |');
  assert.match(lines[5], /^\| pong \| .* \| 807832 bytes \(not read back the same\) \| none \|$/);
});

test('a tool\'s lines: a flush in the middle of a line leaves the line whole, the last line without its newline kept', async () => {
  const enc = s => new TextEncoder().encode(s);
  const tool = async (args, files, { stdout, stderr }) => {
    stdout(enc('Info: one\nWarning: ')); stdout(null); stdout(enc('the text\n')); stdout(null);
    stderr(enc('\x1b[1mlast')); stderr(null);
    return { 'out.txt': 'x' };
  };
  assert.deepEqual(await run(tool, [], {}), { files: { 'out.txt': 'x' }, lines: ['Info: one', 'Warning: the text', 'last'] });
  const failing = async (args, files, { stdout }) => { stdout(enc('ERROR: ')); stdout(null); stdout(enc('it failed\n')); throw Object.assign(new Error('x'), { code: 1 }); };
  assert.deepEqual(await run(failing, [], {}), { error: 'ERROR: it failed', lines: ['ERROR: it failed'] });
});

test('nextpnr-nexus\'s parts in YoWASP\'s package: the LIFCL-40, the LIFCL-17 and the Certus-NX\'s LFD2NX-40, each package and speed', { timeout: 600000 }, async () => {
  const speeds = ['7', '8', '9'];
  assert.deepEqual(await listParts(), {
    'LIFCL-40': { BG400: speeds, MG289: speeds, SG72: speeds, MG121: speeds, BG256: speeds },
    'LIFCL-17': { MG121: speeds, UWG72: speeds, SG72: speeds, BG256: speeds },
    'LFD2NX-40': { BG256: speeds, BG196: speeds, MG121: speeds },
  });
  // (PINS has every one of their packages, and no other)
  assert.deepEqual(Object.keys(PINS).sort(), Object.entries(await listParts()).flatMap(([d, p]) => Object.keys(p).map(k => `${d}-${k}`)).sort());
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-nexus-test-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const DEVICE = 'LIFCL-40-9BG400C';
// a design's build on the LIFCL-40: synthesised, placed and routed at its pins, its bitstream (the part's whole
// configuration, a block RAM's contents adding to it) read back and packed again the same, the LIFCL-40's IDCODE; no warning
async function build(design) {
  const r = await measureNetlist({ ...design, device: DEVICE });
  assert.ok(r.synth.ok && r.par.ok && r.bit.ok, JSON.stringify(r));
  assert.deepEqual(r.synth.warnings, []);
  assert.deepEqual(r.par.warnings, { unpinned: [], other: [] });
  assert.deepEqual(r.bit.warnings, []);
  assert.equal(r.bit.idcode, '0x110f1043');
  assert.equal(r.bit.roundTrip, true);
  return r;
}

test('gates on the LIFCL-40: its 6 ports on their pins, no clock, the bitstream the part\'s whole configuration', { timeout: 600000 }, async () => {
  const n = await exampleNetlist('gates-fpga', tmp);
  assert.equal(n.pdc, '');
  const r = await build(n);
  assert.equal(r.synth.carryInCut, 0);
  assert.deepEqual(r.par.util.SEIO33_CORE, [6, 111]);
  assert.deepEqual(r.par.fmax, []);
  assert.equal(r.bit.size, 807832);
});

test('blinky on the LIFCL-40: its 27 ports on their pins, its carry chains\' feed-in CIN cut, the global clock (DCC) at the board\'s 25 MHz met', { timeout: 600000 }, async () => {
  const n = await exampleNetlist('blinky-fpga', tmp);
  assert.equal(n.error, undefined);
  assert.equal(n.pdc, 'create_clock -name {clk} -period 40 [get_ports clk]');
  const r = await build(n);
  assert.deepEqual(r.synth.size, { luts: 84, inv: 10, ffs: 92, carry: 35, wide: 9, dram: 0, bram: 0, lram: 0, mult: 0, other: [] });
  assert.equal(r.synth.carryInCut, 5);
  assert.deepEqual(r.par.util.SEIO33_CORE, [27, 111]);
  assert.deepEqual(r.par.util.DCC, [1, 62]);
  assert.equal(r.par.fmax.length, 1);
  assert.equal(r.par.fmax[0].constraint, 25);
  assert.ok(r.par.fmax[0].achieved > 25, JSON.stringify(r.par.fmax));
  assert.equal(r.bit.size, 807832);
});

const COUNTER = 'reg [27:0] c = 0; always @(posedge clk) c <= c + 1;';
test('the Nexus\'s oscillator (OSCA): placed, the clock nextpnr derives from its divider timed and met', { timeout: 600000 }, async () => {
  const syn = `module top(output [7:0] led); wire clk; OSCA #(.HF_CLK_DIV("8")) u_osc(.HFOUTEN(1'b1), .HFCLKOUT(clk)); ${COUNTER} assign led = c[27:20]; endmodule`;
  const r = await build({ syn, top: 'top' });
  assert.deepEqual(r.synth.size.other, ['OSCA']);
  assert.deepEqual(r.par.util.OSC_CORE, [1, 1]);
  assert.deepEqual(r.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 53.5]]);
  assert.ok(r.par.fmax[0].achieved > 53.5, JSON.stringify(r.par.fmax));
});

test('a block RAM (DP16K): 512 bytes inferred, placed in an EBR, its contents in the bitstream', { timeout: 600000 }, async () => {
  const syn = 'module top(input clk, input we, input [8:0] a, input [7:0] d, output reg [7:0] q); reg [7:0] m [0:511]; always @(posedge clk) begin if (we) m[a] <= d; q <= m[a]; end endmodule';
  const r = await build({ syn, top: 'top', pdc: 'create_clock -name {clk} -period 40 [get_ports clk]' });
  assert.equal(r.synth.size.bram, 1);
  assert.deepEqual(r.par.util.OXIDE_EBR, [1, 84]);
  assert.equal(r.bit.size, 810415);
});

// The Lattice Nexus's back end (#9212): the CrossLink-NX's and Certus-NX's families, their parts, their synthesis's resources,
// and a design from HDL to its bitstream through runFlow with YoWASP's nextpnr-nexus and prjoxide (synth_lattice -family lifcl /
// lfd2nx); the bitstream read back by prjoxide unpack and packed again, the same bytes, its part's IDCODE in it.
import { checkNexusBit } from '../core/nexus-bitstream.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, backendOf, familyOfPart, familyName, deviceFamily, constraintsFormatOf, constraintsExtOf, bitstreamExtOf, openOnlyDevice, PDC, CROSSLINKNX_PARTS, CERTUSNX_PARTS,
  NEXUS_SPEEDS, nexusDevice, nexusCarryIn, nextpnrNexusNode, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { nexusUtilization, clockName } from '../packages/silinx-fpga/src/open-flow-nexus.js';
import { orderSteps } from '../packages/silinx-fpga/src/open-steps.js';
import { boardConstraintsText } from '../packages/silinx-fpga/src/board-constraints.js';
import { readPins, writePins } from '../core/constraints-format.js';
import { BOARDS } from '../core/devices.js';

const BLINKY = 'module blinky(input clk, output reg [1:0] led);\n  reg [23:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[23:22]; end\nendmodule\n';
const pins = ([clk, l0, l1]) => `ldc_set_location -site {${clk}} [get_ports {clk}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {clk}]\ncreate_clock -name {clk} -period 83.333 [get_ports {clk}]\n`
  + `ldc_set_location -site {${l0}} [get_ports {led[0]}]\nldc_set_location -site {${l1}} [get_ports {led[1]}]\n`;
// (pins of bank 0 or 1, 3.3 V, of each package: Project Oxide's database, scripts/nexus-measure.mjs's PINS)
const NX40 = { top: 'blinky', family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9', steps: ['synth', 'translate', 'par', 'bitgen'] };
const NX17 = { top: 'blinky', family: 'crosslinknx', device: 'lifcl-17', pkg: 'bg256', speed: '-8', steps: ['synth', 'translate', 'par', 'bitgen'] };
const CNX = { top: 'blinky', family: 'certusnx', device: 'lfd2nx-40', pkg: 'bg256', speed: '-8', steps: ['synth', 'translate', 'par', 'bitgen'] };
const PINS_BG400 = pins(['E13', 'L19', 'L15']), PINS_BG256 = pins(['C15', 'G16', 'G14']), PINS_17 = pins(['C15', 'F16', 'G15']);

// the IDCODE after VERIFY_ID (0xE2, three zero bytes)
function idcode(bit) {
  for (let i = 0; i + 8 <= bit.length; i++) {
    if (bit[i] === 0xe2 && !bit[i + 1] && !bit[i + 2] && !bit[i + 3]) return ((bit[i + 4] << 24) | (bit[i + 5] << 16) | (bit[i + 6] << 8) | bit[i + 7]) >>> 0;
  }
  return null;
}

test('#9212 the CrossLink-NX and Certus-NX families: their parts, formats, back ends\' steps and constraints, synthesis\'s resources', () => {
  for (const p of ['lifcl-40', 'LIFCL-17']) assert.equal(familyOfPart(p), 'crosslinknx', p);
  assert.equal(familyOfPart('lfd2nx-40'), 'certusnx');
  for (const p of ['lifcl', 'lfcpnx-100', 'lifcl-40-9bg400c']) assert.equal(familyOfPart(p), null, p);   // (CertusPro-NX: not in YoWASP's package)
  assert.deepEqual([familyName('crosslinknx'), familyName('certusnx')], ['CrossLink-NX', 'Certus-NX']);
  for (const d of [{ part: 'lifcl-40' }, { part: 'lfd2nx-40' }]) {
    assert.deepEqual([openOnlyDevice(d), constraintsFormatOf(d), constraintsExtOf(d), bitstreamExtOf(d)], [true, 'pdc', '.pdc', '.bit'], d.part);
  }
  assert.equal(deviceFamily({ family: 'crosslinknx', part: 'lfd2nx-40' }), 'certusnx');
  assert.deepEqual(CROSSLINKNX_PARTS, { 'lifcl-17': ['mg121', 'uwg72', 'sg72', 'bg256'], 'lifcl-40': ['mg121', 'sg72', 'bg256', 'mg289', 'bg400'] });
  assert.deepEqual(CERTUSNX_PARTS, { 'lfd2nx-40': ['mg121', 'bg196', 'bg256'] });
  assert.deepEqual(NEXUS_SPEEDS, ['-7', '-8', '-9']);
  assert.deepEqual([nexusDevice('lifcl-40', 'bg400', '-9'), nexusDevice('lfd2nx-40', 'bg256', '8')], ['LIFCL-40-9BG400C', 'LFD2NX-40-8BG256C']);
  for (const id of ['crosslinknx', 'certusnx']) {
    const b = backendOf(id);
    assert.equal(b.id, id);
    assert.equal(b.constraints, PDC);
    assert.deepEqual(b.steps.map(s => [s.id, s.label]), [['synth', 'Synthesize - Yosys'], ['postsynth', 'Generate Post-Synthesis Simulation Model'], ['translate', 'Translate'],
      ['par', 'Place & Route - nextpnr'],
      ['trce', 'Generate Post-Place & Route Static Timing'], ['bitgen', 'Generate Programming File - prjoxide']]);
    assert.deepEqual(orderSteps(b.steps, ['bitgen']), ['synth', 'translate', 'par', 'bitgen']);
  }
  assert.deepEqual(nexusUtilization({ LUT4: 24, INV: 2, FD1P3IX: 20, FD1P3DX: 6, CCU2: 12, WIDEFN9: 1, DPR16X4: 3, DP16K: 1, PDP16K: 1, DCC: 1, PLL: 1, OSCA: 1, IB: 1, OB: 2, BB: 1, MULT9X9: 1 }),
    { luts: 26, flipFlops: 26, latches: 0, ios: 4, carry: 12, muxes: 1, distributedRam: 3, blockRam: 2, multipliers: 1, clockBuffers: 1, dcms: 1, cells: 78 });
  assert.equal(backendOf('crosslinknx').synthName('luts'), 'Number of LUT4s');
  assert.deepEqual(['clk_IB_I_O', '$glbnet$clk', 'clk$x'].map(clockName), ['clk', 'clk', 'clk']);
});

test('#9212 nexusCarryIn: a feed-in CCU2\'s CIN (INIT0 0xFFFF) cut, as upstream nextpnr does; any other kept; no feed-in, the same text', () => {
  const net = cells => JSON.stringify({ modules: { top: { cells } } });
  const feed = { type: 'CCU2', parameters: { INIT0: '0xFFFF' }, connections: { CIN: ['0'], A0: [2] } };
  const chain = { type: 'CCU2', parameters: { INIT0: '0x96AA' }, connections: { CIN: [5] } };
  const out = JSON.parse(nexusCarryIn(net({ a: feed, b: chain })));
  assert.deepEqual(out.modules.top.cells.a.connections, { A0: [2] });
  assert.deepEqual(out.modules.top.cells.b.connections, { CIN: [5] });
  const same = net({ b: chain });
  assert.equal(nexusCarryIn(same), same);
});

const np = nextpnrNexusNode();
function memoryIo(pdc, extra = {}) {
  const log = [], files = {};
  return { log, files, io: { log: l => log.push(l), sources: () => [{ path: 'blinky.v', lang: 'verilog', text: BLINKY }], ucf: pdc, ucfName: pdc ? 'blinky.pdc' : null,
    yosys: yosysNode, nextpnr: { crosslinknx: np }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {}, ...extra } };
}
const warnings = log => log.filter(l => /^WARNING/.test(l));
const quiet = { stdout: () => {}, stderr: () => {}, fetchProgress: () => {}, decodeASCII: false };

// (the 40k's 32256 cells, its 3.3 V banks' pins on the BG400 and the BG256 alike; the 17k's 13824, its BG256's 23 pins of 3.3 V)
for (const [spec, pdc, size, id, [cells, seio, vcc]] of [[NX40, PINS_BG400, 807832, 0x110f1043, [32256, 111, 86]], [NX17, PINS_17, 371996, 0x010f0043, [13824, 23, 74]],
  [CNX, PINS_BG256, 807832, 0x310f1043, [32256, 111, 86]]]) {
  test(`#9212 a design from HDL to its bitstream on the ${nexusDevice(spec.device, spec.pkg, spec.speed)}: synth_lattice, nextpnr-nexus at the PDC's pins, prjoxide pack; read back by unpack`, async () => {
    const { log, files, io } = memoryIo(pdc, spec.family === 'certusnx' ? { nextpnr: { certusnx: np } } : {});
    const r = await runFlow(spec, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(warnings(log), []);
    assert.deepEqual(log.filter(l => /^=== SILINX STEP/.test(l)), ['synth', 'translate', 'par', 'bitgen'].map(s => `=== SILINX STEP ${s} ===`));
    assert.ok(log.includes('Netlist of <blinky> read; constraints: blinky.pdc, 3 pin location(s), 1 PERIOD constraint(s).'), log.join('\n'));
    assert.deepEqual(r.report.synthesis.utilization.map(u => [u.name, u.used]), [['Number of LUT4s', 1], ['Number of flip-flops', 26], ['Number of carry cells', 13], ['Number of IOs', 3]]);
    assert.deepEqual(r.report.map.utilization.map(u => [u.name, u.used, u.total]), [['DCC', 1, 62], ['OXIDE_COMB', 28, cells], ['OXIDE_FF', 26, cells], ['SEIO33_CORE', 3, seio], ['VCC_DRV', 1, vcc]]);
    // (the clock by its port's name, not its input buffer's net, clk_IB_I_O; the PDC's 12 MHz, given as --freq too)
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 12]]);
    assert.ok(r.report.par.fmax[0].achieved > 12 && r.report.par.constraintsMet);
    const bit = files['blinky.bit'];
    assert.equal(r.report.bit.size, size);
    assert.equal(bit.length, size);
    assert.equal(idcode(bit), id);
    // (read whole as before it programs a board: every CRC of prjoxide's, a bit changed found)
    assert.deepEqual([checkNexusBit(bit).idcode, checkNexusBit(bit).size], [id, size]);
    const damaged = Buffer.from(bit);
    damaged[size >> 1] ^= 4;
    assert.throws(() => checkNexusBit(damaged), /^Error: the bitstream is damaged \(/);
    assert.equal(log.at(-2), `Bitstream: build/blinky.bit (${size} bytes, prjoxide)`);
    // prjoxide unpack, then pack again: the same bytes
    const { runPrjoxide } = await import('@yowasp/nextpnr-nexus');
    const unpacked = (await runPrjoxide(['unpack', 'design.bit', 'design.fasm'], { 'design.bit': bit }, quiet))['design.fasm'];
    const again = (await runPrjoxide(['pack', 'design.fasm', 'again.bit'], { 'design.fasm': unpacked }, quiet))['again.bit'];
    assert.ok(Buffer.from(again).equals(Buffer.from(bit)), 'prjoxide pack of unpack: the same bitstream');
  });
}

test('#9212 the timing report; a bitstream from an earlier run\'s routed design', async () => {
  const { files, io } = memoryIo(PINS_BG400);
  const r = await runFlow({ ...NX40, steps: ['synth', 'translate', 'par', 'trce'] }, io);
  assert.ok(r.ok, r.error);
  assert.equal(files['blinky.bit'], undefined);
  assert.match(files['open/timing.txt'], /^Static timing of blinky on lifcl-40 after Place & Route: nextpnr-nexus's timing analysis/);
  assert.match(files['open/timing.txt'], /\nClock clk: [\d.]+ MHz/);
  const next = memoryIo(PINS_BG400);
  Object.assign(next.files, files);
  const r2 = await runFlow({ ...NX40, steps: ['bitgen'] }, next.io);
  assert.ok(r2.ok, r2.error);
  assert.equal(next.files['blinky.bit'].length, 807832);
});

test('#9212 the errors: a part, a package or a speed nextpnr-nexus does not have, a port with no pin, a pin it does not have, no nextpnr, no routed design', async () => {
  const fail = async (spec, io) => { const r = await runFlow({ ...NX40, ...spec }, io); assert.equal(r.ok, false); return r.error; };
  assert.equal(await fail({ device: 'lifcl-33', pkg: 'bg256' }, memoryIo(PINS_BG400).io), 'lifcl-33: not a part of nextpnr-nexus (lifcl-17, lifcl-40)');
  assert.equal(await fail({ pkg: 'cabga256' }, memoryIo(PINS_BG400).io), 'lifcl-40: nextpnr-nexus has no CABGA256 package of it (MG121, SG72, BG256, MG289, BG400)');
  assert.equal(await fail({ speed: '-6' }, memoryIo(PINS_BG400).io), 'lifcl-40: no speed grade of nextpnr-nexus (-7, -8, -9)');
  // (a Certus-NX part on the CrossLink-NX's back end: its parts only)
  assert.match(await fail({ device: 'lfd2nx-40', pkg: 'bg256' }, memoryIo(PINS_BG256).io), /^lfd2nx-40: not a part of nextpnr-nexus \(lifcl-17/);
  const unplaced = memoryIo('ldc_set_location -site {E13} [get_ports {clk}]\n');
  const e = await fail({}, unplaced.io);
  assert.equal(e, 'nextpnr-nexus places no port itself: the ports led[0], led[1] have no pin');
  assert.ok(unplaced.log.includes('Give each port its pin in the PDC (ldc_set_location -site {<pin>} [get_ports {<port>}]), or remove it from the top.'));
  assert.equal(await fail({}, memoryIo(null).io), 'nextpnr-nexus places no port itself: the ports clk, led[0], led[1] have no pin');
  const bad = memoryIo(PINS_BG400.replace('{E13}', '{ZZ99}'));
  assert.match(await fail({}, bad.io), /^nextpnr-nexus failed: /);
  assert.ok(bad.log.some(l => /ERROR: .*ZZ99/.test(l)), 'nextpnr\'s error in the log');
  const none = memoryIo(PINS_BG400, { nextpnr: {} });
  assert.match(await fail({}, none.io), /^nextpnr-nexus is not in this installation/);
  assert.ok(none.log.includes('Install it: npm install @yowasp/nextpnr-nexus'));
  assert.match(await fail({ steps: ['bitgen'] }, memoryIo(PINS_BG400).io), /^no routed design: run Place & Route first/);
});

test('#9212 the CrossLink-NX Evaluation Board\'s constraints: a PDC, each pin its board\'s I/O standard; read and written back in the interface\'s names', () => {
  const b = BOARDS.find((x) => x.id === 'crosslink-nx-evn');
  const text = boardConstraintsText({ device: b.device, board: b, assignments: { clk: { loc: 'L13' }, 'led<0>': { loc: 'E17' } }, clocks: [{ net: 'clk', period: '83.333 ns' }], header: 'UCF for blinky' });
  assert.equal(text, '# PDC for blinky\n\nldc_set_location -site {L13} [get_ports {clk}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {clk}]\n'
    + 'ldc_set_location -site {E17} [get_ports {led[0]}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {led[0]}]\ncreate_clock -name {clk} -period 83.333 [get_ports {clk}]\n');
  const m = readPins(b.device, text);
  assert.deepEqual([m.assignments['led<0>'], m.clocks.map((c) => c.net)], [{ loc: 'E17', iostandard: 'LVCMOS33' }, ['clk']]);
  assert.match(writePins(b.device, { ...m, header: 'again', board: b }), /^# again\nldc_set_location -site \{L13\} \[get_ports \{clk\}\]\n/);
});

test('#9212 the Certus-NX Versa\'s constraints: each pin its bank\'s standard, the switches\' and buttons\' pull-ups; Check Constraints says a pin of another voltage', async () => {
  const { boardAutoAssign } = await import('../packages/silinx-fpga/src/node.js');
  const { constraintsDiagnostics } = await import('../core/constraints-check.js');
  const b = BOARDS.find((x) => x.id === 'certus-nx-versa');
  assert.deepEqual(b.device, { family: 'certusnx', part: 'lfd2nx-40', package: 'bg256', speed: '-8' });
  const vec = (name, dir, w) => ({ name, dir, width: w, msb: w > 1 ? w - 1 : null, lsb: w > 1 ? 0 : null });
  const { assignments, unmatched } = boardAutoAssign([vec('clk', 'in', 1), vec('sw', 'in', 8), vec('btn', 'in', 4), vec('hex0', 'out', 8), vec('tx', 'out', 1)], b);
  assert.deepEqual(unmatched, []);
  const text = boardConstraintsText({ device: b.device, board: b, assignments, clocks: [{ net: 'clk', period: '40 ns' }], header: 'top' });
  const m = readPins(b.device, text);
  const of = (n) => [m.assignments[n].loc, m.assignments[n].iostandard, m.assignments[n].pull ?? null];
  assert.deepEqual([0, 1, 2, 3, 4, 7].map((k) => of(`sw<${k}>`)), [['L10', 'LVCMOS15H', 'up'], ['E16', 'LVCMOS18', 'up'], ['L11', 'LVCMOS15H', 'up'], ['R3', 'LVCMOS15H', 'up'], ['A4', 'LVCMOS33', 'up'], ['C5', 'LVCMOS33', 'up']]);
  assert.deepEqual([0, 1, 2, 3].map((k) => of(`btn<${k}>`)), [['G4', 'LVCMOS18', 'up'], ['G2', 'LVCMOS18', 'up'], ['J16', 'LVCMOS33', 'up'], ['G3', 'LVCMOS18', 'up']]);
  assert.deepEqual([of('clk'), of('hex0<7>'), of('tx')], [['F16', 'LVCMOS33', null], ['F9', 'LVCMOS33', null], ['E13', 'LVCMOS33', null]]);
  assert.match(text, /\ncreate_clock -name \{clk\} -period 40 \[get_ports \{clk\}\]\n/);
  // (the 1.5 V bank 3's L10 written as 3.3 V: an error; as the board has it, none)
  const check = (t) => constraintsDiagnostics('pdc', t, { device: b.device, board: b }).map((x) => [x.severity, x.message]);
  assert.deepEqual(check(text), []);
  const wrong = text.replace(/(-iobuf \{IO_TYPE=)LVCMOS15H([^\n]*\{sw\[0\]\})/, '$1LVCMOS33$2');
  assert.notEqual(wrong, text);
  assert.deepEqual(check(wrong), [['error', 'IO_TYPE=LVCMOS33 of sw[0]: the pin L10 (sw<0>) is in a bank at 1.5 V on the Lattice Certus-NX Versa Evaluation Board (LVCMOS15H), not 3.3 V']]);
});

// The MachXO2's and MachXO3's back end (#6184): the families, their parts, their synthesis's resources, and a design from HDL to
// its bitstream through runFlow with YoWASP's nextpnr-machxo2 and ecppack (synth_lattice -family xo2 / xo3); the bitstream read
// back by ecpunpack and packed again, the same bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runFlow, backendOf, familyOfPart, familyName, deviceFamily, constraintsFormatOf, constraintsExtOf, bitstreamExtOf, openOnlyDevice, LPF, MACHXO2_PARTS, MACHXO3_PARTS,
  machxo2Device, nextpnrMachxo2Node, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { machxo2Utilization } from '../packages/silinx-fpga/src/open-flow-machxo2.js';
import { orderSteps } from '../packages/silinx-fpga/src/open-steps.js';

const BLINKY = 'module blinky(input clk, output reg [1:0] led);\n  reg [23:0] c = 0;\n  always @(posedge clk) begin c <= c + 1; led <= c[23:22]; end\nendmodule\n';
const pins = ([clk, l0, l1]) => `LOCATE COMP "clk" SITE "${clk}";\nIOBUF PORT "clk" IO_TYPE=LVCMOS33;\nFREQUENCY PORT "clk" 12 MHZ;\nLOCATE COMP "led[0]" SITE "${l0}";\nLOCATE COMP "led[1]" SITE "${l1}";\n`;
// (a pin of each package: the MachXO2 Pico Kit's clock and two LEDs, the MachXO3LF Starter Kit's)
const XO2 = { top: 'blinky', family: 'machxo2', device: 'lcmxo2-1200ze', pkg: 'mg132', speed: '-1', steps: ['synth', 'translate', 'par', 'bitgen'] };
const XO3 = { top: 'blinky', family: 'machxo3', device: 'lcmxo3lf-6900c', pkg: 'bg256', speed: '-5', steps: ['synth', 'translate', 'par', 'bitgen'] };
const PINS_XO2 = pins(['C8', 'B1', 'C1']), PINS_XO3 = pins(['C8', 'H11', 'J13']);

test('#6184 the MachXO2 and MachXO3 families: their parts, formats, back ends\' steps and constraints, synthesis\'s resources', () => {
  for (const p of ['lcmxo2-1200hc', 'LCMXO2-1200ZE', 'lcmxo2-640uhc', 'lcmxo2-7000he']) assert.equal(familyOfPart(p), 'machxo2', p);
  for (const p of ['lcmxo3lf-6900c', 'LCMXO3L-4300C', 'lcmxo3d-9400hc']) assert.equal(familyOfPart(p), 'machxo3', p);
  assert.equal(familyOfPart('lcmxo640c'), null);   // (the MachXO, not the MachXO2)
  assert.deepEqual([familyName('machxo2'), familyName('machxo3')], ['MachXO2', 'MachXO3']);
  for (const d of [{ part: 'lcmxo2-1200hc' }, { part: 'lcmxo3lf-6900c' }]) {
    assert.deepEqual([openOnlyDevice(d), constraintsFormatOf(d), constraintsExtOf(d), bitstreamExtOf(d)], [true, 'lpf', '.lpf', '.bit'], d.part);
  }
  assert.equal(deviceFamily({ family: 'machxo2', part: 'lcmxo3lf-6900c' }), 'machxo3');
  assert.deepEqual(Object.keys(MACHXO2_PARTS), ['lcmxo2-640uhc', 'lcmxo2-1200hc', 'lcmxo2-1200ze']);
  assert.deepEqual(Object.keys(MACHXO3_PARTS), ['lcmxo3l-4300c', 'lcmxo3lf-4300c', 'lcmxo3l-6900c', 'lcmxo3lf-6900c', 'lcmxo3lf-6900e']);
  assert.deepEqual([machxo2Device('lcmxo2-1200hc', 'tg100', '-4'), machxo2Device('lcmxo3lf-6900c', 'bg256', '5')], ['LCMXO2-1200HC-4TG100C', 'LCMXO3LF-6900C-5BG256C']);
  for (const id of ['machxo2', 'machxo3']) {
    const b = backendOf(id);
    assert.equal(b.id, id);
    assert.equal(b.constraints, LPF);
    // (no simulation models: Silinx has no models of its cells)
    assert.deepEqual(b.steps.map(s => [s.id, s.label]), [['synth', 'Synthesize - Yosys'], ['translate', 'Translate'], ['par', 'Place & Route - nextpnr'],
      ['trce', 'Generate Post-Place & Route Static Timing'], ['bitgen', 'Generate Programming File - ecppack']]);
    assert.deepEqual(orderSteps(b.steps, ['bitgen']), ['synth', 'translate', 'par', 'bitgen']);
    assert.throws(() => orderSteps(b.steps, ['postsynth']), /no step postsynth/);
  }
  assert.deepEqual(machxo2Utilization({ LUT4: 24, TRELLIS_FF: 26, CCU2D: 12, PFUMX: 2, L6MUX21: 1, TRELLIS_DPR16X4: 3, DP8KC: 1, PDPW8KC: 1, DCCA: 1, EHXPLLJ: 1, OSCH: 1, TRELLIS_IO: 4 }),
    { luts: 24, flipFlops: 26, latches: 0, ios: 4, carry: 12, muxes: 3, distributedRam: 3, blockRam: 2, multipliers: 0, clockBuffers: 1, dcms: 1, cells: 77 });
  assert.equal(backendOf('machxo2').synthName('luts'), 'Number of LUT4s');
});

const np = nextpnrMachxo2Node();
function memoryIo(lpf, extra = {}) {
  const log = [], files = {};
  return { log, files, io: { log: l => log.push(l), sources: () => [{ path: 'blinky.v', lang: 'verilog', text: BLINKY }], ucf: lpf, ucfName: lpf ? 'blinky.lpf' : null,
    yosys: yosysNode, nextpnr: { machxo2: np }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {}, ...extra } };
}
const warnings = log => log.filter(l => /^WARNING/.test(l));
const quiet = { stdout: () => {}, stderr: () => {}, fetchProgress: () => {}, decodeASCII: false };

for (const [spec, lpf, die, size, util] of [[XO2, PINS_XO2, 'LCMXO2-1200', 45060, [['DCCA', 1, 8], ['TRELLIS_COMB', 30, 1280], ['TRELLIS_FF', 26, 1280], ['TRELLIS_IO', 3, 108]]],
  [XO3, PINS_XO3, 'LCMXO3-6900', 191836, [['DCCA', 1, 8], ['TRELLIS_COMB', 30, 6864], ['TRELLIS_FF', 26, 6864], ['TRELLIS_IO', 3, 336]]]]) {
  test(`#6184 a design from HDL to its bitstream on the ${spec.device}: synth_lattice, nextpnr-machxo2 at the LPF's pins, ecppack; read back by ecpunpack`, async () => {
    const { log, files, io } = memoryIo(lpf);
    const r = await runFlow(spec, io);
    assert.ok(r.ok, r.error);
    assert.deepEqual(warnings(log), []);
    assert.deepEqual(log.filter(l => /^=== SILINX STEP/.test(l)), ['synth', 'translate', 'par', 'bitgen'].map(s => `=== SILINX STEP ${s} ===`));
    assert.ok(log.includes('Netlist of <blinky> read; constraints: blinky.lpf, 3 pin location(s), 1 PERIOD constraint(s).'));
    assert.deepEqual(r.report.synthesis.utilization.map(u => [u.name, u.used]), [['Number of flip-flops', 26], ['Number of carry cells', 12]]);
    assert.deepEqual(r.report.map.utilization.map(u => [u.name, u.used, u.total]), util);
    // (the clock by its port's name, not nextpnr's global net's, clk$TRELLIS_IO_IN$glb_clk)
    assert.deepEqual(r.report.par.fmax.map(f => [f.clock, f.constraint]), [['clk', 12]]);
    assert.ok(r.report.par.fmax[0].achieved > 12 && r.report.par.constraintsMet);
    const bit = files['blinky.bit'];
    assert.equal(r.report.bit.size, size);
    assert.equal(bit.length, size);
    assert.equal(log.at(-2), `Bitstream: build/blinky.bit (${size} bytes, ecppack)`);
    assert.match(files['open/routed.config'], new RegExp(`^\\.device ${die}\\n`));
    // ecpunpack, then ecppack again: the same bytes
    const { runEcpunpack, runEcppack } = await import('@yowasp/nextpnr-machxo2');
    const unpacked = (await runEcpunpack(['design.bit', 'design.config'], { 'design.bit': bit }, quiet))['design.config'];
    assert.match(new TextDecoder().decode(unpacked), new RegExp(`^\\.device ${die}\\n`));
    const again = (await runEcppack(['design.config', 'again.bit'], { 'design.config': unpacked }, quiet))['again.bit'];
    assert.ok(Buffer.from(again).equals(Buffer.from(bit)), 'ecppack of ecpunpack: the same bitstream');
  });
}

test('#6184 without pins: each port warned once (not again by nextpnr), nextpnr places it; a bitstream from an earlier run\'s routed design; the timing report', async () => {
  const { log, files, io } = memoryIo(null);
  const r = await runFlow({ ...XO3, steps: ['synth', 'translate', 'par', 'trce'] }, io);
  assert.ok(r.ok, r.error);
  assert.deepEqual(warnings(log), ['clk', 'led[0]', 'led[1]'].map(p => `WARNING:Place - the port ${p} has no pin (LOCATE in the LPF): nextpnr places it anywhere.`));
  assert.equal(files['blinky.bit'], undefined);
  assert.match(files['open/timing.txt'], /^Static timing of blinky on lcmxo3lf-6900c after Place & Route: nextpnr-machxo2's timing analysis/);
  assert.match(files['open/timing.txt'], /\nClock clk: [\d.]+ MHz/);
  const next = memoryIo(null);
  Object.assign(next.files, files);
  const r2 = await runFlow({ ...XO3, steps: ['bitgen'] }, next.io);
  assert.ok(r2.ok, r2.error);
  assert.equal(next.files['blinky.bit'].length, 191836);
});

test('#6184 the errors: a part or a package nextpnr-machxo2 does not have, no speed, a pin it does not have, no nextpnr, no routed design', async () => {
  const fail = async (spec, io) => { const r = await runFlow({ ...XO2, ...spec }, io); assert.equal(r.ok, false); return r.error; };
  assert.equal(await fail({ device: 'lcmxo2-7000he', pkg: 'tg144' }, memoryIo(PINS_XO2).io), 'lcmxo2-7000he: not a part of nextpnr-machxo2 (lcmxo2-640uhc, lcmxo2-1200hc, lcmxo2-1200ze)');
  assert.equal(await fail({ device: 'lcmxo2-1200hc', pkg: 'uwg25' }, memoryIo(PINS_XO2).io), 'lcmxo2-1200hc: nextpnr-machxo2 has no UWG25 package of it (SG32, TG100, TG144, MG132)');
  assert.equal(await fail({ speed: '' }, memoryIo(PINS_XO2).io), 'lcmxo2-1200ze: no speed grade');
  // (a MachXO3 part on the MachXO2's back end: its parts only)
  assert.match(await fail({ device: 'lcmxo3lf-6900c', pkg: 'bg256' }, memoryIo(PINS_XO2).io), /^lcmxo3lf-6900c: not a part of nextpnr-machxo2 \(lcmxo2-640uhc/);
  const bad = memoryIo('LOCATE COMP "clk" SITE "ZZ99";\n');
  assert.match(await fail({}, bad.io), /^nextpnr-machxo2 failed: /);
  assert.ok(bad.log.some(l => /^ {2}ERROR: .*ZZ99/.test(l)), 'nextpnr\'s error in the log');
  const none = memoryIo(PINS_XO2, { nextpnr: {} });
  assert.match(await fail({}, none.io), /^nextpnr-machxo2 is not in this installation/);
  assert.ok(none.log.includes('Install it: npm install @yowasp/nextpnr-machxo2'));
  assert.match(await fail({ steps: ['bitgen'] }, memoryIo(PINS_XO2).io), /^no routed design: run Place & Route first/);
});

test('#6184 the MachXO3 on the browser\'s io: io.nextpnr.machxo3, the flow worker\'s by the project\'s family', async () => {
  const { io, files } = memoryIo(PINS_XO3, { nextpnr: { machxo3: np } });
  const r = await runFlow(XO3, io);
  assert.ok(r.ok, r.error);
  assert.equal(files['blinky.bit'].length, 191836);
});

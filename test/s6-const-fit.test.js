// The Spartan-6's constants in a switch box that cannot tie them all from its GND_WIRE and VCC_WIRE (#10423,
// packages/silinx-fpga/src/fpga/s6/const-fit.js, xdl.js): shift registers side by side, their address a constant, went
// round nextpnr's router for ever or were refused. The check alone on a slice's pins; the delay lines through the
// application's flow, their 1's from the TIEOFF's KEEP1 as ISE ties them; and the router's rounds counted, a run that never
// ends stopped with what to try (open-flow-nextpnr-s6.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { constantsFit } from '../packages/silinx-fpga/src/fpga/s6/const-fit.js';
import { tieoffFor } from '../packages/silinx-fpga/src/fpga/s6/tieoffs.js';
import { ROUTE_ROUNDS, routeRounds } from '../packages/silinx-fpga/src/open-flow-nextpnr-s6.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { s6Device } from './s6-lib.mjs';
import { silinxFlow } from './examples-lib.mjs';

test('constantsFit: a slice\'s constants, one value or a few of both fit; a delay line\'s four LUTs, both on their first inputs, do not', () => {
  const { device } = s6Device('xc6slx16csg324-3');
  const site = device.sites().find(s => s.type === 'SLICEM' && /^SLICE_X\d+Y(2\d)$/.test(s.name)).name;
  const beside = site.replace(/X(\d+)/, (_, x) => `X${Number(x) + 1}`);   // (the switch box's other slice: a pin named x.BX)
  const node = p => (p.startsWith('x.') ? device.sitePinNode(beside, p.slice(2)) : device.sitePinNode(site, p));
  const tie = (pins, power) => ({ from: tieoffFor(device, node(pins[0]), power).node, pins: pins.map(node) });
  const fits = (gnd, vcc, used = []) => constantsFit(device, { gnd: gnd.length ? tie(gnd, 'gnd') : null, vcc: vcc.length ? tie(vcc, 'vcc') : null, used: used.map(node) });
  const each = (...ks) => ks.flatMap(k => ['A', 'B', 'C', 'D'].map(l => l + k));
  assert.equal(fits([], []), true);
  assert.equal(fits([], each(1, 2, 3, 4, 5, 6)), true);
  assert.equal(fits(each(1, 2), []), true);
  assert.equal(fits(['A1'], ['A6', 'B6', 'C6', 'D6']), true);
  // 30 cycles: the address's 0 on A2, B2 and C2, its 1's and the enable beside them; with the signals at AX to DX and at the
  // other slice's BX and CX, whose inputs would be the constants' way round
  const thirty = [['A2', 'B2', 'C2'], ['CE', 'D2', ...each(1, 3, 4, 5, 6)]];
  assert.equal(fits(...thirty), true);
  assert.equal(fits(...thirty, ['AX', 'BX', 'CX', 'DX', 'x.BX', 'x.CX']), false);
  // 17 cycles: the 0's on inputs that GND_WIRE reaches only through another pin's, its signal there
  assert.equal(fits(each(3, 4, 5), ['CE', ...each(1, 2, 6)], ['AX', 'BX', 'CX', 'DX']), false);
});

// shift registers of n cycles, w wide
const delay = (w, n, a) => `module top(input clk, input d, ${a ? 'input [4:0] a, ' : ''}output reg q);
  reg [${w - 1}:0] s = 0, r; reg [${w - 1}:0] m [0:${n - 1}]; integer i;
  always @(posedge clk) begin
    s <= {s[${w - 2}:0], d}; m[0] <= s${a ? ' ^ {a, a}' : ''};
    for (i = 1; i < ${n}; i = i + 1) m[i] <= m[i-1];
    r <= m[${n - 1}]; q <= ^r;
  end
endmodule
`;
for (const [w, n, a, line, ports, was] of [[4, 30, false, 14, '2 port bit(s) have no LOC constraint (d, q)', 'nextpnr went round for ever'],
  [8, 17, true, 15, '7 port bit(s) have no LOC constraint (d, a<0>, a<1>, a<2>, a<3>, a<4>, q)', 'nextpnr could not route an arc']]) {
  test(`#10423 a delay line of ${n} cycles, ${w} bits wide, implemented (${was})`, async t => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-s6-const-'));
    t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
    fs.writeFileSync(path.join(tmp, 'top.v'), delay(w, n, a));
    fs.writeFileSync(path.join(tmp, 'top.ucf'), 'NET "clk" LOC = "V10";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 10 ns;\n');
    const project = { name: 'delay', version: 1, device: { family: 'spartan6', part: 'xc6slx16', package: 'csg324', speed: '-3' }, top: 'top',
      files: [{ path: 'top.v', lang: 'verilog', role: 'design' }], constraints: 'top.ucf' };
    const job = await silinxFlow(tmp, project), lines = job.lines.map(l => (typeof l === 'string' ? l : l.text));
    assert.equal(job.status, 'ok', lines.filter(l => /ERROR|nextpnr, seed/.test(l)).join('\n'));
    assert.deepEqual(lines.filter(l => /WARNING/.test(l)), [
      `WARNING: ${ports}: Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream`,
      `WARNING:Yosys - Replacing memory \\m with list of registers. See top_syn.v:${line}`]);
    assert.equal(lines.filter(l => /^nextpnr, seed \d: minimum period/.test(l)).length, 3);   // (every seed routed)
    const x = parseXdl(fs.readFileSync(path.join(tmp, 'build/open/routed.xdl'), 'utf8')), inst = new Map(x.insts.map(i => [i.name, i]));
    const kept = x.nets.filter(e => e.outpins[0]?.pin === 'KEEP1');
    assert.ok(kept.length >= 1);
    for (const e of kept) {
      const src = inst.get(e.outpins[0].inst);
      assert.deepEqual([e.type, src.type], ['vcc', 'TIEOFF']);
      assert.ok(src.cfg.some(c => c.attr === '_VCC_SOURCE' && c.value === 'KEEP1'));
      for (const p of e.inpins) assert.match(p.pin, /^([A-D][12X]|CE)$/);   // (the inputs VCC_WIRE has no switch of its own to)
      assert.ok(e.pips.some(p => /^KEEP1_WIRE$/.test(p.from)));
    }
  });
}

test('routeRounds: the lines passed on; the router stopped once, after its rounds, only while wires are taken twice, with what to try', () => {
  const run = lines => { const seen = [], on = routeRounds(l => seen.push(l)); let e = null; for (const l of lines) { try { on(l); } catch (x) { assert.equal(e, null); e = x; } } return { seen, e }; };
  const round = (k, over) => `Info:     iter=${k} wires=1234 overused=${over} overuse=${over} archfail=NA`;
  const rounds = (n, over) => Array.from({ length: n }, (_, k) => round(k + 1, over));
  assert.ok(ROUTE_ROUNDS >= 170);   // (ten times the examples' longest)
  const ok = run([...rounds(ROUTE_ROUNDS - 1, 2), 'Info: Router2 time 1.00s']);
  assert.deepEqual([ok.e, ok.seen.length], [null, ROUTE_ROUNDS]);
  assert.equal(run([...rounds(ROUTE_ROUNDS - 1, 2), round(ROUTE_ROUNDS, 0)]).e, null);
  const { e, seen } = run(rounds(ROUTE_ROUNDS + 5, 2));
  assert.equal(seen.length, ROUTE_ROUNDS + 5);
  assert.equal(e.message, `2 wires are still taken by more than one net after ${ROUTE_ROUNDS} rounds of the router`);
  assert.match(e.hint, /^Another netlist .* Optimization Goal or Effort, .* pins, or make the design smaller\.$/);
  assert.match(run([round(ROUTE_ROUNDS, 1)]).e.message, /^1 wire is still taken/);
});

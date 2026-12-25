// The clock's uncertainty in the Spartan-6's timing (#10699), as ISE's trce adds it in 413 reports: 0.035 ns to a path between
// registers (twice in the period of one between the clock's two edges), 0.025 ns at a pad, none in a component's own limit, a
// hold check or a path from pad to pad.
import test from 'node:test';
import assert from 'node:assert/strict';
import { placedXdlS6 } from '../packages/silinx-fpga/src/fpga/s6/xdl.js';
import { analyzeTimingS6, speedModelS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { SPEED_4 } from '../packages/silinx-fpga/src/fpga/timing.js';
import { periodBoundsS6 } from '../packages/silinx-fpga/src/fpga/s6/timing-bounds.js';
import { timingReport } from '../packages/silinx-fpga/src/fpga/timing-checks.js';
import { parseXdl, writeXdl } from '../packages/silinx-fpga/src/xdl.js';
import { s6Device, s6Phys, s6Verilog, s6PlaceNextpnr, NEXYS3_SW, NEXYS3_LD } from './s6-lib.mjs';

const LX16 = 'xc6slx16csg324-3', { device } = s6Device(LX16), near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, ${b} expected`);

test('the Spartan-6\'s two speed grades have trce\'s uncertainty, the Spartan-3E none', () => {
  for (const part of [LX16, 'xc6slx9csg324-2']) assert.deepEqual(speedModelS6(part).clock.uncertainty, { path: 0.035, pad: 0.025 }, part);
  assert.equal(SPEED_4.clock.uncertainty, undefined);
});

test('added once to a path between registers, twice to the period of one between two edges, at the pads its own; none in a limit, a hold or from pad to pad', { timeout: 300000 }, async () => {
  // (clk: from one edge to the same; clk2: from its rising edge to its falling one alone; clk3: a DSP48A1's own least period the longest; clk to clk2)
  const nl = await s6Verilog(`module m(input clk, input clk2, input clk3, input [7:0] d, output reg [2:0] y, output [2:0] z, output x, output w);
  reg [7:0] a = 0; reg p = 0, q = 0; reg [15:0] m = 0; wire [47:0] o;
  always @(posedge clk) begin a <= a + d; y <= {^a, &a, |a}; end
  always @(posedge clk2) p <= ^a;
  always @(negedge clk2) q <= p ^ d[0];
  always @(posedge clk3) m <= {m[14:0], d[1]};
  DSP48A1 #(.A0REG(0), .A1REG(1), .B0REG(0), .B1REG(0), .CREG(0), .DREG(1), .MREG(0), .PREG(1), .OPMODEREG(0), .CARRYINREG(0), .CARRYOUTREG(0), .CARRYINSEL("OPMODE5"), .RSTTYPE("SYNC"))
    u(.CLK(clk3), .A({2'b0, m}), .B(18'b0), .C(48'b0), .D({2'b0, m}), .OPMODE(8'b00011101), .P(o), .PCIN(48'b0), .CARRYIN(1'b0),
      .CEA(1'b1), .CEB(1'b1), .CEC(1'b1), .CED(1'b1), .CEM(1'b1), .CEP(1'b1), .CEOPMODE(1'b1), .CECARRYIN(1'b1),
      .RSTA(1'b0), .RSTB(1'b0), .RSTC(1'b0), .RSTD(1'b0), .RSTM(1'b0), .RSTP(1'b0), .RSTOPMODE(1'b0), .RSTCARRYIN(1'b0));
  assign z = o[30:28], x = q, w = d[2] ^ d[3];
endmodule`);
  const pins = [['clk', 'V10'], ['clk2', 'T8'], ['clk3', 'U8'], ...NEXYS3_SW.map((l, i) => [`d<${i}>`, l]).filter(([, l]) => l !== 'T8' && l !== 'U8'), ...NEXYS3_LD.slice(0, 3).map((l, i) => [`y<${i}>`, l]), ...NEXYS3_LD.slice(3, 6).map((l, i) => [`z<${i}>`, l]), ['x', NEXYS3_LD[6]], ['w', NEXYS3_LD[7]]];
  const d = s6Phys(nl, pins.map(([n, l]) => `NET "${n}" LOC = "${l}" ;`).join('\n'));
  const design = parseXdl(writeXdl(placedXdlS6(d.nl, d.packed, d.phys, await s6PlaceNextpnr(d, LX16), { part: LX16, device })));
  const model = speedModelS6(LX16), { uncertainty, ...clock } = model.clock;
  const r = analyzeTimingS6(design, device), was = analyzeTimingS6(design, device, { model: { ...model, clock } });
  // the periods
  const kinds = r.clocks.map((c, i) => {
    const o = was.clocks[i], limit = !c.path.some(s => s.kind === 'net');
    assert.equal(c.clock, o.clock);
    assert.deepEqual(c.path, o.path, 'the same path, its elements as they were');
    near(c.period - o.period, limit ? 0 : c.half ? 0.07 : 0.035, `${c.clock}'s period`);
    assert.equal(c.uncertainty, limit ? undefined : 0.035);
    assert.equal(o.uncertainty, undefined);
    return limit ? 'limit' : c.half ? 'half' : 'path';
  });
  assert.deepEqual([...kinds].sort(), ['half', 'limit', 'path']);
  // each path to a register, its slack, and the paths between clocks
  const all = r.paths(1000), before = new Map(was.paths(1000).map(p => [`${p.path.at(-1).inst}.${p.path.at(-1).pin}`, p]));
  assert.ok(all.length > 10);
  for (const p of all) near(p.period - before.get(`${p.path.at(-1).inst}.${p.path.at(-1).pin}`).period, p.path.some(s => s.kind === 'net') || p.path[0].inst !== p.path.at(-1).inst || p.path[0].pin !== p.path.at(-1).pin ? (p.half ? 0.07 : 0.035) : 0, 'a path');
  assert.ok(Math.min(...r.slack) > -1e-9, 'the slowest path\'s connections have the least slack, 0');
  assert.ok(r.cross.length > 0);
  r.cross.forEach((x, i) => near(x.delay - was.cross[i].delay, 0.035, 'between two clocks'));
  // the pads, and what has none
  for (const [kind, key, ns] of [['inputs', 'setup', 0.025], ['inputs', 'hold', 0], ['outputs', 'delay', 0.025], ['padToPad', 'delay', 0], ['hold', 'slack', 0]]) {
    assert.ok(r.pads[kind].length > 0, kind);
    r.pads[kind].forEach((x, i) => near(x[key] - was.pads[kind][i][key], ns, `${kind} ${key}`));
  }
  // the least periods have it too, no more than the period
  for (const b of periodBoundsS6(design, device, r)) assert.ok(b.logic <= b.placement + 1e-9 && b.placement <= b.period + 1e-9, b.clock);
  // the report's line, under each clock that has it
  const lines = l => timingReport(l).filter(x => /^ {2}uncertainty/.test(x));
  assert.deepEqual(lines(r).map(x => x.trim()).sort(), ["uncertainty    0.035  the clock's, as ISE's timing analyzer adds it", "uncertainty    0.035  the clock's, as ISE's timing analyzer adds it (in half a period)"]);
  assert.deepEqual(lines(was), []);
});

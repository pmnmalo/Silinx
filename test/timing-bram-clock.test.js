// The Spartan-3E's block RAM on the falling edge (#9904): the block inverts its clock (CLKAINV, CLKBINV), no LUT on it; and
// each port of a block RAM timed by its own clock and its own edge. Routed by the open flow, simulated after Place & Route.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { SPEED_4, analyzeTiming, timingGraph } from '../packages/silinx-fpga/src/fpga/timing.js';
import { orderOpenSteps } from '../packages/silinx-fpga/src/open-steps.js';
import { parseSdf, annotateSdf } from '../core/sdf.js';
import { device, flow, simulate } from './timesim-lib.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) <= 0.0015, `${a} is not ${b}`);
const net = (name, out, ...ins) => ({ name, outpins: [{ inst: out[0], pin: out[1] }], inpins: ins.map(([inst, pin]) => ({ inst, pin })), pips: [] });

test('timingGraph: each port of a block RAM by its own clock, its own edge', () => {
  const inst = (name, type, cfg = {}) => ({ name, type, placed: true, cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })) });
  const arcs = i => (i.type === 'RAMB16' ? { comb: [], setup: [['DIA0', 0.2]], clkToOut: [['DOB0', 3]], input: [], output: [], clock: true }
    : { comb: [], setup: [['BX', 0.3]], clkToOut: [['XQ', 1]], input: [], output: [], clock: true });
  const run = (clkB, invB) => {
    const d = { insts: [inst('p', 'IBUF'), inst('p2', 'IBUF'), inst('a', 'SLICEL'), inst('q', 'SLICEL'), inst('r', 'RAMB16', { CLKAINV: 'CLKA', CLKBINV: invB })],
      nets: [net('clk', ['p', 'I'], ['a', 'CLK'], ['r', 'CLKA'], ...(clkB === 'clk' ? [['r', 'CLKB'], ['q', 'CLK']] : [])), ...(clkB === 'clk2' ? [net('clk2', ['p2', 'I'], ['r', 'CLKB'], ['q', 'CLK'])] : []),
        net('d', ['a', 'XQ'], ['r', 'DIA0']), net('o', ['r', 'DOB0'], ['q', 'BX'])] };
    const tg = timingGraph(d, SPEED_4, { arcs, clockPin: /^CLK[AB]?$/ });
    return tg.analyze(Float64Array.from(tg.conns, () => 0.5));
  };
  // a (1) -> 0.5 -> port A's setup (0.2); port B's output (3) -> 0.5 -> q's setup (0.3)
  const one = run('clk', 'CLKB');
  assert.deepEqual([one.clocks.length, one.cross.length], [1, 0]); near(one.period, 3.8);
  // port B alone on the falling edge: half a period to q, port A's still a whole one
  near(run('clk', 'CLKB_B').period, 7.6);
  // port B and q on a clock of their own: each clock its path, none between the two
  const two = run('clk2', 'CLKB');
  assert.deepEqual([two.clocks.map(c => [c.clock, +c.period.toFixed(3)]).sort(), two.cross.length], [[['clk', 1.7], ['clk2', 3.8]], 0]);
});

test('timingGraph: the Spartan-6\'s block RAM pins: each port\'s clock; in simple dual port the data in port A\'s, the data out port B\'s', () => {
  const inst = (name, type, cfg = {}) => ({ name, type, placed: true, cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })) });
  const arcs = i => (i.type === 'RAMB8BWER' ? { comb: [], setup: [['DIBDI0', 0.2], ['WEAWEL0', 0.2]], clkToOut: [['DOADO0', 3]], input: [], output: [], clock: true }
    : { comb: [], setup: [['AX', 0.3]], clkToOut: [['AQ', 1]], input: [], output: [], clock: true });
  // a on clk writes DIBDI0 and WEAWEL0; DOADO0 read by q on clk2; port A on clk, port B on clk2
  const run = cfg => {
    const d = { insts: [inst('p', 'IOB'), inst('p2', 'IOB'), inst('a', 'SLICEX'), inst('q', 'SLICEX'), inst('r', 'RAMB8BWER', cfg)],
      nets: [net('clk', ['p', 'I'], ['a', 'CLK'], ['r', 'CLKAWRCLK']), net('clk2', ['p2', 'I'], ['r', 'CLKBRDCLK'], ['q', 'CLK']),
        net('d', ['a', 'AQ'], ['r', 'DIBDI0'], ['r', 'WEAWEL0']), net('o', ['r', 'DOADO0'], ['q', 'AX'])] };
    const tg = timingGraph(d, SPEED_4, { arcs, clockPin: /^(CLK|CLKAWRCLK|CLKBRDCLK)$/ }), r = tg.analyze(Float64Array.from(tg.conns, () => 0.5));
    return [r.clocks.map(c => [c.clock, +c.period.toFixed(3)]).sort(), r.cross.map(x => [x.from, x.to])];
  };
  assert.deepEqual(run({ RAM_MODE: 'SDP' }), [[['clk', 1.7], ['clk2', 3.8]], []]);
  // (true dual port: B's data in and A's data out are the other clock's)
  assert.deepEqual(run({ RAM_MODE: 'TDP' }), [[['clk', 1.7]], [['clk', 'clk2']]]);
});

const TB = `\`timescale 1ps/1ps
module tb;
  reg clk = 0, d = 0; reg [15:0] bits = 16'b1011001110001011; wire q; integer k, i, seen = 0; reg [7:0] h = 0; reg [7:0] miss = 0;
  top dut (.clk(clk), .d(d), .q(q));
  initial begin
    #200000;
    for (k = 0; k < 64; k = k + 1) begin
      #2000 if (k > 12) for (i = 0; i < 8; i = i + 1) if (q !== h[i]) miss[i] = 1;
      h = {h[6:0], d}; d = bits[k % 16];
      #6000 clk = 1; #8000 clk = 0;
    end
    $display("done %b", miss);
  end
endmodule
`;
const attr = '(* ram_style = "block" *) reg [15:0] m [0:511];';
const DESIGNS = {
  // written and read on the falling edge, read first: q is d by way of the memory, its address fixed
  'one port': `reg [15:0] di = 0, r = 0; ${attr} always @(posedge clk) begin di <= {di[14:0], d}; q <= r[0]; end always @(negedge clk) begin m[9'd5 ^ {9{di[15] & 1'b0}}] <= di; r <= m[9'd5]; end`,
  // written on the falling edge, read by the other port on the rising one
  'two ports, one edge each': `reg [15:0] di = 0, r = 0; reg [8:0] wa = 0, ra = 9'd511; ${attr} always @(posedge clk) begin di <= {di[14:0], d}; wa <= wa + 1; ra <= wa; r <= m[ra]; q <= r[0]; end always @(negedge clk) m[wa] <= di;`,
};
const SOURCE = body => [{ path: 'top.v', lang: 'verilog', text: `module top(input clk, input d, output reg q);\n${body}\nendmodule\n` }];
const missed = log => log.filter(l => /^done|WARNING|ERROR/.test(l));
for (const [name, body] of Object.entries(DESIGNS)) {
  test(`#9904 a block RAM on the falling edge, ${name}: the block inverts its clock, no LUT; timed, and simulated placed and routed as its source`, { timeout: 300000 }, async () => {
    const ucf = 'NET "clk" LOC = "B8";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 16 ns;\n';
    const r = await flow({ top: 'top', steps: orderOpenSteps(['trce', 'postpar', 'bitgen']) }, SOURCE(body), [], ucf);
    assert.equal(r.ok, true, r.lines.join('\n'));
    const d = parseXdl(r.store['open/routed.xdl']), rams = d.insts.filter(i => i.type === 'RAMB16');
    assert.equal(rams.length, 1);
    const inv = rams[0].cfg.filter(c => /^CLK[AB]INV$/.test(c.attr)).map(c => c.value).sort();
    assert.equal(inv.filter(v => /_B$/.test(v)).length, 1, inv.join(' '));
    const sta = analyzeTiming(d, device());
    assert.deepEqual([sta.clocks.length, sta.cross.length, sta.derived.length], [1, 0, 0]);
    assert.ok(r.report.timing.met && sta.period > 4 && sta.period < 16, String(sta.period));
    assert.deepEqual(r.lines.filter(l => /^WARNING:Timing|^Not timed/.test(l)), []);
    // which delay of d its output is: the source's, and one only (the bench tells the edges apart)
    const source = simulate([{ path: 'tb.v', lang: 'verilog', text: TB }], 'm.v', SOURCE(body)[0].text, 'tb', 2e6, /^done/);
    assert.deepEqual(source.diags, []);
    const want = missed(source.log);
    assert.match(want[0], /^done 1*01*$/);
    const a = annotateSdf(r.store['netgen/par/top_timesim.v'], 'verilog', parseSdf(r.store['netgen/par/top_timesim.sdf']));
    assert.deepEqual(a.missing, []);
    const s = simulate([{ path: 'tb.v', lang: 'verilog', text: TB }], 'm.v', a.text, 'tb', 2e6, /^done/);
    assert.deepEqual(s.diags, []);
    assert.deepEqual(missed(s.log), want);
  });
}

// Silinx toolchain - a clock inverted in a LUT is the same clock half a period later (#9892): the paths between the two
// timed, the way there their skew (packages/silinx-fpga/src/fpga/timing-clocks.js), on the Spartan-3E and the Spartan-6;
// clocks really unrelated named in the console, never "All constraints were met." over paths not timed.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { SPEED_4, analyzeTiming, checkCross, checkPeriods, clockNamer, clockPort, clockSources, timingGraph, timingReport, untimedClocks } from '../packages/silinx-fpga/src/fpga/timing.js';
import { clockTracer, derivedClocks, derivedSkew, lutThrough, tracedPort } from '../packages/silinx-fpga/src/fpga/timing-clocks.js';
import { analyzeTimingS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { orderOpenSteps } from '../packages/silinx-fpga/src/open-steps.js';
import { parseSdf, annotateSdf } from '../core/sdf.js';
import { flow, simulate } from './timesim-lib.mjs';

const near = (a, b, eps = 0.0015) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
const slice = (name, cfg = {}, type = 'SLICEL') => ({ name, type, placed: true, cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })) });
const net = (name, out, ...ins) => ({ name, outpins: [{ inst: out[0], pin: out[1] }], inpins: ins.map(([inst, pin]) => ({ inst, pin })), pips: [] });

test('lutThrough: a LUT that passes or inverts one input, whatever its equation is written over; null for any other', () => {
  const x = (eq, more) => lutThrough(slice('s', { F: `#LUT:D=${eq}`, FXMUX: 'F', ...more }), 'X');
  assert.deepEqual(x('~A3'), { pin: 'F3', invert: 1 });
  assert.deepEqual(x('A1'), { pin: 'F1', invert: 0 });
  assert.deepEqual(x('((A1*~A2)+(~A1*~A2))'), { pin: 'F2', invert: 1 });       // A1 drops out
  for (const eq of ['(A1*A2)', '(A1@A2)', '0', '1']) assert.equal(x(eq), null, eq);
  assert.equal(x('~A3', { FXMUX: 'FXOR' }), null);                             // the carry's XOR drives X
  assert.deepEqual(lutThrough(slice('s', { G: '#LUT:D=~A4', GYMUX: 'G' }), 'Y'), { pin: 'G4', invert: 1 });
  // the Spartan-6's: O6 to A … D, either to its MUX pin
  const s6 = slice('s', { B6LUT: '#LUT:O6=(A6+~A6)*(~A2)', B5LUT: '#LUT:O5=A4', BOUTMUX: 'O5' }, 'SLICEX');
  assert.deepEqual([lutThrough(s6, 'B'), lutThrough(s6, 'BMUX'), lutThrough(s6, 'BQ')], [{ pin: 'B2', invert: 1 }, { pin: 'B4', invert: 0 }, null]);
  assert.equal(lutThrough({ name: 'b', type: 'BUFGMUX', cfg: [] }, 'O'), null);
  assert.equal(lutThrough(undefined, 'X'), null);
});

// clk -> BUFG g -> a, b's clocks; g -> LUT inv -> n, m's clock; n -> LUT inv2 -> p, k's clock; g and e -> a LUT -> gate, z's
const INV = { F: '#LUT:D=~A1', FXMUX: 'F' };
const TREE = {
  insts: [{ name: 'clk', type: 'IBUF', cfg: [] }, { name: 'bg', type: 'BUFGMUX', cfg: [] }, slice('inv', INV), slice('inv2', INV),
    slice('and', { F: '#LUT:D=(A1*A2)', FXMUX: 'F' }), ...['a', 'b', 'm', 'k', 'z'].map(n => slice(n))],
  nets: [net('clk_i', ['clk', 'I'], ['bg', 'I0']), net('g', ['bg', 'O'], ['a', 'CLK'], ['b', 'CLK'], ['inv', 'F1'], ['and', 'F1']), net('n', ['inv', 'X'], ['m', 'CLK'], ['inv2', 'F1']),
    net('p', ['inv2', 'X'], ['k', 'CLK']), net('e', ['a', 'XQ'], ['and', 'F2']), net('gate', ['and', 'X'], ['z', 'CLK'])],
};
const CLK = /^CLK$/;

test('derivedClocks: a clock through one inverter, two, a gate; the port and the edges they come from', () => {
  assert.deepEqual([...derivedClocks(TREE, CLK)], [['n', { clock: 'g', invert: 1 }], ['p', { clock: 'g', invert: 0 }]]);
  const t = clockTracer(TREE)('p');
  assert.deepEqual([t.root, t.invert, t.luts, t.from, t.kind], ['clk_i', 0, 2, 'n', 'lut']);
  assert.deepEqual(['g', 'n', 'p', 'gate'].map(n => tracedPort(TREE, n)), ['clk', 'clk', 'clk', null]);
  assert.equal(clockPort(TREE, 'n'), 'clk');
  // the inverted clock half the port's period later, the twice inverted one at its own edges
  const src = n => clockSources(TREE).get(n) ?? null;
  assert.deepEqual(['g', 'n', 'p'].map(n => [src(n).port, src(n).f, src(n).o]), [['clk', 1, 0], ['clk', 1, 0.5], ['clk', 1, 0]]);
  assert.equal(src('gate'), null);
  // only the inverted one clocks anything: it stands for the clock
  const alone = { insts: TREE.insts, nets: [TREE.nets[0], net('g', ['bg', 'O'], ['inv', 'F1']), net('n', ['inv', 'X'], ['m', 'CLK'])] };
  assert.equal(derivedClocks(alone, CLK).size, 0);
  // a loop of inverters ends
  const loop = { insts: [slice('inv', INV), slice('m')], nets: [net('n', ['inv', 'X'], ['inv', 'F1'], ['m', 'CLK'])] };
  assert.equal(derivedClocks(loop, CLK).size, 0);
  assert.deepEqual([clockTracer(loop)('n').root, clockTracer(loop)('n').from, tracedPort(loop, 'n'), clockSources(loop).size], ['n', null, null, 0]);
  // of two inverters, clocking both ways
  const ring = { insts: [slice('inv', INV), slice('inv2', INV), slice('m'), slice('k')], nets: [net('n', ['inv', 'X'], ['inv2', 'F1'], ['m', 'CLK']), net('p', ['inv2', 'X'], ['inv', 'F1'], ['k', 'CLK'])] };
  derivedSkew(ring, derivedClocks(ring, CLK), CLK, { wire: () => 1, lut: () => 1, buffer: 1, line: () => 0 });
});

test('derivedSkew: the delay of each load\'s way after its clock\'s', () => {
  const s = derivedSkew(TREE, derivedClocks(TREE, CLK), CLK, { wire: () => 1, lut: () => 0.7, buffer: 1.8, line: (n, p) => (p.pin === 'F1' ? 1.3 : 0) });
  near(s.inst.get('m'), 1.3 + 0.7 + 1); near(s.inst.get('k'), 1.3 + 0.7 + 1 + 0.7 + 1);
  assert.equal(s.inst.has('a'), false);
  assert.deepEqual(s.clocks.map(c => [c.net, c.clock, c.invert, c.pins]), [['n', 'g', 1, 1], ['p', 'g', 0, 1]]);
  assert.equal(derivedSkew(TREE, new Map(), CLK, {}).clocks.length, 0);
});

test('timingGraph: a path to the inverted clock is a half-period one, its skew once each way', () => {
  // a -> m -> b: 1 clock to out, 0.5 the wire, 0.3 setup; m's clock 3 later
  const d = { insts: TREE.insts, nets: [...TREE.nets.slice(0, 3), net('q', ['a', 'XQ'], ['m', 'BX']), net('r', ['m', 'XQ'], ['b', 'BX'])] };
  const arcs = () => ({ comb: [], setup: [['BX', 0.3]], clkToOut: [['XQ', 1]], input: [], output: [], clock: true });
  const tg = timingGraph(d, SPEED_4, { arcs, clockPin: CLK });
  assert.deepEqual([...tg.derived.keys()], ['n']);
  const delays = Float64Array.from(tg.conns, () => 0.5);
  const flat = tg.analyze(delays);
  assert.deepEqual([flat.clocks.length, flat.cross.length], [1, 0]);
  near(flat.period, 2 * 1.8);
  near(tg.analyze(delays, new Map([['m', 3]])).period, 2 * (1.8 + 3));        // m -> b launched 3 later
});

test('timingGraph: a constant is no clock: a block RAM with its unused port\'s clock tied to 0 is timed by its other port\'s', () => {
  const inst = (name, type) => ({ name, type, placed: true, cfg: [] }), n = (name, type, out, ...ins) => ({ name, type, outpins: [{ inst: out[0], pin: out[1] }], inpins: ins.map(([i, p]) => ({ inst: i, pin: p })), pips: [] });
  const d = { insts: [inst('p', 'IBUF'), inst('z', 'SLICEL'), inst('q', 'SLICEL'), inst('r', 'RAMB16')],
    nets: [n('clk', '', ['p', 'I'], ['q', 'CLK'], ['r', 'CLKA']), n('GLOBAL_LOGIC0_7', 'gnd', ['z', 'Y'], ['r', 'CLKB']), n('o', '', ['r', 'DOA0'], ['q', 'BX'])] };
  const arcs = i => ({ comb: [], setup: i.name === 'q' ? [['BX', 0.3]] : [], clkToOut: i.name === 'r' ? [['DOA0', 3]] : [], input: [], output: [], clock: i.name !== 'z' });
  const tg = timingGraph(d, SPEED_4, { arcs, clockPin: /^CLK[AB]?$/ }), r = tg.analyze(Float64Array.from(tg.conns, () => 0.5));
  assert.deepEqual([r.clocks.map(c => [c.clock, +c.period.toFixed(3)]), r.cross], [[['clk', 3.8]], []]);
  assert.deepEqual([...derivedClocks(d, /^CLK[AB]?$/).keys()], []);
});

test('clockNamer: a clock only Yosys names is said by its port; its own net\'s name when two clocks would share one', () => {
  const n = (name, out, ...ins) => ({ name, outpins: [{ inst: out[0], pin: out[1] }], inpins: ins.map(([i, p]) => ({ inst: i, pin: p })), pips: [] });
  const d = { insts: [{ name: 'clk', type: 'IOB', cfg: [] }, { name: 'b1', type: 'BUFG', cfg: [] }, { name: 'b2', type: 'BUFG', cfg: [] }, { name: 'l', type: 'SLICEL', cfg: [] }],
    nets: [n('$iopadmap$clk', ['clk', 'I'], ['b1', 'I0'], ['b2', 'I0']), n('$abc$1$o3', ['b1', 'O']), n('$abc$1$o4', ['b2', 'O']), n('$abc$1$gated', ['l', 'X']), n('clk_BUFGP', ['b1', 'O'])] };
  const named = (clocks, cross = []) => clocks.map(clockNamer(d, { clocks: clocks.map(clock => ({ clock })), cross }));
  assert.deepEqual(named(['$abc$1$o3', '$abc$1$gated', 'tck']), ['clk', '$abc$1$gated', 'tck']);
  assert.deepEqual(named(['clk_BUFGP', '$iopadmap$clk']), ['clk_BUFGP', 'clk']);
  assert.deepEqual(named(['$abc$1$o3', '$abc$1$o4']), ['$abc$1$o3', '$abc$1$o4']);
  // (a clock with no path of its own, only between two)
  assert.deepEqual(untimedClocks([{ from: 'tck', to: '$abc$1$o3', related: false }], clockNamer(d, { clocks: [{ clock: 'tck' }], cross: [{ from: 'tck', to: '$abc$1$o3' }] })), [['clk', 'tck']]);
});

test('analyzeTimingS6: the Spartan-6\'s the same, a clock through a SLICEX\'s LUT its flip-flops\' other edge', () => {
  const ff = (name, more = {}) => slice(name, { CLKINV: 'CLK', AFF: '#FF', AFFMUX: 'AX', ...more }, 'SLICEX');
  const d = { part: 'xc6slx16csg324-3', insts: [{ name: 'clk', type: 'IOB', cfg: [] }, { name: 'bg', type: 'BUFG', cfg: [] }, slice('inv', { A6LUT: '#LUT:O6=(A6+~A6)*(~A1)', AUSED: '0' }, 'SLICEX'), ...['a', 'm', 'b'].map(n => ff(n))],
    nets: [net('clk_i', ['clk', 'I'], ['bg', 'I']), net('g', ['bg', 'O'], ['a', 'CLK'], ['b', 'CLK'], ['inv', 'A1']), net('n', ['inv', 'A'], ['m', 'CLK']), net('q', ['a', 'AQ'], ['m', 'AX']), net('r', ['m', 'AQ'], ['b', 'AX'])] };
  for (const i of d.insts) Object.assign(i, { site: 'SLICE_X1Y0', tile: 'CLEXL_X1Y2' });
  const dev = { sites: () => [], sitePinNode: () => -1, tile: () => 0, tileCol: [0], tileRow: [0] };   // nothing placed: every connection the estimate's base
  const r = analyzeTimingS6(d, dev);
  assert.deepEqual([r.clocks.length, r.cross.length, r.derived.map(c => [c.net, c.clock, c.invert])], [1, 0, [['n', 'g', 1]]]);
  const wire = r.conns[0].delay, { Tilo } = S6_SPEED_3.arcs.classes['CLEXL x'];
  near(r.derived[0].skew, wire + Tilo + wire);
  // m -> b: launched that later than b's clock (the model's line for a clock net of no wires: its a), half a period to go
  const straight = analyzeTimingS6({ ...d, nets: d.nets.filter(n => n.name !== 'n').map(n => (n.name === 'g' ? net('g', ['bg', 'O'], ['a', 'CLK'], ['b', 'CLK'], ['m', 'CLK']) : n)) }, dev);
  near(r.period, 2 * (straight.period + 2 * wire + Tilo - S6_SPEED_3.clock.net[0]));
});

// a 16x1 RAM written on the falling edge, read and driven by flip-flops on the rising one, routed by the open flow when
// it still made the RAM's inverted clock in a LUT: clock pin F3 of a slice, X, general routing to the RAM's CLK
const RAM = parseXdl(zlib.gunzipSync(fs.readFileSync(new URL('../packages/silinx-fpga/test/fixtures/fpga/clock-inverted.xdl.gz', import.meta.url))).toString('utf8'));
const device = loadDeviceCache('xc3s250ecp132-4');
const timed = period => { const c = [{ net: 'clk', period }], r = analyzeTiming(RAM, device, { clocks: c }); return { r, periods: checkPeriods(r, RAM, c), cross: checkCross(r, RAM, c) }; };

test('#9892 a RAM on the falling edge by an inverter in a LUT: its paths timed, the period as worked out by hand; a constraint not met, one met', () => {
  const { r, periods, cross } = timed(3);
  // by hand: the RAM's clock to its Y 1.956, the net 0.374, the flip-flop's setup 0.360, in half a period: 5.38 ns; and
  // the RAM's clock later by the way to the LUT off the global line 1.323, the LUT 0.759 and the net to the RAM 1.037
  const half = 1.956 + 0.374 + 0.360, skew = 1.323 + 0.759 + 1.037;
  near(2 * half, 5.38);
  near(r.derived[0].skew, skew);
  near(r.period, 2 * (half + skew), 0.004);
  assert.deepEqual([r.clocks.length, cross.length, r.derived.length, r.derived[0].invert, r.derived[0].pins], [1, 0, 1, 1, 1]);
  assert.deepEqual(periods.map(p => [p.met, +p.slack.toFixed(3)]), [[false, -8.619]]);
  const text = timingReport(r, periods);
  assert.equal(text[0], 'constraint PERIOD 3 ns on clk: NOT MET (period 11.619 ns, slack -8.619 ns)');
  assert.equal(text.filter(l => /on its inverse made in a LUT .*, up to 3\.119 ns later: timed at its other edge, with that skew$/.test(l)).length, 1);
  assert.equal(text.filter(l => /not timed/.test(l)).length, 0);
  assert.deepEqual(timed(12).periods.map(p => p.met), [true]);
});

test('untimedClocks: each pair of unrelated clocks once, whichever way its paths go', () => {
  const x = (from, to, related) => ({ from, to, related });
  assert.deepEqual(untimedClocks([x('b', 'a', false), x('a', 'b', false), x('a', 'c', true), x('a', 'd', false)]), [['a', 'b'], ['a', 'd']]);
  assert.deepEqual(untimedClocks([]), []);
});

test('#9892 two clocks from two ports: the console names them and does not say every constraint was met', { timeout: 240000 }, async () => {
  const src = [{ path: 'top.v', lang: 'verilog', text: 'module top(input clk, input clk2, input d, output reg q);\nreg a, b, c;\nalways @(posedge clk) begin a <= d; b <= a; end\nalways @(posedge clk2) begin c <= b; q <= c; end\nendmodule\n' }];
  const ucf = 'NET "clk" LOC = "B8";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 10 ns;\n';
  const r = await flow({ top: 'top', steps: orderOpenSteps(['trce']) }, src, [], ucf);
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.lines.filter(l => /^Not timed|constraints? (was|were)/.test(l)), [
    'Not timed: the paths between clock clk and clock clk2 (unrelated clocks: not from one port with a PERIOD constraint).',
    'The constraints were met on the paths timed; the paths between 1 pair(s) of clocks were not.']);
  assert.deepEqual(r.report.timing.untimed, [['clk', 'clk2']]);
  assert.deepEqual(r.lines.filter(l => /^WARNING:Timing/.test(l)), []);
  assert.match(r.store['open/timing.txt'], /^paths from clock clk \(rising\) to clock clk2 \(rising\): not timed \(unrelated clocks/m);
});

// written half a period after its data's edge: q is d two edges later (bad counts the others); written on the rising edge it
// would be three (late counts those that are not)
const TB = `\`timescale 1ps/1ps
module tb;
  reg clk = 0, d = 0; reg [3:0] a = 4'd6; reg [15:0] bits = 16'b1011001110001011; wire q; integer k, bad = 0, late = 0; reg d1 = 0, d2 = 0;
  top dut (.clk(clk), .we(1'b1), .a(a), .d(d), .q(q));
  initial begin
    #200000;
    for (k = 0; k < 64; k = k + 1) begin
      #2000 if (k > 4) begin if (q !== d1) bad = bad + 1; if (q !== d2) late = late + 1; end
      d2 = d1; d1 = d; d = bits[k % 16];
      #3000 clk = 1; #5000 clk = 0;
    end
    $display("done %0d %0d", bad, late);
  end
endmodule
`;
const verilog = body => ({ path: 'top.v', lang: 'verilog', text: `module top(input clk, input we, input [3:0] a, input d, output reg q);\nreg w, di; reg [3:0] ad;\nalways @(posedge clk) begin w <= we; di <= d; ad <= a; end\n${body}\nendmodule\n` });
const vhdl = (signals, read) => ({ path: 'top.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity top is port (clk, we : in std_logic; a : in std_logic_vector(3 downto 0); d : in std_logic; q : out std_logic); end;
architecture rtl of top is
  type mem is array (0 to 15) of std_logic; signal m : mem; signal w, di : std_logic; signal ad${signals} : unsigned(3 downto 0);
begin
  process (clk) begin if rising_edge(clk) then w <= we; di <= d; ad <= unsigned(a); ${read} end if; end process;
  process (clk) begin if falling_edge(clk) then if w = '1' then m(to_integer(ad)) <= di; end if; end if; end process;
end;
` });
const RAMS = {
  'RAM16X1S in Verilog': verilog('reg m [0:15]; always @(posedge clk) q <= m[ad]; always @(negedge clk) if (w) m[ad] <= di;'),
  'RAM16X1D in Verilog': verilog('reg m [0:15]; reg [3:0] ra; always @(posedge clk) begin ra <= a; q <= m[ra]; end always @(negedge clk) if (w) m[ad] <= di;'),
  'RAM16X1S in VHDL': vhdl('', 'q <= m(to_integer(ad));'),
  'RAM16X1D in VHDL': vhdl(', ra', 'ra <= unsigned(a); q <= m(to_integer(ra));'),
};
for (const [type, source] of Object.entries(RAMS)) {
  test(`#9892 a ${type} written on the falling edge: the slice inverts its clock, no LUT; its half period in the timing, simulated placed and routed`, { timeout: 300000 }, async () => {
    const src = [source];
    const ucf = p => `NET "clk" LOC = "B8";\nNET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" ${p} ns;\n`;
    const r = await flow({ top: 'top', steps: orderOpenSteps(['trce', 'postpar', 'bitgen']) }, src, [], ucf(3));
    assert.equal(r.ok, true, r.lines.join('\n'));
    const d = parseXdl(r.store['open/routed.xdl']), cfg = (i, a) => i.cfg.find(c => c.attr === a)?.value;
    const rams = d.insts.filter(i => i.cfg.some(c => /^#RAM/.test(c.value ?? '')));
    assert.ok(rams.length >= 1 && rams.every(i => cfg(i, 'CLKINV') === 'CLK_B'), JSON.stringify(rams.map(i => i.cfg)));
    assert.deepEqual([...derivedClocks(d, /^CLK$/).keys()], []);
    // a half-period path longer than 1.5 ns: not met at 3 ns, one clock, nothing untimed; met at 10
    const [c] = r.report.timing.constraints;
    assert.deepEqual([r.report.timing.constraints.length, r.report.timing.met], [1, false]);
    assert.doesNotMatch(r.store['open/timing.txt'], /not timed|made in a LUT/);
    const p = analyzeTiming(d, device).period;
    assert.ok(p > 4 && p < 7, `${p} ns`);
    assert.deepEqual(r.lines.filter(l => /^WARNING:Timing/.test(l)), [`WARNING:Timing - constraint PERIOD 3 ns on clk not met: the clock needs ${p.toFixed(3)} ns`]);
    assert.equal(c.name, 'PERIOD clk');
    assert.deepEqual(checkPeriods(analyzeTiming(d, device), d, [{ net: 'clk', period: 10 }]).map(k => k.met), [true]);
    // the routed design, its delays, at 10 ns: right, no violation
    const a = annotateSdf(r.store['netgen/par/top_timesim.v'], 'verilog', parseSdf(r.store['netgen/par/top_timesim.sdf']));
    assert.deepEqual(a.missing, []);
    const s = simulate([{ path: 'tb.v', lang: 'verilog', text: TB }], 'm.v', a.text, 'tb', 1e6, /^done/);
    assert.deepEqual(s.diags, []);
    assert.deepEqual(s.log.filter(l => /^done|WARNING|ERROR/.test(l)), ['done 0 29']);
  });
}

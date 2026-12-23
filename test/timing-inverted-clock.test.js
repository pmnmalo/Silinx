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
import { SPEED_4, analyzeTiming, checkCross, checkPeriods, clockPort, clockSources, timingGraph, timingReport, untimedClocks } from '../packages/silinx-fpga/src/fpga/timing.js';
import { clockTracer, derivedClocks, derivedSkew, lutThrough, tracedPort } from '../packages/silinx-fpga/src/fpga/timing-clocks.js';
import { analyzeTimingS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { orderOpenSteps } from '../packages/silinx-fpga/src/open-steps.js';
import { flow } from './timesim-lib.mjs';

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
  assert.deepEqual(r.lines.filter(l => /^WARNING:Timing/.test(l)), []);
  assert.match(r.store['open/timing.txt'], /^paths from clock clk \(rising\) to clock clk2 \(rising\): not timed \(unrelated clocks/m);
});

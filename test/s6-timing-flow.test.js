// The Spartan-6's static timing in the Silinx toolchain (#732): packages/silinx-fpga/src/fpga/s6/timing.js (the
// delays, analyzeTimingS6), timing-arcs.js (the arcs) and timing-model.js (S6_SPEED_3, fitted by
// packages/silinx-fpga/research/s6/fit-model6.mjs; the -2 grade's timing-model-2.js, S6_SPEED_2, #7066); fpga/timing.js's timing graph given a family's arcs, clock pins and the clocks' skew.
// A design synthesized, placed and routed by the open flow, timed: its clock's period and paths, its pads' paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { timingGraph } from '../packages/silinx-fpga/src/fpga/timing.js';
import { analyzeTimingS6, arcsS6, wireDelay, clockArrivalsS6, speedModelS6, S6_CLOCK_PIN, CLASSES6, PIN_KINDS } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { S6_SPEED_2 } from '../packages/silinx-fpga/src/fpga/s6/timing-model-2.js';
import { placedXdlS6 } from '../packages/silinx-fpga/src/fpga/s6/xdl.js';
import { siteNetlist } from '../packages/silinx-fpga/src/fpga/s6/nextpnr.js';
import { parseXdl, writeXdl } from '../packages/silinx-fpga/src/xdl.js';
import { s6Device, s6Phys, s6Verilog, s6PlaceNextpnr, s6RouteNextpnr, NEXYS3_SW, NEXYS3_LD } from './s6-lib.mjs';

const inst = (name, type, cfg = {}, site = 'SLICE_X2Y2') => ({ name, type, site, tile: 'CLEXL_X1Y2', placed: true, cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })) });

test('timing.js: the timing graph on a family\'s arcs and clock pins, the clocks\' skew in the period', () => {
  // a -> b through one connection; b's clock 0.2 later than a's: the period 1 + 0.5 + 0.3 - 0.2
  const design = { insts: [inst('a', 'X'), inst('b', 'X')], nets: [
    { name: 'clk', outpins: [{ inst: 'g', pin: 'O' }], inpins: [{ inst: 'a', pin: 'CK' }, { inst: 'b', pin: 'CK' }] },
    { name: 'n', outpins: [{ inst: 'a', pin: 'Q' }], inpins: [{ inst: 'b', pin: 'D' }] }] };
  const arcs = i => ({ comb: [], setup: i.name === 'b' ? [['D', 0.3]] : [], clkToOut: i.name === 'a' ? [['Q', 1]] : [], input: [], output: [], clock: true });
  const tg = timingGraph(design, { clock: { minScale: 1, hold: 0 } }, { arcs, clockPin: /^CK$/ });
  assert.equal(tg.conns.length, 1);
  assert.equal(+tg.analyze([0.5]).period.toFixed(6), 1.8);
  const r = tg.analyze([0.5], new Map([['a', 0], ['b', 0.2]]));
  assert.equal(+r.period.toFixed(6), 1.6);
  assert.deepEqual(r.clocks[0].path.map(p => `${p.inst}.${p.pin} ${p.kind}`), ['a.Q clock-to-out', 'b.D net', 'b.D setup']);
  // the Spartan-3E's clock pins by default: CK not one, no clock, no period
  assert.equal(timingGraph(design, { clock: { minScale: 1, hold: 0 } }, { arcs }).analyze([0.5]).period, 0);
});

test('s6/timing: the wire model\'s delay, the arcs of an IOB and a slice by its site class, the model fitted', () => {
  const w = { base: 0.1, classes: { single: 0.2 }, fanout: 0.01, pins: { 1: 0.3 }, types: { 'EE#B#': 0.05 }, other: 0.02 };
  const counts = CLASSES6.map(c => (c === 'single' ? 2 : 0));
  // 0.1 + 2 × 0.01 + 0.3 + 2 × 0.2 + 0.05 + 0.02
  assert.equal(+wireDelay(w, { counts, fanout: 3, pin: 0, wires: ['EE#B#', 'XX#'] }).toFixed(6), 0.89);
  assert.equal(wireDelay({ ...w, base: -5 }, { counts, fanout: 1, pin: 5, wires: [] }), 0);
  const design = { insts: [inst('p', 'IOB', {}, 'B8'), inst('q', 'IOB', {}, 'N14'), inst('s', 'SLICEX', { A6LUT: '#LUT:O6=A1', AFF: '#FF', AFFMUX: 'O6' }, 'SLICE_X3Y2')],
    nets: [{ name: 'a', outpins: [{ inst: 'p', pin: 'I' }], inpins: [{ inst: 's', pin: 'A1' }] }, { name: 'b', outpins: [{ inst: 's', pin: 'AQ' }], inpins: [{ inst: 'q', pin: 'O' }] }] };
  const arcs = arcsS6(design);
  assert.deepEqual(arcs(design.insts[0]).input, [['I', S6_SPEED_3.pad.Tiopi]]);
  assert.deepEqual(arcs(design.insts[1]).output, [['O', S6_SPEED_3.pad.Tioop]]);
  const s = arcs(design.insts[2]), cls = S6_SPEED_3.arcs.classes['CLEXL x'];
  assert.ok(s.clock);
  assert.deepEqual(s.comb, [['A1', 'A', cls.Tilo]]);
  assert.deepEqual(s.clkToOut, [['AQ', cls.Tcko]]);
  // the model: an odd column's SLICEX slower through its LUT than an even column's slice
  assert.ok(S6_SPEED_3.arcs.classes['CLEXL x'].Tilo > S6_SPEED_3.arcs.classes['CLEXL lm'].Tilo);
  assert.ok(Object.keys(S6_SPEED_3.wires.types).length > 100);
  assert.deepEqual(Object.keys(S6_SPEED_3.wires.pins), PIN_KINDS);
  assert.ok(S6_SPEED_3.clock.late[0] > S6_SPEED_3.clock.early[0]);
  assert.ok(['CLK', 'CLKAWRCLK', 'CLKB'].every(p => S6_CLOCK_PIN.test(p)) && !S6_CLOCK_PIN.test('CE'));
});

test('s6/timing: the model of a part\'s speed grade (#7066): -2\'s the Mimas V2\'s, -3\'s else', () => {
  for (const part of ['xc6slx9csg324-2', 'xc6slx9-2csg324', 'XC6SLX9-2CSG324']) assert.equal(speedModelS6(part), S6_SPEED_2, part);
  for (const part of ['xc6slx16csg324-3', 'xc6slx45-3csg324', 'xc6slx16csg324', 'xc6slx9csg324-1', '', null, undefined]) assert.equal(speedModelS6(part), S6_SPEED_3, String(part));
  // -2's model: -3's shape; its arcs and pads trce's at -2 (night 1's medians), -3's arc types it has not scaled
  assert.deepEqual(Object.keys(S6_SPEED_2).sort(), Object.keys(S6_SPEED_3).sort());
  assert.deepEqual([S6_SPEED_2.arcs.types.Tcko, S6_SPEED_2.arcs.types.Tilo, S6_SPEED_2.arcs.types.Tas], [0.476, 0.255, 0.373]);
  assert.ok(Object.keys(S6_SPEED_3.arcs.types).every(t => S6_SPEED_2.arcs.types[t] > 0), 'every -3 arc type');
  assert.ok(Object.keys(S6_SPEED_3.arcs).filter(a => typeof S6_SPEED_3.arcs[a] === 'number').every(a => S6_SPEED_2.arcs[a] > 0));
  assert.ok(S6_SPEED_2.pad.Tiopi > 0 && S6_SPEED_2.pad.Tioop > 0);
  // its wires -3's by one factor, its wire types and hard columns then corrected on its own designs (#10540); its clock net -3's by
  // the factor of its first fit (1.1655, #7066); the clock from its pad fitted
  const k = S6_SPEED_2.wires.base / S6_SPEED_3.wires.base;
  assert.ok(k > 1.1 && k < 1.25, String(k));
  const near = (a, b) => Math.abs(a - b) <= 2e-4 + 1e-3 * Math.abs(b);
  const w2 = S6_SPEED_2.wires, w3 = S6_SPEED_3.wires;
  for (const g of ['classes', 'pins']) for (const [n, v] of Object.entries(w3[g])) assert.ok(near(w2[g][n], k * v), `${g} ${n}: ${w2[g][n]} vs ${k * v}`);
  assert.ok(near(w2.fanout, k * w3.fanout) && near(w2.other, k * w3.other));
  assert.deepEqual(Object.keys(w3.types).filter(t => !(w2.types[t] >= 0)), []);
  assert.ok(S6_SPEED_2.clock.net.every((v, i) => near(v, 1.1655 * S6_SPEED_3.clock.net[i])));
  assert.equal(S6_SPEED_2.clock.early.length, 2);
  assert.equal(S6_SPEED_2.clock.late.length, 2);
  // nextpnr's netlist (its cells' TMG, the arcs in ps): the part's grade's delays, a SLICEX's clock-to-out -2's
  const design = { name: 'top', insts: [{ ...inst('s', 'SLICEX', { A6LUT: '#LUT:O6=A1', AFF: '#FF', AFFMUX: 'O6' }, 'SLICE_X3Y2'), placed: false },
    ...['g', 'x', 'y'].map(n => ({ ...inst(n, 'TIEOFF'), placed: false }))],
    nets: [{ name: 'c', outpins: [{ inst: 'g', pin: 'O' }], inpins: [{ inst: 's', pin: 'CLK' }] }, { name: 'a', outpins: [{ inst: 'x', pin: 'O' }], inpins: [{ inst: 's', pin: 'A1' }] },
      { name: 'q', outpins: [{ inst: 's', pin: 'AQ' }], inpins: [{ inst: 'y', pin: 'I' }] }] };
  const tmg = part => siteNetlist({ ...design, part }, {}).modules.top.cells.s.parameters.TMG;
  const q = (m, cls) => Math.round(m.arcs.classes[cls].Tcko * 1000);
  assert.ok(S6_SPEED_2.arcs.classes['CLEXL x'].Tcko > S6_SPEED_3.arcs.classes['CLEXL x'].Tcko);
  for (const [part, m] of [['xc6slx9csg324-3', S6_SPEED_3], ['xc6slx9csg324-2', S6_SPEED_2]]) {
    const t = tmg(part);
    assert.ok(t.includes(`q AQ CLK ${q(m, 'CLEXL x')}`), `${part}: ${t}`);
  }
});

test('#11073 nextpnr is given a LUT RAM\'s delays: its output after the clock, its address, its data and write enable before it, the part\'s grade\'s', () => {
  // a RAM64X1D: the write address on D, the read's on C, the data on DX
  const pins = ['CLK', 'CE', 'DX', 'C6', 'D6'], cfg = { C6RAMMODE: 'DPRAM64', D6RAMMODE: 'DPRAM64', C6LUT: '#RAM:O6=0x0', D6LUT: '#RAM:O6=0x0', DDI1MUX: 'DX', CDI1MUX: 'DX', WEMUX: 'CE', CLKINV: 'CLK' };
  const design = { name: 'top', insts: [{ ...inst('m', 'SLICEM', cfg, 'SLICE_X2Y2'), tile: 'CLEXM_X1Y2', placed: false }, ...[...pins, 'o'].map(p => ({ ...inst(`t${p}`, 'TIEOFF'), placed: false }))],
    nets: [...pins.map(p => ({ name: `n${p}`, outpins: [{ inst: `t${p}`, pin: 'O' }], inpins: [{ inst: 'm', pin: p }] })), { name: 'q', outpins: [{ inst: 'm', pin: 'C' }], inpins: [{ inst: 'to', pin: 'I' }] }] };
  for (const [part, m] of [['xc6slx9csg324-3', S6_SPEED_3], ['xc6slx9csg324-2', S6_SPEED_2]]) {
    const t = siteNetlist({ ...design, part }, {}).modules.top.cells.m.parameters.TMG, T = { ...m.arcs, ...m.arcs.classes['CLEXM lm'] }, ps = ns => Math.round(ns * 1000);
    const arcs = [`c C6 C ${ps(T.Tilo)}`, `c D6 D ${ps(T.Tilo)}`, 'k CLK r', `s DX CLK ${ps(T.TdsRamDX)}`, `s D6 CLK ${ps(T.TasRam[5])}`, `s CE CLK ${ps(T.Tceck)}`, `q C CLK ${ps(T.TshckoRam)}`, `q D CLK ${ps(T.TshckoRam)}`];
    assert.deepEqual([t.trim().split(';'), ps(T.TasRam[5]) > 0], [arcs, true], part);
  }
});

test('s6/timing: a design routed by the open flow timed: its clock\'s period and critical path, its pads\' paths', async () => {
  const part = 'xc6slx16csg324-3', { device } = s6Device(part);
  // (placed and routed by nextpnr, #2824, #4776: the pads on the Nexys3's switches and LEDs)
  const ucf = [['clk', 'V10'], ...NEXYS3_SW.map((l, i) => [`a<${i}>`, l]), ...NEXYS3_LD.map((l, i) => [`q<${i}>`, l])].map(([n, l]) => `NET "${n}" LOC = "${l}";`).join('\n');
  const d = s6Phys(await s6Verilog('module m(input clk, input [7:0] a, output reg [7:0] q); reg [7:0] r; always @(posedge clk) begin r <= a; q <= q + r; end endmodule'), ucf);
  const x = placedXdlS6(d.nl, d.packed, d.phys, await s6PlaceNextpnr(d, part), { part, device });
  const design = parseXdl(writeXdl(await s6RouteNextpnr(x, part)));
  const r = analyzeTimingS6(design, device);
  // one clock: a period of a few ns (an 8-bit adder), its path from a clock-to-out through nets and logic to a setup (the logic a
  // step of its own, or the slice's LUT in the setup arc from a LUT's pin: Yosys 0.71's netlist's critical path, #5634)
  assert.equal(r.clocks.length, 1);
  const c = r.clocks[0];
  assert.ok(c.period > 1 && c.period < 10, String(c.period));
  assert.equal(c.path[0].kind, 'clock-to-out');
  assert.equal(c.path.at(-1).kind, 'setup');
  assert.ok(c.path.some(p => p.kind === 'net') && (c.path.some(p => p.kind === 'logic') || /^[A-D][1-6]$/.test(c.path.at(-1).pin)), JSON.stringify(c.path));
  // every connection's delay from its routed path, none below 0; the clock's arrivals at each flip-flop
  assert.ok(r.conns.length > 10 && r.conns.every(k => Number.isFinite(k.delay) && k.delay >= 0));
  const clk = clockArrivalsS6(design, device);
  assert.ok(clk.net.size >= 2 && [...clk.net.values()].every(v => v > 0));
  assert.ok([...clk.late].every(([i, v]) => v > clk.late.early.get(i)));
  // the pads: a to the registers (OFFSET IN), q's out (OFFSET OUT), both on the clock
  assert.ok(r.pads.inputs.length >= 8 && r.pads.inputs.every(p => p.clock === c.clock && Number.isFinite(p.setup)));
  assert.ok(r.pads.outputs.length >= 8 && r.pads.outputs.every(p => p.delay > S6_SPEED_3.pad.Tioop));
  // the same design on a -2 part (the Mimas V2's grade, #7066): -2's model, chosen by the part, slower; opts.model first
  assert.equal(design.part, part);
  const at2 = { ...design, part: 'xc6slx16csg324-2' }, c2 = analyzeTimingS6(at2, device).clocks[0];
  assert.ok(c2.period > c.period * 1.05 && c2.period < c.period * 1.4, `${c2.period} vs ${c.period}`);
  assert.equal(analyzeTimingS6(at2, device, { model: S6_SPEED_3 }).clocks[0].period, c.period);
  assert.ok(analyzeTimingS6(at2, device).pads.outputs.every(p => p.delay > S6_SPEED_2.pad.Tioop));
});

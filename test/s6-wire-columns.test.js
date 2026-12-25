// The Spartan-6's wires over the columns of block RAMs, of DSP48A1s and of the clocks (#10540): the same route is longer
// over one of them than over slices, and the wire model counts it by the column and the wire's class. The delays are ISE
// 14.7's reportgen's, on designs it reported (25 December 2026), each route there twice: over slices alone and over a column.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { s6Device } from './s6-lib.mjs';
import { nodeWire, pathCounts, speedModelS6, wireDelay } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { columnDelay, columnsCrossed, hardColumns } from '../packages/silinx-fpga/src/fpga/s6/wire-columns.js';
import { boundedLeastSquares, correctedWires, gradeWires, withWires, wireErrors } from '../packages/silinx-fpga/research/s6/wire-columns6.mjs';

const PARTS = { lx9: ['xc6slx9tqg144-3', 'xc6slx9tqg144-2'], lx16: ['xc6slx16csg324-3', 'xc6slx16csg324-3'], lx45: ['xc6slx45csg324-3', 'xc6slx45csg324-3'] };
const device = chip => s6Device(PARTS[chip][0]).device;

/** The nodes of a route (its first twice: a path's first is its driver, not counted): from the wire named in the switches of column x, row y, by the wires' names. */
function route(dev, x, y, names) {
  const [first, ...rest] = names.split(' ');
  const tile = dev.tileNames.find(t => /^INT/.test(t) && t.endsWith(`_X${x}Y${y}`) && dev.node(t, first) >= 0), from = dev.node(tile, first), nodes = [from, from];
  for (const name of rest) {
    const next = new Set();
    dev.forEachPip(nodes.at(-1), to => { if (nodeWire(dev, to)[1] === name) next.add(to); });
    assert.equal(next.size, 1, `${name} after ${nodeWire(dev, nodes.at(-1)).join('/')}`);
    nodes.push([...next][0]);
  }
  return nodes;
}

const D1 = 'LOGICOUT11 EL1B2 NE2M2 WR1E3 SW2B2 LOGICIN_B22';
// a route; where it is over slices alone and ISE's delay there; where it is over columns, ISE's delay, and what it is over
const ROUTES = [
  [`${D1} XX_D1`, ['lx16', 13, 32, 1.26], ['lx45', 11, 81, 1.533], ['ram double', 'ram single']],
  ['LOGICOUT11 ER1B0 ER1B1 LOGICIN_B13 LOGICIN_B1 X_A2', ['lx16', 14, 31, 0.984], ['lx45', 11, 60, 1.115], ['ram single']],
  ['LOGICOUT23 NW2E3 SW2B2 LOGICIN_B1 XX_A2', ['lx45', 18, 58, 0.894], ['lx16', 22, 36, 1.035], ['ram double']],
  [`${D1} XX_D1`, ['lx16', 13, 32, 1.26], ['lx45', 30, 56, 1.31], ['dsp double', 'dsp single']],
  // (there and back over the clocks' column, two of its wires sharing both tiles: the switch says which side they meet)
  ['LOGICOUT14 NE2M0 WR1E1 SR1B1 LOGICIN_B29 L_A1', ['lx16', 4, 21, 1.014], ['lx16', 11, 28, 1.45], ['clk double', 'clk single']],
  ['LOGICOUT11 ER1B0 NR1E0 WR1E1 SR1B1 LOGICIN_B22 XX_D1', ['lx16', 4, 28, 1.16], ['lx45', 18, 62, 1.563], ['clk single', 'clk single']],
  ['LOGICOUT23 WL1E2 FAN_B LOGICIN_B30 L_A2', ['lx16', 14, 33, 0.759], ['lx16', 12, 25, 0.96], ['clk single']],
  [`${D1} X_D1`, ['lx9', 4, 32, 1.42], ['lx9', 7, 9, 1.879], ['clk double', 'clk single']],   // at -2
];

test('the hard columns of the devices, by the X of their switches', () => {
  const of = chip => [...hardColumns(device(chip))].sort((a, b) => a[0] - b[0]).map(([x, k]) => `${k}${x}`).join(' ');
  assert.equal(of('lx9'), 'ram3 dsp6 clk8 ram13');
  assert.equal(of('lx16'), 'ram3 dsp6 clk11 dsp18 ram21');
  assert.equal(of('lx45'), 'ram3 dsp6 ram12 clk18 ram25 dsp31 ram34');
});

test('a route over a block RAM, DSP48A1 or clock column takes ISE\'s delay, as over slices (the same in both places before)', () => {
  for (const [names, plain, over, columns] of ROUTES) {
    const [a, b] = [plain, over].map(([chip, x, y, ise]) => {
      const dev = device(chip), c = pathCounts(dev, route(dev, x, y, names));
      return { ise, columns: c.columns.map(k => k.join(' ')), delay: wireDelay(speedModelS6(PARTS[chip][1]).wires, { ...c, fanout: 2 }) };
    });
    assert.deepEqual([a.columns, b.columns], [[], columns], names);
    for (const r of [a, b]) assert.ok(Math.abs(r.delay - r.ise) < 0.05, `${names}: ${r.delay.toFixed(3)} ns, ISE's ${r.ise}`);
  }
});

test('columnsCrossed: nothing for one node or two that no switch joins; the wire\'s class, another\'s "other"', () => {
  const dev = device('lx16'), nodes = route(dev, 12, 25, 'LOGICOUT23 WL1E2 FAN_B LOGICIN_B30 L_A2').slice(1);
  assert.deepEqual(columnsCrossed(dev, nodes.slice(0, 1), [null]), []);
  assert.deepEqual(columnsCrossed(dev, [nodes[0], nodes[0]], [null, 'single']), []);
  assert.deepEqual(columnsCrossed(dev, nodes, [null, 'single', 'fan', 'logicin', 'site']), [['clk', 'single']]);
  assert.deepEqual(columnsCrossed(dev, nodes, [null, 'clock', 'fan', 'logicin', 'site']), [['clk', 'other']]);
});

test('#10782 a wire that turns back at the device\'s edge passes over no column: the edge\'s tiles counted by their place, not by their name', () => {
  // (q<52> of a design at -3: 1.76 ns in ISE; its double wire turns in IOI_BTERM_X18Y1, under INT_X7, and was charged for the columns from 7 to 18)
  const dev = device('lx16'), nodes = route(dev, 7, 4, 'LOGICOUT14 SS4B0 SS2B0 NN2E0 LOGICIN_B31');
  assert.deepEqual(pathCounts(dev, nodes).columns, []);
  for (const chip of ['lx9', 'lx16', 'lx45']) {
    const d = device(chip), { x } = columnDelay(d, {}), last = Math.max(...d.tileNames.map((n, k) => (/^(INT|IOI_INT|LIOI_INT)_X/.test(n) ? x(k) : 0)));
    d.tileNames.forEach((n, k) => {
      const own = +/_X(\d+)Y/.exec(n)?.[1];
      if (/^(INT|INT_BRK|INT_BRAM|INT_BRAM_BRK|IOI_INT|LIOI_INT|INT_GCLK|BRAMSITE2|MACCSITE2|CLKC|CLEX[LM])_X/.test(n)) assert.equal(x(k), own, n);
      else assert.ok(x(k) >= 0 && x(k) <= last, `${n}: ${x(k)}`);
      if (/^IOI_LTERM/.test(n)) assert.equal(x(k), 0, n);
      if (/^IOI_RTERM/.test(n)) assert.equal(x(k), last, n);
    });
  }
});

test('the wire model: a column\'s term added each time, none in a model without them', () => {
  const w = { base: 0.1, classes: {}, fanout: 0, pins: {}, types: {}, other: 0, columns: { ram: { double: 0.13 }, clk: { quad: 0.11 } } }, c = { counts: [], wires: [], fanout: 1, pin: 11 };
  const ns = (m, columns) => +wireDelay(m, { ...c, columns }).toFixed(6);
  assert.equal(ns(w, [['ram', 'double'], ['ram', 'double'], ['clk', 'quad']]), 0.47);
  assert.equal(ns(w, [['dsp', 'double'], ['ram', 'single']]), 0.1);
  assert.equal(ns({ ...w, columns: undefined }, [['ram', 'double']]), 0.1);
  assert.equal(ns(w, undefined), 0.1);
  for (const g of [3, 2]) {
    const m = speedModelS6(`xc6slx9csg324-${g}`).wires.columns;
    assert.deepEqual([Object.keys(m), ...Object.values(m).map(o => Object.keys(o).join(' '))], [['ram', 'dsp', 'clk'], ...new Array(3).fill('single double quad other')]);
    assert.ok(Object.values(m).every(o => Object.values(o).every(v => v > 0 && v < 0.3)), `-${g}`);
    // a DSP48A1's column the least of the three, whatever the wire
    for (const k of ['single', 'double', 'quad', 'other']) assert.ok(m.dsp[k] < m.ram[k] && m.dsp[k] < m.clk[k], `-${g} ${k}`);
  }
});

test('the fit: the terms and the wire types found again from delays made with them; what is seen little stays as it was', () => {
  assert.deepEqual([...boundedLeastSquares([[[0, 1]], [[0, 1], [1, 2]]], [1, 5], [-9, -9], [0, 0])].map(v => +v.toFixed(5)), [1, 2]);
  assert.deepEqual([...boundedLeastSquares([[[0, 1]]], [-3], [-1], [0])], [-1]);
  const wires = { base: 0.2, classes: { double: 0.1 }, fanout: 0, pins: {}, types: { a: 0.1, b: 0.2, rare: 0.4 }, other: 0.15 };
  const truth = { ...wires, types: { a: 0.05, b: 0.3, rare: 0.9 }, columns: { ram: { double: 0.13 }, dsp: { quad: 0.02 }, clk: {} } };
  let s = 7;
  const rnd = n => (s = (s * 1103515245 + 12345) % 2147483648, (s >> 12) % n);
  const conns = Array.from({ length: 4000 }, (_, i) => {
    const c = { counts: [0, 0, 0, rnd(3)], fanout: 1, pin: 11, wires: [...new Array(1 + rnd(3)).fill('a'), ...new Array(rnd(3)).fill('b'), ...(i < 10 ? ['rare'] : [])],
      columns: [...new Array(rnd(2)).fill(['ram', 'double']), ...new Array(rnd(3)).fill(['dsp', 'quad']), ...(i < 50 ? [['clk', 'single']] : [])] };
    return { ...c, delay: wireDelay(truth, c) };
  });
  const seen = conns.slice(50), w = correctedWires(wires, conns), near = (x, y) => assert.ok(Math.abs(x - y) < 0.004, `${x} for ${y}`);
  near(w.types.a, 0.05); near(w.types.b, 0.3); near(w.columns.ram.double, 0.13); near(w.columns.dsp.quad, 0.02);
  assert.deepEqual([w.types.rare, w.columns.clk.single, w.columns.ram.quad], [0.4, 0, 0]);
  const e = wireErrors(w, seen);
  assert.deepEqual([e.n, e.under, e.rms < 0.004], [3950, 0, true]);
  assert.ok(wireErrors(wires, seen).rms > 0.05);
  // another grade: its factor from what does not end at a DSP48A1
  const slow = seen.map(c => ({ ...c, delay: 1.2 * c.delay })), dsp = seen.slice(0, 500).map(c => ({ ...c, wires: [...c.wires, 'C#_DSP#A#_SITE'], delay: 9 }));
  near(gradeWires(w, [...slow, ...dsp]).k, 1.2);
});

test('withWires: a model file\'s wires replaced, the rest of the file as it was', () => {
  const text = `// note\nexport const M = ${JSON.stringify({ arcs: { a: 1 }, wires: { base: 1, types: { x: 2 } }, clock: { net: [1, 2] } }, null, 2)};\n`;
  const out = withWires(text, { base: 3, columns: { ram: { single: 4 } } });
  assert.equal(out, `// note\nexport const M = ${JSON.stringify({ arcs: { a: 1 }, wires: { base: 3, columns: { ram: { single: 4 } } }, clock: { net: [1, 2] } }, null, 2)};\n`);
});

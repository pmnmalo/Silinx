// The Spartan-6's carry chain timed with trce's own delays (#10432): into a flip-flop through the XOR (Tas, Tdick, Tcinck by
// the stage, the setup in them), to the carry out (Topcy, Taxcy to Tdxcy, Tbyp) and out through a slice's multiplexer, by the
// slice's tile and the speed grade. The figures are ISE 14.7's trce's on designs it routed (24 December 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sliceArcs6, siteClass, ARC_DEFAULTS } from '../packages/silinx-fpga/src/fpga/s6/timing-arcs.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { S6_SPEED_2 } from '../packages/silinx-fpga/src/fpga/s6/timing-model-2.js';
import { CARRY_ARCS } from '../packages/silinx-fpga/research/s6/carry-arcs6.mjs';

const slice = (cfg, tile = 'CLEXL') => ({ name: 's', type: 'SLICEL', site: 'SLICE_X2Y2', tile: `${tile}_X1Y2`, cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })) });
const model = (m, inst) => ({ ...m.arcs, ...m.arcs.classes[siteClass(inst)] });
const arcs = (cfg, m = S6_SPEED_3, tile) => { const i = slice(cfg, tile); return sliceArcs6(i, model(m, i)); };
const ns = (list, pin) => +Math.max(...list.filter(a => a[0] === pin).map(a => a.find(x => typeof x === 'number'))).toFixed(3);
/** An adder's slice: each stage's select on its input 1, its data by the bypass; the sum of stage L alone in a flip-flop. */
const adder = (L, more = {}) => ({ ...Object.fromEntries([...'ABCD'].flatMap(x => [[`${x}6LUT`, `#LUT:O6=${x === 'A' ? 'A1' : 'A2'}`], [`${x}CY0`, `${x}X`]])),
  [`${L}FF`]: '#FF', [`${L}FFMUX`]: 'XOR', COUTUSED: '0', ...more });

test('the carry into a flip-flop is ISE\'s Tcinck by stage, tile and speed grade (0.165 ns at most before, #10432)', () => {
  const cin = (m, tile) => [...'ABCD'].map(L => ns(arcs(adder(L), m, tile).setup, 'CIN'));
  assert.deepEqual(cin(S6_SPEED_3, 'CLEXL'), [0.246, 0.329, 0.341, 0.341]);
  assert.deepEqual(cin(S6_SPEED_3, 'CLEXM'), [0.214, 0.304, 0.273, 0.314]);
  assert.deepEqual(cin(S6_SPEED_2, 'CLEXL'), [0.24, 0.307, 0.319, 0.319]);
  assert.deepEqual(cin(S6_SPEED_2, 'CLEXM'), [0.213, 0.303, 0.272, 0.313]);
});

test('a LUT\'s select and a bypass into a flip-flop through the chain, from the stages at and below it', () => {
  const { setup } = arcs(adder('D'));
  assert.deepEqual(['A1', 'B2', 'C2', 'D2'].map(p => ns(setup, p)), [0.619, 0.606, 0.48, 0.443]);   // Tas
  assert.deepEqual(['AX', 'BX', 'CX'].map(p => ns(setup, p)), [0.438, 0.379, 0.328]);               // Tdick
  assert.ok(!setup.some(a => a[0] === 'DX'), 'a sum does not read its own stage\'s data');
  const b = arcs(adder('B')).setup;
  assert.deepEqual([...new Set(b.map(a => a[0]))].sort(), ['A1', 'AX', 'B2', 'CIN']);
  // the stage's own carry (CY) reads it, and comes after the sum
  const cy = arcs(adder('B', { BFFMUX: 'CY' })).setup;
  assert.ok(cy.some(a => a[0] === 'BX') && ns(cy, 'CIN') > ns(b, 'CIN'));
});

test('to the carry out: each stage\'s select and bypass its own delay (Taxcy, Tbxcy, Tcxcy, Tdxcy), CIN Tbyp', () => {
  const out = (m, tile) => { const c = arcs(adder('D'), m, tile).comb.filter(a => a[1] === 'COUT'); return ['A1', 'B2', 'C2', 'D2', 'AX', 'BX', 'CX', 'DX', 'CIN'].map(p => ns(c, p)); };
  assert.deepEqual(out(S6_SPEED_3), [0.395, 0.375, 0.295, 0.26, 0.225, 0.157, 0.107, 0.097, 0.076]);
  assert.deepEqual(out(S6_SPEED_2, 'CLEXM'), [0.474, 0.483, 0.328, 0.312, 0.248, 0.156, 0.117, 0.109, 0.091]);
});

test('the chain\'s first carry from AX (PRECYINIT) and a stage\'s data through O5 are timed; a constant first carry adds no arc', () => {
  const cfg = adder('A', { PRECYINIT: 'AX', ACY0: 'O5', A5LUT: '#LUT:O5=A3' });
  const a = arcs(cfg, S6_SPEED_3, 'CLEXM'), cout = a.comb.filter(x => x[1] === 'COUT');
  assert.deepEqual([ns(a.setup, 'AX'), ns(cout, 'AX'), ns(cout, 'A3')], [0.271, 0.208, 0.386]);
  assert.ok(!a.setup.some(x => x[0] === 'A3'));
  assert.ok(!arcs(adder('A', { PRECYINIT: '1' })).setup.some(x => x[0] === 'AX'));
});

test('out through a slice\'s multiplexer: Topad, Tcxd, Tcind, less than into the flip-flop', () => {
  const { comb } = arcs(adder('A', { DOUTMUX: 'XOR' })), d = comb.filter(a => a[1] === 'DMUX');
  assert.deepEqual([ns(d, 'A1'), ns(d, 'CX'), ns(d, 'CIN')], [0.55, 0.259, 0.272]);
});

test('the models hold the research\'s table by grade and tile; the X slices have no chain; a model with none has the defaults', () => {
  for (const [grade, m] of [[3, S6_SPEED_3], [2, S6_SPEED_2]]) {
    for (const t of ['CLEXL', 'CLEXM']) {
      assert.deepEqual(m.arcs.classes[`${t} lm`].carry, CARRY_ARCS[grade][t], `-${grade} ${t}`);
      assert.equal(m.arcs.classes[`${t} x`].carry, undefined);
    }
    assert.deepEqual(m.arcs.carry, CARRY_ARCS[grade].CLEXL);
  }
  const a = sliceArcs6(slice(adder('D')), ARC_DEFAULTS);
  assert.equal(ns(a.setup, 'CIN'), 0.34);
  assert.ok([...a.setup, ...a.comb].every(x => Number.isFinite(x.find(y => typeof y === 'number'))));
});

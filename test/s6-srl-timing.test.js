// The Spartan-6's shift registers and LUT RAMs in the timing analysis (#10392): a shift register's output after its clock
// is trce's Treg, by position, not a second flip-flop's output (Tshcko); its data through the bypass, its write enable, its
// address and its last stage (MC31) timed too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceArcs6, ARC_DEFAULTS } from '../packages/silinx-fpga/src/fpga/s6/timing-arcs.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { S6_SPEED_2 } from '../packages/silinx-fpga/src/fpga/s6/timing-model-2.js';
import { memArcTable, MEM_ARCS } from '../packages/silinx-fpga/research/s6/mem-arcs6.mjs';

const slice = o => ({ type: 'SLICEM', site: 'SLICE_X2Y2', cfg: Object.entries(o).map(([attr, value]) => ({ attr, name: '', value })) });
const T = S6_SPEED_3.arcs;

test('a shift register\'s output: Treg of its position, as ISE\'s trce gives it (1.159 ns at D, 1.100 at C)', () => {
  const r = sliceArcs6(slice({ A6RAMMODE: 'SRL16', B6RAMMODE: 'SRL32', C6RAMMODE: 'SRL16', D6RAMMODE: 'SRL16' }), T, ['CLK']);
  assert.deepEqual(r.clkToOut, [['A', T.TregA], ['B', T.TregB], ['C', 1.1], ['D', 1.159]]);
  assert.deepEqual([r.comb, r.setup], [[], []]);
});

test('its data (the pin or the bypass), its write enable and its address', () => {
  const r = sliceArcs6(slice({ D6RAMMODE: 'SRL32' }), T, ['D2', 'D6', 'DX', 'CE', 'CLK']);
  assert.deepEqual(r.setup, [['DX', T.Tds], ['CE', T.Tceck]]);
  assert.deepEqual(r.comb, [['D2', 'D', T.Tilo], ['D6', 'D', T.Tilo]]);
});

test('its last stage on DMUX (MC31), its output through the multiplexer, two of them through F7', () => {
  const q31 = sliceArcs6(slice({ D6RAMMODE: 'SRL32', DOUTMUX: 'MC31' }), T, ['D2', 'DI', 'CLK']);
  assert.deepEqual(q31.clkToOut, [['D', T.TregD], ['DMUX', T.Treg31]]);
  assert.deepEqual(q31.comb, [['D2', 'D', T.Tilo]], 'the last stage reads no address');
  const five = sliceArcs6(slice({ D6RAMMODE: 'SRL16', DOUTMUX: 'O5' }), T, ['DI']);
  assert.deepEqual(five.clkToOut, [['D', T.TregD], ['DMUX', T.TregD + (T.TiloMux - T.Tilo)]]);
  const f7 = sliceArcs6(slice({ A6RAMMODE: 'SRL32', B6RAMMODE: 'SRL32', AOUTMUX: 'F7' }), T, ['A2', 'B2', 'AX']);
  assert.deepEqual(f7.comb.filter(a => a[1] === 'AMUX').map(a => a[0]).filter(p => /^(A2|B2|AX)$/.test(p)).sort(), ['A2', 'AX', 'B2']);
  assert.equal(f7.clkToOut.find(a => a[0] === 'AMUX')[1], Math.max(T.TregA, T.TregB) + T.TiloMux);
});

test('a slice\'s pins not given (the engine\'s netlist): a shift register\'s data in and output alone, a LUT RAM\'s none', () => {
  assert.deepEqual(sliceArcs6(slice({ D6RAMMODE: 'SRL16', C6RAMMODE: 'DPRAM64' }), T), { comb: [], setup: [['DI', T.Tds]], clkToOut: [['D', T.TregD]] });
});

test('a second flip-flop\'s output through the slice\'s multiplexer: Tshcko, trce\'s type for it', () => {
  assert.deepEqual(sliceArcs6(slice({ B5FF: '', BOUTMUX: 'B5Q' }), T, ['BX']).clkToOut, [['BMUX', T.Tshcko]]);
});

test('both grades\' models have every memory\'s arc, -2\'s the slower, each slower than a flip-flop\'s output', () => {
  for (const k of Object.keys(MEM_ARCS[3])) {
    assert.equal(T[k], MEM_ARCS[3][k], k);
    assert.ok(S6_SPEED_2.arcs[k] > T[k] && T[k] > T.Tcko && ARC_DEFAULTS[k] > ARC_DEFAULTS.Tcko, k);
    if (MEM_ARCS[2][k]) assert.equal(S6_SPEED_2.arcs[k], MEM_ARCS[2][k], k);
  }
});

test('mem-arcs6: the arcs of a report at the slices with a memory, by type, output and memory; the others\' left out', () => {
  const xdl = { insts: [slice({ D6RAMMODE: 'SRL32', DOUTMUX: 'MC31' }), { ...slice({ BOUTMUX: 'B5Q' }), site: 'SLICE_X4Y2' }] };
  const twr = ['    SLICE_X2Y2.D         Treg                  1.159   a', '    SLICE_X2Y2.DMUX      Treg                  1.200   b', '    SLICE_X2Y2.CLK       Tds                   0.037   c',
    '    SLICE_X4Y2.BMUX      Tshcko                0.488   d', '    SLICE_X2Y2.DI        net (fanout=2)        1.174   e', ''].join('\n');
  assert.deepEqual(memArcTable(xdl, twr), { 'Treg D SRL32': [1.159], 'Treg DMUX MC31 SRL32': [1.2], 'Tds SRL32': [0.037] });
});

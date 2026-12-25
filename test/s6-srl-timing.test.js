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

test('a shift register\'s output: Treg of its position, as ISE\'s trce gives it, SRL16 or SRL32', () => {
  for (const mode of ['SRL16', 'SRL32']) {
    const s = slice(Object.fromEntries(['A', 'B', 'C', 'D'].map(L => [`${L}6RAMMODE`, mode])));
    assert.deepEqual(sliceArcs6(s, T, ['CLK']), { comb: [], setup: [], clkToOut: [['A', 1.06], ['B', 1.079], ['C', 1.1], ['D', 1.159]] });
    assert.deepEqual(sliceArcs6(s, S6_SPEED_2.arcs, ['CLK']).clkToOut, [['A', 1.459], ['B', 1.549], ['C', 1.496], ['D', 1.553]]);
  }
});

test('its data (the pin or the bypass), its write enable and its address', () => {
  const r = sliceArcs6(slice({ D6RAMMODE: 'SRL32' }), T, ['D2', 'D6', 'DX', 'CE', 'CLK']);
  assert.deepEqual(r.setup, [['DX', T.TdsSrl], ['CE', T.Tceck]]);
  assert.deepEqual(r.comb, [['D2', 'D', T.Tilo], ['D6', 'D', T.Tilo]]);
});

test('its last stage on DMUX (MC31), its output through the multiplexer, two of them through F7', () => {
  const q31 = sliceArcs6(slice({ D6RAMMODE: 'SRL32', DOUTMUX: 'MC31' }), T, ['D2', 'DI', 'CLK']);
  assert.deepEqual(q31.clkToOut, [['D', 1.159], ['DMUX', 0.927]]);
  assert.deepEqual(q31.comb, [['D2', 'D', T.Tilo]], 'the last stage reads no address');
  const five = sliceArcs6(slice({ D6RAMMODE: 'SRL16', DOUTMUX: 'O5' }), T, ['DI']);
  assert.deepEqual(five.clkToOut, [['D', T.TregD], ['DMUX', T.TregD + (T.TiloMux - T.Tilo)]]);
  const f7 = sliceArcs6(slice({ A6RAMMODE: 'SRL32', B6RAMMODE: 'SRL32', AOUTMUX: 'F7' }), T, ['A2', 'B2', 'AX']);
  assert.deepEqual(f7.comb.filter(a => a[1] === 'AMUX').map(a => a[0]).filter(p => /^(A2|B2|AX)$/.test(p)).sort(), ['A2', 'AX', 'B2']);
  assert.equal(f7.clkToOut.find(a => a[0] === 'AMUX')[1], T.TregB + T.TiloMux);
});

test('a LUT RAM: the word written at its output, its F7 and F8 by their own delays; its data by the way it comes in, its write address', () => {
  // (a RAM256X1S: DX into every position, A's through B's; F8 on BMUX)
  const wide = slice({ A6RAMMODE: 'SPRAM64', B6RAMMODE: 'SPRAM64', C6RAMMODE: 'SPRAM64', D6RAMMODE: 'SPRAM64', ADI1MUX: 'BDI1', BDI1MUX: 'DX', CDI1MUX: 'DX', BOUTMUX: 'F8' });
  const r = sliceArcs6(wide, S6_SPEED_2.arcs, ['A1', 'D1', 'DX', 'BX', 'CE']);
  assert.deepEqual(r.clkToOut.filter(a => a[0] === 'BMUX'), [['BMUX', 1.296]]);
  assert.deepEqual(r.comb.filter(a => a[1] === 'BMUX' && /1$/.test(a[0])), [['A1', 'BMUX', 0.481], ['D1', 'BMUX', 0.481]]);
  const worst = Object.fromEntries(['DX', 'BX', 'D1', 'CE'].map(p => [p, Math.max(...r.setup.filter(s => s[0] === p).map(s => s[1]))]));
  assert.deepEqual(worst, { DX: 0.725, BX: 0.153, D1: -0.215, CE: S6_SPEED_2.arcs.Tceck });
  // the write address by its pin and its high bits' bypasses, trce's figures (#10450)
  const at = m => { const { setup } = sliceArcs6(wide, m.arcs, ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'BX', 'CX']); return ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'BX', 'CX'].map(p => setup.find(s => s[0] === p)?.[1]); };
  assert.deepEqual(at(S6_SPEED_3), [-0.215, -0.226, -0.046, 0.034, 0.047, 0.279, 0.114, 0.181]);
  assert.deepEqual(at(S6_SPEED_2), [-0.215, -0.21, 0.01, 0.085, 0.079, 0.313, 0.153, 0.246]);
  // (its own bypass, and A's through B's; the pin of its own)
  const two = sliceArcs6(slice({ A6RAMMODE: 'DPRAM64', B6RAMMODE: 'DPRAM64', C6RAMMODE: 'DPRAM64', ADI1MUX: 'BDI1', BDI1MUX: 'BX', CDI1MUX: 'CX' }), T, ['BX', 'CX', 'AI']);
  assert.deepEqual([two.setup.filter(s => s[0] === 'BX').map(s => s[1]).sort(), two.setup.find(s => s[0] === 'CX'), two.setup.find(s => s[0] === 'AI')], [[0.114, 0.208, 0.486], ['CX', 0.208], ['AI', 0.044]]);
  assert.deepEqual(two.clkToOut, [['A', 0.902], ['B', 0.902], ['C', 0.902]]);
});

test('a slice\'s pins not given (the engine\'s netlist): a shift register\'s data in and output alone, a LUT RAM\'s none', () => {
  assert.deepEqual(sliceArcs6(slice({ D6RAMMODE: 'SRL16', C6RAMMODE: 'DPRAM64' }), T), { comb: [], setup: [['DI', T.TdsSrl]], clkToOut: [['D', T.TregD]] });
});

test('a second flip-flop\'s output through the slice\'s multiplexer: Tshcko, trce\'s type for it', () => {
  assert.deepEqual(sliceArcs6(slice({ B5FF: '', BOUTMUX: 'B5Q' }), T, ['BX']).clkToOut, [['BMUX', T.Tshcko]]);
});

test('both grades\' models have every arc measured, -2\'s never the faster', () => {
  assert.deepEqual(Object.keys(MEM_ARCS[2]), Object.keys(MEM_ARCS[3]));
  for (const k of Object.keys(MEM_ARCS[3])) {
    assert.deepEqual([T[k], S6_SPEED_2.arcs[k]], [MEM_ARCS[3][k], MEM_ARCS[2][k]], k);
    // (the write address's, a list by pin, some of them less than 0)
    [T[k]].flat().forEach((d, j) => assert.ok([S6_SPEED_2.arcs[k]].flat()[j] >= d && Number.isFinite([ARC_DEFAULTS[k]].flat()[j]), k));
    if (!Array.isArray(T[k])) assert.ok(ARC_DEFAULTS[k] > 0, k);
  }
});

test('mem-arcs6: the arcs of a report at the slices with a memory, by type, pin and memory; the others\' left out', () => {
  const xdl = { insts: [slice({ D6RAMMODE: 'SRL32', DOUTMUX: 'MC31' }), { ...slice({ BOUTMUX: 'B5Q' }), site: 'SLICE_X4Y2' }] };
  const twr = ['    SLICE_X2Y2.D         Treg                  1.159   a', '    SLICE_X2Y2.DMUX      Treg                  1.200   b', '    SLICE_X2Y2.CLK       Tds                   0.037   c',
    '    SLICE_X4Y2.BMUX      Tshcko                0.488   d', '    SLICE_X2Y2.DI        net (fanout=2)        1.174   e', '    SLICE_X2Y2.CLK       Tds                   0.041   f', ''].join('\n');
  assert.deepEqual(memArcTable(xdl, twr), { 'Treg D SRL32': [1.159], 'Treg DMUX MC31 SRL32': [1.2], 'Tds  -': [0.037], 'Tds DI SRL32': [0.041] });
});

// The Spartan-6's implemented design simulated against its netlist (#7512, test/fpga-sim-s6.js): the slice's wide
// multiplexers as ISE places the wide RAMs' halves (research/s6/measured/mem.json, #7491); a design of MUXF7s and a MUXF8
// packed by Silinx's Map agreeing with its netlist, and the same design with #7491's order (an F7's two LUTs swapped)
// caught; a wrong LUT equation caught; a setting that reads a site pin no net drives reported (#7515); what neither
// simulator models refused by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readYosysJson } from '../src/fpga/netlist.js';
import { packS6 } from '../src/fpga/s6/pack.js';
import { physS6 } from '../src/fpga/s6/phys.js';
import { placedXdlS6 } from '../src/fpga/s6/xdl.js';
import { parseXdl, writeXdl } from '../src/xdl.js';
import { xdlSimS6, netlistSimS6, compareS6, NotModelled } from './fpga-sim-s6.js';

// one SLICEL by hand: LUT A … D the inputs a1 … a4 (on A1, B2, C3, D4: each LUT's equation names its inputs A1 … A6), its F7AMUX and F7BMUX out on AMUX and CMUX, its F8MUX
// on BMUX, the selects on AX, CX, BX; each net an IOB's
function slice(extra = '') {
  const ins = ['a1', 'a2', 'a3', 'a4', 'ax', 'cx', 'bx'], outs = ['f7a', 'f7b', 'f8'];
  const iob = (n, out) => `inst "${n}" "IOB", unplaced, cfg " ${out ? `OUTBUF:${n}: OUSED::0` : `INBUF:${n}: IMUX::I`} PAD:${n}: " ;`;
  const pin = { a1: 'A1', a2: 'B2', a3: 'C3', a4: 'D4', ax: 'AX', cx: 'CX', bx: 'BX', f7a: 'AMUX', f7b: 'CMUX', f8: 'BMUX' };
  return parseXdl([
    'design "t" xc6slx16csg324-3, cfg "";',
    ...ins.map(n => iob(n, false)), ...outs.map(n => iob(n, true)),
    `inst "s" "SLICEL", unplaced, cfg " A6LUT:a:#LUT:O6=A1 B6LUT:b:#LUT:O6=A2 C6LUT:c:#LUT:O6=A3 D6LUT:d:#LUT:O6=A4 F7AMUX:fa: F7BMUX:fb: F8MUX:f8: AOUTMUX::F7 COUTMUX::F7 BOUTMUX::F8 ${extra}" ;`,
    ...ins.map(n => `net "${n}" , outpin "${n}" I , inpin "s" ${pin[n]} ;`),
    ...outs.map(n => `net "${n}" , outpin "s" ${pin[n]} , inpin "${n}" O ;`),
  ].join('\n'));
}

test('#7491 the wide multiplexers as ISE places the wide RAMs\' halves: select 1 the lower LUT (A, C), the F8\'s the F7AMUX', () => {
  // ISE's RAM128X1S: the half of the 7th address bit 0 (select 0) in D, of 1 in C; its RAM256X1S: the 8th bit's 0 in D, C
  // (F7BMUX), its 1 in B, A (F7AMUX); each half's word its INIT's (1, 3, 7, F from address 0 up)
  const mem = JSON.parse(fs.readFileSync(new URL('../research/s6/measured/mem.json', import.meta.url), 'utf8'));
  const at = (r, word) => 'ABCD'.split('').find(p => r.cfg.includes(`${p}6LUT::#RAM:O6=0x${word.toString(16).toUpperCase().padStart(16, '0')}`));
  assert.deepEqual([at(mem.ram128x1s_i, 1), at(mem.ram128x1s_i, 3)], ['D', 'C']);
  assert.deepEqual([at(mem.ram256x1s_i, 1), at(mem.ram256x1s_i, 3), at(mem.ram256x1s_i, 7), at(mem.ram256x1s_i, 0xf)], ['D', 'C', 'B', 'A']);
  // the simulated slice: each LUT alone at 1, each select
  const s = xdlSimS6(slice());
  const run = (on, sel) => { s.step({ a1: +(on === 'A'), a2: +(on === 'B'), a3: +(on === 'C'), a4: +(on === 'D'), ...sel }); return s.out(); };
  for (const [ax, cx] of [[0, 0], [1, 1]]) {
    const lower = ax ? ['A', 'C'] : ['B', 'D'];   // (select 1: the lower LUT, as the RAM128X1S's C for its upper half)
    assert.equal(run(lower[0], { ax, cx, bx: 0 }).f7a, 1, `AX ${ax}`);
    assert.equal(run(lower[1], { ax, cx, bx: 0 }).f7b, 1, `CX ${cx}`);
    assert.equal(run(ax ? 'B' : 'A', { ax, cx, bx: 0 }).f7a, 0, `AX ${ax}: the other LUT`);
  }
  // the F8: BX 1 the F7AMUX (the RAM256X1S's upper halves, B and A), BX 0 the F7BMUX
  assert.equal(run('A', { ax: 1, cx: 1, bx: 1 }).f8, 1);
  assert.equal(run('C', { ax: 1, cx: 1, bx: 1 }).f8, 0);
  assert.equal(run('C', { ax: 1, cx: 1, bx: 0 }).f8, 1);
  assert.deepEqual(s.undriven, []);
});

// two MUXF7s into a MUXF8 and a MUXF7 alone (LUT6s on their inputs), with their I/O buffers: Yosys's JSON
function muxDesign() {
  const b = { a: [2, 3, 4, 5, 6, 7], ai: [8, 9, 10, 11, 12, 13], s: [14, 15, 16, 17], si: [18, 19, 20, 21], l: [22, 23, 24, 25, 26, 27], f: [28, 29], y: [30, 31], yo: [32, 33] };
  const dirs = (ins, outs) => Object.fromEntries([...ins.map(p => [p, 'input']), ...outs.map(p => [p, 'output'])]);
  const lut = (i, init) => ({ type: 'LUT6', parameters: { INIT: init.toString(2).padStart(64, '0') }, port_directions: dirs(['I0', 'I1', 'I2', 'I3', 'I4', 'I5'], ['O']), connections: { ...Object.fromEntries(b.ai.map((n, k) => [`I${k}`, [n]])), O: [b.l[i]] } });
  const mux = (type, i0, i1, s, o) => ({ type, parameters: {}, port_directions: dirs(['I0', 'I1', 'S'], ['O']), connections: { I0: [i0], I1: [i1], S: [s], O: [o] } });
  const buf = (type, i, o) => ({ type, parameters: {}, port_directions: dirs(['I'], ['O']), connections: { I: [i], O: [o] } });
  const cells = {
    ...Object.fromEntries([0x1n, 0x3n, 0x7n, 0xfn, 0x1fn, 0x3fn].map((v, i) => [`u${i}`, lut(i, v)])),
    m0: mux('MUXF7', b.l[0], b.l[1], b.si[0], b.f[0]), m1: mux('MUXF7', b.l[2], b.l[3], b.si[1], b.f[1]),
    m8: mux('MUXF8', b.f[0], b.f[1], b.si[2], b.yo[0]), m2: mux('MUXF7', b.l[4], b.l[5], b.si[3], b.yo[1]),
    ...Object.fromEntries(b.a.map((n, k) => [`ia${k}`, buf('IBUF', n, b.ai[k])])), ...Object.fromEntries(b.s.map((n, k) => [`is${k}`, buf('IBUF', n, b.si[k])])),
    oy0: buf('OBUF', b.yo[0], b.y[0]), oy1: buf('OBUF', b.yo[1], b.y[1]),
  };
  const nl = readYosysJson({ modules: { m: { attributes: { top: '1' }, ports: { a: { direction: 'input', bits: b.a }, s: { direction: 'input', bits: b.s }, y: { direction: 'output', bits: b.y } }, cells, netnames: {} } } }, { top: 'm' });
  const packed = packS6(nl), phys = physS6(nl, packed, {});
  return { nl, text: writeXdl(placedXdlS6(nl, packed, phys, { site: [], tile: [], pos: [] }, { part: 'xc6slx16csg324-3', name: 'm' })) };
}
const differs = r => (r ? `${r.what} at cycle ${r.cycle} of start ${r.start}` : null);

test('#7491 Silinx\'s Map of MUXF7s and a MUXF8 agrees with its netlist; the same slices with #7491\'s order (an F7\'s two LUTs swapped) caught', () => {
  const { nl, text } = muxDesign();
  assert.equal(differs(compareS6(nl, parseXdl(text), { cycles: 200, starts: 0 })), null);
  // #7491's order: the F7AMUX's LUTs A and B swapped (their equations and their input pins)
  const d = parseXdl(text), s = d.insts.find(i => i.cfg.some(c => c.attr === 'F8MUX'));
  const cfg = n => s.cfg.find(c => c.attr === n);
  [cfg('A6LUT').value, cfg('B6LUT').value] = [cfg('B6LUT').value, cfg('A6LUT').value];
  for (const n of d.nets) for (const q of n.inpins) if (q.inst === s.name) { const m = /^([AB])([1-6])$/.exec(q.pin); if (m) q.pin = `${m[1] === 'A' ? 'B' : 'A'}${m[2]}`; }
  const r = compareS6(nl, d, { cycles: 200, starts: 0 });
  assert.equal(r?.what, 'outputs');
});

test('a wrong LUT equation, a setting that reads an undriven site pin (#7515): each caught', () => {
  const { nl, text } = muxDesign();
  // a LUT's equation inverted
  const d = parseXdl(text), s = d.insts.find(i => i.cfg.some(c => c.attr === 'F8MUX')), a = s.cfg.find(c => c.attr === 'C6LUT');
  a.value = a.value.replace('O6=', 'O6=~(') + ')';
  assert.equal(compareS6(nl, d, { cycles: 300, starts: 0 })?.what, 'outputs');
  // the F8MUX's select taken off its net: read but not driven, reported before any simulation
  const e = parseXdl(text), t = e.insts.find(i => i.cfg.some(c => c.attr === 'F8MUX'));
  for (const n of e.nets) n.inpins = n.inpins.filter(q => !(q.inst === t.name && q.pin === 'BX'));
  const r = compareS6(nl, e, { cycles: 10, starts: 0 });
  assert.deepEqual([r.cycle, r.what, r.undriven.map(u => [u.pin, u.why])], [-1, `inputs read but not driven: ${t.name} BX (F8MUX)`, [['BX', 'F8MUX']]]);
  assert.deepEqual(xdlSimS6(parseXdl(text)).undriven, []);
});

test('what neither simulator models is refused by name: a SLICEM\'s RAM, a netlist\'s RAM32M', () => {
  const d = slice().insts.find(i => i.name === 's');
  d.type = 'SLICEM';
  d.cfg.find(c => c.attr === 'A6LUT').value = '#RAM:O6=0x0000000000000000';
  assert.throws(() => xdlSimS6({ insts: [d], nets: [] }), e => e instanceof NotModelled && e.message === 'the SLICEM s\'s A6LUT #RAM:O6=0x0000000000000000');
  assert.throws(() => xdlSimS6({ insts: [{ name: 'r', type: 'RAMB16BWER', cfg: [] }], nets: [] }), { message: 'the RAMB16BWER r' });
  const nl = { ports: [], nets: [{}, {}], cells: [{ type: 'RAM32M', name: 'rf', params: {}, pins: {} }] };
  assert.throws(() => netlistSimS6(nl), e => e instanceof NotModelled && e.message === 'the netlist\'s RAM32M rf');
});

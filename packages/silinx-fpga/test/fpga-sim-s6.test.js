// The Spartan-6's implemented design simulated against its netlist (#7512, test/fpga-sim-s6.js): the slice's wide
// multiplexers as ISE places the wide RAMs' halves (research/s6/measured/mem.json, #7491); a design of MUXF7s and a MUXF8
// packed by Silinx's Map agreeing with its netlist, and the same design with #7491's order (an F7's two LUTs swapped)
// caught; a wrong LUT equation caught; a setting that reads a site pin no net drives reported (#7515); every distributed RAM
// and shift register as ISE writes its SLICEM (research/s6/measured/mem.json) simulated as its primitive, and a wrong half,
// data pin or address caught; what neither simulator models refused by name.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readYosysJson } from '../src/fpga/netlist.js';
import { packS6 } from '../src/fpga/s6/pack.js';
import { physS6 } from '../src/fpga/s6/phys.js';
import { placedXdlS6 } from '../src/fpga/s6/xdl.js';
import { parseXdl, writeXdl } from '../src/xdl.js';
import { xdlSimS6, netlistSimS6, compareS6, NotModelled } from './fpga-sim-s6.js';
import { MEM_DESIGNS } from '../research/s6/gen-mem6.mjs';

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

// ISE's measured design of a distributed RAM or shift register (research/s6/gen-mem6.mjs, its primitive with every pin on a
// pad) as a netlist, and its SLICEM as ISE wrote it (mem.json: its configuration, its pins' signals) with an IOB a port bit
const MEM = JSON.parse(fs.readFileSync(new URL('../research/s6/measured/mem.json', import.meta.url), 'utf8'));
const literal = x => { const m = /^(\d+)'h([0-9A-Fa-f_]+)$/.exec(x.trim()); return BigInt(`0x${m[2].replace(/_/g, '')}`).toString(2).padStart(+m[1], '0'); };
function memDesign(name) {
  const text = MEM_DESIGNS[name];
  const ports = [...text.matchAll(/(input|output) (?:\[(\d+):0\] )?(\w+)/g)].map(m => ({ dir: m[1], name: m[3], n: m[2] ? +m[2] + 1 : 1 }));
  const u = /\n {2}(\w+) (?:#\((.*?)\) )?u \((.*)\);/.exec(text);
  const bits = {};
  let k = 2;
  for (const p of ports) bits[p.name] = Array.from({ length: p.n }, () => k++);
  const connections = {};
  for (const [, pin, sig, i] of u[3].matchAll(/\.(\w+)\((\w+)(?:\[(\d+)\])?\)/g)) connections[pin] = i === undefined ? bits[sig] : [bits[sig][+i]];
  const dirs = Object.fromEntries(Object.keys(connections).map(pin => [pin, /^(O|SPO|DPO|Q|Q15|Q31|DO[A-D])$/.test(pin) ? 'output' : 'input']));
  const nl = readYosysJson({ modules: { top: { attributes: { top: '1' }, cells: { u: { type: u[1], parameters: Object.fromEntries([...(u[2] || '').matchAll(/\.(\w+)\(([^)]+)\)/g)].map(m => [m[1], literal(m[2])])), port_directions: dirs, connections } },
    ports: Object.fromEntries(ports.map(p => [p.name, { direction: p.dir, bits: bits[p.name] }])), netnames: {} } } }, { top: 'top' });
  const clock = ports.find(p => /^w?clk$/.test(p.name)).name;
  const all = ports.flatMap(p => Array.from({ length: p.n }, (_, i) => ({ n: p.n > 1 ? `${p.name}<${i}>` : p.name, out: p.dir === 'output' })));
  const lines = ['design "t" xc6slx16csg324-3, cfg "";', ...all.map(b => `inst "${b.n}" "IOB", unplaced, cfg " ${b.out ? `OUTBUF:${b.n}: OUSED::0` : `INBUF:${b.n}: IMUX::I`} PAD:${b.n}: " ;`),
    `inst "s" "SLICEM", unplaced, cfg " ${MEM[name].cfg.join(' ')} " ;`];
  const nets = new Map();
  for (const [pin, sig] of Object.entries(MEM[name].pins)) { const n = sig === 'clock' ? clock : sig; nets.set(n, [...(nets.get(n) || []), pin]); }
  for (const [n, pins] of nets) {
    const b = all.find(x => x.n === n);
    if (n === 'vcc' || n === 'gnd') lines.push(`net "${n}" ${n} , ${pins.map(p => `inpin "s" ${p}`).join(' , ')} ;`);
    else lines.push(b.out ? `net "${n}" , ${pins.map(p => `outpin "s" ${p}`).join(' , ')} , inpin "${n}" O ;` : `net "${n}" , outpin "${n}" I , ${pins.map(p => `inpin "s" ${p}`).join(' , ')} ;`);
  }
  return { nl, design: parseXdl(lines.join('\n')), clock };
}

test('#7512 every distributed RAM and shift register as ISE writes its SLICEM simulated as its primitive (mem.json\'s 21 designs)', () => {
  assert.equal(Object.keys(MEM).length, 21);
  for (const name of Object.keys(MEM)) {
    const { nl, design, clock } = memDesign(name);
    assert.deepEqual(xdlSimS6(design).undriven, [], name);
    assert.equal(differs(compareS6(nl, design, { cycles: 400, starts: 0, clock })), null, name);
  }
});

test('#7512 a SLICEM\'s wrong half, data pin or address caught: a RAM128X1S\'s halves swapped, a RAM32M\'s two data bits, an SRLC32E\'s address a pin off', () => {
  const caught = (name, mutate) => { const { nl, design, clock } = memDesign(name); mutate(design); return compareS6(nl, design, { cycles: 400, starts: 0, clock })?.what; };
  const cfg = (d, a) => d.insts.find(i => i.name === 's').cfg.find(c => c.attr === a);
  const repin = (d, re, to) => { for (const n of d.nets) for (const q of n.inpins) if (q.inst === 's' && re.test(q.pin)) q.pin = to(q.pin); };
  assert.equal(caught('ram128x1s_i', d => { const c = cfg(d, 'C6LUT'), e = cfg(d, 'D6LUT'); [c.value, e.value] = [e.value, c.value]; }), 'outputs');
  assert.equal(caught('ram32m_i', d => repin(d, /^A[XI]$/, p => (p === 'AX' ? 'AI' : 'AX'))), 'outputs');
  assert.equal(caught('srlc32e', d => repin(d, /^A[2-6]$/, p => `A${+p[1] - 1}`)), 'outputs');
});

test('what neither simulator models is refused by name: a BSCAN, a SLICEM\'s WEMUX other than CE, a block RAM\'s width, a netlist\'s DCM_SP', () => {
  assert.throws(() => xdlSimS6({ insts: [{ name: 'j', type: 'BSCAN', cfg: [] }], nets: [] }), e => e instanceof NotModelled && e.message === 'the BSCAN j');
  const d = memDesign('ram64x1s').design;
  d.insts.find(i => i.name === 's').cfg.find(c => c.attr === 'WEMUX').value = 'SR';
  assert.throws(() => xdlSimS6(d), { message: 'the SLICEM s\'s WEMUX SR' });
  assert.throws(() => xdlSimS6({ insts: [{ name: 'r', type: 'RAMB8BWER', cfg: [{ attr: 'DATA_WIDTH_A', name: '', value: '3' }] }], nets: [] }), { message: 'the RAMB8BWER\'s DATA_WIDTH_A 3' });
  const nl = { ports: [], nets: [{}, {}], cells: [{ type: 'DCM_SP', name: 'dcm', params: {}, pins: {} }] };
  assert.throws(() => netlistSimS6(nl), e => e instanceof NotModelled && e.message === 'the netlist\'s DCM_SP dcm');
});

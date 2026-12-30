// The Spartan-6 slice model and packer (#721, packages/silinx-fpga/src/fpga/s6/pack.js): designs synthesized for the Spartan-6 (Yosys
// xc6s) packed into SLICEX / SLICEL / SLICEM slices, every slice checked against the rules of the model (checkSlice:
// one control set, latches only in the FFs and without a 5FF, O6 / O5 of 5 shared inputs, the carry and the wide
// multiplexers in a SLICEL or SLICEM, the RAMs and shift registers in a SLICEM of one clock, write enable and write
// address); the rules' own errors on slices built here; every example packed, its slices and warnings recorded (the
// comparison with ISE's map comes with the first measurement night, packages/silinx-fpga/research/s6/README.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile, elaborate } from '../core/compile.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { packS6, checkSlice, ctrlKey, lutInputs, PackError, AND2L } from '../packages/silinx-fpga/src/fpga/s6/pack.js';
import { physS6 } from '../packages/silinx-fpga/src/fpga/s6/phys.js';
import { example, EXAMPLES, ISE_RECORDED } from './examples-lib.mjs';
import { s6Verilog } from './s6-lib.mjs';

// a design synthesized for the Spartan-6 and read as the packer reads it
async function netlistOf(sources, top) {
  const d = elaborate(compile(sources), top);
  const r = await synthesizeOpen(d, { family: 'spartan6', run: yosysNode });
  return readYosysJson(r.files[`${r.top}.json`], { top: r.top });
}
const verilog = text => netlistOf([{ path: 'm.v', lang: 'verilog', text }], 'm');
// packed, every slice checked, every cell of the netlist in a slice or counted on a site of its own
function packed(nl, opts) {
  const p = packS6(nl, opts);
  assert.deepEqual(p.slices.flatMap((s, i) => checkSlice(s, nl).map(e => `slice ${i}: ${e}`)), []);
  const inSlices = new Set();
  for (const s of p.slices) {
    for (const q of Object.values(s.pos)) for (const k of ['o6', 'o5', 'ff', 'ff5']) if (typeof q[k] === 'number') inSlices.add(q[k]);
    for (const c of [s.carry, s.f7.A, s.f7.B, s.f8]) if (typeof c === 'number') inSlices.add(c);
  }
  assert.equal(inSlices.size + p.stats.others, nl.cells.length, 'every cell packed once');
  return p;
}
const kinds = p => p.slices.map(s => s.kind).join('');

test('a 16-bit accumulator: its carry chain four SLICELs of one column, the LUTs at S, the flip-flops on the sums, one control set', async () => {
  const nl = await verilog('module m(input clk, input [15:0] d, output reg [15:0] q); always @(posedge clk) q <= q + d; endmodule');
  const p = packed(nl);
  assert.equal(p.stats.carry4, 4);
  assert.deepEqual(p.chains, [[0, 1, 2, 3]]);
  assert.equal(kinds(p), 'LLLL');
  assert.deepEqual(p.slices.map(s => s.chain.index), [0, 1, 2, 3]);
  for (const s of p.slices) {
    for (const q of Object.values(s.pos)) {
      assert.equal(nl.cells[q.o6].type, 'LUT2', 'the LUT at S: d xor q');
      assert.match(nl.cells[q.ff].type, /^FD/, 'the sum registered in the position');
    }
    // (DI, the addend q or d, comes from outside the slice: by the bypass inputs AX … DX)
    assert.deepEqual(['A', 'B', 'C', 'D'].map((q, i) => s.pos[q].x), [0, 1, 2, 3].map(i => nl.cells[s.carry].pins[`DI<${i}>`]));
    assert.equal(new Set(Object.values(s.pos).map(q => ctrlKey(nl.cells[q.ff]))).size, 1);
  }
  assert.deepEqual(p.warnings, []);
  assert.deepEqual([p.stats.slices, p.stats.luts, p.stats.ffs], [4, 16, 16]);
});

test('control sets: flip-flops of other resets, enables or clock edges in other slices; no set / reset fits a synchronous or an asynchronous one', async () => {
  const nl = await verilog(`module m(input clk, input r, input e, input [3:0] d, output reg [3:0] a, output reg [3:0] b, output reg [3:0] c, output reg [3:0] n, output reg [3:0] f);
  always @(posedge clk) if (r) a <= 0; else a <= d;
  always @(posedge clk or posedge r) if (r) b <= 0; else b <= d;
  always @(posedge clk) if (e) c <= d;
  always @(negedge clk) n <= d;
  always @(posedge clk) f <= d;
endmodule`);
  const p = packed(nl);
  const sets = p.slices.map(s => s.ctrl).filter(Boolean);
  assert.equal(new Set(sets).size, 5, sets.join(' | '));
  assert.equal(p.stats.ffs, 20);
  // (a reset synchronous and one asynchronous differ; without one, the key says neither)
  assert.ok(sets.some(k => /:s:F$/.test(k)) && sets.some(k => /:a:F$/.test(k)) && sets.some(k => /:0:-:F$/.test(k)));
  // eight storage elements a slice at most: 4 by FF, 4 by 5FF, each on its own bypass input
  for (const s of p.slices) assert.ok(Object.values(s.pos).filter(q => q.ff !== null).length + Object.values(s.pos).filter(q => q.ff5 !== null).length <= 8);
});

test('eight flip-flops of one control set fed from outside: one slice, four FFs and four 5FFs on the bypass inputs AX … DX', async () => {
  const nl = await verilog('module m(input clk, input [3:0] d, output reg [3:0] q, output reg [3:0] q2); always @(posedge clk) begin q <= d; q2 <= q; end endmodule');
  const p = packed(nl);
  // (q2 <= q: the second rank's D is the first rank's Q, from outside the position: the 5FF takes AX … DX)
  assert.equal(p.stats.ffs, 8);
  assert.ok(p.slices.length <= 2, kinds(p));
});

test('latches: in the FFs only, never beside a 5FF', async () => {
  const nl = await verilog('module m(input g, input [7:0] d, output reg [7:0] q); always @* if (g) q = d; endmodule');
  const p = packed(nl);
  assert.equal(p.stats.ffs, 8);
  for (const s of p.slices) for (const q of Object.values(s.pos)) assert.equal(q.ff5, null);
  assert.equal(p.slices.length, 2, 'four latches a slice');
});

// (Yosys's xc6s mapping makes no F7 / F8 of a plain multiplexer: the traffic example's case statements have them)
test('the F8MUXes of the traffic example: each with its F7AMUX, F7BMUX and four LUTs in a SLICEL (a constant input: a LUT set to it), its selects on AX / CX and BX', async () => {
  const ex = example('traffic-fpga');
  const nl = await netlistOf(ex.design.map(f => ({ path: f.path, lang: f.lang, text: f.text })), ex.project.top);
  const p = packed(nl);
  const f8s = p.slices.filter(x => x.f8 !== null);
  assert.equal(f8s.length, p.stats.f8);
  assert.ok(f8s.length > 0);
  for (const s of f8s) {
    assert.equal(s.kind, 'L');
    const f7a = nl.cells[s.f7.A], f7b = nl.cells[s.f7.B], f8 = nl.cells[s.f8];
    assert.deepEqual([f7a.type, f7b.type, f8.type], ['MUXF7', 'MUXF7', 'MUXF8']);
    // (ISE's order, #7491: the F8's I0 the F7BMUX's, its I1 the F7AMUX's; an F7's I0 the upper LUT's, B or D, its I1 the lower's)
    assert.deepEqual([f8.pins.I0, f8.pins.I1], [f7b.pins.O, f7a.pins.O]);
    // the F7s' inputs: the O6 of LUTs B, A and D, C (a constant: the LUT of the position set to it, 'const:<net>')
    const o6 = q => (typeof s.pos[q].o6 === 'number' ? nl.cells[s.pos[q].o6].pins.O : +/^const:(\d)$/.exec(s.pos[q].o6)[1]);
    assert.deepEqual([f7a.pins.I0, f7a.pins.I1, f7b.pins.I0, f7b.pins.I1], ['B', 'A', 'D', 'C'].map(o6));
    assert.deepEqual([s.pos.A.x, s.pos.B.x, s.pos.C.x], [f7a.pins.S, f8.pins.S, f7b.pins.S].map(n => (n > 1 ? n : null)));
  }
});

// #7491: the wide multiplexers' inputs where ISE's map puts them, read from ISE's own placement of the wide RAMs (the
// measurement's RAM128X1S and RAM256X1S, research/s6/measured/mem.json: the half of each address range in its LUT, the
// 7th address bit on the F7's select, the 8th on the F8's): an F7's I0 (select 0) on the upper LUT, B or D, its I1 on the
// lower, A or C; an F8's I0 the F7BMUX's (C, D), its I1 the F7AMUX's (A, B). The old order inverted every select.
test('#7491 a MUXF7\'s and a MUXF8\'s inputs on the LUTs ISE\'s map puts them on (its wide RAMs\' halves): I0 upper (B, D), I1 lower (A, C); the F8\'s I0 the F7BMUX', async () => {
  const mem = JSON.parse(fs.readFileSync(new URL('../packages/silinx-fpga/research/s6/measured/mem.json', import.meta.url), 'utf8'));
  // the position of each 64-bit half of a wide RAM's INIT (the measurement's halves: 1, 3, 7, F from address 0 up)
  const at = (r, word) => 'ABCD'.split('').find(p => r.cfg.some(c => c === `${p}6LUT::#RAM:O6=0x${word.toString(16).toUpperCase().padStart(16, '0')}`));
  const f7Ref = { I0: at(mem.ram128x1s_i, 1), I1: at(mem.ram128x1s_i, 3) };
  const r256 = mem.ram256x1s_i, f8Ref = { I0: [at(r256, 1), at(r256, 3)], I1: [at(r256, 7), at(r256, 0xf)] };
  assert.deepEqual([f7Ref, f8Ref], [{ I0: 'D', I1: 'C' }, { I0: ['D', 'C'], I1: ['B', 'A'] }]);
  // (Yosys's JSON of six LUT6s, two MUXF7s into a MUXF8 and a MUXF7 alone: the front end keeps no instantiated primitive)
  const bit = { a: [2, 3, 4, 5, 6, 7], s7a: 8, s7b: 9, s8: 10, t: 11, y: 12, z: 13, l: [14, 15, 16, 17, 18, 19], f0: 20, f1: 21 };
  const lut = (i, init) => ({ type: 'LUT6', parameters: { INIT: init.toString(2).padStart(64, '0') },
    port_directions: { I0: 'input', I1: 'input', I2: 'input', I3: 'input', I4: 'input', I5: 'input', O: 'output' },
    connections: { ...Object.fromEntries(bit.a.map((b, k) => [`I${k}`, [b]])), O: [bit.l[i]] } });
  const mux = (type, i0, i1, sel, o) => ({ type, parameters: {}, port_directions: { I0: 'input', I1: 'input', S: 'input', O: 'output' }, connections: { I0: [i0], I1: [i1], S: [sel], O: [o] } });
  const nl = readYosysJson({ modules: { m: { attributes: { top: '00000000000000000000000000000001' },
    ports: { a: { direction: 'input', bits: bit.a }, s7a: { direction: 'input', bits: [bit.s7a] }, s7b: { direction: 'input', bits: [bit.s7b] }, s8: { direction: 'input', bits: [bit.s8] },
      t: { direction: 'input', bits: [bit.t] }, y: { direction: 'output', bits: [bit.y] }, z: { direction: 'output', bits: [bit.z] } },
    cells: { ...Object.fromEntries([0x1n, 0x3n, 0x7n, 0xfn, 0x1fn, 0x3fn].map((v, i) => [`u${i}`, lut(i, v)])),
      m0: mux('MUXF7', bit.l[0], bit.l[1], bit.s7a, bit.f0), m1: mux('MUXF7', bit.l[2], bit.l[3], bit.s7b, bit.f1),
      m8: mux('MUXF8', bit.f0, bit.f1, bit.s8, bit.y), m2: mux('MUXF7', bit.l[4], bit.l[5], bit.t, bit.z) }, netnames: {} } } }, { top: 'm' });
  const p = packed(nl);
  const lutOn = (s, q) => nl.cells[s.pos[q].o6].pins.O, cell = name => nl.cells.findIndex(c => c.name.endsWith(name));
  // the F8's slice: its I0's F7 (m0) on the F7BMUX, its I1's (m1) on the F7AMUX, each F7's I0 on the upper LUT
  const s8 = p.slices.find(s => s.f8 !== null);
  assert.deepEqual([s8.f7.B, s8.f7.A], [cell('m0'), cell('m1')]);
  const half = { A: ['B', 'A'], B: ['D', 'C'] };   // (an F7's [I0, I1] positions: f7Ref's D, C on F7BMUX, B, A on F7AMUX)
  for (const h of ['A', 'B']) {
    const f7 = nl.cells[s8.f7[h]];
    assert.deepEqual(half[h].map(q => lutOn(s8, q)), [f7.pins.I0, f7.pins.I1], h);
  }
  assert.deepEqual([nl.cells[s8.f7.B].pins.I0, nl.cells[s8.f7.B].pins.I1], [f7Ref.I0, f7Ref.I1].map(q => lutOn(s8, q)));
  // a MUXF7 alone (m2): the same order on F7AMUX, its select on AX
  const s7 = p.slices.find(s => s.f7.A === cell('m2') || s.f7.B === cell('m2'));
  const h7 = s7.f7.A === cell('m2') ? 'A' : 'B', m2 = nl.cells[cell('m2')];
  assert.deepEqual(half[h7].map(q => lutOn(s7, q)), [m2.pins.I0, m2.pins.I1]);
  assert.equal(s7.pos[h7 === 'A' ? 'A' : 'C'].x, m2.pins.S);
  assert.deepEqual(p.warnings, []);
});

test('the SLICEM: distributed RAMs of one write clock, enable and address in a slice, shift registers in another, their flip-flops clocked alike', async () => {
  const nl = await verilog(`module m(input clk, input we, input [5:0] wa, input [5:0] ra, input [3:0] d, input sd, output [3:0] q, output sq, output reg [3:0] r);
  reg [3:0] mem [0:63]; integer i; initial for (i = 0; i < 64; i = i + 1) mem[i] = 0;
  always @(posedge clk) if (we) mem[wa] <= d;
  assign q = mem[ra];
  reg [63:0] s; always @(posedge clk) s <= {s[62:0], sd}; assign sq = s[63];
  always @(posedge clk) r <= q;
endmodule`);
  const p = packed(nl);
  // (64 x 4 with a read address of its own: two RAM64Ms, three read ports and the write port's each)
  assert.equal(p.stats.lutram, 2);
  assert.equal(p.stats.srl, 2);
  const m = p.slices.filter(s => s.kind === 'M');
  assert.ok(m.length >= 3, kinds(p));
  for (const s of m) assert.equal(new Set(Object.values(s.pos).filter(q => q.o6 !== null).map(q => nl.cells[q.o6].type.startsWith('SRL'))).size, 1, 'RAMs and shift registers apart');
});

test('LUT combining (combine: area): two LUTs of 5 shared inputs at most in a SLICEX position, O6 and O5; off by default, as ISE\'s map', async () => {
  const nl = await verilog('module m(input [4:0] a, output [7:0] y); assign y = { a[0] & a[1], a[0] | a[1], a[2] ^ a[3], a[2] & a[4], ^a, &a, |a[3:0], a[4] ^ a[0] }; endmodule');
  const off = packed(nl), area = packed(nl, { combine: 'area' });
  assert.equal(off.stats.luts, area.stats.luts);
  assert.ok(area.stats.slices < off.stats.slices, `${area.stats.slices} < ${off.stats.slices}`);
  assert.ok(off.slices.every(s => Object.values(s.pos).every(q => q.o5 === null)), 'no O5 with combining off');
  let pairs = 0;
  for (const s of area.slices) for (const q of Object.values(s.pos)) if (q.o5 !== null) { pairs++; assert.ok(new Set([...lutInputs(nl.cells[q.o6]), ...lutInputs(nl.cells[q.o5])]).size <= 5); }
  assert.ok(pairs > 0);
});

test('checkSlice: the errors of slices that break the rules', async () => {
  const nl = await verilog(`module m(input clk, input r, input g, input [5:0] a, input [5:0] b, output y, output z, output reg q1, output reg q2, output reg l);
  assign y = &a; assign z = ^b;
  always @(posedge clk) q1 <= a[0];
  always @(posedge clk) if (r) q2 <= 0; else q2 <= b[0];
  always @* if (g) l = a[1];
endmodule`);
  const p = packS6(nl);
  const find = re => nl.cells.findIndex(c => re.test(c.type));
  const lut6 = nl.cells.map((c, i) => (c.type === 'LUT6' ? i : -1)).filter(i => i >= 0);
  const ffs = nl.cells.map((c, i) => (/^FD/.test(c.type) ? i : -1)).filter(i => i >= 0);
  const s = JSON.parse(JSON.stringify(p.slices[0]));
  for (const q of Object.values(s.pos)) Object.assign(q, { o6: null, o5: null, ff: null, ff5: null });
  // two control sets; a latch beside a 5FF, and in a 5FF
  s.pos.A.ff = ffs[0]; s.pos.B.ff = ffs[1]; s.pos.C.ff5 = find(/^LD/);
  // two 6-input LUTs in one position
  s.pos.D.o6 = lut6[0]; s.pos.D.o5 = lut6[1];
  s.kind = 'X'; s.carry = null; s.f7 = { A: null, B: null }; s.f8 = 99;
  assert.deepEqual(checkSlice(s, nl), ['a carry chain or a wide multiplexer in a SLICEX', 'C5FF: a latch (' + nl.cells[find(/^LD/)].name + ')',
    `C5FF: its D (${nl.cells[find(/^LD/)].name}) is not the position's O5`, 'D: O6 and O5 share more than 5 inputs', 'storage elements of 3 control sets', 'latches with a 5FF used']);
  assert.deepEqual(checkSlice({ ...s, f8: null, pos: { A: { ...s.pos.A, ff: null }, B: s.pos.B, C: { ...s.pos.C, ff5: null }, D: { ...s.pos.D, o5: null } }, mem: 'ram:2:3:', kind: 'L' }, nl),
    ['a RAM or shift register in a slice that is not a SLICEM']);
});

// #1143: a 5FF's D is the position's O5 only (UG384; the slices' primitive definitions): one fed from outside the
// slice takes it through O5, the LUT passing its input (map's PK_PACKTHRU), A6 high
test('a 5FF fed from outside its slice: its D through the position\'s O5 as a route-through of the LUT, never by the bypass input (#1143)', async () => {
  // (two registers of the same inputs, of other initial values: not merged, one control set, eight in one slice)
  const nl = await verilog(`module m(input clk, input [3:0] d, output [3:0] q, output [3:0] r);
  reg [3:0] a = 4'b0000; reg [3:0] b = 4'b1111;
  always @(posedge clk) begin a <= d; b <= d; end
  assign q = a; assign r = b;
endmodule`);
  const p = packed(nl);
  assert.equal(kinds(p), 'X');
  for (const q of Object.values(p.slices[0].pos)) {
    const d = nl.cells[q.ff].pins.D;
    assert.equal(nl.cells[q.ff5].pins.D, d, 'the FF and the 5FF of a position: one D');
    assert.equal(q.x, d, 'the FF by the bypass input');
    assert.equal(q.o5, `thru:${d}`, 'the 5FF through O5');
    assert.equal(q.mux, 'ff5');
  }
  // checkSlice: a 5FF on the bypass input is refused
  const s = JSON.parse(JSON.stringify(p.slices[0]));
  s.pos.A.o5 = null;
  assert.deepEqual(checkSlice(s, nl), [`A5FF: its D (${nl.cells[s.pos.A.ff5].name}) is not the position's O5`]);
  assert.deepEqual(p.warnings, []);
  assert.deepEqual([p.stats.slices, p.stats.ffs, p.stats.luts], [1, 8, 0]);
});

// night 1: map's packing of the clock example (BOUTMUX CY, BFF #AND2L with BFFMUX XOR) in a slice of no other storage element
test('a carry\'s sum and carry out both out of one position: the carry out by its MUX, the sum through the storage element as a gate (AND2L), alone in the slice', async () => {
  // (the clock example's 2-bit adders: a plain one takes its carry out by the next stage's sum, without the conflict; two of
  // them in Yosys 0.71's netlist, one in 0.70's, #5634)
  const ex = example('clock-fpga');
  const nl = await netlistOf(ex.design.map(f => ({ path: f.path, lang: f.lang, text: f.text })), ex.project.top);
  const p = packed(nl);
  const g = p.slices.flatMap(sl => Object.entries(sl.pos).filter(([, q]) => q.ff === AND2L).map(([k, q]) => ({ sl, k, q })));
  assert.equal(g.length, 2);
  for (const x of g) {
    assert.equal(x.k, 'B', 'BFF, as map');
    assert.equal(x.q.mux, 'cy');
    assert.equal(x.sl.ctrl, AND2L);
    assert.ok(Object.values(x.sl.pos).every(q => q.ff5 === null && (q.ff === null || q.ff === AND2L)), 'no flip-flop beside the gate');
  }
  assert.deepEqual(p.warnings, []);
  assert.equal(p.stats.and2l, 2);
  // the rule's own error: a gate anywhere else
  const bad = JSON.parse(JSON.stringify(g[0].sl));
  bad.pos[g[0].k].mux = 'xor';
  assert.deepEqual(checkSlice(bad, nl), [`${g[0].k}FF: a gate (AND2L) but not the carry's sum beside its carry out`]);
});

test('#7985 a gate in a carry\'s slice: every other position whose carry out leaves and whose sum goes to a flip-flop a gate too, never the sum and the carry out on one multiplexed output', async () => {
  // (selftest's step counter: ABC took its CO<2> as a LUT input, its O<2> a flip-flop's D, beside B's sum and carry out
  // both leaving; before, "the output CMUX of its slice carries xor already (cy needs it too)" warned, and the physical
  // design stopped at "its pin CMUX carries … and …")
  const nl = await s6Verilog(`module m(input clk, input [3:0] a, input [3:0] b, output o1, output c1, output c2, output reg q2, output reg q3);
  wire [3:0] o, co;
  CARRY4 u(.CI(1'b0), .CYINIT(1'b0), .DI(a), .S(a ^ b), .O(o), .CO(co));
  assign o1 = o[1]; assign c1 = co[1] & b[3]; assign c2 = co[2];
  always @(posedge clk) begin q2 <= o[2]; q3 <= o[3]; end
endmodule`);
  const p = packed(nl);
  assert.deepEqual(p.warnings, []);
  const [s] = p.slices.filter(x => x.carry !== null);
  assert.deepEqual(['A', 'B', 'C', 'D'].map(k => [s.pos[k].ff, s.pos[k].mux]), [[null, null], [AND2L, 'cy'], [AND2L, 'cy'], [null, 'xor']]);
  assert.equal(s.ctrl, AND2L);
  assert.equal(p.stats.and2l, 2);
  // (the flip-flops of O<2> and O<3> in other slices, by the bypass input: the gate's Q and DMUX)
  assert.ok(p.slices.filter(x => x !== s).flatMap(x => Object.values(x.pos)).filter(q => typeof q.ff === 'number').length === 2);
  const phys = physS6(nl, p);
  assert.deepEqual(phys.warnings, []);
});

test('a carry\'s DI the same net as its S, a LUT\'s output: by the bypass input, which no flip-flop then takes (#2291)', async () => {
  // (isqrt's decimal written as a loop that takes 10 away while it fits: before, a flip-flop's D took AX too, and the
  // physical design stopped at "its pin AX carries … and …")
  const nl = await verilog(`module m(input clk, input [5:0] v, input [3:0] e, output [7:0] q, output [3:0] r);
  reg [5:0] ones; reg [3:0] tens; integer k;
  always @* begin ones = v; tens = 0; for (k = 0; k < 3; k = k + 1) if (ones >= 10) begin ones = ones - 10; tens = tens + 1; end end
  reg [7:0] o = 0; reg [3:0] f = 0;
  always @(posedge clk) begin o <= {tens, ones[3:0]}; f <= e; end
  assign q = o; assign r = f;
endmodule`);
  const p = packed(nl);
  assert.deepEqual(p.warnings, []);
  let same = 0;
  for (const s of p.slices.filter(x => x.carry !== null)) {
    const c = nl.cells[s.carry];
    ['A', 'B', 'C', 'D'].forEach((k, i) => {
      const di = c.pins[`DI<${i}>`], q = s.pos[k];
      if (di > 1 && di === c.pins[`S<${i}>`] && typeof q.o6 === 'number') { same++; assert.equal(q.x, di, `${k}X: the DI`); }
      if (typeof q.ff === 'number') assert.ok(q.x === null || q.x === nl.cells[q.ff].pins.D, `${k}FF: its D on ${k}X`);
    });
  }
  assert.ok(same > 0, 'a carry\'s DI the same net as its S');
  const phys = physS6(nl, p);
  assert.deepEqual(phys.warnings, []);
});

test('an adder\'s carry in: CYINIT on AX, DI<0> (which needed AX too) through A\'s O5 as a route-through of its net, as map packs it (#2638)', async () => {
  // (micro80's ALU, the light8080's: before, "CYINIT and DI<0> both need the bypass input AX" warned, and the physical
  // design stopped at "its pin AX carries … and …")
  const nl = await verilog('module m(input clk, input c, input [3:0] a, input [3:0] b, output reg [3:0] q); always @(posedge clk) q <= a + b + c; endmodule');
  const p = packed(nl);
  assert.deepEqual(p.warnings, []);
  const [s] = p.slices.filter(x => x.carry !== null), c = nl.cells[s.carry];
  assert.ok(c.pins.CYINIT > 1 && c.pins['DI<0>'] > 1 && c.pins.CYINIT !== c.pins['DI<0>']);
  assert.equal(s.pos.A.x, c.pins.CYINIT);
  assert.equal(s.pos.A.o5, `thru:${c.pins['DI<0>']}`);
  assert.ok(lutInputs(nl.cells[s.pos.A.o6]).includes(c.pins['DI<0>']), 'DI<0> one of the S LUT\'s inputs');
  assert.deepEqual(['B', 'C', 'D'].map((k, i) => s.pos[k].x), [1, 2, 3].map(i => c.pins[`DI<${i}>`]));
  assert.deepEqual([p.stats.slices, p.stats.luts, p.stats.ffs], [1, 4, 4]);
  // the physical design: DI<0> by the LUT input its route-through takes, AX CYINIT's alone
  const phys = physS6(nl, p);
  assert.deepEqual(phys.errors ?? [], []);
  assert.deepEqual(phys.warnings, []);
});

// #11904: a carry stage's constant DI beside a LUT of six inputs has the bypass input only (O5 has no input left for A6 high):
// the packer keeps it for the constant, no flip-flop's data there. Each stage's DI has one way in, its own.
const six = k => `(s[${k}] ^ (s[${k + 8}] & s[${k + 16}]) ^ (s[${k + 24}] | s[${k + 32}]) ^ s[${k + 40}])`;
const SUM_OF_SIX = b => `module m(input clk, input cin, input [55:0] s, output reg [7:0] r);
  wire [7:0] f = {${[7, 6, 5, 4, 3, 2, 1, 0].map(six).join(', ')}};
  always @(posedge clk) r <= f + ${b} + cin;
endmodule`;
const stopping = ({ w = 32, k = 16, op = '+', cmp = '<', copies = 1, reset = '', first = 0 } = {}) => `module m(input clk, input rst, input en, output [${w * copies - 1}:0] o);
  reg [${w - 1}:0] i = ${w}'d${first};
  wire [${w - 1}:0] n = i ${op} ${w}'d1;
  always @(posedge clk) if (n ${cmp} ${w}'d${k}) i <= n;
  ${Array.from({ length: copies }, (_, j) => `reg [${w - 1}:0] r${j} = 0; assign o[${w * j} +: ${w}] = r${j};
  always @(posedge clk${reset === 'async' ? ' or posedge rst' : ''}) ${reset ? `if (rst) r${j} <= 0; else ` : ''}if (en) r${j} <= i;`).join('\n  ')}
endmodule`;
test('#11904 a carry stage\'s constant beside a LUT of six inputs keeps its bypass input: a counter that stops and its copy, a carry in', async () => {
  const designs = {
    issue: stopping(), ...Object.fromEntries([13, 29, 30, 31].map(w => [`${w} bits`, stopping({ w })])),
    ...Object.fromEntries([1, 7, 100, 65536, 1000000000].map(k => [`below ${k}`, stopping({ k })])),
    'two copies': stopping({ copies: 2 }), reset: stopping({ reset: 'sync' }), 'asynchronous reset': stopping({ reset: 'async' }),
    'carry in, a constant added': SUM_OF_SIX("8'd90"), 'carry in, a signal added': SUM_OF_SIX('s[55:48]'),
  };
  for (const [name, text] of Object.entries(designs)) {
    const nl = await verilog(text), p = packed(nl), phys = physS6(nl, p);   // (before: "its pin CX carries … and GLOBAL_LOGIC0")
    assert.deepEqual([p.warnings, phys.warnings], [[], []], name);
    assert.equal(p.held, true, name);
  }
  // what had room keeps nextpnr's own packing
  for (const [name, text] of Object.entries({ '8 bits': stopping({ w: 8 }), 'counting down': stopping({ op: '-', cmp: '>', first: 100000 }), 'zero added': SUM_OF_SIX("8'd0") })) {
    const nl = await verilog(text), p = packed(nl);
    assert.deepEqual([p.warnings, physS6(nl, p).warnings, p.held], [[], [], false], name);
  }
});

// #11934: a carry's sum whose register is not its position's own flip-flop (which its select's register has) leaves the slice by the
// position's multiplexed output: no 5FF there, whose output it is too, the sum's own through O5 nor another
const registered = (sum, { w = 8, also = 'f', ce = '' } = {}) => `module m(input clk, input en, input cin, input [${w - 1}:0] a, b, input [15:0] z, output reg [${w - 1}:0] p, s, output reg [15:0] r);
  wire [${w - 1}:0] f = a & b;
  always @(posedge clk) ${ce} begin p <= ${also}; s <= ${sum}; r <= z; end
endmodule`;
test('#11934 a sum registered beside its select\'s register leaves by the multiplexed output, which no second flip-flop takes', async () => {
  const designs = {
    'a number negated and inverted': registered('-a', { also: '~a' }), 'a carry in': registered('f + cin'), 'a constant': registered("f + 8'd1"),
    'a constant of several bits': registered("f + 8'd90"), '5 bits': registered("f + 5'd1", { w: 5 }), '32 bits': registered("f + 32'd1", { w: 32 }), 'a clock enable': registered("f + 8'd1", { ce: 'if (en)' }),
  };
  for (const [name, text] of Object.entries(designs)) {
    const nl = await verilog(text), p = packed(nl), phys = physS6(nl, p);   // (before: "its pin BMUX carries … and …")
    assert.deepEqual([p.warnings, phys.warnings], [[], []], name);
    assert.equal(p.held, true, name);
  }
  // a sum with the flip-flop of its own position, or no other register: nextpnr's own packing
  for (const [name, text] of Object.entries({ 'an adder': registered('a + b', { also: 'a ^ b' }), 'no register of the select': registered('f + cin', { also: 'z[7:0]' }) })) {
    const nl = await verilog(text), p = packed(nl);
    assert.deepEqual([p.warnings, physS6(nl, p).warnings, p.held], [[], [], false], name);
  }
});

test('LUT combining (combine: area) never takes more slices: isqrt\'s first top, whose 5FFs need the O5s a combining that empties no slice took (#2279)', async () => {
  // (the top of isqrt's first version, #1966: its digits by / 10, its reset a 2-bit shift register; 29 slices with
  // combining against 28 without, before)
  const ex = example('isqrt-fpga'), top = fs.readFileSync(new URL('./fixtures/s6-pack/isqrt_top_2279.vhd', import.meta.url), 'utf8');
  const nl = await netlistOf(ex.design.map(f => ({ path: f.path, lang: f.lang, text: f.path.endsWith('isqrt_top.vhd') ? top : f.text })), ex.project.top);
  const off = packed(nl), area = packed(nl, { combine: 'area' });
  assert.deepEqual([off.warnings, area.warnings], [[], []]);
  assert.equal(area.stats.luts, off.stats.luts);
  assert.ok(area.stats.slices <= off.stats.slices, `${area.stats.slices} <= ${off.stats.slices}`);
});

test('a cell the packer has no place for: a PackError naming it', () => {
  const nl = { cells: [{ name: 'u0', type: 'ICAP_SPARTAN6', params: {}, pins: {}, dirs: {} }], nets: [{ id: 0, loads: [] }, { id: 1, loads: [] }], ports: [] };
  assert.throws(() => packS6(nl), e => e instanceof PackError && e.message === 'the Spartan-6 packer has no place for the cell u0 (ICAP_SPARTAN6)');
});

// every example for the XC6SLX16 (selftest's too, #7985): its slices by kind and the packer's warnings (none: clock's 2-bit adder, whose sum
// and carry out both leave the slice, has its sum through a storage element as a gate, as map packs it on night 1)
// (#5634: Yosys 0.71's netlists, its cells in another order, one to six LUTs apart, the slices with them; clock's has two
// such adders, uart's none)
const EXAMPLE_PACK = {
  'gates-fpga': { slices: 1, X: 1, L: 0, M: 0, luts: 1, ffs: 0, warnings: 0 },
  'traffic-fpga': { slices: 31, X: 14, L: 17, M: 0, luts: 98, ffs: 58, warnings: 0 },
  'blinky-fpga': { slices: 41, X: 22, L: 19, M: 0, luts: 92, ffs: 94, warnings: 0 },   // (#3710: 53, 29, 130 with 20-bit debouncers; #3922: 102, 132 with 21-bit, 55, 31, 103, 134 with 22-bit; #4377: 2-bit, in ticks)
  'pong-fpga': { slices: 110, X: 57, L: 53, M: 0, luts: 261, ffs: 256, warnings: 0 },
  'stopwatch-fpga': { slices: 88, X: 45, L: 42, M: 1, luts: 188, ffs: 202, warnings: 0 },   // (#5654: its to_decimal a register of its value per multiplier)
  'clock-fpga': { slices: 81, X: 34, L: 47, M: 0, luts: 150, ffs: 158, warnings: 0 },
  'vga-fpga': { slices: 52, X: 22, L: 30, M: 0, luts: 132, ffs: 56, warnings: 0 },
  'isqrt-fpga': { slices: 29, X: 16, L: 13, M: 0, luts: 73, ffs: 86, warnings: 0 },
  'uart-fpga': { slices: 50, X: 31, L: 19, M: 0, luts: 139, ffs: 138, warnings: 0 },
  'micro80-fpga': { slices: 62, X: 42, L: 18, M: 2, luts: 170, ffs: 185, warnings: 0 },   // (#3710: 63, 43, 172 before its CLK_HZ; #9952: 63, 43, 174 before its DAA's comparison)
  'lock-fpga': { slices: 53, X: 27, L: 26, M: 0, luts: 118, ffs: 159, warnings: 0 },   // (#5654: typed.cpp's 12-bit register; #5841: 57 slices, 175 FFs before; #8042: the synchroniser a schematic, 124 LUTs with its 74175; #8618: the state diagram's transitions exclusive, 55 slices, 28 SLICEX, 123 LUTs before)
  'selftest-fpga': { slices: 39, X: 27, L: 12, M: 0, luts: 99, ffs: 61, warnings: 0 },   // (#7985: its step counter's two gates in one slice)
};
// with LUT combining (combine: 'area'): the slices, never more than without, and the same warnings (isqrt: 29 when
// the combining came before the storage elements, which then filled the slices it emptied again, #2636)
// (blinky: 54 with 21-bit debouncers, #3922, 55 with 22-bit; 40 with 2-bit, in ticks, #4377)
// (#5654: stopwatch 82 with one register of to_decimal's value, lock 57 with typed.cpp's 16-bit register)
// (#5634, Yosys 0.71: traffic 31, blinky 40, pong 102, stopwatch 83, uart 49, micro80 63, lock 55 with 0.70's netlists)
// (#5841: lock 56 with penalty's table in registers and typed's arguments latched; #8042: 54 with its synchroniser a 74175;
// #8618: 53 before its state diagram's transitions were made exclusive)
// (#9952: micro80 60 before its DAA's comparison)
const EXAMPLE_AREA = { 'gates-fpga': 1, 'traffic-fpga': 28, 'blinky-fpga': 41, 'pong-fpga': 104, 'stopwatch-fpga': 82, 'clock-fpga': 76, 'vga-fpga': 49, 'isqrt-fpga': 28, 'uart-fpga': 48, 'micro80-fpga': 59, 'lock-fpga': 52, 'selftest-fpga': 35 };
// the SLICELs and SLICEMs of night 1's netlists where an example changed since (blinky's 21-bit debouncers, #3710: 31
// now; pong's and stopwatch's registers for the Zynq's 125 MHz, #4877; traffic's and clock's of Yosys 0.71, #5634)
const NIGHT1 = { 'traffic-fpga': { L: 20 }, 'blinky-fpga': { L: 29 }, 'pong-fpga': { L: 53 }, 'stopwatch-fpga': { M: 0 }, 'clock-fpga': { L: 46 } };
// map's packing of the same netlists on ISE (packages/silinx-fpga/research/s6/measured/night1.json, night 1): its SLICELs are the packer's
// (the carry chains and the wide multiplexers); its SLICEX are a placement's, more (packages/silinx-fpga/research/s6/README.md)
test('the packer\'s SLICELs are those of ISE\'s map on the same netlists, every example on the Nexys3 and the Atlys (night 1)', () => {
  const night1 = JSON.parse(fs.readFileSync(new URL('../packages/silinx-fpga/research/s6/measured/night1.json', import.meta.url), 'utf8'));
  for (const board of ['nexys3', 'atlys']) {
    for (const name of ISE_RECORDED) {
      const open = night1.boards[board].examples[name].open;
      assert.equal(open.routed, true, `${board} ${name}`);
      assert.equal(open.sites.SLICEL || 0, NIGHT1[name]?.L ?? EXAMPLE_PACK[name].L, `${board} ${name}`);
      assert.equal(open.sites.SLICEM || 0, NIGHT1[name]?.M ?? EXAMPLE_PACK[name].M, `${board} ${name}`);
      assert.ok(open.sites.SLICEX >= EXAMPLE_PACK[name].X, `${board} ${name}: map's SLICEX ${open.sites.SLICEX}, the packer's ${EXAMPLE_PACK[name].X}`);
    }
  }
});

test('every example packs into legal slices for the XC6SLX16 (the slices by kind, the warnings)', { timeout: 300000 }, async () => {
  assert.deepEqual(Object.keys(EXAMPLE_PACK), EXAMPLES);
  assert.deepEqual(Object.keys(EXAMPLE_AREA), EXAMPLES);
  for (const name of EXAMPLES) {
    const ex = example(name);
    const nl = await netlistOf(ex.design.map(f => ({ path: f.path, lang: f.lang, text: f.text })), ex.project.top);
    const p = packed(nl);
    const { slices, X, L, M, luts, ffs } = p.stats;
    assert.deepEqual({ slices, X, L, M, luts, ffs, warnings: p.warnings.length }, EXAMPLE_PACK[name], name);
    assert.equal(p.stats.and2l, { 'clock-fpga': 2, 'selftest-fpga': 2 }[name] ?? 0, name);
    // (LUT combining: never more slices)
    const area = packed(nl, { combine: 'area' });
    assert.deepEqual([area.stats.slices, area.stats.luts, area.warnings], [EXAMPLE_AREA[name], luts, p.warnings], name);
    assert.ok(area.stats.slices <= slices, name);
  }
});

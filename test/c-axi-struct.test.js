// Silinx HLS (#10760): a struct argument on an AXI master whose members are memories of their own: each member where C lays it
// out in the caller's memory, a member array's elements one after another inside the struct, not a struct apart. One of integers only
// (#10828) is a word, its members where C has them, in one beat of the bus or, its size no power of 2, in two; past 128 bytes, its members
// one by one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cToHdl } from '../core/c-hdl.js';
import { cosimulate } from '../core/c-cosim.js';
import { layoutOf } from '../core/c-axi.js';
import { bitOf } from '../core/c-aggregate.js';
import { quotient } from '../core/c-axi-master.js';
import { Rtl } from '../core/c-axi-rtl.js';
import { simulate } from '../core/compile.js';

const PRAGMAS = '#pragma HLS INTERFACE m_axi port=a depth=8 bundle=ga\n#pragma HLS INTERFACE m_axi port=c depth=8 bundle=gc\n';
/** The byte of an element of a member, of a client's own description. */
const placeOf = ({ off, stride, steps }, i) => {
  let q = i, at = off, s = stride;
  for (const x of steps) { at += (q % x.n) * s; q = Math.floor(q / x.n); s = x.stride; }
  return at + q * s;
};

// (the offsets and sizes: a C++ compiler's offsetof and sizeof of these structs, x86-64 and arm64)
const CASES = {
  'an array, then a scalar': { members: 'float d[4]; int x;', size: 20, at: { d: [0, 4, 8, 12], x: [16] }, each: [['d[j]', 4], ['x', 1]] },
  'an array of two dimensions between two scalars': { members: 'int x; float d[2][3]; char k;', size: 32, at: { x: [0], d: [4, 8, 12, 16, 20, 24], k: [28] }, each: [['x', 1], ['d[j / 3][j % 3]', 6], ['k', 1]] },
  'a member of 8 bytes aligned to 8': { members: 'char k; double q; short h[3];', size: 24, at: { k: [0], q: [8], h: [16, 18, 20] }, each: [['k', 1], ['q', 1], ['h[j]', 3]] },
  'two arrays, of 5 and of 3': { members: 'float f; short h[5]; char c[3];', size: 20, at: { f: [0], h: [4, 6, 8, 10, 12], c: [14, 15, 16] }, each: [['f', 1], ['h[j]', 5], ['c[j]', 3]] },
  'scalars only, as before': { members: 'float x; float y;', size: 8, at: { x: [0], y: [4] }, each: [['x', 1], ['y', 1]] },
};
const source = ({ members, each }) => `struct S { ${members} };
void f(S a[8], S c[8]) {
${PRAGMAS}  for (int i = 0; i < 8; i++) { ${each.map(([e, n]) => `for (int j = 0; j < ${n}; j++) c[i].${e} = a[7 - i].${e};`).join(' ')} }
}
int main() { static S a[8], c[8]; for (int i = 0; i < 8; i++) { ${each.map(([e, n], k) => `for (int j = 0; j < ${n}; j++) a[i].${e} = i * 7 + j + ${k};`).join(' ')} } f(a, c); return 0; }
`;

for (const [name, k] of Object.entries(CASES)) test(`#10760 a struct on m_axi laid out as C's: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const src = source(k), g = cToHdl(src, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual(g.diagnostics.map((d) => `${d.severity} ${d.message.match(/^the struct argument '\w'/)?.[0] ?? d.message}`), ["warning the struct argument 'a'", "warning the struct argument 'c'"], lang);
    for (const [p, bus] of [['a', g.axi.buses[0]], ['c', g.axi.buses[1]]]) for (const [m, at] of Object.entries(k.at)) {
      const c = bus.clients.find((x) => x.name === `${p}_${m}`);
      assert.deepEqual(Array.from({ length: 8 * at.length }, (_, i) => placeOf(c, i)), Array.from({ length: 8 }, (_, i) => at.map((o) => i * k.size + o)).flat(), `${lang} ${p}.${m}`);
    }
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([r.errors, r.pass], [[], true], lang);
  }
});

test('#10760 a layout: nested structs and arrays of them, an array of one, an array that fills its struct', () => {
  const bytes = new Map([['p', 4], ['q', 2], ['x', 1], ['z', 4]]);
  // struct { struct { int p; short q[2]; } v[3]; char x; }: 28 bytes
  const l = layoutOf([{ n: 3, members: [{ n: 1, name: 'p' }, { n: 2, name: 'q' }] }, { n: 1, name: 'x' }], bytes);
  assert.deepEqual(l.get('p'), { off: 0, stride: 8, steps: [{ n: 3, stride: 28 }] });
  assert.deepEqual(l.get('q'), { off: 4, stride: 2, steps: [{ n: 2, stride: 8 }, { n: 3, stride: 28 }] });
  assert.deepEqual(l.get('x'), { off: 24, stride: 28, steps: [] });
  // one array whatever the struct: float z[4] alone, z[1]
  assert.deepEqual(layoutOf([{ n: 4, name: 'z' }], bytes).get('z'), { off: 0, stride: 4, steps: [] });
  assert.deepEqual(layoutOf([{ n: 1, name: 'z' }], bytes).get('z'), { off: 0, stride: 4, steps: [] });
});

test('#10760 the struct an element number is in, its quotient by the member array\'s size: every size to 40 and larger, positive and negative numbers', () => {
  const sizes = [...Array.from({ length: 38 }, (_, i) => i + 3), 60, 100, 255, 641, 1000], nums = [0, 1, 2, 5, 6, 7, 99, 100, 101, 65535, 65536, 1e6, 2 ** 30 - 1, 2 ** 31 - 1, -1, -2, -3, -7, -100, -(2 ** 30), -(2 ** 31)];
  // (the adapter's writer wants a module inside: one that gives nothing)
  for (const lang of ['vhdl', 'verilog']) {
    const r = new Rtl(), a = r.in('a', 64);
    for (const n of sizes) r.out(`q${n}`, 64, quotient(r, a, n));
    const text = r.write(lang, { name: 'quot', src: 'a.cpp', ports: [{ name: 'ap_clk', dir: 'in', w: 1 }, { name: 'ap_rst_n', dir: 'in', w: 1 }, { name: 'a', dir: 'in', w: 64 }, ...sizes.map((n) => ({ name: `q${n}`, dir: 'out', w: 64 }))], instance: { module: 'nothing', map: [['ap_clk', 'ap_clk']] }, nets: [] });
    const tb = `module nothing(input ap_clk); endmodule
module tb;
  reg signed [63:0] a = 0; ${sizes.map((n) => `wire signed [63:0] q${n};`).join(' ')}
  quot dut(.ap_clk(1'b0), .ap_rst_n(1'b1), .a(a), ${sizes.map((n) => `.q${n}(q${n})`).join(', ')});
  initial begin
${nums.map((v) => `    a = ${v < 0 ? `-64'sd${-v}` : `64'sd${v}`}; #1; $display("${v}${sizes.map(() => ' %0d').join('')}", ${sizes.map((n) => `q${n}`).join(', ')});`).join('\n')}
    $finish;
  end
endmodule`;
    const s = simulate([{ path: `quot.${lang === 'vhdl' ? 'vhd' : 'v'}`, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
    assert.deepEqual(s.errors, [], lang);
    assert.deepEqual(s.sim.log.map((e) => String(e.text).trim()).filter((l) => !l.startsWith('simulation finished')), nums.map((v) => [v, ...sizes.map((n) => Math.floor(v / n))].join(' ')), lang);
  }
});

// (integers only: the offsets and sizes a C++ compiler gives, clang of x86-64 and arm64; word: the struct one word)
const INTS = {
  'padding between two': { members: 'char k; short h;', size: 4, word: true, at: { k: [0], h: [2] } },
  'padding before an int': { members: 'char k; int x;', size: 8, word: true, at: { k: [0], x: [4] } },
  'padding at the end': { members: 'int x; char k;', size: 8, word: true, at: { x: [0], k: [4] } },
  'no padding, as before': { members: 'int x; int y;', size: 8, word: true, at: { x: [0], y: [4] } },
  'a bool, a long long': { members: 'bool b; long long q;', size: 16, word: true, at: { b: [0], q: [8] } },
  'a member array': { members: 'char k; short h[3];', size: 8, word: true, at: { k: [0], h: [2, 4, 6] } },
  '12 bytes, padded at both ends': { members: 'short a; int b; short c;', size: 12, word: true, at: { a: [0], b: [4], c: [8] } },
  '12 bytes, no padding': { members: 'int a; int b; int c;', size: 12, word: true, at: { a: [0], b: [4], c: [8] } },
  '6 bytes': { members: 'short a; char b; short c;', size: 6, word: true, at: { a: [0], b: [2], c: [4] } },
  '3 bytes': { members: 'char v[3];', size: 3, word: true, at: { v: [0, 1, 2] } },
  '24 bytes, aligned to 8': { members: 'char k; long long q; short h[3];', size: 24, word: true, at: { k: [0], q: [8], h: [16, 18, 20] } },
  '24 bytes, an array': { members: 'int v[6];', size: 24, word: true, at: { v: [0, 4, 8, 12, 16, 20] } },
  '160 bytes, wider than any bus': { members: 'int v[40];', size: 160, word: false, at: { v: Array.from({ length: 40 }, (_, j) => 4 * j) } },
};
const expr = (m, at, j) => (at.length > 1 ? `${m}[${j}]` : m);
const intsSource = ({ members, at }, pragmas = '') => { const each = Object.entries(at).flatMap(([m, o]) => o.map((_, j) => expr(m, o, j))); return `struct S { ${members} };
void f(S a[8], S c[8]) {
${PRAGMAS}${pragmas}  for (int i = 0; i < 8; i++) c[i] = a[7 - i];
}
int main() { static S a[8], c[8]; for (int i = 0; i < 8; i++) { ${each.map((e, k) => `a[i].${e} = i * 7 + ${k};`).join(' ')} } f(a, c); return 0; }
`; };
const APART = (a, ms, n) => `the struct argument '${a}': its members are read and written one by one on its AXI master (${ms.map((m) => `${a}_${m}`).join(', ')}); Vitis HLS reads and writes it whole (not yet: its ${n} bytes are more than AXI's widest bus, 128)`;
/** The bytes of a member's elements in the caller's memory, 8 structs', as the module addresses them. */
const bytesOf = (g, a, m, k, word) => {
  const cs = g.axi.buses.find((b) => b.bundle === `g${a}`).clients;
  if (!word) return Array.from({ length: 8 * k }, (_, i) => placeOf(cs.find((x) => x.name === `${a}_${m}`), i));
  const f = g.memories.find((x) => x.name === a).fields.find((x) => x.param === `${a}_${m}`);
  return Array.from({ length: 8 * k }, (_, i) => placeOf(cs[0], Math.floor(i / k)) + bitOf(f, i % k) / 8);
};
for (const [name, k] of Object.entries(INTS)) test(`#10828 a struct of integers on m_axi laid out as C's: ${name}`, () => {
  for (const lang of ['vhdl', 'verilog']) {
    const src = intsSource(k), g = cToHdl(src, { file: 'a.cpp', top: 'f', lang }), ms = Object.keys(k.at);
    for (const p of ['a', 'c']) for (const [m, at] of Object.entries(k.at)) assert.deepEqual(bytesOf(g, p, m, at.length, k.word), Array.from({ length: 8 }, (_, i) => at.map((o) => i * k.size + o)).flat(), `${lang} ${p}.${m}`);
    assert.deepEqual(g.axi.buses.map((b) => b.clients.length), k.word ? [1, 1] : [ms.length, ms.length], lang);
    const said = g.diagnostics.map((d) => d.message), II = said.filter((x) => /II=40 made \(the memory 'a_v' has one port, accessed 40 times an iteration\)/.test(x));
    assert.equal(II.length, k.word ? 0 : 1);
    assert.deepEqual(said.filter((x) => !II.includes(x)), k.word ? [] : [APART('a', ms, k.size), APART('c', ms, k.size)], lang);
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang });
    assert.deepEqual([r.errors, r.pass], [[], true], lang);
  }
});

test('#10828 an array in an array of structs, in a word: its elements where C has them; one member written keeps the others and is right', () => {
  const src = `struct I { char q[2]; int r; };
struct S { I v[2]; };
void f(S a[8], S c[8]) {
${PRAGMAS}  for (int i = 0; i < 8; i++) { if (i & 1) c[i] = a[i]; else c[i].v[1].q[i >> 2] = a[i].v[i >> 2].q[1]; }
}
int main() { static S a[8], c[8]; for (int i = 0; i < 8; i++) for (int j = 0; j < 2; j++) { a[i].v[j].q[0] = i; a[i].v[j].q[1] = i + 9 * j; a[i].v[j].r = i * 5 + j; c[i].v[j].r = 1000 + i; c[i].v[j].q[1] = 50; } f(a, c); return 0; }
`;
  for (const lang of ['vhdl', 'verilog']) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang }), g = r.gen;
    assert.deepEqual([r.errors, r.pass], [[], true], lang);
    // (offsetof: v[0].q 0, v[0].r 4, v[1].q 8, v[1].r 12; sizeof 16)
    assert.deepEqual([bytesOf(g, 'a', 'v_q', 4, true).slice(4, 8), bytesOf(g, 'a', 'v_r', 2, true).slice(2, 4)], [[16, 17, 24, 25], [20, 28]], lang);
  }
});

test('#10828 an hls::vector of integers on m_axi: sizeof(T) * N bytes apart, whatever N, a word of it', () => {
  for (const n of [2, 3, 4, 5, 12]) {
    const src = `#include "hls_vector.h"
typedef hls::vector<int, ${n}> V;
void f(V *a, V *c) {
${PRAGMAS}  for (int i = 0; i < 8; i++) c[i] = a[7 - i];
}
int main() { static V a[8], c[8]; for (int i = 0; i < 8; i++) for (int j = 0; j < ${n}; j++) { a[i][j] = i * 7 + j; c[i][j] = 0; } f(a, c); return 0; }
`;
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang: 'verilog' });
    assert.deepEqual([r.errors, r.pass], [[], true], `${n}`);
    assert.deepEqual(bytesOf(r.gen, 'a', 'ap_d', n, true), Array.from({ length: 8 * n }, (_, i) => 4 * i), `${n}`);
    assert.deepEqual(r.gen.diagnostics.map((d) => d.message), [], `${n}`);
  }
});

test('#10828 AGGREGATE compact=bit packs the struct on m_axi, as asked; with none given or compact=none, C\'s; an ap_memory\'s as before', () => {
  const k = INTS['padding before an int'], how = (c) => `#pragma HLS AGGREGATE variable=a compact=${c}\n#pragma HLS AGGREGATE variable=c compact=${c}\n`;
  const fields = (src) => { const g = cToHdl(src, { file: 'a.cpp', top: 'f' }); assert.deepEqual(g.diagnostics.map((d) => d.message), []); return g.memories.find((x) => x.name === 'a').fields.map((f) => f.off); };
  assert.deepEqual([how('bit'), how('byte'), how('none'), how('auto'), ''].map((h) => fields(intsSource(k, h))), [[0, 8], [0, 8], [0, 32], [0, 32], [0, 32]]);
  assert.deepEqual(fields(intsSource(k).replace(PRAGMAS, '')), [0, 8]);
});

// (counted by the co-simulation, the bus's waits in them; a struct of a power of 2 bytes keeps the cycles it had: 38, 43, 48, 48)
const LOOPS = { read: (m) => `s += ${m.map((x) => `a[i].${x}`).join(' + ')};`, written: (m) => m.map((x, j) => `c[i].${x} = i * ${j + 1};`).join(' '), copied: () => 'c[i] = a[i];', 'added 1': (m) => m.map((x) => `c[i].${x} = a[i].${x} + 1;`).join(' ') };
test('#10828 the cycles of 16 structs in two beats of the bus: a few more than one of a power of 2 bytes, whatever its members', () => {
  const cycles = (n) => Object.entries(LOOPS).map(([what, of]) => {
    const m = Array.from({ length: n }, (_, j) => `m${j}`);
    const r = cosimulate(`struct S { int ${m.join(', ')}; };
int f(S a[16], S c[16]) {
#pragma HLS INTERFACE m_axi port=a depth=16 bundle=ga
#pragma HLS INTERFACE m_axi port=c depth=16 bundle=gc
  int s = 0;
  for (int i = 0; i < 16; i++) { ${of(m)} }
  return s;
}
int main() { static S a[16], c[16]; for (int i = 0; i < 16; i++) { ${m.map((x, j) => `a[i].${x} = i * 5 + ${j};`).join(' ')} } int r = f(a, c); return r == 123456; }
`, { file: 'a.cpp', top: 'f' });
    assert.deepEqual([r.errors, r.pass, r.gen.diagnostics.map((d) => d.message)], [[], true, []], `${n} ${what}`);
    return r.latency.max;
  });
  assert.deepEqual([3, 4, 5].map(cycles), [[46, 48, 57, 57], [38, 43, 48, 48], [46, 49, 59, 59]]);
});

test('#10828 structs in two beats of the bus read and written on one bus, whose slave makes it wait, and by the processes of a DATAFLOW', () => {
  const main = 'int main() { static S a[16], c[16]; for (int i = 0; i < 16; i++) { a[i].x = i * 5; a[i].y = i - 9; a[i].z = i * 77; } f(a, c); return 0; }\n';
  const one = `struct S { int x, y, z; };
void f(S a[16], S c[16]) {
#pragma HLS INTERFACE m_axi port=a depth=16 bundle=g
#pragma HLS INTERFACE m_axi port=c depth=16 bundle=g
  for (int i = 0; i < 15; i++) { c[i].x = a[i + 1].z; c[i].y = a[i].y; c[i].z = a[i].x + 1; }
}
${main}`;
  const flow = `#include "hls_stream.h"
struct S { int x, y, z; };
static void rd(S a[16], hls::stream<int> &q) { for (int i = 0; i < 16; i++) q.write(a[i].x + a[i].y + a[i].z); }
static void wr(hls::stream<int> &q, S c[16]) { for (int i = 0; i < 16; i++) { int v = q.read(); c[i].x = v; c[i].y = v + 1; c[i].z = -v; } }
void f(S a[16], S c[16]) {
#pragma HLS INTERFACE m_axi port=a depth=16 bundle=ga
#pragma HLS INTERFACE m_axi port=c depth=16 bundle=gc
#pragma HLS DATAFLOW
  hls::stream<int> q;
  rd(a, q);
  wr(q, c);
}
${main}`;
  for (const [name, src] of Object.entries({ one, flow })) for (const lang of ['vhdl', 'verilog']) for (const busDelays of [false, true]) {
    const r = cosimulate(src, { file: 'a.cpp', top: 'f', lang, busDelays });
    assert.deepEqual([r.errors, r.pass, r.gen.diagnostics.map((d) => d.message)], [[], true, name === 'one' ? ['this loop is pipelined automatically, as Vitis HLS does (II=1): II=2 made (it accesses a memory, an access a state); #pragma HLS PIPELINE off in it turns that off'] : []], `${name} ${lang} ${busDelays}`);
    // (a process reads and writes the members one by one, each where C has it: offset, struct to struct)
    assert.deepEqual(r.gen.axi.buses.flatMap((b) => b.clients.map((c) => [b.w, c.bytes, c.off, c.stride])), name === 'one' ? [[128, 12, 0, 12], [128, 12, 0, 12]] : [0, 4, 8, 0, 4, 8].map((o) => [128, 4, o, 12]), name);
  }
});

test('#10828 structs in two beats read and written in the same turn beside another client\'s, on one bus or two, whose slave makes it wait: each read keeps its first beat', () => {
  // (a: two beats most turns; b: a hit in the beat it has while a waits for its second; c: read and written back in place, d[i]'s neighbours too)
  const src = (g) => `struct S { int x, y, z; };
void f(S a[16], int b[64], S c[16]) {
#pragma HLS INTERFACE m_axi port=a depth=16 bundle=g
#pragma HLS INTERFACE m_axi port=b depth=64 bundle=${g}
#pragma HLS INTERFACE m_axi port=c depth=16 bundle=g
  for (int i = 0; i < 15; i++) {
    S t = a[(i * 5) & 15], u = c[i], v;
    v.x = t.x + u.z + b[i]; v.y = t.y - u.y; v.z = t.z ^ u.x;
    c[i + (b[i + 16] & 1)] = v;
  }
}
int main() { static S a[16], c[16]; static int b[64]; for (int i = 0; i < 64; i++) b[i] = i * i + (i >> 2); for (int i = 0; i < 16; i++) { a[i].x = i * 5; a[i].y = i - 9; a[i].z = i * 77; c[i].x = 1000 + i; c[i].y = 3 * i; c[i].z = -i; } f(a, b, c); f(a, b, c); return 0; }
`;
  for (const g of ['g', 'gb']) for (const lang of ['vhdl', 'verilog']) for (const busDelays of [false, true]) {
    const r = cosimulate(src(g), { file: 'a.cpp', top: 'f', lang, busDelays });
    assert.deepEqual([r.errors, r.pass], [[], true], `${g} ${lang} ${busDelays}`);
    assert.deepEqual(r.gen.diagnostics.map((d) => d.message.replace(/II=\d+ made/, 'II made')), ['this loop is pipelined automatically, as Vitis HLS does (II=1): II made (a dependence: another iteration\'s read of the memory \'c\' must come after this one\'s write); #pragma HLS PIPELINE off in it turns that off'], g);
  }
});

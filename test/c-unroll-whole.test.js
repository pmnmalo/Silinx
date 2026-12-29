// Silinx HLS (#2247): #pragma HLS UNROLL with no factor of a loop that accesses a memory: unrolled whole where it fits, else made as with
// no UNROLL, and why said. The results and the latency against the C's, co-simulated in VHDL and in Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cosimulate } from '../core/c-cosim.js';
import { cReportLines } from '../core/c-report-text.js';

const MAIN = `int main() { int a[16], b[16]; int r = 0;
  for (int t = 0; t < 2; t++) { for (int i = 0; i < 16; i++) { a[i] = i * 7 - 9 + t; b[i] = 50 - i; } r += f(a, b, 3 + t); }
  return r == 77777; }
`;
const src = (body, { n = 16, prag = '#pragma HLS UNROLL', before = '', pre = '' } = {}) => `${pre}int f(int a[16], int b[16], int k) {\nint s = 0;\n${before}for (int i = 0; i < ${n}; i++) {\n${prag}\n${body}\n}\nreturn s;\n}\n${MAIN}`;
/** Co-simulated in both languages, the reported latency the measured one (exact: false: a bound of it): { cycles, luts, loop, said }. */
const run = (s, opts = {}, exact = true) => {
  const [r] = ['vhdl', 'verilog'].map((lang) => {
    const c = cosimulate(s, { file: 'a.cpp', top: 'f', lang, luts: 20800, mults: 90, ...opts });
    assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true], lang);
    if (exact) assert.equal(c.gen.report.latency.max, c.latency.max, lang); else assert.ok(c.gen.report.latency.max >= c.latency.max, lang);
    return c;
  });
  return { cycles: r.latency.max, luts: r.gen.logic.luts, loop: r.gen.report.loops[0], gen: r.gen, said: r.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`) };
};
const NOT = (line, why) => `${line} warning: #pragma HLS UNROLL: this loop is not unrolled: ${why}`;
const none = (body, o = {}, opts, exact) => run(src(body, { ...o, prag: '' }), opts, exact);

for (const [body, cycles, rolled] of [['b[i] = a[i] + 1;', 11, 19], ['s += a[i];', 12, 19], ['s += a[i] * b[i];', 13, 20], ['if (a[i] > 9) b[i] = a[i]; else b[i] = -a[i];', 11, 19]]) {
  test(`#2247 UNROLL with no factor, unrolled whole: ${body}`, () => {
    const u = run(src(body)), n = none(body);
    assert.deepEqual([u.cycles, n.cycles, u.said, u.loop.unroll, u.loop.trip], [cycles, rolled, [], 16, 16]);
    assert.ok(u.luts <= 20800 / 2);
  });
}

test('#2247 a whole UNROLL in functions, inlined and not, and with a PIPELINE of its own', () => {
  const g = (inline) => `static void g(int x[16], int y[16], int k) {\n#pragma HLS INLINE${inline}\nfor (int i = 0; i < 16; i++) {\n#pragma HLS UNROLL\ny[i] = x[i] * k;\n}\n}\n`;
  const f = 'int f(int a[16], int b[16], int k) {\ng(a, b, k); g(b, a, k);\nreturn 0;\n}\n';
  for (const [inline, least] of [['', 38], [' off', 44]]) {
    const r = run(g(inline) + f + MAIN);
    assert.deepEqual(r.said, []);
    assert.ok(r.cycles < least, `${r.cycles}`);
  }
  assert.deepEqual([run(src('b[i] = a[i] + k;', { prag: '#pragma HLS UNROLL\n#pragma HLS PIPELINE' }))].map((r) => [r.cycles, r.said]), [[11, []]]);
});

test('#2247 a whole UNROLL over the device\'s LUTs or multiplier blocks: as with no UNROLL, the figures said, in the report too', () => {
  const body = 's += a[i] * b[i];', n = none(body);
  const luts = run(src(body), { luts: 1000 }), at = NOT(3, `about ${run(src(body)).luts} LUTs, over half the device's 1000`);
  assert.deepEqual([luts.cycles, luts.luts, luts.said, luts.loop.unroll], [n.cycles, n.luts, [at], null]);
  const text = cReportLines(luts.gen, { path: 'a.cpp', lang: 'vhdl', clock: 10 });
  assert.ok(text.lines.some((l) => l.trim() === `not unrolled, as its UNROLL asks: ${at.split('not unrolled: ')[1]}`), text.lines.join('\n'));
  assert.deepEqual(text.warnings, []);
  const mults = run(src(body), { mults: 4 });
  assert.deepEqual([mults.cycles, mults.loop.unroll, mults.said], [n.cycles, null, [NOT(3, 'about 6 multiplier blocks, 4 at most')]]);
});

test('#2247 of two loops unrolled whole that do not fit together, the one of most copies is given up', () => {
  const s = src('s += a[i] * b[i];', { before: 'for (int i = 0; i < 4; i++) {\n#pragma HLS UNROLL\ns += a[i] + b[i];\n}\n' });
  const r = run(s, { luts: 1800 });
  assert.deepEqual(r.gen.report.loops.map((l) => l.unroll), [4, null]);
  assert.equal(r.said.length, 1);
  assert.match(r.said[0], /^7 warning: #pragma HLS UNROLL: this loop is not unrolled: about \d+ LUTs, over half the device's 1800$/);
});

for (const [name, body, o, why] of [
  ['its copies wait for one another', 'k = k * 3 + a[i]; b[i] = k;', {}, null],
  ['a memory of one port', 'b[i] = a[i] + k;', { before: ['a', 'b'].map((p) => `#pragma HLS INTERFACE ap_memory port=${p} storage_type=ram_1p\n`).join('') }, 'it would take 17 cycles, 17 as it is'],
  ['a break', 'if (a[i] > 40) break; s += a[i];', {}, "a 'break' is in it, beside a memory's access"],
  ['a return', 'if (a[i] > 40) return i;', {}, "a 'return' is in it, beside a memory's access"],
]) test(`#2247 a whole UNROLL not made, never slower than none: ${name}`, () => {
  const u = run(src(body, o), {}, false), n = none(body, o, {}, false), at = u.said.find((m) => /UNROLL/.test(m));
  assert.deepEqual([u.cycles, u.luts, u.loop.unroll], [n.cycles, n.luts, null]);
  // (the other warnings, those of the loop with no UNROLL)
  assert.deepEqual(u.said.filter((m) => m !== at).map((m) => m.replace(/^\d+ /, '')), n.said.map((m) => m.replace(/^\d+ /, '')));
  if (why) assert.equal(at.split('not unrolled: ')[1], why); else assert.match(at, /not unrolled: it would take (\d+) cycles, \d+ as it is$/);
});

test('#2247 an AXI master\'s array, one access a cycle: not unrolled, right', () => {
  const s = src('b[i] = a[i] + k;', { before: '#pragma HLS INTERFACE m_axi port=a depth=16 bundle=ga\n#pragma HLS INTERFACE m_axi port=b depth=16 bundle=gb\n' });
  const c = cosimulate(s, { file: 'a.cpp', top: 'f' });
  assert.deepEqual([c.errors, c.mismatches, c.pass], [[], [], true]);
  assert.deepEqual(c.gen.diagnostics.map((d) => `${d.line} ${d.severity}: ${d.message}`), [NOT(5, 'it would take 17 cycles, 17 as it is')]);
});

test('#2247 over 256 copies: not unrolled', () => {
  const s = `void f(int a[300], int b[300]) {\nfor (int i = 0; i < 300; i++) {\n#pragma HLS UNROLL\nb[i] = a[i] + 1;\n}\n}\nint main() { int a[300], b[300]; for (int i = 0; i < 300; i++) a[i] = i; f(a, b); return 0; }\n`;
  const r = run(s);
  assert.deepEqual([r.said, r.loop.unroll], [[NOT(2, '300 copies of a loop that accesses a memory, 256 at most')], null]);
});

test('#2247 a loop of no iterations: not unrolled, right', () => {
  const r = run(src('b[i] = a[i] + 1;', { n: 0 }), {}, false);
  assert.deepEqual([r.said, r.loop.unroll], [[NOT(3, 'it has no iterations')], null]);
});

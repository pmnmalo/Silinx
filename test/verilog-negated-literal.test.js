// A negated decimal literal in a wider context (#9285): -1 is extended to the context's width, then negated (IEEE
// 1364-2005 5.4, 5.5.2), so it is all ones in a 64-bit unsigned expression too. The event-driven simulator and the
// compiled one (through the synthesis Verilog) against the values worked out here with BigInt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { out, sim, vinit, warningsOf } from './lang-util.js';
import { compiledOf, diffCycles, rng } from './compiled-diff.js';

const M = (1n << 64n) - 1n;
const hex = v => (v & M).toString(16).padStart(16, '0');
const neg = n => (1n << 64n) - n;   // -n in 64 bits
const S = v => BigInt.asIntN(64, v);

// each expression and its 64-bit value, x unsigned, s signed (both 64 bits), c 1 bit
const EXPRS = [
  ['x + -1', ({ x }) => x + M],
  ['-1 + x', ({ x }) => x + M],
  ['x - -1', ({ x }) => x + 1n],
  ['x * -2', ({ x }) => x * neg(2n)],
  ['x & -8', ({ x }) => x & neg(8n)],
  ['x | -8', ({ x }) => x | neg(8n)],
  ['x ^ -1', ({ x }) => x ^ M],
  ['x & ~7', ({ x }) => x & (M ^ 7n)],
  ['x + - -1', ({ x }) => x + 1n],
  ['x + -(1)', ({ x }) => x + M],
  ['x + ~-7', ({ x }) => x + 6n],
  ["x + -8'd1", ({ x }) => x + M],
  ["x + -32'sd1", ({ x }) => x + M],
  ['x + -2147483648', ({ x }) => x + neg(2147483648n)],
  ['x + -3000000000', ({ x }) => x + neg(3000000000n)],
  ['x + (-8 / 2)', ({ x }) => x + neg(8n) / 2n],
  ['x + (-1 >> 1)', ({ x }) => x + (M >> 1n)],
  ['c ? -1 : x', ({ x, c }) => (c ? M : x)],
  ["{63'd0, x == -1}", ({ x }) => BigInt(x === M)],
  ["{63'd0, x < -5}", ({ x }) => BigInt(x < neg(5n))],
  ["{63'd0, -5 >= x}", ({ x }) => BigInt(neg(5n) >= x)],
  // a parameter is not a literal: P is a signed 32-bit constant, zero-extended in an unsigned expression (5.5.2)
  ['x + P', ({ x }) => x + 0xffffffffn],
  ['x + Q', ({ x }) => x + M],
  // a signed expression
  ['s + -1', ({ s }) => s - 1n],
  ['s * -3', ({ s }) => s * -3n],
  ["{63'd0, s < -1}", ({ s }) => BigInt(S(s) < -1n)],
  ['-1', () => M],
  ['-2147483648', () => neg(2147483648n)],
  // constant expressions, sized by their own operands
  ['W', () => 99n],
  ['A', () => 96n],
  ['U', () => 0x13n],
  // self-determined places: a part-select's start, an index
  ["{60'd0, x[x[2:0] + 64'd3 + -3 +: 4]}", ({ x }) => (x >> (x & 7n)) & 15n],
  ["{63'd0, x[x[4:0] + 64'd1 + -1]}", ({ x }) => (x >> (x & 31n)) & 1n],
  ["{60'd0, x[64'd8 + -1:64'd5 + -1]}", ({ x }) => (x >> 4n) & 15n],
  // a case's items, sized with its expression (9.5)
  ['cs', ({ x }) => (x === 5n ? 1n : x === 0xffffffffn ? 2n : x === M ? 3n : x === neg(2n) ? 4n : 5n)],
];
const PARAMS = `parameter P = -1; parameter [63:0] Q = -1;
  localparam W = 64'd100 + -1; localparam A = 64'd100 & -8; localparam U = 8'h13 & ~4'd0;`;
const CASE = "always @* case (x) 64'd5: cs = 1; 64'h00000000ffffffff: cs = 2; -1: cs = 3; -2: cs = 4; default: cs = 5; endcase";
const DUT = `module t(input clk, input c, input [63:0] x, input signed [63:0] s,
  ${EXPRS.map((_, i) => `output [63:0] o${i}`).join(', ')});
  ${PARAMS}
  reg [63:0] cs;
  ${CASE}
  ${EXPRS.map(([e], i) => `assign o${i} = ${e};`).join('\n  ')}
endmodule`;

const r = rng(9285), word = () => (BigInt(Math.floor(r() * 2 ** 32)) << 32n) | BigInt(Math.floor(r() * 2 ** 32));
const EDGES = [100n, 0n, 5n, M, neg(2n), neg(5n), 0xffffffffn, 1n << 63n, 1n << 31n];
const VECTORS = Array.from({ length: 40 }, (_, k) => ({ c: k & 1, x: EDGES[k] ?? word(), s: EDGES[(k * 4) % 40] ?? word() }));

test('a negated decimal literal takes the width of its context: the event-driven simulator, no warnings', () => {
  const src = vinit(VECTORS.map(v => `c = ${v.c}; x = 64'h${hex(v.x)}; s = 64'h${hex(v.s)}; #1;
    ${EXPRS.map(([e]) => `r = ${e}; $display("%h", r);`).join('\n    ')}`).join('\n'),
  `reg c; reg [63:0] x, r, cs; reg signed [63:0] s; ${PARAMS} ${CASE}`);
  const got = out(src);
  assert.equal(got.length, VECTORS.length * EXPRS.length);
  const wrong = [];
  VECTORS.forEach((v, k) => EXPRS.forEach(([e, f], i) => {
    const g = got[k * EXPRS.length + i];
    if (g !== hex(f(v))) wrong.push(`x=${hex(v.x)} s=${hex(v.s)}: ${e} is ${g}, not ${hex(f(v))}`);
  }));
  assert.deepEqual(wrong, []);
  assert.deepEqual(warningsOf(sim(src)), []);
});

test('a negated decimal literal takes the width of its context: the synthesis Verilog, compiled', async () => {
  const sources = [{ path: 't.v', text: DUT }];
  const c = await compiledOf(sources, 't', { clock: 'clk', wide: true });
  assert.deepEqual(c.warnings, []);
  const wrong = [];
  for (const v of VECTORS) {
    for (const [n, x] of Object.entries(v)) c.set(n, x);
    c.cycle(1);
    EXPRS.forEach(([e, f], i) => { if (hex(c.get(`o${i}`)) !== hex(f(v))) wrong.push(`x=${hex(v.x)} s=${hex(v.s)}: ${e} is ${hex(c.get(`o${i}`))}, not ${hex(f(v))}`); });
  }
  assert.deepEqual(wrong, []);
  const d = await diffCycles(sources, 't', { cycles: VECTORS.length, inputs: k => VECTORS[k], clock: 'clk', wide: true });
  assert.deepEqual(d.mismatches, []);
});

test('a constant expression with a negated literal sizes ranges, counts, delays and conditions by its own operands', () => {
  const src = vinit(`
    $display("%0d %0d %0d", $bits(a), $bits(b), $bits(n));
    n = 0; repeat (64'd3 + -1) n = n + 1; $display("%0d", n);
    #(64'd4 + -1) $display("%0d", $time);
    y = 0; y[x + -96 +: 4] = 4'hb; y[64'd1 + -1] = 1; $display("%h", y);
    mem[x + -98] = 7; $display("%0d", mem[2]);
    if (x + -100) $display("wrong"); else $display("zero");
    $display("%b", {(64'd3 + -1){1'b1}});`,
  `reg [64'd8 + -1:0] a; reg [8'h13 & ~4'd0:0] b; reg [-1:-4] n; reg [7:0] y, mem [0:3]; reg [63:0] x = 100;`);
  assert.deepEqual(out(src), ['8 20 4', '2', '3', 'b1', '7', 'zero', '11']);
  assert.deepEqual(warningsOf(sim(src)), []);
});

test('a negated literal where a SystemVerilog value is given: properties, arguments, patterns, queues, a mailbox', () => {
  const F = hex(M), E = hex(neg(2n));
  // [statements, the value shown, its text]
  const CASES = [
    ['', 'c.t', F], ['', 'C::ts', F], ['', 'c.arr[1]', E], ['', 'c.k', F],   // (initial values, a default argument)
    ['c.t = -3;', 'c.t != -3', '0'], ['', 'c.g()', F], ['c.ini(r, one + -2);', 'r', F], ['c = new(one + -2);', 'c.k', F],
    ['put(one + -2);', 'r', F], ['', 'f()', F], ['', 'p.n', F], ['', 'p.k', hex(4n)], ['', 'lu', F],
    ['q.push_back(one + -3);', 'q[0]', E], ["q = '{-1, -2};", 'q[1]', E], ['q = {-1, -2};', 'q[0]', F],
    ['m[-1] = -2;', 'm[64\'hffffffffffffffff]', E], ["v = '{-1, one + -3};", 'v[1]', E], ["v = '{default: -1};", 'v[0]', F],
    ["s = '{a: -1, z: 0};", 's', F + hex(0n)], ['r = 5; r += -6;', 'r', F], ['r = 7; r &= -8;', 'r', hex(0n)],
    ["void'(mb.try_put(-1)); void'(mb.try_get(r));", 'r', F], ["r = v.sum(i) with (i + -1);", 'r', hex(neg(4n))],
    ['', "64'(-1)", F], ['', '$countones(one + 64\'d7 + -4)', '00000001'], ['', '$onehot(one + 64\'d7 + -4)', '1'], ['', '$clog2(one + 64\'d7 + -4)', '00000002'],
    ['', '(one + -1) inside {[0:3]}', '1'],
  ];
  const src = { 't.sv': `typedef struct packed { logic [63:0] a, z; } st_t;
typedef bit [63:0] w_t;
class C;
  time t = -1; static time ts = -1; w_t arr[2] = '{-1, -2}; w_t k;
  function new(w_t v = -1); k = v; endfunction
  function w_t g(); return -1; endfunction
  task ini(output w_t o, input w_t i); o = i; endtask
endclass
class P #(w_t N = -1, w_t K = 64'd5 + -1); w_t n = N, k = K; endclass
module tb;
  C c; P #() p; mailbox #(w_t) mb; st_t s;
  w_t r, one = 1, v[2], q[$], m[w_t]; longint unsigned lu = -1;
  task put(input w_t a); r = a; endtask
  function automatic w_t f(input w_t a = -1); w_t l = -1; return l & a; endfunction
  initial begin
    c = new; p = new; mb = new;
    ${CASES.map(([st, e]) => `${st} $display("%h", ${e});`).join('\n    ')}
  end
endmodule` };
  assert.deepEqual(out(src).map((l, i) => `${CASES[i][0]} ${CASES[i][1]}: ${l}`), CASES.map(([st, e, x]) => `${st} ${e}: ${x}`));
  assert.deepEqual(warningsOf(sim(src)), ['44: $clog2 is not supported by XST (ISE 14.7); use a constant function instead']);
});

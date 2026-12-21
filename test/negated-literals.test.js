// Verilog's negated decimal literals (#9285): -1 is the operator - on the literal 1, extended to its context's width
// before it is negated (IEEE 1364-2005 5.4.1, 5.5.2), so x + -1 is x - 1 at any width. The parser folds the minus into the
// literal, which was then 32 bits extended with zeros in an unsigned expression: x + -1 of a 64-bit x added
// 0xffffffff. Each form at widths around 32, 64 and 128 bits: a reference written here with BigInt, the event-driven
// simulator, and the synthesis's netlist (the compiled simulator).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledOf, designOf, diffCycles, rng } from './compiled-diff.js';
import { simulate } from '../core/compile.js';

const M = w => (1n << BigInt(w)) - 1n;
const bool = b => (b ? 1n : 0n);

// [expression, (x, w, i) => its value before it is cut to w bits]: x unsigned and s signed of w bits, a of 8 bits
const FORMS = [
  ['x + -1', x => x - 1n], ['-1 + x', x => x - 1n], ['x + (-1)', x => x - 1n], ['x - -1', x => x + 1n], ['x - 1', x => x - 1n], ['x + - -1', x => x + 1n],
  ['x * -3', x => x * -3n], ['x & -8', x => x & ~7n], ['x | -8', (x, w) => x | (M(w) & ~7n)], ['x ^ -1', (x, w) => x ^ M(w)], ['x ~^ -1', x => x],
  ['x / -7', (x, w) => x / (M(w) - 6n)], ['x % -7', (x, w) => x % (M(w) - 6n)], ['-5 / (x | 1)', (x, w) => (M(w) - 4n) / (x | 1n)],
  ['x + ~-1', x => x], ['x + -2147483648', x => x - 2147483648n], ['x + -2147483647', x => x - 2147483647n],
  ['e ? x : -5', (x, w, i) => (i.e ? x : -5n)], ['x + (e ? -1 : -2)', (x, w, i) => x - (i.e ? 1n : 2n)],
  ['x == -1', (x, w) => bool(x === M(w))], ['x != -1', (x, w) => bool(x !== M(w))], ['x > -3', (x, w) => bool(x > M(w) - 2n)], ['-2 <= x', (x, w) => bool(M(w) - 1n <= x)],
  ['a + -1', (x, w, i) => i.a - 1n], ['a & -4', (x, w, i) => i.a & ~3n], ['-1', () => -1n], ['(x + -1) >> 1', (x, w) => ((x - 1n) & M(w)) >> 1n], ['x << 1 | -4', (x, w) => (x << 1n) | (M(w) & ~3n)],
  // based literals: their minus was an operator already
  ["x + -'d1", x => x - 1n], ["x + -8'd1", x => x - 1n], ["x + -8'sd1", x => x - 1n], ["x + -4'sb1000", x => x - 8n],
  // signed expressions, and those whose operands are their own
  ['s + -1', x => x - 1n], ['s * -3', x => x * -3n], ['s < -1', (x, w) => bool(BigInt.asIntN(w, x) < -1n)], ['s + -2147483648', x => x - 2147483648n],
  ['s / -7', (x, w) => BigInt.asIntN(w, x) / -7n], ['$signed(-1)', () => -1n], ['{a, -1}', (x, w, i) => i.a << 32n | 0xffffffffn], ['x + {-1}', x => x + 0xffffffffn],
  ['f(-1)', () => -1n], ['Q', () => -1n],
  // a parameter with no type or range has its value's: 32 signed bits (12.2), extended with zeros in an unsigned expression
  ['x + P', x => x + 0xffffffffn], ['s + P', x => x - 1n],
];

const source = w => `module t(input [${w - 1}:0] x, input signed [${w - 1}:0] s, input [7:0] a, input e,
${FORMS.map((_, j) => `  output [${w - 1}:0] y${j}`).join(',\n')}, output reg [1:0] c);
  parameter P = -1;
  localparam [${w - 1}:0] Q = -1;
  function [${w - 1}:0] f(input [${w - 1}:0] v); f = v; endfunction
${FORMS.map(([f], j) => `  assign y${j} = ${f};`).join('\n')}
  always @* case (x) -1: c = 1; -2: c = 2; default: c = 0; endcase
endmodule
`;

function vectors(w) {
  const r = rng(9281 + w), out = [100n, 0n, 1n, M(w), M(w) - 1n, M(w) - 2n, 1n << BigInt(w - 1), 0xffffffffn & M(w)].map((x, k) => ({ x, a: BigInt(k * 36), e: BigInt(k & 1) }));
  while (out.length < 40) {
    let x = 0n;
    for (let i = 0; i < w; i += 32) x = x << 32n | BigInt(Math.floor(r() * 2 ** 32));
    out.push({ x: x & M(w), a: BigInt(Math.floor(r() * 256)), e: BigInt(Math.floor(r() * 2)) });
  }
  return out.map(v => ({ ...v, s: v.x }));
}

for (const w of [32, 33, 40, 63, 64, 65, 128]) {
  test(`#9285 negated literals at ${w} bits: the simulator and the netlist against the reference, no warnings`, { timeout: 300000 }, async () => {
    const sources = [{ path: 't.v', lang: 'verilog', text: source(w) }], vs = vectors(w);
    const d = designOf(sources, 't');
    assert.deepEqual([...d.lib.errors, ...d.diags].map(m => m.message), []);
    const o = await diffCycles(sources, 't', { cycles: vs.length, inputs: k => vs[k] });
    assert.deepEqual(o.mismatches, []);
    assert.equal(o.bits, vs.length * (FORMS.length * w + 2), 'every bit compared, none X');
    const net = await compiledOf(sources, 't'), wrong = new Map();
    for (const v of vs) {
      for (const n of ['x', 's', 'a', 'e']) net.set(n, v[n]);
      net.cycle(1);
      FORMS.forEach(([f, ref], j) => { const got = net.get(`y${j}`), want = ref(v.x, w, v) & M(w); if (got !== want && !wrong.has(f)) wrong.set(f, `${f}, x = ${v.x.toString(16)}: ${got.toString(16)}, not ${want.toString(16)}`); });
      assert.equal(net.get('c'), v.x === M(w) ? 1n : v.x === M(w) - 1n ? 2n : 0n, 'case (x) -1: … -2: …');
    }
    assert.deepEqual([...wrong.values()], []);
  });
}

test('#9285 the issue\'s lines in a test bench, and literals where a constant is read', () => {
  const r = simulate([{ path: 'tb.v', lang: 'verilog', text: `module tb;
  reg [63:0] x; reg signed [7:0] v [-2:-1]; integer i; real q;
  initial begin
    x = 100; $display("%h %h", x + -1, 64'hffffffffffffffff & -8);
    x = x + -1; $display("%0d", x);
    v[-1] = -1; v[-2] = -128; $display("%0d %0d", v[-1], v[-2]);
    i = -2147483648; $display("%0d %0d %0d", i, -1, -5 / 2);
    q = -1; $display("%0.1f %0.1f", q, 1.5 + -1);
    for (i = 2; i > -1; i = i + -1) $display("%0d", i);
  end
endmodule` }], 'tb', { until: 1e6 });
  assert.deepEqual([...r.errors, ...r.design.diags].map(m => m.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'print').map(l => l.text),
    ['0000000000000063 fffffffffffffff8', '99', '-1 -128', '-2147483648 -1 -2', '-1.0 0.5', '2', '1', '0']);
});

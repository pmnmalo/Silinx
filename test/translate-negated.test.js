// A negated number after an operator, translated to VHDL (#9304): x + -1 was written unsigned(x) + -1, which VHDL's
// grammar does not allow (a sign only at the start of a simple expression) and numeric_std's unsigned, which takes a
// natural, neither. Each form at 8, 32 and 64 bits, unsigned and signed: the VHDL compiles with no warning, and simulates as the
// Verilog and as a reference written here with BigInt (IEEE 1364-2005 5.4, 5.5: the literal at its context's width).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf, rng } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';
import { translateSource } from '../core/translate.js';

const bool = b => (b ? 1n : 0n);
// [expression, its value of x and y, n: a number in its context (C: its width, 32 bits at least)]
const VALUES = [
  ['x + -1', x => x - 1n], ['-1 + x', x => x - 1n], ['x - -1', x => x + 1n], ['-1 - x', x => -1n - x], ['x + y + -1', (x, y) => x + y - 1n], ['x + -1 - -2', x => x + 1n],
  ['x - (y + -1)', (x, y) => x - y + 1n], ['x + -300', x => x - 300n], ['x + -128', x => x - 128n], ['x + -2147483647', x => x - 2147483647n], ['x - -2147483648', x => x + 2147483648n],
  ['x * -3', x => x * -3n], ['-3 * x', x => x * -3n], ['x * -300', x => x * -300n], ['x * y * -3', (x, y) => x * y * -3n],
  ['x & -8', x => x & -8n], ['x | -8', x => x | -8n], ['x ^ -1', x => x ^ -1n], ['-8 ^ x', x => x ^ -8n], ['x ~^ -8', x => ~(x ^ -8n)], ['(x & -8) | y', (x, y) => x & -8n | y], ['(x ^ -1) + -1', x => (x ^ -1n) - 1n],
  ['x / -7', (x, y, n) => x / n(-7n)], ['x / -300', (x, y, n) => x / n(-300n)],
];
// (>> of a signed value: its bits in the context's width)
const SHIFTS = [['(x | -8) >> 1', (x, y, n, C) => BigInt.asUintN(C, x | -8n) >> 1n]];
const TESTS = [
  ['x == -1', (x, y, n) => x === n(-1n)], ['x != -1', (x, y, n) => x !== n(-1n)], ['x < -1', (x, y, n) => x < n(-1n)], ['x > -3', (x, y, n) => x > n(-3n)], ['x <= -2', (x, y, n) => x <= n(-2n)],
  ['-2 <= x', (x, y, n) => n(-2n) <= x], ['-2 == x', (x, y, n) => n(-2n) === x], ['x >= -300', (x, y, n) => x >= n(-300n)], ['x > -2147483648', (x, y, n) => x > n(-2147483648n)],
  ['x + -1 == 255', (x, y, n) => n(x - 1n) === 255n], ['x * -3 == -3', (x, y, n) => n(x * -3n) === n(-3n)], ['x * -3 < -2', (x, y, n) => n(x * -3n) < n(-2n)],
];

const source = (w, out, s) => `module t(input ${s}[${w - 1}:0] x, y,
${VALUES.concat(SHIFTS).map((_, j) => `  output ${s}[${out - 1}:0] v${j}`).join(',\n')},
${TESTS.map((_, j) => `  output b${j}`).join(',\n')});
${VALUES.concat(SHIFTS).map(([f], j) => `  assign v${j} = ${f};`).join('\n')}
${TESTS.map(([f], j) => `  assign b${j} = ${f};`).join('\n')}
endmodule
`;
function start(path, lang, text) {
  const d = designOf([{ path, lang, text }], 't');
  assert.deepEqual([...d.lib.errors, ...d.diags].map(m => `${m.line}: ${m.message}`), [], `${path}: no warnings`);
  const sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name.toLowerCase(), p.sig]));
  return { sim, port };
}

for (const [w, out] of [[8, 8], [32, 32], [64, 64], [8, 64]]) for (const s of ['', 'signed ']) {
  test(`#9304 negated numbers in VHDL, ${s || 'unsigned '}${w} bits${out === w ? '' : ` given to ${out}`}: no warnings, the values of the Verilog and of the reference`, () => {
    const text = source(w, out, s), r = translateSource(text, { path: 't.v', to: 'vhdl' });
    assert.deepEqual(r.errors, []);
    assert.doesNotMatch(r.text, /[-+*/] -/, 'no sign after an operator');
    const runs = [start('t.v', 'verilog', text), start('t.vhd', 'vhdl', r.text)];
    const at = C => v => (s ? BigInt.asIntN(C, v) : BigInt.asUintN(C, v)), C = Math.max(out, 32), n = at(C), nt = at(Math.max(w, 32)), M = 1n << BigInt(w), rnd = rng(9304 + w);
    const word = () => BigInt(Math.floor(rnd() * 2 ** 32)) << 32n | BigInt(Math.floor(rnd() * 2 ** 32));
    const xs = [100n, 0n, 1n, 7n, 8n, M - 1n, M - 2n, M - 3n, M - 7n, M - 8n, M / 2n, M / 2n - 1n, ...Array.from({ length: 28 }, word)].map(x => BigInt.asUintN(w, x));
    const wrong = new Set();
    xs.forEach((xu, k) => {
      const yu = xs[(k * 7 + 3) % xs.length], num = v => (s ? BigInt.asIntN(w, v) : v), x = num(xu), y = num(yu);
      for (const { sim, port } of runs) { sim.force(port.get('x'), V.fromInt(xu, w, false)); sim.force(port.get('y'), V.fromInt(yu, w, false)); sim.run((k + 1) * 1000); }
      const check = (name, f, want) => runs.forEach(({ port }, i) => {
        const got = port.get(name).val;
        if (got.x || BigInt(got.v) !== want) wrong.add(`${['Verilog', 'VHDL'][i]} ${f}`);
      });
      VALUES.concat(SHIFTS).forEach(([f, ref], j) => check(`v${j}`, f, BigInt.asUintN(out, ref(x, y, n, C))));
      TESTS.forEach(([f, ref], j) => check(`b${j}`, f, bool(ref(x, y, nt))));
    });
    assert.deepEqual([...wrong], []);
    for (const { sim } of runs) assert.deepEqual(sim.log.map(l => l.text), [], 'no message of numeric_std');
  });
}

test('#9304 the VHDL written: the operator the other way, a negative number at its width', () => {
  const vhdl = (f, s = '') => /\n {4}z <= ([^;]*);/.exec(translateSource(`module t(input ${s}[7:0] x, output ${s}[7:0] z);\n assign z = ${f};\nendmodule\n`, { path: 't.v', to: 'vhdl' }).text)[1];
  assert.equal(vhdl('x + -1'), 'std_logic_vector(unsigned(x) - 1)');
  assert.equal(vhdl('x - -1'), 'std_logic_vector(unsigned(x) + 1)');
  assert.equal(vhdl('x * -3'), 'std_logic_vector(resize(unsigned(x) * unsigned(to_signed(-3, 8)), 8))');
  assert.equal(vhdl('x * -3', 'signed '), 'signed(std_logic_vector(resize(unsigned(x * (-3)), 8)))');
  assert.equal(vhdl('x & -8'), 'x and std_logic_vector(to_signed(-8, 8))');
});

test('#9333 a signed product, or a wider signed value, given to a narrower vector: its low bits, as Verilog cuts it', () => {
  const text = `module t(input signed [7:0] x, y, output signed [7:0] a, b, output signed [3:0] c, output signed [19:0] d);
  assign a = x * 3;
  assign b = x * y;
  assign c = x;
  assign d = x * y;
endmodule
`, r = translateSource(text, { path: 't.v', to: 'vhdl' });
  assert.deepEqual(r.errors, []);
  const runs = [start('t.v', 'verilog', text), start('t.vhd', 'vhdl', r.text)], wrong = [];
  let t = 0;
  for (const x of [-128, -100, -50, -7, -1, 0, 1, 7, 50, 100, 127]) for (const y of [-128, -100, -3, 3, 5, 90]) {
    t += 1000;
    runs.forEach(({ sim, port }, i) => {
      for (const [n, v] of [['x', x], ['y', y]]) sim.force(port.get(n), V.fromInt(BigInt.asUintN(8, BigInt(v)), 8, false));
      sim.run(t);
      for (const [n, v, w] of [['a', x * 3, 8], ['b', x * y, 8], ['c', x, 4], ['d', x * y, 20]]) {
        const got = BigInt(port.get(n).val.v), want = BigInt.asUintN(w, BigInt(v));
        if (got !== want) wrong.push(`${['Verilog', 'VHDL'][i]} ${n}, x = ${x}, y = ${y}: ${got}, not ${want}`);
      }
    });
  }
  assert.deepEqual(wrong, []);
  for (const { sim } of runs) assert.deepEqual(sim.log.map(l => l.text), [], 'no message of numeric_std');
});

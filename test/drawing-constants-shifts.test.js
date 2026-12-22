// An ASM chart's constants that go below 0 (a generic less a number) and its shifts by 2^31 or more (#9575): the
// generated VHDL and Verilog do what the chart's own simulation does, where no value has a sign. By hand first, then
// expressions at random.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../core/asm.js';
import { asmFromHdl } from '../core/asm-from-hdl.js';
import { simulateAsm } from '../core/asm-sim.js';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { runHdl } from './fsm-sim.js';
import { rng } from './compiled-diff.js';

/** A chart of one state: z the value of rhs, y whether cond is true. */
const chart = (cond, rhs, N, lang) => ({
  version: 1, name: 'd', lang, clock: 'clk', reset: { name: 'rst', active: 'high', sync: false }, encoding: 'binary',
  generics: [{ name: 'N', default: N }, { name: 'P', default: 3 }],
  inputs: [{ name: 'k', width: 4 }, { name: 'm', width: 3 }, { name: 'w', width: 40 }],
  outputs: [{ name: 'y', width: 1, default: '0' }, { name: 'z', width: 8, default: '0' }], registers: [],
  nodes: [{ id: 's0', type: 'state', name: 'S0', x: 0, y: 0, actions: [`z = ${rhs}`] }, { id: 'd0', type: 'decision', x: 0, y: 100, cond }, { id: 'o0', type: 'output', x: 0, y: 200, actions: ['y = 1'] }],
  edges: [{ id: 'e0', from: 's0', to: 'd0', port: 'next' }, { id: 'e1', from: 'd0', to: 'o0', port: 'true' }, { id: 'e2', from: 'd0', to: 's0', port: 'false' }, { id: 'e3', from: 'o0', to: 's0', port: 'next' }],
  initial: 's0',
});
const VECTORS = [];
for (const k of [0, 1, 15]) for (const m of [0, 2, 7]) for (const w of [0n, 3n, 2n ** 31n - 1n, 2n ** 31n, 2n ** 32n, 2n ** 32n + 1n, 2n ** 40n - 1n]) VECTORS.push({ k, m, w });
const row = (y, z) => `${y ? 1 : 0}_${(z & 255n).toString(2).padStart(8, '0')}`;
const drawn = (m) => simulateAsm(m, VECTORS).map((r) => row(r.outputs.y, r.outputs.z));
/** The messages of compiling and elaborating the HDL, but those of the inputs the expressions do not read. */
function messages(lang, text, read) {
  const lib = compile([{ path: lang === 'vhdl' ? 'd.vhd' : 'd.v', text }]), d = elaborate(lib, 'd');
  const unused = ['k', 'm', 'w'].filter((n) => !new RegExp(`\\b${n}\\b`).test(read)).map((n) => `warning: Input <${n}> is never used.`);
  assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.message}`), unused, `${lang}: ${read}`);
}

const U32 = (v) => BigInt.asUintN(32, v), low = (a, n) => (n > 64n ? 0n : a << n);
// [the condition, the value, N, the condition's truth, the value's], worked out by hand
const CASES = [
  ['(N - 5) < 3', 'N - 5', 1, () => false, () => -4n],
  ['(N - 5) < 3', 'N - 5', 7, () => true, () => 2n],
  ["(P - N) >= 4'd9", 'k + (N - 5)', 4, () => true, (v) => BigInt(v.k) - 1n],
  ['((3 >> k) - 5) < 3', 'N', 1, () => false, () => 1n],
  ['w < (N - 5)', '40 >> w', 1, (v) => v.w < 2n ** 40n - 4n, (v) => (v.w > 63n ? 0n : 40n >> v.w)],
  ['(k << w) == 0', 'k << (m - 1)', 1, (v) => (low(BigInt(v.k), v.w) & 15n) === 0n, (v) => low(BigInt(v.k), U32(BigInt(v.m) - 1n))],
  ['(1 << (N - 5)) == 0', 'k << (N + m)', 1, () => true, (v) => low(BigInt(v.k), BigInt(v.m) + 1n)],
];

test('constants below 0 and shifts by 2^31 or more: the chart, its VHDL and its Verilog against the values worked out by hand', () => {
  for (const [cond, rhs, N, truth, value] of CASES) {
    const want = VECTORS.map((v) => row(truth(v), value(v)));
    for (const lang of ['vhdl', 'verilog']) {
      const m = chart(cond, rhs, N, lang), g = generate(m, lang), what = `${cond}, ${rhs}, N ${N}`;
      assert.deepEqual(drawn(m), want, `${what}: the chart`);
      messages(lang, g.code, `${cond} ${rhs}`);
      assert.deepEqual(runHdl(g.code, lang, m, VECTORS), want, `${what}: ${lang}`);
    }
  }
});

test('the HDL written for them is read back as the same chart; an ordinary constant is written as before', () => {
  for (const lang of ['vhdl', 'verilog']) {
    const { model } = asmFromHdl(generate(chart('(N - 5) < 3', 'k << (m - 1)', 1, lang), lang).code, { path: lang === 'vhdl' ? 'd.vhd' : 'd.v' });
    assert.deepEqual(model.nodes.map((n) => n.cond).filter(Boolean), ['(N - 5) < 3'], lang);
    assert.ok(model.nodes.some((n) => n.actions?.includes('z = k << (m - 1)')), lang);
  }
  assert.match(generate(chart('k < N - 1', 'k << m', 5, 'vhdl'), 'vhdl').code, /if unsigned\(k\) < \(N - 1\) then/);
  assert.match(generate(chart('k < N - 1', 'k << m', 5, 'vhdl'), 'vhdl').code, /shift_left\(resize\(unsigned\(k\), 8\), to_integer\(unsigned\(m\)\)\)/);
  assert.match(generate(chart('k < N - 1', 'k << m', 5, 'verilog'), 'verilog').code, /if \(k < \(N - 1\)\)/);
});

test('expressions at random: the chart, its VHDL and its Verilog the same', () => {
  const r = rng(9575), pick = (a) => a[Math.floor(r() * a.length)];
  const atom = () => pick(['N', 'P', 'N', '1', '5', '40', "4'd9", "3'd1", "8'hFF", 'k', 'm', 'w']);
  const expr = (d) => (d <= 0 || r() < 0.25 ? atom() : `(${expr(d - 1)} ${pick(['+', '-', '-', '&', '|', '^', '<<', '>>'])} ${expr(d - 1)})`);
  let compared = 0;
  while (compared < 150) {
    const cond = `${expr(2)} ${pick(['==', '!=', '<', '>', '<=', '>='])} ${expr(2)}`, rhs = expr(2), N = pick([0, 1, 5, 9, 33]);
    let gen;
    try { gen = ['vhdl', 'verilog'].map((lang) => generate(chart(cond, rhs, N, lang), lang)); } catch (e) {
      assert.ok(e.diagnostics?.some((d) => d.severity === 'error'), e.stack);   // (refused, with its reason)
      continue;
    }
    compared++;
    const m = chart(cond, rhs, N, 'vhdl'), want = drawn(m);
    assert.deepEqual(runHdl(gen[0].code, 'vhdl', m, VECTORS), want, `N ${N}, ${cond}, ${rhs}: VHDL`);
    assert.deepEqual(runHdl(gen[1].code, 'verilog', m, VECTORS), want, `N ${N}, ${cond}, ${rhs}: Verilog`);
  }
});

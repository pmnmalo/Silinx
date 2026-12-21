// numeric_std's /, rem and mod of operands of two widths (#9345): a quotient has the dividend's length, a remainder the
// divisor's (IEEE 1076.3's numeric_std: L'length, R'length), not the wider one's: valid VHDL was refused, a wrong width
// accepted. The values, simulated and compiled from the synthesis, against a reference written here with BigInt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designOf, diffCycles, rng } from './compiled-diff.js';
import { Simulator } from '../core/simulator.js';
import * as V from '../core/values.js';

const PAIRS = [[8, 12], [12, 8], [8, 8], [3, 40], [40, 3], [2, 5]];
const head = 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n';
const messages = d => [...d.lib.errors, ...d.diags].map(m => m.message);
const vectors = (l, r, signed) => {
  const rnd = rng(9345 + l), bits = w => BigInt(Math.floor(rnd() * 2 ** 32)) << 32n | BigInt(Math.floor(rnd() * 2 ** 32));
  const ends = w => [1n << BigInt(w - 1), (1n << BigInt(w)) - 1n, 1n, (1n << BigInt(w - 1)) - 1n];
  const all = [...ends(l).flatMap(a => ends(r).map(b => [a, b])), ...Array.from({ length: 24 }, () => [bits(l), bits(r)])];
  const num = (w, x) => (signed ? BigInt.asIntN(w, x) : BigInt.asUintN(w, x));
  return all.map(([a, b]) => [num(l, a), num(r, b) || 1n]);   // (never by 0)
};
const mod = (a, b) => { const r = a % b; return r !== 0n && r < 0n !== b < 0n ? r + b : r; };

for (const T of ['unsigned', 'signed']) {
  test(`#9345 ${T}: / of the dividend's width, rem and mod of the divisor's, no warnings; the values, simulated and synthesized`, async () => {
    for (const [l, r] of PAIRS) {
      // (c: the result's own width seen by a concatenation, whose width is the sum of its parts')
      const text = `${head}entity t is
  port (a : in ${T}(${l - 1} downto 0); b : in ${T}(${r - 1} downto 0);
        q : out ${T}(${l - 1} downto 0); m, n : out ${T}(${r - 1} downto 0); c : out ${T}(${l + r - 1} downto 0));
end entity;
architecture rtl of t is
begin
  q <= a / b;
  m <= a rem b;
  n <= a mod b;
  c <= (a / b) & (a rem b);
end architecture;
`, src = [{ path: 't.vhd', lang: 'vhdl', text }], d = designOf(src, 't'), name = `${T} ${l} by ${r}`;
      assert.deepEqual(messages(d), [], `${name}: no warnings`);
      const sim = new Simulator(d, {}), port = new Map(d.top.ports.map(p => [p.name, p.sig])), list = vectors(l, r, T === 'signed');
      list.forEach(([a, b], k) => {
        sim.force(port.get('a'), V.fromInt(BigInt.asUintN(l, a), l, false));
        sim.force(port.get('b'), V.fromInt(BigInt.asUintN(r, b), r, false));
        sim.run((k + 1) * 1000);
        const q = BigInt.asUintN(l, a / b), m = BigInt.asUintN(r, a % b);
        for (const [p, want] of [['q', q], ['m', m], ['n', BigInt.asUintN(r, mod(a, b))], ['c', q << BigInt(r) | m]]) {
          const got = port.get(p).val;
          assert.ok(!got.x && BigInt(got.v) === want, `${name}: ${p} of ${a} and ${b}: ${V.toBin(got)}, not ${want}`);
        }
      });
      assert.deepEqual(sim.log.map(x => x.text), [], `${name}: no message`);
      const o = await diffCycles(src, 't', { cycles: list.length, inputs: k => ({ a: BigInt.asUintN(l, list[k][0]), b: BigInt.asUintN(r, list[k][1]) }) });
      assert.deepEqual(o.mismatches, [], `${name}: synthesized`);
      assert.ok(o.bits > 0);
    }
  });
}

test("#9345 a quotient given to the divisor's width, a remainder to the dividend's: refused; an integer operand: the vector's width", () => {
  const of = (expr, w) => messages(designOf([{ path: 't.vhd', lang: 'vhdl', text: `${head}entity t is
  port (a : in unsigned(7 downto 0); b : in unsigned(11 downto 0); z : out unsigned(${w - 1} downto 0));
end entity;
architecture rtl of t is
begin
  z <= ${expr};
end architecture;
` }], 't'));
  const no = (t, v) => [`width mismatch: target is ${t} bits, value is ${v} bits`];
  assert.deepEqual(of('a / b', 12), no(12, 8));
  assert.deepEqual(of('b / a', 8), no(8, 12));
  assert.deepEqual(of('a rem b', 8), no(8, 12));
  assert.deepEqual(of('b mod a', 12), no(12, 8));
  assert.deepEqual(of('a / 3', 8), []);
  assert.deepEqual(of('100 / b', 12), []);
  assert.deepEqual(of('b mod 10', 12), []);
  assert.deepEqual(of('a + b', 12), []);
});

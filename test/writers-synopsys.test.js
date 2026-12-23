// VHDL of Synopsys's packages translated to Verilog, on random designs (#9759, test/corpus/writers-synopsys.mjs): a small
// fixed batch, the proof that the comparison finds a fault, and the comparisons with their results worked out by hand
// from the packages' text (std_logic_arith.vhd, std_logic_unsigned.vhd, std_logic_signed.vhd; IEEE 1076 7.2.2 for the
// predefined ones): what the simulator and the translator would both get wrong is not seen by the random ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { synopsys } from './corpus/writers-synopsys.mjs';
import { checkTranslation } from './corpus/writers-translate.mjs';
import { elaborated, simulated } from './corpus/writers-sim.mjs';
import { runWriter } from './corpus/writers-lib.mjs';
import { translateSource } from '../core/translate.js';

test('the designs: the same from a seed, each choice of packages, with and without a clock', () => {
  const all = [...Array(120).keys()].map(synopsys.design);
  assert.deepEqual(all.map((d) => d.text), [...Array(120).keys()].map((s) => synopsys.design(s).text));
  const used = (d) => [...d.text.matchAll(/^use ieee\.std_logic_(\w+)\.all;$/gm)].map((m) => m[1]).filter((p) => p !== '1164').join(' ');
  assert.deepEqual([...new Set(all.map(used))].sort(), ['arith', 'arith signed', 'arith unsigned', 'signed', 'unsigned']);
  for (const clocked of [true, false]) assert.ok(all.some((d) => !!d.clock === clocked));
  // what is of these packages is there
  for (const re of [/unsigned'\(/, /\bconv_signed\(/, /\bconv_std_logic_vector\(/, /\bsxt\(/, /[+-] z\)/, /\babs /]) assert.ok(all.some((d) => re.test(d.text)), String(re));
});

test('a fixed batch: each translation gives its original\'s values, but for the known faults', { timeout: 300000 }, async () => {
  const r = await runWriter(synopsys, { seed: 1000, count: 150 });
  assert.deepEqual(r.results.filter((x) => x.status === 'fault' || x.status === 'invalid').map((x) => `seed ${x.seed}: ${x.reason}\n${x.reduced || x.text}`), []);
  assert.ok(r.tally.pass >= 40, JSON.stringify(r.tally));
  assert.deepEqual(r.gone, []);
});

test('a fault put in the translation on purpose is found and reduced', { timeout: 300000 }, async () => {
  const check = (d) => checkTranslation(d, { alter: (text) => text.replace(' + ', ' - ') });
  const seed = [...Array(300).keys()].find((s) => { const d = synopsys.design(s); return / \+ .* \+ /s.test(d.text) && checkTranslation(d).status === 'pass' && check(d).status === 'fault'; });
  assert.ok(seed >= 0, 'found');
  const { results: [r] } = await runWriter(synopsys, { seed, count: 1, check, known: [] });
  assert.equal(r.status, 'fault');
  assert.ok(r.reduced.length < r.text.length, r.reduced);
});

// [the packages, the operands' types, x, y, the results of = < > by hand]
const HAND = [
  // no package of numbers: the predefined ones, element by element from the left, a prefix the smaller
  ['', 'std_logic_vector', '1000', '0001', '001'], ['', 'std_logic_vector', '0111', '1000', '010'], ['', 'std_logic_vector', '1010', '1010', '100'],
  // std_logic_unsigned: 8 and 1, 7 and 8; 2 and 7, 1 and 1, of other lengths
  ['unsigned', 'std_logic_vector', '1000', '0001', '001'], ['unsigned', 'std_logic_vector', '0111', '1000', '010'],
  ['unsigned', 'std_logic_vector', '10', '0111', '010'], ['unsigned', 'std_logic_vector', '01', '0001', '100'], ['unsigned', 'std_logic_vector', '10', '1110', '010'],
  // std_logic_signed: -8 and 1, 7 and -8; -2 and 7, 1 and 1, -2 and -2
  ['signed', 'std_logic_vector', '1000', '0001', '010'], ['signed', 'std_logic_vector', '0111', '1000', '001'],
  ['signed', 'std_logic_vector', '10', '0111', '010'], ['signed', 'std_logic_vector', '01', '0001', '100'], ['signed', 'std_logic_vector', '10', '1110', '100'],
  // std_logic_arith: 8 and 1; -8 and 1; an unsigned beside a signed, by their values: 8 and -1, 8 and 1, 3 and 3, -8 and 8
  ['arith', 'unsigned', '1000', '0001', '001'], ['arith', 'signed', '1000', '0001', '010'],
  ['arith', 'unsigned signed', '1000', '1111', '001'], ['arith', 'unsigned signed', '1000', '0001', '001'], ['arith', 'unsigned signed', '0011', '0011', '100'], ['arith', 'signed unsigned', '1000', '1000', '010'],
];
function compared([pkg, types, x, y], to) {
  const [tx, ty = tx] = types.split(' '), port = (n, t, v) => `${n} : in ${t}(${v.length - 1} downto 0)`;
  const text = `library ieee;\nuse ieee.std_logic_1164.all;\n${pkg && `use ieee.std_logic_${pkg}.all;\n`}entity t is port (${port('x', tx, x)}; ${port('y', ty, y)}; e, l, g : out std_logic); end;
architecture r of t is begin\n  e <= '1' when x = y else '0';\n  l <= '1' when x < y else '0';\n  g <= '1' when x > y else '0';\nend;\n`;
  const made = to && translateSource(text, { path: 't.vhd', to });
  if (made) assert.deepEqual(made.errors ?? [], []);
  const out = simulated(made ? elaborated('t.v', 'verilog', made.text, 't') : elaborated('t.vhd', 'vhdl', text, 't'), null, [{ x: BigInt(`0b${x}`), y: BigInt(`0b${y}`) }]);
  return ['e', 'l', 'g'].map((p) => out[p][0]).join('');
}

test('the packages\' comparisons, by hand: the simulator', () => {
  assert.deepEqual(HAND.map((h) => `${h.slice(0, 4).join(' ')}: ${compared(h)}`), HAND.map((h) => `${h.slice(0, 4).join(' ')}: ${h[4]}`));
});

test('the packages\' comparisons, by hand: the translation to Verilog', () => {
  // wrong today, by #9992 (std_logic_signed's read as unsigned, an unsigned beside a signed as signed); its fix empties this list
  const known = ['signed std_logic_vector 1000 0001', 'signed std_logic_vector 0111 1000', 'signed std_logic_vector 10 1110',
    'arith unsigned signed 1000 1111', 'arith unsigned signed 1000 0001', 'arith signed unsigned 1000 1000'];
  const wrong = HAND.filter((h) => compared(h, 'verilog') !== h[4]).map((h) => h.slice(0, 4).join(' '));
  assert.deepEqual(wrong, known);
});

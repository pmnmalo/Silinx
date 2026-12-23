// The length of an operation of a vector with a string literal (#10037), by the packages' text: numeric_std's,
// std_logic_signed's and std_logic_unsigned's + and - give the longer operand's length, * the sum of the two, / the
// dividend's, rem and mod the divisor's. A literal beside a signed counted one bit more: correct code got a width warning,
// and a 'length of the result was wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';

const NUMERIC = ['use ieee.numeric_std.all;', 'signed'], UNSIGNED = ['use ieee.numeric_std.all;', 'unsigned'];
const SLV = 'std_logic_vector', ARITH = 'use ieee.std_logic_arith.all;';
const SLV_SIGNED = [`${ARITH} use ieee.std_logic_signed.all;`, SLV], SLV_UNSIGNED = [`${ARITH} use ieee.std_logic_unsigned.all;`, SLV];
// the packages, the expression (v of 4 bits) and its length
const LENGTHS = [
  [NUMERIC, 'v + "0001"', 4], [NUMERIC, '"0001" + v', 4], [NUMERIC, 'v - "1001"', 4], [NUMERIC, 'v + "11"', 4], [NUMERIC, 'v + "00001"', 5],
  [NUMERIC, 'v * "0001"', 8], [NUMERIC, 'v * "1001"', 8], [NUMERIC, '"101" * v', 7], [NUMERIC, 'v / "00011"', 4],
  [NUMERIC, 'v rem "0011"', 4], [NUMERIC, 'v rem "00011"', 5], [NUMERIC, 'v mod "011"', 3], [NUMERIC, 'v and "0011"', 4],
  [NUMERIC, "v + signed'(\"00001\")", 5], [NUMERIC, 'v + ("00" & "01")', 4],
  [UNSIGNED, 'v + "00001"', 5], [UNSIGNED, 'v + "1001"', 4], [UNSIGNED, 'v * "1001"', 8],
  [SLV_SIGNED, 'v + "00001"', 5], [SLV_SIGNED, 'v + "0001"', 4], [SLV_SIGNED, '"1001" - v', 4], [SLV_SIGNED, 'v * "0001"', 8],
  [SLV_SIGNED, 'v * "1001"', 8], [SLV_SIGNED, 'v + ("00" & "001")', 5],
  [SLV_UNSIGNED, 'v + "00001"', 5], [SLV_UNSIGNED, 'v * "1001"', 8],
];
/** What a design with v = `value` of these packages says: every message of its compilation, then its reports. */
function said([uses, type], value, decls, body) {
  const text = `library ieee;\nuse ieee.std_logic_1164.all;\n${uses}\nentity e is end;\narchitecture a of e is\n  signal v : ${type}(3 downto 0) := "${value}";\n${decls}\nbegin\n${body}\nend;\n`;
  const lib = compile([{ path: 'e.vhd', lang: 'vhdl', text }]), d = elaborate(lib, 'e'), s = new Simulator(d);
  s.run(1e6);
  return [...lib.errors, ...d.diags].map((x) => x.message).concat(s.log.map((x) => x.text));
}

test('#10037 a vector with a string literal: assigned to a signal of the package\'s length, no width warning', () => {
  for (const [lib, e, w] of LENGTHS) assert.deepEqual(said(lib, '0011', `  signal y : ${lib[1]}(${w - 1} downto 0);`, `  y <= ${e};`), [], `${lib[1]} ${e}`);
  // one bit more is still said
  assert.deepEqual(said(NUMERIC, '0011', '  signal y : signed(3 downto 0);', '  y <= v + "00001";'), ['width mismatch: target is 4 bits, value is 5 bits']);
});

test('#10037 its \'length, given to a function', () => {
  for (const [lib, e, w] of LENGTHS) {
    const len = `  function len(x : ${lib[1]}) return integer is begin return x'length; end;`;
    assert.deepEqual(said(lib, '0011', len, `  process begin report integer'image(len(${e})); wait; end process;`), [String(w)], `${lib[1]} ${e}`);
  }
});

// two's complement of w bits
const S = (v, w) => { const u = v & ((1 << w) - 1); return u >> (w - 1) ? u - (1 << w) : u; };
test('#10037 std_logic_signed: the literal is signed in a report\'s text too', () => {
  const VALUES = [
    ['(v + "11111") < 0', (v) => v - 1 < 0], ['(v - "1001") < 0', (v) => S(v + 7, 4) < 0], ['("10000" - v) < 0', (v) => S(-16 - v, 5) < 0],
    ['(v * "1001") = "11111001"', (v) => v * -7 === -7], ['conv_integer(v + "11111") = -1', (v) => v - 1 === -1],
    ['(v + ("11" & "111")) < 0', (v) => v - 1 < 0],
  ];
  for (const [e, f] of VALUES) for (let k = 0; k < 16; k++) {
    const bits = k.toString(2).padStart(4, '0');
    assert.deepEqual(said(SLV_SIGNED, bits, '', `  process begin wait for 1 ns; report boolean'image(${e}); wait; end process;`), [String(f(S(k, 4)))], `${e}, v = ${bits}`);
  }
});

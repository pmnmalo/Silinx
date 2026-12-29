// std_logic_signed's operators read a std_logic_vector as a signed, and so a literal, bits joined and what a logic operator makes of them,
// which name no type (#11670). The values and the bounds are GHDL's (6.1, -fsynopsys -fexplicit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledOf } from './compiled-diff.js';
import { outW } from './lang-util.js';

const S = 'std_logic_vector', use = (pack) => `library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_${pack}.all;`;
const tb = (statements, pack) => `${use(pack)}
entity tb is end;
architecture a of tb is
  signal s : ${S}(3 downto 0) := "0011"; signal z : ${S}(1 to 4) := "1011";
  procedure f(x : ${S}) is variable n : integer := 0; begin
    for i in x'range loop n := n * 2; if x(i) = '1' then n := n + 1; end if; end loop;
    report integer'image(n) & " " & integer'image(x'left) & " " & integer'image(x'right);
  end;
begin process begin wait for 1 ns;
${statements.join('\n')}
wait; end process; end;`;
const check = (cases, statement, pack = 'signed', warnings = []) =>
  assert.deepEqual(outW(tb(cases.map(([e]) => statement(e)), pack), warnings).map((v, i) => [cases[i][0], v]), cases.map(([e, v]) => [e, String(v)]));
const value = (e) => `f(${e});`, yes = (e) => `if ${e} then report "yes"; else report "no"; end if;`;

test('#11670 std_logic_signed: the arithmetic of literals and of bits joined is signed', () => {
  check([['"1010" * "0010"', '244 7 0'], ['"1010" * "1110"', '12 7 0'], ['"10" * "0010"', '60 5 0'], ['x"A" * "0010"', '244 7 0'], ['"1010" * s', '238 7 0'], ['s * "1010"', '238 7 0'],
    ['"1010" + "001"', '11 3 0'], ['"10" + s', '1 3 0'], ['"10" - "0001"', '13 3 0'], ['"0001" - "10"', '3 3 0'], ['"1010" + 1', '11 0 3'], ['"10" + "0001" + 1', '0 3 0'],
    ['(s(0) & s(1)) * "0010"', '62 5 0'], ['(s(0) & s(1)) * s', '61 5 0'], ['(- "0110") * "0010"', '244 7 0'], ['("0110" + 1) * "0010"', '14 7 0'],
    ['(not "01") * "0010"', '60 5 0'], ['(not "10") * "0010"', '2 5 0'], ['("10" and "11") * "0010"', '60 5 0'], ['shr("1010", "01")', '13 3 0'], ['shl("1010", "01")', '4 3 0']], value);
});
test("#11670 std_logic_signed: abs and - of a literal, and their result's bounds, the operand's", () => {
  check([['abs "1010"', '6 0 3'], ['abs "0110"', '6 0 3'], ['- "0110"', '10 0 3'], ['abs (s(0) & s(2))', '2 0 1'], ['abs z', '5 1 4'], ['- z', '5 1 4'], ['abs (- z)', '5 1 4'], ['- s', '13 3 0']], value);
});
test('#11670 std_logic_signed: a literal compared, and made an integer', () => {
  check([['"1010" < 1', 'yes'], ['"1010" = -6', 'yes'], ['1 > "1010"', 'yes'], ['"1010" < s', 'yes'], ['s > "1010"', 'yes'], ['"0110" < 1', 'no'], ['conv_integer("1010") = -6', 'yes']], yes);
  // (an integer that does not fit: taken as a signal's is, and said)
  check([['"1010" = 10', 'yes']], yes, 'signed', ['10: integer 10 compared with a signed vector of 4 bits: it does not fit, and is taken as -6']);
});
test('#11670 std_logic_unsigned: the same literals are unsigned, as before', () => {
  check([['"1010" * "0010"', '20 7 0'], ['"10" * "0010"', '4 5 0'], ['"10" - "0001"', '1 3 0'], ['(s(0) & s(1)) * "0010"', '6 5 0'], ['shr("1010", "01")', '5 3 0']], value, 'unsigned');
  check([['"1010" < 1', 'no'], ['"1010" = 10', 'yes'], ['"1010" < s', 'no'], ['conv_integer("1010") = 10', 'yes']], yes, 'unsigned');
});
test('#11670 numeric_std beside them: a literal is of the type of the vector beside it', () => {
  const src = (t) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end; architecture a of tb is signal u : ${t}(3 downto 0) := "0011";
begin process begin wait for 1 ns; report integer'image(to_integer("1010" * u)) & " " & boolean'image("1010" < u) & " " & boolean'image(u > 1); wait; end process; end;`;
  assert.deepEqual(outW(src('unsigned')), ['30 false true']);
  assert.deepEqual(outW(src('signed')), ['-18 true true']);
});

test('#11670 the synthesis gives the same values', async () => {
  const text = `${use('signed')}
entity t is port (s : in ${S}(1 downto 0); y : out ${S}(3 downto 0); p, q : out ${S}(5 downto 0); z, w : out std_logic); end;
architecture a of t is begin y <= abs "1010"; p <= (s(0) & s(1)) * "0010"; q <= "10" * "0010"; z <= '1' when (s(1) & s(0)) < 1 else '0'; w <= '1' when "1010" < 1 else '0'; end;`;
  const net = await compiledOf([{ path: 't.vhd', lang: 'vhdl', text }], 't'), signed = (v) => (v & 2 ? v - 4 : v);
  for (const s of [0, 1, 2, 3]) {
    net.set('s', s); net.cycle(1);
    const turned = ((s & 1) << 1) | (s >> 1);
    assert.deepEqual(['y', 'p', 'q', 'z', 'w'].map((n) => Number(net.get(n))), [6, (signed(turned) * 2) & 63, 60, signed(s) < 1 ? 1 : 0, 1], `s = ${s}`);
  }
});

// A string literal inside a report's or an assertion's message is kept as text; as an operator's operand it is a std_logic_vector (#11618,
// #11624). The values and the bounds are GHDL's (6.1, -fsynopsys), but a logic operator's bounds, which are XST's (#11339).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledOf } from './compiled-diff.js';
import { outW } from './lang-util.js';

const S = 'std_logic_vector';
const tb = (use, statement) => `library ieee; use ieee.std_logic_1164.all; ${use}
entity tb is end;
architecture a of tb is
  signal s : ${S}(3 downto 0) := "0011";
  function f(x : ${S}) return string is variable n : integer := 0; begin
    for i in x'range loop n := n * 2; if x(i) = '1' then n := n + 1; end if; end loop;
    return integer'image(n) & " " & integer'image(x'left) & " " & integer'image(x'right);
  end;
  procedure p(x : ${S}) is begin report f(x); end;
begin process begin wait for 1 ns; ${statement} wait; end process; end;`;
const all = (use, cases, report) => assert.deepEqual(cases.map(([e]) => [e, outW(tb(use, report(e)))]), cases.map(([e, v]) => [e, [v]]));

for (const pack of ['std_logic_unsigned', 'std_logic_signed']) {
  test(`#11618 ${pack}: an operator of a literal and an integer, a bit or a literal, inside a report and outside`, () => {
    const cases = [['"0110" + 1', '7 0 3'], ['1 + "0110"', '7 0 3'], ['"0110" - 1', '5 0 3'], ['"1110" + 3', '1 0 3'], ['"0110" + s(0)', '7 0 3'], ['"0110" + "0001"', '7 3 0'], ['(s(0) & s(1)) + 1', '0 0 1'],
      ['"0110" * "0010"', '12 7 0'], ['"0110" + s', '9 3 0']];
    all(`use ieee.${pack}.all;`, cases, (e) => `report f(${e});`);
    all(`use ieee.${pack}.all;`, cases, (e) => `assert false report f(${e}) severity note;`);
    all(`use ieee.${pack}.all;`, cases, (e) => `p(${e});`);
  });
}
test('#11624 not, and, or, xor of literals inside a report', () => {
  all('', [['not "0011"', '12 3 0'], ['"0110" and "0011"', '2 3 0'], ['"0110" or "0011"', '7 3 0'], ['not ("0110" xor "0011")', '10 3 0'], ['"0011" and s', '3 3 0'], ['not s', '12 3 0']], (e) => `report f(${e});`);
});
test('#11618 a report of text: joined and compared as before', () => {
  assert.deepEqual(outW(tb('', 'report "01" & "10"; report "10 + " & "1"; report boolean\'image(string\'("01") = "01");')), ['0110', '10 + 1', 'true']);
});
test('#11618 the bounds of a literal + an integer in the netlist: the literal\'s, 0 to 3', async () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_unsigned.all;
entity t is port (s : in ${S}(3 downto 0); y, z : out std_logic); end;
architecture a of t is function first(x : ${S}) return std_logic is begin return x(0); end;
begin y <= first("0110" + 2); z <= first(s + 2); end;`;
  const net = await compiledOf([{ path: 't.vhd', lang: 'vhdl', text }], 't');
  for (const s of [0, 1, 6, 15]) { net.set('s', s); net.cycle(1); assert.deepEqual([Number(net.get('y')), Number(net.get('z'))], [1, s & 1]); }
});

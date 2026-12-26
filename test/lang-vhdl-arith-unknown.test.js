// VHDL: the conversions of std_logic_arith, std_logic_unsigned and std_logic_signed of a value with an unknown bit, and their abs
// (#11150). The expected strings are GHDL 6.1.0's (--std=93 -fsynopsys -fexplicit).
import test from 'node:test';
import assert from 'node:assert/strict';
import { outW } from './lang-util.js';

const LIBS = 'library ieee; use ieee.std_logic_1164.all; use ieee.std_logic_arith.all;';
const bench = (rows, uses = '') => `${LIBS} ${uses}
entity tb is end;
architecture a of tb is
  function str(v : std_logic_vector) return string is variable r : string(1 to v'length); variable j : integer := 1;
  begin for i in v'range loop r(j) := std_logic'image(v(i))(2); j := j + 1; end loop; return r; end;
begin process
  variable u : unsigned(3 downto 0); variable s : signed(0 to 3); variable c : unsigned(2 downto 0); variable v : std_logic_vector(3 downto 0); variable k : std_logic_vector(2 downto 0);
begin wait for 1 ns;
${rows.join('\n')}
wait; end process; end;`;

test('#11150 a conversion of an unknown bit is all X, one cut off too; L and H are 0 and 1', () => {
  const rows = ['X010', '1011', 'LHLH'].flatMap(x => [2, 4, 6].map(w => `u := "${x}"; s := "${x}"; v := "${x}"; report str(std_logic_vector(conv_unsigned(u,${w}))) & " " & str(std_logic_vector(conv_signed(s,${w}))) & " " & str(conv_std_logic_vector(s,${w})) & " " & str(ext(v,${w})) & " " & str(sxt(v,${w}));`));
  assert.deepEqual(outW(bench([...rows, `report str(conv_std_logic_vector(-3,4)) & str(conv_std_logic_vector(std_logic'('X'),2)) & str(conv_std_logic_vector(std_logic'('H'),2));`])),
    ['XX XX XX XX XX', 'XXXX XXXX XXXX XXXX XXXX', 'XXXXXX XXXXXX XXXXXX XXXXXX XXXXXX', '11 11 11 11 11', '1011 1011 1011 1011 1011', '001011 111011 111011 001011 111011',
      '01 01 01 01 01', '0101 0101 0101 0101 0101', '000101 000101 000101 000101 000101', '1101XX01']);
});

test('#11150 abs: a value that starts with a 0 or an L as it is, in std_logic_arith and std_logic_signed; numeric_std\'s made 0, 1 and X', () => {
  const values = ['0X10', 'LHLH', 'X010', '1110', 'HLLL'], abs = ['0X10', 'LHLH', 'XXXX', '0010', '1000'];
  assert.deepEqual(outW(bench(values.map(x => `s := "${x}"; report str(abs(s));`))), abs);
  assert.deepEqual(outW(bench(values.map(x => `v := "${x}"; report str(abs(v));`), 'use ieee.std_logic_signed.all;')), abs);
  assert.deepEqual(outW(bench(values.map(x => `s := "${x}"; report str(std_logic_vector(abs(s)));`)).replace('std_logic_arith', 'numeric_std')), ['XXXX', '0101', 'XXXX', '0010', '1000']);
});

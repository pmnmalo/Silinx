// VHDL to Verilog: the values a process declares (#10480): its constants', and its variables' initial ones, vectors and
// arrays of vectors. A constant's value and an array's were left out, with no message: X in the Verilog. Each translation
// simulated against its VHDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateSource } from '../core/translate.js';
import { checkTranslation } from './corpus/writers-translate.mjs';

const vhdl = (decls, value) => `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;
entity m is port (clk : in std_logic; x : in std_logic_vector(7 downto 0); y : out std_logic_vector(7 downto 0)); end;
architecture r of m is
  type words is array (0 to 3) of std_logic_vector(7 downto 0);
begin
  process (clk)
    ${decls}
  begin
    if rising_edge(clk) then y <= ${value}; end if;
  end process;
end;
`;
const CASES = {
  'a constant vector': ['constant K : std_logic_vector(7 downto 0) := x"35";', 'x xor K', "reg [7:0] K = 8'h35;"],
  'a constant integer': ['constant K : integer := 7;', 'std_logic_vector(unsigned(x) + K)', 'K = 7;'],
  'a constant array': ['constant K : words := (x"01", x"02", x"04", x"08");', 'x xor K(to_integer(unsigned(x(1 downto 0))))', "K[3] = 8'h08;"],
  'a variable\'s array': ['variable v : words := (x"01", x"02", x"04", x"08");', 'x xor v(to_integer(unsigned(x(1 downto 0))))', "v[3] = 8'h08;"],
  'a variable\'s array, others': ['variable v : words := (1 => x"02", others => x"70");', 'x xor v(to_integer(unsigned(x(1 downto 0))))', "v[1] = 8'h02;"],
  'a variable\'s vector, as before': ['variable v : std_logic_vector(7 downto 0) := x"35";', 'x xor v', "reg [7:0] v = 8'h35;"]
};
for (const [name, [decls, value, line]] of Object.entries(CASES)) {
  test(`#10480 VHDL to Verilog, what a process declares: ${name}`, () => {
    const text = vhdl(decls, value), r = translateSource(text, { path: 'm.vhd', to: 'verilog' });
    assert.deepEqual(r.errors, []);
    assert.ok(r.text.includes(line), r.text);
    assert.deepEqual(checkTranslation({ path: 'm.vhd', lang: 'vhdl', text, top: 'm', clock: 'clk' }), { status: 'pass' });
  });
}

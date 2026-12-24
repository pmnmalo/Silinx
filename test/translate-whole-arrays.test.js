// VHDL to Verilog: an array of vectors assigned or compared whole, a slice of it, an & of arrays or an aggregate (#10476), is
// written one element at a time, as IEEE 1364's Verilog has it (it was SystemVerilog, q <= {x, q[0:2]}, in a .v with no
// message). Each translation's assignments, and it simulated against its VHDL; what is refused, with its message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateSource } from '../core/translate.js';
import { checkTranslation } from './corpus/writers-translate.mjs';

const vhdl = (body, decls = '', more = '') => `library ieee;
use ieee.std_logic_1164.all;
entity m is port (clk : in std_logic; x : in std_logic_vector(7 downto 0); s : in std_logic; y : out std_logic_vector(7 downto 0)); end;
architecture r of m is
  type words is array (natural range <>) of std_logic_vector(7 downto 0);
  signal q, p : words(0 to 3) := (x"11", x"22", x"33", x"44");${decls}
begin
  process (clk)
    variable v : words(0 to 3) := (x"01", x"02", x"03", x"04");
    variable w : words(3 downto 0) := (x"0a", x"0b", x"0c", x"0d");
  begin
    if rising_edge(clk) then
      p(0) <= x; p(3) <= p(0);
      ${body}
    end if;
  end process;
  ${more}
end;
`;
const Y = 'y <= q(0) xor (q(1)(6 downto 0) & q(1)(7)) xor (q(2)(4 downto 0) & q(2)(7 downto 5)) xor (q(3)(2 downto 0) & q(3)(7 downto 3));';
const translated = (text) => translateSource(text, { path: 'm.vhd', to: 'verilog' });

const CASES = {
  'a shift register': ['q <= x & q(0 to 2);', ['q[0] <= x;', 'q[1] <= q[0];', 'q[2] <= q[1];', 'q[3] <= q[2];']],
  'a copy': ['q <= p;', ['q[0] <= p[0];', 'q[3] <= p[3];']],
  'slices': ['q(0 to 1) <= p(2 to 3);', ['q[0] <= p[2];', 'q[1] <= p[3];']],
  'an aggregate': ['q <= (x, p(3), x, p(0));', ['q[0] <= x;', 'q[1] <= p[3];']],
  'a reset': ["if s = '1' then q <= (others => (others => '0')); else q <= x & q(0 to 2); end if;", ["q[0] <= 8'd0;", "q[3] <= 8'd0;"]],
  'an aggregate of named choices': ['q <= (1 to 2 => x, 0 => p(0), others => p(3));', ['q[0] <= p[0];', 'q[1] <= x;', 'q[2] <= x;', 'q[3] <= p[3];']],
  'a variable over itself, up: the last first': ['v(1 to 3) := v(0 to 2); v(0) := x; q <= v;', ['v[3] = v[2];\n            v[2] = v[1];\n            v[1] = v[0];']],
  'a variable over itself, down': ['v := v(1 to 3) & x; q <= v;', ['v[0] = v[1];\n            v[1] = v[2];\n            v[2] = v[3];']],
  'a range that goes down': ['w(3 downto 1) := w(2 downto 0); w(0) := x; q <= w;', ['w[3] = w[2];', 'q[0] <= w[3];', 'q[3] <= w[0];']],
  'an equality': ["if q = p then q(0) <= x; else q <= p; end if;", ['q[0] == p[0] && q[1] == p[1]']],
  'an inequality': ["if q(0 to 1) /= p(0 to 1) then q <= p; else q(0) <= not x; end if;", ['q[0] != p[0] || q[1] != p[1]']]
};
for (const [name, [body, lines]] of Object.entries(CASES)) {
  test(`#10476 VHDL to Verilog, one element at a time: ${name}`, () => {
    const text = vhdl(body, '', Y), r = translated(text);
    assert.deepEqual(r.errors, []);
    const flat = r.text.replace(/\n\s+/g, '\n');
    for (const l of lines) assert.ok(flat.includes(l.replace(/\n\s+/g, '\n')), `${l}\n${r.text}`);
    assert.doesNotMatch(r.text, /\b[qpvw]\[\d+:\d+\]/, 'no slice of an array');
    assert.doesNotMatch(r.text, /\b[qpvw]\b(?!\[)(?! \[0:3\]| \[3:0\])/, 'no whole array');
    assert.deepEqual(checkTranslation({ path: 'm.vhd', lang: 'vhdl', text, top: 'm', clock: 'clk' }), { status: 'pass' });
  });
}

test('#10476 VHDL to Verilog: a concurrent assignment, and one with a condition', () => {
  const decls = '\n  signal a, b : words(0 to 3);';
  const text = vhdl('', decls, `a <= p(3) & x & p(0) & p(0); b <= a when s = '1' else p; ${Y.replaceAll('q(', 'b(')}`), r = translated(text);
  assert.deepEqual(r.errors, []);
  assert.match(r.text, /assign a\[0\] = p\[3\];\n\s+assign a\[1\] = x;/);
  assert.match(r.text, /assign b\[3\] = s \? a\[3\] : p\[3\];/);
  assert.deepEqual(checkTranslation({ path: 'm.vhd', lang: 'vhdl', text, top: 'm', clock: 'clk' }), { status: 'pass' });
});

test('#10476 VHDL to Verilog: refused with its line, a slice whose bounds move and elements that change places', () => {
  const errors = (body) => translated(vhdl(body, '\n  signal i : integer range 0 to 2;', Y)).errors;
  assert.deepEqual(errors('q(i to i + 1) <= p(0 to 1);'), [{ line: 15, message: "the array 'q' as a whole (its index range is not constant) cannot be translated to Verilog" }]);
  assert.deepEqual(errors('v := v(1 to 3) & v(0); q <= v;'), [{ line: 15, message: "an array whose elements change places in 'v' (one needs the other's old value) cannot be translated to Verilog" }]);
});

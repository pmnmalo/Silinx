// VHDL's slices: their width when their bounds come from signals or variables (#9734), and their own index range (#9735).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outW, vhd } from './lang-util.js';

test('#9734 a slice whose bounds come from a signal or a variable has the width they say, whatever their first values', () => {
  for (const init of ['', ' := "001"']) {
    const r = outW(vhd(`
    q <= u(to_integer(k) + 3 downto to_integer(k)); p <= "0000" & u(to_integer(k) + 3 downto to_integer(k));
    process variable n : integer range 0 to 7 := 0; variable x : std_logic_vector(7 downto 0) := x"00"; begin
      k <= "010"; wait for 1 ns; report to_string(q) & " " & to_string(p);
      n := 3; x(n downto 0) := u(n + 1 downto 1); report to_string(x);
      x := x"00"; x(to_integer(k) - 1 downto 0) := u(to_integer(k) + 5 downto 6); report to_string(x);
      w <= u(to_integer(k) + 1 downto to_integer(k)) & u(to_integer(k) + 5 downto to_integer(k) + 4); wait for 1 ns; report to_string(w); wait;
    end process;`, `signal k : unsigned(2 downto 0)${init}; signal u : std_logic_vector(7 downto 0) := "10110101"; signal q, w : std_logic_vector(3 downto 0); signal p : std_logic_vector(7 downto 0);`));
    assert.deepEqual(r, ['1101 00001101', '00001010', '00000010', '0110'], init);
  }
});

test('#9735 a slice of a slice, and a bit of one, by the first slice\'s own range, read and written, downto and to', () => {
  const r = outW(vhd(`
    process
      variable a : std_logic_vector(15 downto 0) := x"1234"; variable b : std_logic_vector(0 to 15) := x"1234"; variable q : std_logic_vector(15 downto 0) := x"0000";
      function low(v : std_logic_vector) return integer is begin return v'low; end function;
      function top(v : std_logic_vector) return std_logic is begin return v(v'left); end function;
    begin
      report to_hstring(a(11 downto 4)(7 downto 4)) & to_hstring(a(11 downto 4)(11 downto 8)) & to_hstring(a(11 downto 0)(7 downto 4)) & to_hstring(b(4 to 11)(8 to 11));
      report std_logic'image(a(11 downto 4)(9)) & std_logic'image(a(11 downto 4)(8)) & std_logic'image(b(4 to 11)(6)) & std_logic'image(b(4 to 11)(5));
      q(11 downto 4)(7 downto 4) := x"F"; q(15 downto 12)(13) := '1'; report to_hstring(q);
      report integer'image(low(a(11 downto 4))) & std_logic'image(top(a(9 downto 4))) & std_logic'image(top(a(8 downto 4)));
      wait;
    end process;`));
  assert.deepEqual(r, ['3233', "'1''0''1''0'", '20F0', "4'1''0'"]);
});

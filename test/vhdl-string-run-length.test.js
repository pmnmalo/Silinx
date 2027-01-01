// A VHDL string whose length is known only as it runs (#12171): a subprogram's variable or constant of its parameter's length, string(1 to
// x'length), was refused, 'expression is not constant'. The values are GHDL 6.1.0's (--std=93).
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

const said = text => {
  const sources = [{ path: 't.vhd', lang: 'vhdl', text }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(d => d.message), []);
  const r = simulate(sources, 't', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.map(l => `${l.kind === 'note' ? '' : `${l.kind}: `}${l.text.trim().replace(/ \(in .*/, '')}`);
};

test("#12171 a copy, a reversal, a padding, a change of case, of actuals of several lengths", () => {
  assert.deepEqual(said(`entity t is end;
architecture a of t is
function copy(x : string) return string is variable r : string(1 to x'length); begin r := x; return r; end;
function rev(x : string) return string is variable r : string(1 to x'length); alias y : string(1 to x'length) is x; begin for i in x'range loop r(x'right - (i - x'left)) := x(i); end loop; return r; end;
function pad(x : string; n : integer) return string is variable r : string(1 to n) := (others => '.'); begin r(1 to x'length) := x; return r; end;
function up(x : string) return string is variable r : string(1 to x'length); constant k : string(1 to x'length) := x; variable z : string(1 to x'length) := x; begin for i in r'range loop if k(i) >= 'a' and k(i) <= 'z' then r(i) := character'val(character'pos(k(i)) - 32); else r(i) := k(i); end if; end loop; return r & z; end;
begin process variable s : string(1 to 3) := "abc"; variable n : integer := 7; begin
report copy("xyz"); report copy(s); report copy(s & "de"); report copy(s(2 to 3)); report copy(copy("q")); report copy("");
report rev("xyz"); report pad("ab", 5); report pad(s, 7); report up("a1b"); report "z"; wait; end process; end;`), ['xyz', 'abc', 'abcde', 'bc', 'q', '', 'zyx', 'ab...', 'abc....', 'A1Ba1b', 'z']);
});

test("#12171 of a slice whose bounds are known as it runs, of an image, twice the length", () => {
  assert.deepEqual(said(`entity t is end;
architecture a of t is function copy(x : string) return string is variable r : string(1 to x'length); begin assert r'length = x'length report "l"; r := x; return r; end;
function two(x : string) return string is variable r : string(1 to 2 * x'length); begin r(1 to x'length) := x; r(x'length + 1 to r'right) := x; return r; end;
function pad(x : string; n : integer) return string is variable r : string(1 to n) := (others => '.'); begin r(1 to x'length) := x; return r; end;
begin process variable s : string(1 to 6) := "ABCDEF"; variable n : integer := 3; begin report copy(s(1 to n)); report copy(s(n to 5)); report two(s(n to n + 1)); report copy(integer'image(n * 100)); report two(integer'image(n)); report pad("ab", n + 2); report two(boolean'image(n = 3)); wait; end process; end;`), ['ABC', 'CDE', 'CDCD', '300', '33', 'ab...', 'truetrue']);
});

test("#12171 in a function that calls itself, and in a procedure", () => {
  assert.deepEqual(said(`entity t is end;
architecture a of t is function rev(x : string) return string is alias y : string(1 to x'length) is x; begin if x'length <= 1 then return x; end if; return rev(y(2 to y'right)) & y(1); end;
procedure p(x : in string; y : out string) is variable r : string(1 to x'length); begin for i in r'range loop r(r'length + 1 - i) := x(i); end loop; y := r; end;
begin process variable s : string(1 to 4); begin report rev("abcdefgh"); p("wxyz", s); report s; wait; end process; end;`), ['hgfedcba', 'zyxw']);
});

test("#12171 its range, its aggregates, a nested procedure, in a package", () => {
  assert.deepEqual(said(`package p is function pad(x : string; n : natural) return string; end;
package body p is function pad(x : string; n : natural) return string is variable r : string(1 to n) := (1 => '<', others => ' '); variable u : string(x'range) := x;
 procedure put(i : integer; c : character) is begin r(i) := c; r(n) := '>'; end; begin for i in x'range loop put(i + 1, u(i)); end loop; for i in u'reverse_range loop u(i) := '-'; end loop; r(2 to 1) := ""; return r & u; end; end;
entity t is end;
architecture a of t is function z(n : natural) return string is variable r : string(1 to n); begin r := (others => '0'); r(1) := 'a'; r := r(2 to n) & r(1); return r; end;
constant m : string(1 to 4) := z(4);
begin process variable n : integer := 5; begin report work.p.pad("ab", n); report m; report z(n) & z(1); wait; end process; end;`), ['<ab >--', '000a', '0000aa']);
});

test("#12171 in a constant's value, and compared", () => {
  assert.deepEqual(said(`library ieee; use ieee.std_logic_1164.all;
entity t is port (q : out std_logic_vector(7 downto 0)); end;
architecture a of t is function up(x : string) return string is variable r : string(1 to x'length); begin for i in x'range loop r(i) := character'val(character'pos(x(i)) + 1); end loop; return r; end;
constant k : string := up("HAL"); constant c : string(1 to 3) := up("abc"); begin q <= x"49" when k = "IBM" else x"00"; process begin report k & c & up(up(k)); wait; end process; end;`), ['IBMbcdKDO']);
});

test("#12171 given to another subprogram, copied, compared, its attributes", () => {
  assert.deepEqual(said(`entity t is end;
architecture a of t is procedure p(x : in string; y : out string) is variable r : string(1 to x'length) := x; begin r(1) := '*'; y := r; end;
function f(x : string) return string is variable r, z : string(1 to x'length); variable b : boolean; begin p(x, r); z := r; b := z = r; return z & boolean'image(b) & integer'image(r'right) & integer'image(r'low); end;
begin process variable n : integer := 2; variable s : string(1 to 5) := "hello"; begin report f("abc"); report f(s(n to 4)); wait; end process; end;`), ['*bctrue31', '*lltrue31']);
});

test('#12171 a value of another length, and what is not taken', () => {
  assert.equal(said(`entity t is end;
architecture a of t is function copy(x : string) return string is variable r : string(1 to x'length + 1); begin r := x; return r; end; begin process begin report copy("abc"); wait; end process; end;`)[0], 'error: a string of length 3 given to a slice of 4');
  const bad = d => {
    const text = `entity t is end;\narchitecture a of t is function f(x : string) return integer is\n${d}\nbegin return 1; end; begin process begin report integer'image(f("ab")); wait; end process; end;`;
    return hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text }], lint: false }).diags.map(x => `${x.line}: ${x.message}`);
  };
  assert.deepEqual(bad("variable r : string(x'length downto 1);"), ['4: expression is not constant']);
  assert.deepEqual(bad("variable r : string(1 to x'length) := (1 => 'a');"), ['3: a string aggregate of a length known only as it runs needs others']);
});

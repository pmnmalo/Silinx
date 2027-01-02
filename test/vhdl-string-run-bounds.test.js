// A slice of a VHDL string whose bounds are known only as it runs (#12182): s(n to 5) given to a parameter with no bounds keeps them, where
// it was numbered from 1. IEEE 1076-1993 2.1.1, 3.2.1, 6.5. The expected values are GHDL's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';

const sources = text => [{ path: 't.vhd', lang: 'vhdl', text }];
function run(text) {
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: sources(text), lint: false }).diags.map(d => d.message), []);
  const r = simulate(sources(text), 't', { until: 1e7 });
  assert.deepEqual((r.errors ?? []).map(e => e.message), []);
  return r.sim.log.map(l => `${l.kind === 'note' ? '' : `${l.kind} `}${l.text.trim()}`);
}

const CASES = [
  ["bounds known as it runs, upwards and downwards: the attributes, loops over the range, an index, a slice", `entity t is end;
architecture a of t is function f(x : string) return string is begin return integer'image(x'left) & " " & integer'image(x'right) & " " & integer'image(x'low) & " " & integer'image(x'high) & " " & integer'image(x'length) & " " & boolean'image(x'ascending) & x(x'left) & x(x'right); end;
procedure p(x : string) is begin report x(4) & ""; for i in x'range loop report integer'image(i) & x(i); end loop; for i in x'reverse_range loop report integer'image(i) & x(i); end loop; end;
function up(x : string) return string is begin return x(4 to 5); end; function dn(x : string) return string is begin return x(6 downto 5); end;
begin process variable s : string(1 to 6) := "ABCDEF"; variable d : string(9 downto 4) := "ABCDEF"; variable n : integer := 3; begin report f(s(n to 5)); report f(d(n + 4 downto 5)); report f(s(n to n)); report f(s); report f("xy"); report f(d); p(s(n to 5)); p(d(n + 4 downto 4)); report up(s(n to 6)); report dn(d(n + 4 downto 4)); n := 2; report f(s(n to 5)); wait; end process; end;`,
    ["3 5 3 5 3 trueCE", "7 5 5 7 3 falseCE", "3 3 3 3 1 trueCC", "1 6 1 6 6 trueAF", "1 2 1 2 2 truexy", "9 4 4 9 6 falseAF", "D", "3C", "4D", "5E", "5E", "4D", "3C", "F", "7C", "6D", "5E", "4F", "4F", "5E", "6D", "7C", "DE", "DE", "2 5 2 5 4 trueBE"]],
  ["passed on to another function, a slice of the parameter, a constant of it, a recursion", `entity t is end;
architecture a of t is function g(x : string) return integer is begin return x'left * 100 + x'right * 10 + x'length; end;
function f(x : string) return integer is constant k : string := x; begin return g(x) * 1000 + g(x(x'left + 1 to x'right)) * 1 + g(k) - g(x); end;
function r(x : string) return string is begin if x'length <= 1 then return x; end if; return r(x(x'left + 1 to x'right)) & x(x'left); end;
begin process variable s : string(1 to 6) := "ABCDEF"; variable n : integer := 3; begin report integer'image(f(s(n to 5))); report integer'image(f(s(n - 1 to 5))); report integer'image(f(s)); report r(s(n to 6)); report r(s); report r("xyz"); wait; end process; end;`,
    ["353452", "254353", "166265", "FEDC", "FEDCBA", "zyx"]],
  ["variables string(x'range) and string(1 to x'length), an alias from 1", `entity t is end;
architecture a of t is function a1(x : string) return string is alias y : string(1 to x'length) is x; variable r : string(1 to x'length); begin for i in y'range loop r(y'length + 1 - i) := y(i); end loop; return r & integer'image(y'left); end;
function b1(x : string) return string is variable r : string(x'range); variable q : string(x'range) := x; begin for i in r'range loop r(i) := x(i); end loop; r(4) := '*'; q := r; q(q'left) := '<'; return r & q & integer'image(r'left) & integer'image(r'right) & q(q'left to 4); end;
function c1(x : string) return string is variable r : string(1 to x'length) := x; variable z : string(x'range) := (others => '.'); begin r(1) := 'Z'; z(4) := x(4); return r & z & integer'image(r'left); end;
begin process variable s : string(1 to 6) := "ABCDEF"; variable n : integer := 3; begin report a1(s(n to 6)); report a1(s); report b1(s(n to 5)); report b1(s); report c1(s(n to 6)); report c1("abcd"); wait; end process; end;`,
    ["FEDC1", "FEDCBA1", "C*E<*E35<*", "ABC*EF<BC*EF16<BC*", "ZDEF.D..1", "Zbcd...d1"]],
  ["out and inout parameters", `entity t is end;
architecture a of t is procedure w(x : out string) is begin x(x'left) := '1'; x(4) := '2'; end; procedure v(x : inout string) is begin x(x'left) := x(x'right); for i in x'range loop if x(i) = 'D' then x(i) := '!'; end if; end loop; end; procedure z(x : out string) is begin for i in x'range loop x(i) := '-'; end loop; end;
begin process variable s : string(1 to 6) := "ABCDEF"; variable n : integer := 3; begin w(s(n to 5)); report s; s := "ABCDEF"; v(s(n to 6)); report s; z(s(n to 4)); report s; wait; end process; end;`,
    ["AB12EF", "ABF!EF", "AB--EF"]],
  ["a signal's slice, a record's, an array's, in a loop, with a default", `entity t is end;
architecture a of t is type r is record s : string(1 to 6); k : integer; end record; type m is array (1 to 2) of string(1 to 6);
function f(x : string; y : string := "ab") return string is begin return integer'image(x'left) & x(x'right) & integer'image(x'right) & integer'image(y'left) & y(y'right); end;
function same(x : string) return string is begin return x; end;
procedure inner(x : out string) is begin x(x'right) := '#'; end; procedure outer(x : inout string) is begin inner(x); x(x'left) := '%'; inner(x(x'left + 1 to x'right - 1)); end;
signal g : string(1 to 6) := "GHIJKL"; begin process variable v : r := ("ABCDEF", 3); variable a : m := ("abcdef", "uvwxyz"); variable n : integer := 3; variable s : string(1 to 6) := "ABCDEF"; begin
report f(g(n to 5)); report f(v.s(v.k to 5), v.s(n - 1 to n)); report f(a(2)(n to n + 2)); for i in 1 to 3 loop report f(s(i to 6 - i), s(i to i)); end loop; report f(s(n to 5)(4 to 5)); report f(s(n to 5)(n + 1 to 5)); report same(s(n to 5)) & same(g(n to 4)); outer(s(n to 6)); report s; outer(v.s(v.k - 1 to 5)); report v.s; g(n to 4) <= s(n - 2 to 2); wait for 1 ns; report g; wait; end process; end;`,
    ["3K51b", "3E52C", "3y51b", "1E51A", "2D42B", "3C33C", "4E51b", "4E51b", "CDEIJ", "AB%D##", "A%C##F", "GHABKL"]],
  ["descending: an out parameter, and variables of the range and the reverse range", `entity t is end;
architecture a of t is procedure w(x : out string) is begin x(x'left) := '1'; x(x'right) := '2'; x(6) := '3'; end; function b(x : string) return string is variable r : string(x'range) := x; variable q : string(x'reverse_range) := x; begin r(6) := '*'; q(6) := '*'; return r & q & integer'image(q'left) & boolean'image(q'ascending) & r(7 downto 6) & q(5 to 6); end;
begin process variable d : string(9 downto 4) := "ABCDEF"; variable n : integer := 7; begin w(d(n downto 5)); report d; report b(d(n downto 4)); report b(d); wait; end process; end;`,
    ["AB132F", "1*2F13*F4true1*3*", "AB1*2FAB*32F4true1*B*"]],
];
for (const [name, text, want] of CASES) test(`#12182 ${name}`, () => assert.deepEqual(run(text), want));

test('#12182 compared, joined, and a null slice: its left bound, no character', () => {
  assert.deepEqual(run(`entity t is end;
architecture a of t is function f(x : string) return string is begin return integer'image(x'left) & " " & integer'image(x'length); end;
begin process variable s : string(1 to 6) := "ABCDEF"; variable n : integer := 3; begin
  assert s(n to 5) = "CDE" and "CDE" = s(n to 5) and s(n to 5) /= s(1 to 3) report "a";
  report f(s(n + 1 to n)); report f(s(n to 4) & "x"); wait; end process; end;`), ['4 0', '1 3']);
});

test('#12182 an index outside the bounds of the slice stops the simulation', () => {
  assert.deepEqual(run(`entity t is end;
architecture a of t is function f(x : string) return string is begin return x(1) & ""; end; begin process variable s : string(1 to 6) := "ABCDEF"; variable n : integer := 3; begin report f(s(n to 5)); wait; end process; end;`), ['error index 1 out of range for a string of length 3 (in t/process_2)', 'simulation finished ($error) at 0 ns']);
});

test('#12182 a subprogram that calls itself on a part of its string, or on a string of its own, has the bounds of each call', () => {
  assert.deepEqual(run(`entity t is end;
architecture a of t is function f(x : string) return string is begin if x'length <= 1 then return integer'image(x'left) & x; end if; return integer'image(x'left) & x(x'right) & f(x(x'left + 1 to x'right)); end;
function e(x : string; i : integer) return string is variable z : string(9 downto 7) := "xyz"; begin if i = 0 then return integer'image(x'left) & x(x'left) & x(8); end if; return e(z, i - 1); end;
function dw(x : string) return string is begin if x = "" then return "."; end if; return integer'image(x'left) & x(x'left) & dw(x(x'left - 1 downto x'right)); end;
begin process constant k : string(1 to 6) := "ABCDEF"; constant z : string(6 downto 1) := "ABCDEF"; begin report f(k(3 to 5)); report e(k(3 to 6), 1); report dw(z(5 downto 3)); wait; end process; end;`),
    ["3E4E5E", "9xy", "5B4C3D."]);
});

test('#12182 a subprogram that calls itself on a part of a descending string', () => {
  assert.deepEqual(run(`entity t is end;
architecture a of t is function f(x : string) return string is begin if x'length <= 1 then return x; end if; return f(x(x'left - 1 downto x'right)) & x(x'left); end;
begin process constant d : string(6 downto 1) := "ABCDEF"; begin report f(d(5 downto 2)); report f(d(6 downto 1)); report f(d); wait; end process; end;`),
    ["EDCB", "FEDCBA", "FEDCBA"]);
});

test('#12182 the bounds of a null slice are those it is written with', () => {
  assert.deepEqual(run(`entity t is end;
architecture a of t is function f(x : string) return string is begin return integer'image(x'left) & " " & integer'image(x'right) & " " & integer'image(x'length) & " " & integer'image(x'low) & " " & integer'image(x'high); end;
begin process variable s : string(1 to 8) := "abcdefgh"; variable n : integer := 3; variable d : string(8 downto 1) := "abcdefgh"; begin report f(s(6 to n)); report f(s(6 to 5)); report f(s(6 to 3)); report f(d(2 downto n)); report f(d(n - 1 downto 6)); wait; end process; end;`),
    ["6 3 0 6 3", "6 5 0 6 5", "6 3 0 6 3", "2 3 0 3 2", "2 6 0 6 2"]);
});

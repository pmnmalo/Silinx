// VHDL-2008's arrays and records whose elements have no bounds of their own (#11966; IEEE 1076-2008, 5.3.2 and 5.3.3): signal x : m(0 to 1)(3 downto 0);
// each element had one bit, with no message, in the simulation and in the circuit. Each form's values are GHDL 6.1.0's (--std=08), not our own: at 1 ns,
// and at 2 ns with other inputs; then the netlist of a whole synthesis does as the simulation. What GHDL refuses is an error here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { translateSource } from '../core/translate.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { diffSynth } from './diff-synth.js';
import { outW } from './lang-util.js';

const M = 'type m is array (natural range <>) of std_logic_vector; ', R = 'type r is record d : std_logic_vector; e : std_logic; end record; ';
// (indexed by an enumeration that shares its literals with another, #11944)
const ME = `type e1 is (idle, run, done); type e2 is (stop, idle, done); type me is array (e2 range <>) of std_logic_vector; ${M}`;
// (the same types in a package, and entities with ports and generics of them)
const PK=`library ieee; use ieee.std_logic_1164.all;\npackage pk is type m is array (natural range <>) of std_logic_vector; type r is record d : std_logic_vector; e : std_logic; end record; subtype b2 is m(open)(3 downto 0);
function fx(a : m) return std_logic_vector; end package;\npackage body pk is function fx(a : m) return std_logic_vector is variable t : std_logic_vector(a(a'low)'length - 1 downto 0) := (others => '0'); begin for i in a'range loop t := t xor a(i); end loop; return t; end; end package body;\n`;
const SUB=PK+`library ieee; use ieee.std_logic_1164.all; use work.pk.all;\nentity sub is port (i : in m; o : out m); end;\narchitecture a of sub is begin g : for k in i'range generate o(k) <= not i(k); end generate; end;
library ieee; use ieee.std_logic_1164.all; use work.pk.all;\nentity rec is port (i : in r; o : out r); end;\narchitecture a of rec is begin o.d <= not i.d; o.e <= i.e; end;
library ieee; use ieee.std_logic_1164.all; use work.pk.all;\nentity gn is generic (c : m := ("0001", "0010")); port (o : out std_logic_vector(7 downto 0)); end;\narchitecture a of gn is begin o <= c(0) & c(1); end;
library ieee; use ieee.std_logic_1164.all; use work.pk.all;\nentity fixed is port (i : in m(0 to 1)(3 downto 0); o : out m(0 to 1)(3 downto 0)); end;\narchitecture a of fixed is begin o <= (i(1), i(0)); end;\n`;
// [what it is, its declarations, its statements, the vector read, its value at 1 ns and at 2 ns (GHDL's)]
const TAKEN = [
  ['issue array', `${M}signal x : m(0 to 1)(3 downto 0);`, 'x(0) <= v; x(1) <= h;', 'x(0) & x(1)', '10100111 00111101'],
  ['issue record', `${R}signal y : r(d(1 downto 0));`, 'y.d <= v(1 downto 0); y.e <= b;', 'y.d & y.e', '101 110'],
  ['length attr', `${M}signal x : m(0 to 1)(3 downto 0); signal z : std_logic_vector(7 downto 0);`, "x(0) <= v; x(1) <= h; z <= std_logic_vector(to_unsigned(x(0)'length + 16 * x'length, 8));", 'z', '00100100 00100100'],
  ['whole aggregate', `${M}signal x : m(0 to 1)(3 downto 0);`, 'x <= (v, h);', 'x(0) & x(1)', '10100111 00111101'],
  ['others', `${M}signal x : m(0 to 1)(3 downto 0);`, 'x <= (others => v);', 'x(0) & x(1)', '10101010 00110011'],
  ['initial', `${M}signal x : m(0 to 1)(3 downto 0) := ("1100", "0101");`, '', 'x(0) & x(1)', '11000101 11000101'],
  ['ascending', `${M}signal x : m(1 downto 0)(0 to 3);`, 'x(0) <= v; x(1) <= h;', 'x(1)(0 to 1) & x(0)', '011010 110011'],
  ['bit write', `${M}signal x : m(0 to 1)(3 downto 0) := (others => (others => '0'));`, 'x(0)(2) <= b; x(1)(1 downto 0) <= v(3 downto 2);', 'x(0) & x(1)', '01000010 00000000'],
  ['subtype whole', `${M}subtype s is m(0 to 1)(3 downto 0); signal x : s;`, 'x <= (h, v);', 'x(0) & x(1)', '01111010 11010011'],
  ['subtype elem open', `${M}subtype s is m(open)(3 downto 0); signal x : s(0 to 1);`, 'x <= (h, v);', 'x(0) & x(1)', '01111010 11010011'],
  ['subtype index', `${M}subtype s is m(0 to 1); signal x : s(open)(3 downto 0);`, 'x <= (h, v);', 'x(0) & x(1)', '01111010 11010011'],
  ['constrained index', 'type m is array (0 to 1) of std_logic_vector; signal x : m(open)(3 downto 0);', 'x <= (h, v);', 'x(0) & x(1)', '01111010 11010011'],
  ['unsigned', 'type m is array (natural range <>) of unsigned; signal x : m(0 to 1)(3 downto 0); signal z : std_logic_vector(3 downto 0);', 'x(0) <= unsigned(v); x(1) <= x(0) + 1; z <= std_logic_vector(x(1));', 'z', '1011 0100'],
  ['signed', 'type m is array (natural range <>) of signed; signal x : m(0 to 1)(3 downto 0); signal z : std_logic_vector(7 downto 0);', 'x(0) <= signed(v); z <= std_logic_vector(resize(x(0), 8));', 'z', '11111010 00000011'],
  ['constant', `${M}constant c : m(0 to 1)(3 downto 0) := ("0011", "1100");`, '', 'c(0) & c(1)', '00111100 00111100'],
  ['constant open', `${M}constant c : m := ("0011", "1100");`, '', 'c(0) & c(1)', '00111100 00111100'],
  ['constant elem open', `${M}constant c : m(0 to 1) := ("0011", "1100");`, '', 'c(0) & c(1)', '00111100 00111100'],
  ['constant index open', `${M}constant c : m(open)(3 downto 0) := ("0011", "1100");`, '', 'c(0) & c(1)', '00111100 00111100'],
  ['record two', 'type r is record d, f : std_logic_vector; e : std_logic; end record; signal y : r(d(1 downto 0), f(0 to 2));', 'y.d <= v(1 downto 0); y.f <= h(2 downto 0); y.e <= b;', 'y.d & y.f & y.e', '101111 111010'],
  ['record aggregate', `${R}signal y : r(d(3 downto 0));`, 'y <= (d => v, e => b);', 'y.d & y.e', '10101 00110'],
  ['record subtype', `${R}subtype s is r(d(3 downto 0)); signal y : s;`, 'y <= (v, b);', 'y.d & y.e', '10101 00110'],
  ['record constant', `${R}constant c : r := (d => "0011", e => '1');`, '', 'c.d & c.e', '00111 00111'],
  ['record constant constrained', `${R}constant c : r(d(3 downto 0)) := (d => "0011", e => '1');`, '', 'c.d & c.e', '00111 00111'],
  ['array of records', `${R}type a is array (natural range <>) of r; signal x : a(0 to 1)(d(3 downto 0));`, 'x(0) <= (v, b); x(1) <= (h, not b);', 'x(0).d & x(0).e & x(1).d & x(1).e', '1010101110 0011011011'],
  ['record of arrays', `${M}type q is record g : m; e : std_logic; end record; signal x : q(g(0 to 1)(3 downto 0));`, 'x.g(0) <= v; x.g(1) <= h; x.e <= b;', 'x.g(0) & x.g(1) & x.e', '101001111 001111010'],
  ['record of records', `${R}type q is record g : r; e : std_logic; end record; signal x : q(g(d(3 downto 0)));`, 'x.g.d <= v; x.g.e <= b; x.e <= not b;', 'x.g.d & x.g.e & x.e', '101010 001101'],
  ['three levels', `${M}type a is array (natural range <>) of m; signal x : a(0 to 1)(0 to 1)(1 downto 0);`, 'x(0)(0) <= v(1 downto 0); x(0)(1) <= v(3 downto 2); x(1) <= (h(1 downto 0), h(3 downto 2));', 'x(0)(0) & x(0)(1) & x(1)(0) & x(1)(1)', '10101101 11000111'],
  ['param array', `${M}signal x : m(0 to 1)(3 downto 0); function f(a : m) return std_logic_vector is begin return a(a'left) xor a(a'right); end; signal z : std_logic_vector(3 downto 0);`, 'x <= (v, h); z <= f(x);', 'z', '1101 1110'],
  ['param length', `${M}signal x : m(0 to 1)(3 downto 0); function f(a : m) return integer is begin return a(0)'length; end; signal z : std_logic_vector(3 downto 0);`, 'x <= (v, h); z <= std_logic_vector(to_unsigned(f(x), 4));', 'z', '0100 0100'],
  ['param loop', `${M}signal x : m(0 to 2)(3 downto 0); function f(a : m) return std_logic_vector is variable t : std_logic_vector(a(a'low)'range) := (others => '0'); begin for i in a'range loop t := t xor a(i); end loop; return t; end; signal z : std_logic_vector(3 downto 0);`, 'x <= (v, h, "0001"); z <= f(x);', 'z', '1100 1111'],
  ['param record', `${R}signal y : r(d(3 downto 0)); function f(a : r) return std_logic_vector is begin return a.d & a.e; end; signal z : std_logic_vector(4 downto 0);`, 'y <= (v, b); z <= f(y);', 'z', '10101 00110'],
  ['param constrained elem', `${M}signal x : m(0 to 1)(3 downto 0); function f(a : m(open)(3 downto 0)) return std_logic_vector is begin return a(0) and a(1); end; signal z : std_logic_vector(3 downto 0);`, 'x <= (v, h); z <= f(x);', 'z', '0010 0001'],
  ['return', `${M}signal x : m(0 to 1)(3 downto 0); function f(a, c : std_logic_vector(3 downto 0)) return m is begin return (c, a); end;`, 'x <= f(v, h);', 'x(0) & x(1)', '01111010 11010011'],
  ['return variable', `${M}signal x : m(0 to 1)(3 downto 0); function f(a, c : std_logic_vector(3 downto 0)) return m is variable t : m(0 to 1)(3 downto 0); begin t(0) := c; t(1) := a; return t; end;`, 'x <= f(v, h);', 'x(0) & x(1)', '01111010 11010011'],
  ['return record', `${R}signal y : r(d(3 downto 0)); function f(a : std_logic_vector(3 downto 0)) return r is variable t : r(d(3 downto 0)); begin t.d := not a; t.e := a(0); return t; end;`, 'y <= f(v);', 'y.d & y.e', '01010 11001'],
  ['variable', `${M}signal z : std_logic_vector(7 downto 0);`, 'process (all) variable t : m(0 to 1)(3 downto 0); begin t(1) := v; t(0) := h; z <= t(0) & t(1); end process;', 'z', '01111010 11010011'],
  ['variable index', `${M}signal x : m(0 to 3)(3 downto 0); signal z : std_logic_vector(3 downto 0);`, 'x <= (v, h, not v, not h); process (all) begin z <= x(to_integer(unsigned(v(1 downto 0)))); end process;', 'z', '0101 0010'],
  ['generate', `${M}signal x : m(0 to 3)(1 downto 0);`, 'g : for i in 0 to 3 generate x(i) <= v(i) & h(i); end generate;', 'x(0) & x(1) & x(2) & x(3)', '01110110 11100101'],
  ['assign whole', `${M}signal x, y : m(0 to 1)(3 downto 0);`, 'x <= (v, h); y <= x;', 'y(0) & y(1)', '10100111 00111101'],
  ['array slice', `${M}signal x : m(0 to 3)(3 downto 0); signal y : m(0 to 1)(3 downto 0);`, 'x <= (v, h, not v, not h); y <= x(1 to 2);', 'y(0) & y(1)', '01110101 11011100'],
  ['array concat', `${M}signal x, y : m(0 to 1)(3 downto 0);`, 'x <= (v, h); y <= x(1) & x(0);', 'y(0) & y(1)', '01111010 11010011'],
  ['array equal', `${M}signal x, y : m(0 to 1)(3 downto 0); signal z : std_logic_vector(0 downto 0);`, `x <= (v, h); y <= (v, x"7"); z(0) <= '1' when x = y else '0';`, 'z', '1 0'],
  ['range attr', `${M}signal x : m(0 to 1)(v'range);`, 'x <= (v, h);', 'x(0) & x(1)', '10100111 00111101'],
  ['constant length', `constant N : integer := 3; ${M}signal x : m(0 to N - 2)(N downto 0);`, 'x <= (v, h);', 'x(0) & x(1)', '10100111 00111101'],
  ['multi index', 'type m is array (natural range <>, natural range <>) of std_logic_vector; signal x : m(0 to 1, 0 to 1)(1 downto 0);', 'x(0,0) <= v(1 downto 0); x(0,1) <= v(3 downto 2); x(1,0) <= h(1 downto 0); x(1,1) <= h(3 downto 2);', 'x(0,0) & x(0,1) & x(1,0) & x(1,1)', '10101101 11000111'],
  ['two lengths', `${M}signal x : m(0 to 1)(3 downto 0); signal y : m(0 to 1)(1 downto 0); function f(a : m) return std_logic_vector is begin return a(0) & a(1); end; signal z : std_logic_vector(11 downto 0);`, 'x <= (v, h); y <= (v(1 downto 0), h(1 downto 0)); z <= f(x) & f(y);', 'z', '101001111011 001111011101'],
  ['two lengths int', `${M}signal x : m(0 to 1)(3 downto 0); signal y : m(0 to 1)(1 downto 0); function f(a : m) return integer is begin return a(0)'length; end; signal z : std_logic_vector(7 downto 0);`, 'x <= (v, h); y <= (v(1 downto 0), h(1 downto 0)); z <= std_logic_vector(to_unsigned(f(x) * 16 + f(y), 8));', 'z', '01000010 01000010'],
  ['two record lengths', `${R}signal x : r(d(3 downto 0)); signal y : r(d(1 downto 0)); function f(a : r) return integer is begin return a.d'length; end; signal z : std_logic_vector(7 downto 0);`, 'x <= (v, b); y <= (v(1 downto 0), b); z <= std_logic_vector(to_unsigned(f(x) * 16 + f(y), 8));', 'z', '01000010 01000010'],
  ['procedure', `${M}signal x : m(0 to 1)(3 downto 0); procedure p(a : in m; signal o : out m) is begin for i in a'range loop o(i) <= not a(i); end loop; end; signal y : m(0 to 1)(3 downto 0);`, 'x <= (v, h); process (x) begin p(x, y); end process;', 'y(0) & y(1)', '01011000 11000010'],
  ['procedure variable', `${M}signal z : std_logic_vector(7 downto 0); procedure p(a : in std_logic_vector; o : out m) is begin for i in o'range loop o(i) := a; end loop; o(0) := not a; end;`, 'process (v) variable t : m(0 to 1)(3 downto 0); begin p(v, t); z <= t(0) & t(1); end process;', 'z', '01011010 11000011'],
  ['inout variable', `${R}signal z : std_logic_vector(4 downto 0); procedure p(o : inout r) is begin o.d := not o.d; o.e := o.d(0); end;`, 'process (all) variable t : r(d(3 downto 0)); begin t := (v, b); p(t); z <= t.d & t.e; end process;', 'z', '01011 11000'],
  ['alias', `${M}signal x : m(0 to 1)(3 downto 0); alias y : m(0 to 1)(3 downto 0) is x; alias w is x;`, 'x <= (v, h);', 'y(0) & w(1)', '10100111 00111101'],
  ['conversion', `${M}type n is array (natural range <>) of std_logic_vector; signal x : m(0 to 1)(3 downto 0); signal y : n(0 to 1)(3 downto 0);`, 'x <= (v, h); y <= n(x);', 'y(0) & y(1)', '10100111 00111101'],
  ['conversion self', `${M}signal x, y : m(0 to 1)(3 downto 0);`, 'x <= (v, h); y <= m(x);', 'y(0) & y(1)', '10100111 00111101'],
  ['qualified', `${M}signal y : m(0 to 1)(3 downto 0);`, "y <= m'(v, h);", 'y(0) & y(1)', '10100111 00111101'],
  ['qualified subtype', `${M}subtype s is m(0 to 1)(3 downto 0); signal y : s;`, "y <= s'(others => h);", 'y(0) & y(1)', '01110111 11011101'],
  ['function of aggregate', `${M}function f(a : m) return std_logic_vector is begin return a(0) & a(1); end; signal z : std_logic_vector(7 downto 0);`, 'z <= f((v, h));', 'z', '10100111 00111101'],
  ['function of record aggregate', `${R}function f(a : r) return std_logic_vector is begin return a.d & a.e; end; signal z : std_logic_vector(4 downto 0);`, 'z <= f((v, b));', 'z', '10101 00110'],
  ['record named aggregate', `${R}constant c : r := (e => '1', d => "0101");`, '', 'c.d & c.e', '01011 01011'],
  ['record of two arrays constant', 'type q is record a, b : std_logic_vector; end record; constant c : q := (a => "01", b => "1100");', '', 'c.a & c.b', '011100 011100'],
  ['constant of records', `${R}type a is array (natural range <>) of r; constant c : a := (("0101", '1'), ("0011", '0'));`, '', 'c(0).d & c(0).e & c(1).d & c(1).e', '0101100110 0101100110'],
  ['nested constant', `${M}type a is array (natural range <>) of m; constant c : a := (("01", "10"), ("11", "00"));`, '', 'c(0)(0) & c(0)(1) & c(1)(0) & c(1)(1)', '01101100 01101100'],
  ['constant from function', `${M}function f return m is begin return ("0001", "0111"); end; constant c : m := f;`, '', 'c(0) & c(1)', '00010111 00010111'],
  ['constant from constant', `${M}constant c : m := ("0001", "0111"); constant k : m := c;`, '', 'k(0) & k(1)', '00010111 00010111'],
  ['constant concat', `${M}constant c : m(0 to 1)(3 downto 0) := ("0001", "0111"); constant k : m := c & c;`, '', 'k(0) & k(3)', '00010111 00010111'],
  ['constant hex', `${M}constant c : m := (x"1", x"7");`, '', 'c(0) & c(1)', '00010111 00010111'],
  ['constant ranges', `${M}constant c : m(0 to 3) := (0 to 1 => "0001", others => "0111");`, '', 'c(0) & c(2)', '00010111 00010111'],
  ['record equal', `${R}signal x, y : r(d(3 downto 0)); signal z : std_logic_vector(0 downto 0);`, `x <= (v, b); y <= ("1010", '1'); z(0) <= '1' when x = y else '0';`, 'z', '1 0'],
  ['ports', 'signal x, y : m(0 to 1)(3 downto 0);', 'x <= (v, h); u1 : entity work.sub port map (x, y);', 'y(0) & y(1)', '01011000 11000010'],
  ['ports lengths', 'signal x, y : m(0 to 2)(1 downto 0);', 'x <= (v(1 downto 0), h(1 downto 0), v(3 downto 2)); u1 : entity work.sub port map (x, y);', 'y(0) & y(1) & y(2)', '010001 001011'],
  ['record ports', 'signal x, y : r(d(3 downto 0));', 'x <= (v, b); u1 : entity work.rec port map (x, y);', 'y.d & y.e', '01011 11000'],
  ['fixed ports', 'signal x, y : m(0 to 1)(3 downto 0);', 'x <= (v, h); u1 : entity work.fixed port map (x, y);', 'y(0) & y(1)', '01111010 11010011'],
  ['generic default', 'signal z : std_logic_vector(7 downto 0);', 'u1 : entity work.gn port map (z);', 'z', '00010010 00010010'],
  ['generic given', 'signal z : std_logic_vector(7 downto 0);', 'u1 : entity work.gn generic map (c => ("1000", "0100")) port map (z);', 'z', '10000100 10000100'],
  ['package function', 'signal x : b2(0 to 2); signal z : std_logic_vector(3 downto 0);', 'x <= (v, h, "0001"); z <= fx(x);', 'z', '1100 1111'],
  ['string elements', 'type m is array (natural range <>) of string; constant c : m(0 to 1)(1 to 2) := ("ab", "cd"); signal z : std_logic_vector(7 downto 0);', "z <= std_logic_vector(to_unsigned(character'pos(c(1)(2)), 8));", 'z', '01100100 01100100'],
  ['bit_vector elements', 'type m is array (natural range <>) of bit_vector; signal x : m(0 to 1)(3 downto 0);', 'x <= (to_bitvector(v), "0011");', 'to_stdlogicvector(x(0)) & to_stdlogicvector(x(1))', '10100011 00110011'],
  ['element down', `${M}signal x : m(1 downto 0)(3 downto 0);`, 'x <= (v, h);', 'x(1) & x(0)', '10100111 00111101'],
  ['constrained in function', `${M}signal x : m(0 to 1)(3 downto 0); function f(a : m) return std_logic_vector is variable t : m(a'range)(a(0)'range); begin t := a; t(0) := a(1); return t(0) & t(1); end; signal z : std_logic_vector(7 downto 0);`, 'x <= (v, h); z <= f(x);', 'z', '01110111 11011101'],
  ['index expr', `function n(i : integer) return integer is begin return i + 1; end; ${M}signal x : m(0 to n(0))(n(2) downto n(-1));`, 'x <= (v, h);', 'x(0) & x(1)', '10100111 00111101'],
  ['record index expr', `type t is array (0 to 1) of integer; constant k : t := (3, 0); ${R}signal x : r(d(k(0) downto k(1)));`, 'x <= (v, b);', 'x.d & x.e', '10101 00110'],
  ['indexed by a literal of two types', `${ME}signal x : me(stop to idle)(3 downto 0);`, 'x(idle) <= v; x(stop) <= h;', 'x(stop) & x(idle)', '01111010 11010011'],
  ['a constant by such choices', `${ME}constant c : me := (stop => "01", idle => "10");`, '', 'c(idle) & c(stop)', '1001 1001'],
  ['a subtype of it', `${ME}subtype s is me(open)(3 downto 0); signal x : s(idle to done);`, 'x <= (idle => v, others => h);', 'x(done) & x(idle)', '01111010 11010011'],
  ['slices of such arrays in an aggregate (#11965)', `${ME}signal x : m(0 to 3)(3 downto 0); signal y : m(0 to 1)(3 downto 0);`, 'y <= (v, h); x <= (y, y(1 to 1), v);', 'x(0) & x(1) & x(2) & x(3)', '1010011101111010 0011110111010011'],
];
const REFUSED = [
  ['no element length', `${M}signal x : m(0 to 1);`, 'x(0) <= v;', 'x(0)'],
  ['no field length', `${R}signal y : r;`, 'y.d <= v;', 'y.d'],
  ['no length at all', `${M}signal x : m;`, 'x(0) <= v;', 'x(0)'],
  ['vector two constraints', 'signal x : std_logic_vector(3 downto 0)(1 downto 0);', 'x <= v;', 'x'],
  ['constrained elem again', 'type m is array (natural range <>) of std_logic_vector(3 downto 0); signal x : m(0 to 1)(1 downto 0);', 'x <= (v, h);', 'x(0) & x(1)'],
  ['constrained field again', 'type r is record d : std_logic_vector(3 downto 0); end record; signal y : r(d(1 downto 0));', 'y.d <= v;', 'y.d'],
  ['unknown field', `${R}signal y : r(q(1 downto 0));`, 'y.e <= b;', 'y.d'],
  ['elements of two lengths', `${M}constant c : m := ("0011", "110");`, '', 'c(0) & c(1)'],
  ['assign other length', `${M}signal x : m(0 to 1)(3 downto 0); signal y : m(0 to 1)(1 downto 0);`, 'x <= (v, h); y <= x;', 'y(0) & y(1)'],
  ['assign record other length', `${R}signal x : r(d(3 downto 0)); signal y : r(d(1 downto 0));`, 'x <= (v, b); y <= x;', 'y.d & y.e'],
  ['variable open', `${M}signal z : std_logic_vector(3 downto 0);`, 'process (all) variable t : m(0 to 1); begin t(0) := v; z <= t(0); end process;', 'z'],
  ['port other length', 'signal x : m(0 to 1)(3 downto 0); signal y : m(0 to 1)(1 downto 0);', 'x <= (v, h); u1 : entity work.fixed port map (x, y);', 'y(0) & y(1)'],
  ['param elem length', `${M}signal x : m(0 to 1)(1 downto 0); function f(a : m(open)(3 downto 0)) return std_logic_vector is begin return a(0) and a(1); end; signal z : std_logic_vector(3 downto 0);`, 'x <= (v(1 downto 0), h(1 downto 0)); z <= f(x);', 'z'],
  ['return two lengths', `${M}signal x : m(0 to 1)(3 downto 0); function f(a : std_logic_vector) return m is begin if a(0) = '1' then return (a, a); end if; return (a & a, a & a); end;`, 'x <= f(v);', 'x(0) & x(1)'],
];
const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const packed = ([, decls, stmts]) => /work\.|\bfx\(/.test(decls + stmts);
const bench = (form) => `${packed(form) ? SUB : ''}${LIB}${packed(form) ? ' use work.pk.all;' : ''}\nentity tb is end;
architecture a of tb is
  signal v : std_logic_vector(3 downto 0) := "1010"; signal h : std_logic_vector(3 downto 0) := "0111"; signal u : std_logic_vector(0 to 3) := "1000"; signal b : std_logic := '1';
  function text(x : std_logic_vector) return string is alias a : std_logic_vector(1 to x'length) is x; variable r : string(1 to x'length);
  begin for i in a'range loop if a(i) = '1' then r(i) := '1'; elsif a(i) = '0' then r(i) := '0'; else r(i) := 'X'; end if; end loop; return r; end;
  ${form[1]}
begin
  ${form[2]}
  process begin
    wait for 1 ns; report text(${form[3]});
    v <= "0011"; u <= "0010"; h <= "1101"; b <= '0'; wait for 1 ns; report text(${form[3]}); wait;
  end process;
end;
`;
const said = (form) => elaborate(compile([{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: bench(form) }]), 'tb').diags.filter((m) => !/is not declared$/.test(m.message)).map((m) => `${m.severity}: ${m.message}`);

test('#11966 simulated: the values are GHDL\'s, with no warning', () => {
  for (const c of TAKEN) assert.deepEqual([c[0], ...outW(bench(c))], [c[0], ...c[4].split(' ')]);
});
test('#11966 what GHDL refuses is an error that says what to write', () => {
  assert.deepEqual(REFUSED.map((c) => [c[0], ...said(c)]), [
    ['no element length', "error: the elements of 'm' have no length here: give it, as in m(0 to 1)(7 downto 0)"],
    ['no field length', "error: the field 'd' of 'r' has no length here: give it, as in r(d(7 downto 0))"],
    ['no length at all', "error: unconstrained type 'm' needs an index range"],
    ['vector two constraints', 'error: bounds given to an element that is no array'],
    ['constrained elem again', 'error: bounds given to an array that has its own already'],
    ['constrained field again', 'error: bounds given to an array that has its own already'],
    ['unknown field', "error: record 'r' has no field 'q'"],
    ['elements of two lengths', "error: the elements that an aggregate gives 'm' are not of one length"],
    ['assign other length', "error: the target and what it is given have elements of two lengths"],
    ['assign record other length', "error: the target and what it is given have elements of two lengths"],
    ['variable open', "error: the elements of 'm' have no length here: give it, as in m(0 to 1)(7 downto 0)"],
    ['port other length', "error: the port 'o' and what it is given have elements of two lengths"],
    ['param elem length', "error: the parameter 'a' of 'f' and what it is given have elements of two lengths"],
    ['return two lengths', "error: 'f' returns no value whose elements' length is known, or values of two lengths: give its result a type with bounds, a subtype"],
  ]);
});
test('#11966 each message in Portuguese', () => {
  for (const c of REFUSED) for (const m of said(c)) assert.notEqual(hdlText(m.replace(/^\w+: /, '')), m.replace(/^\w+: /, ''), m);
  assert.equal(hdlText("the elements of 'm' have no length here: give it, as in m(0 to 1)(7 downto 0)"), "os elementos de 'm' não têm aqui comprimento: indique-o, como em m(0 to 1)(7 downto 0)");
  assert.equal(hdlText("the parameter 'a' of 'f' and what it is given have elements of two lengths"), "o parâmetro 'a' de 'f' e o que lhe é dado têm elementos de dois comprimentos");
  assert.equal(hdlText("the constant 'c': a length of 4 is wanted, and what it is given has 2"), "a constante 'c': é preciso um comprimento de 4, e o que lhe é dado tem 2");
  assert.equal(hdlText("the port 'o': an array of vectors against its value's direction is not supported"), "o porto 'o': um array de vetores contra a direção do seu valor não é suportado");
  assert.equal(hdlText("a constraint of a record's fields given to 'm', which is no record"), "limites para os campos de um registo dados a 'm', que não é um registo");
  assert.equal(hdlText("a range given to 'r', a record: write its fields' bounds, as in r(d(7 downto 0))"), "uma gama dada a 'r', um registo: escreva os limites dos seus campos, como em r(d(7 downto 0))");
  assert.equal(hdlText("'r' has no elements to give bounds to: it is a record"), "'r' não tem elementos a que dar limites: é um registo");
});

// the same, as a circuit
const circuit = (decls, set) => `${LIB}\nentity t is port (v, h : in std_logic_vector(3 downto 0); b : in std_logic; z : out std_logic_vector(7 downto 0)); end;
architecture a of t is ${decls} begin ${set} end;\n`;
const CIRCUITS = {
  'an array': [`${M}signal x : m(0 to 1)(3 downto 0);`, 'x(0) <= v; x(1) <= h; z <= x(1) & x(0);'],
  'a record': [`${R}signal x : r(d(6 downto 0));`, 'x.d <= v(2 downto 0) & h; x.e <= b; z <= x.e & x.d;'],
  'a subtype': [`${M}subtype s is m(open)(3 downto 0); signal x : s(0 to 1);`, 'x(0) <= v; x(1) <= not x(0); z <= x(0) & x(1);'],
  'a function of a table': [`${M}function f(a : m) return std_logic_vector is begin return a(0) xor a(1); end; constant c : m := ("0011", "0101");`, 'z <= (f(c) xor v) & h;'],
  "a record's constant": [`${R}constant c : r := (e => '1', d => "1001"); `, 'z <= (c.d xor v) & (h(3 downto 1) & (h(0) xor c.e));'],
  'a table': [`${M}constant c : m := (x"13", x"5A", x"C6", x"7F");`, 'z <= c(to_integer(unsigned(v(1 downto 0))));'],
  'registers': [`${M}signal x : m(0 to 1)(3 downto 0) := (others => (others => '0'));`, 'process (b) begin if rising_edge(b) then x(0) <= v; x(1) <= x(0); end if; end process; z <= x(1) & x(0);'],
};
test('#11966 synthesized: the netlist does as the simulation', { timeout: 300000 }, async () => {
  const got = [];
  for (const [name, form] of Object.entries(CIRCUITS)) {
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: circuit(...form) }], top: 't', sim: { cycles: 40 } });
    got.push([name, r.status, r.mismatch ?? null, (r.warnings ?? []).map((w) => w.replace(/ See .*/, '')).sort(), r.reason ?? null]);
  }
  const list = ['Warning: Replacing memory \\x with list of registers.'];   // (Yosys's, of any small array)
  assert.deepEqual(got, Object.keys(CIRCUITS).map((name) => [name, 'pass', null, ['an array', 'a subtype', 'registers'].includes(name) ? list : [], null]));
});
test('#11966 Check Syntax: no message where the elements have their bounds; the translation to Verilog refuses such a type', () => {
  for (const form of [CIRCUITS['an array'], CIRCUITS['a subtype']]) {
    const sources = [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: circuit(form[0], form[1].replace('v;', 'v and (b & b & b & b) and h;')) }], lib = compile(sources), d = elaborate(lib, 't');
    assert.deepEqual([...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true, sources })].map((m) => m.message), []);
    assert.deepEqual(translateSource(sources[0].text, { path: 't.vhd', to: 'verilog' }).errors.map((e) => e.message).slice(0, 1), ['an unconstrained vector here cannot be translated to Verilog']);
  }
});

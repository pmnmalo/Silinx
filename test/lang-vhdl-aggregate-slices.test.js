// VHDL-2008's aggregates of slices (#11965; IEEE 1076-2008, 9.3.3): `z <= (v, h);` gave each slice the place of one bit, with no
// message, in the simulation and in the circuit. Each form's values are GHDL 6.1.0's (--std=08), not our own: at 1 ns, and at 2 ns with
// other inputs; then the netlist of a whole synthesis does as the simulation. What GHDL refuses is an error here, VHDL-93 as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { hdlText } from '../web/js/i18n-hdl.js';
import { diffSynth } from './diff-synth.js';
import { outW } from './lang-util.js';

const Z8 = 'signal z : std_logic_vector(7 downto 0);', IMAGE = 'function im(n : integer) return std_logic_vector is begin return std_logic_vector(to_unsigned(n mod 16, 4)); end;';
const WORDS = 'type m is array (natural range <>) of std_logic_vector(3 downto 0); constant p : m(0 to 1) := ("0001", "0010"); constant pd : m(1 downto 0) := ("0100", "1000");';
// [what it is, its declarations, its statements, the vector read, its value at 1 ns and at 2 ns (GHDL's)]
const TAKEN = [
  ['two', `${Z8}`, 'z <= (v, h);', 'z', '10100111 00111101'],
  ["two, to", "signal z : std_logic_vector(0 to 7);", "z <= (v, h);", "z", '10100111 00111101'],
  ['ascending part', `${Z8}`, 'z <= (u, h);', 'z', '10000111 00101101'],
  ["ascending both", "signal z : std_logic_vector(0 to 7);", "z <= (u, h);", "z", '10000111 00101101'],
  ['bit slice bit', `${Z8}`, `z <= ('1', v, "01", b);`, 'z', '11010011 10011010'],
  ['slices', `${Z8}`, 'z <= (v(2 downto 1), h(3 downto 1), u(1 to 3));', 'z', '01011000 01110010'],
  ['elements of bits', `${Z8}`, 'z <= (v(3), v(2), v(1), v(0), h);', 'z', '10100111 00111101'],
  ['ranges', `${Z8}`, 'z <= (7 downto 4 => v, 3 downto 0 => h);', 'z', '10100111 00111101'],
  ['ranges, swapped', `${Z8}`, 'z <= (3 downto 0 => v, 7 downto 4 => h);', 'z', '01111010 11010011'],
  ["ranges, to", "signal z : std_logic_vector(0 to 7);", "z <= (0 to 3 => v, 4 to 7 => h);", "z", '10100111 00111101'],
  ['range against the direction', `${Z8}`, 'z <= (4 to 7 => v, 0 to 3 => h);', 'z', '10100111 00111101'],
  ['range and others', `${Z8}`, "z <= (7 downto 4 => v, others => '0');", 'z', '10100000 00110000'],
  ['range and index', `${Z8}`, "z <= (7 downto 4 => v, 3 => '1', 2 downto 0 => '0');", 'z', '10101000 00111000'],
  ['positional and others', `${Z8}`, "z <= (v, others => '1');", 'z', '10101111 00111111'],
  ['bits range', `${Z8}`, "z <= (7 downto 4 => b, 3 downto 0 => '0');", 'z', '11110000 00000000'],
  ["unsigned", "signal z : unsigned(7 downto 0); signal p, q : unsigned(3 downto 0) := \"1100\";", "z <= (p, q);", "std_logic_vector(z)", '11001100 11001100'],
  ["signed", "signal z : signed(7 downto 0); signal p : signed(3 downto 0) := \"1100\";", "z <= (p, '0', p(2 downto 0));", "std_logic_vector(z)", '11000100 11000100'],
  ["unsigned literal", "signal z : unsigned(7 downto 0);", "z <= (\"1010\", \"0111\");", "std_logic_vector(z)", '10100111 10100111'],
  ["conversion elements", "signal z : unsigned(7 downto 0);", "z <= (unsigned(v), unsigned(h));", "std_logic_vector(z)", '10100111 00111101'],
  ['literals', `${Z8}`, 'z <= ("1010", "0111");', 'z', '10100111 10100111'],
  ['hex literal', `${Z8}`, 'z <= (x"A", x"7");', 'z', '10100111 10100111'],
  ['one part', `${Z8}`, "z <= (7 downto 0 => std_logic_vector'(v & h));", 'z', '10100111 00111101'],
  ['expression parts', `${Z8}`, 'z <= (v and h, not h);', 'z', '00101000 00010010'],
  ['concat part', `${Z8}`, "z <= (v & '0', h(2 downto 0));", 'z', '10100111 00110101'],
  ["constant", "constant c : std_logic_vector(7 downto 0) := (\"1010\", \"0111\");", "", "c", '10100111 10100111'],
  ["constant, open", "constant c : std_logic_vector := (std_logic_vector'(\"1010\"), std_logic_vector'(\"011\"));", "", "c", '1010011 1010011'],
  ["constant unsigned open", "constant c : unsigned := (unsigned'(\"1010\"), unsigned'(\"011\"));", "", "std_logic_vector(c)", '1010011 1010011'],
  ["signal init", "signal z : std_logic_vector(7 downto 0) := (\"1010\", \"0111\");", "", "z", '10100111 10100111'],
  ['qualified', `${Z8}`, "z <= std_logic_vector'(v, h);", 'z', '10100111 00111101'],
  ['qualified and concat', `${Z8}`, `z <= std_logic_vector'(v, h(1 downto 0)) & "11";`, 'z', '10101111 00110111'],
  ['function argument', `function f(x : std_logic_vector) return std_logic_vector is begin return x; end; ${Z8}`, 'z <= f((v, h));', 'z', '10100111 00111101'],
  ['function argument constrained', `function f(x : std_logic_vector(7 downto 0)) return std_logic_vector is begin return not x; end; ${Z8}`, 'z <= f((v, h));', 'z', '01011000 11000010'],
  ['function result', `function f(x, y : std_logic_vector) return std_logic_vector is begin return (x, y); end; ${Z8}`, 'z <= f(v, h);', 'z', '10100111 00111101'],
  ['function result constrained', `subtype b8 is std_logic_vector(7 downto 0); function f(x, y : std_logic_vector(3 downto 0)) return b8 is begin return (y, x); end; ${Z8}`, 'z <= f(v, h);', 'z', '01111010 11010011'],
  ['variable', `${Z8}`, 'process (all) variable t : std_logic_vector(7 downto 0); begin t := (h, v); t(7 downto 4) := (t(1 downto 0), v(3 downto 2)); z <= t; end process;', 'z', '10101010 11000011'],
  ['when', `${Z8}`, "z <= (v, h) when b = '1' else (h, v);", 'z', '10100111 11010011'],
  ['of an array element', `type m is array (0 to 1) of std_logic_vector(3 downto 0); signal a : m; ${Z8}`, 'a <= (v, h); z <= (a(1), a(0));', 'z', '01111010 11010011'],
  ["array: vectors are elements", "type m is array (0 to 1) of std_logic_vector(3 downto 0); signal a : m;", "a <= (v, h);", "a(0) & a(1)", '10100111 00111101'],
  ["array: arrays joined", "type m is array (natural range <>) of std_logic_vector(3 downto 0); signal p, q : m(0 to 1) := (\"0001\", \"0010\"); signal a : m(0 to 3);", "a <= (p, q);", "a(0) & a(1) & a(2) & a(3)", '0001001000010010 0001001000010010'],
  ["array: array and element", "type m is array (natural range <>) of std_logic_vector(3 downto 0); signal p : m(0 to 1) := (\"0001\", \"0010\"); signal a : m(0 to 3);", "a <= (v, p, h);", "a(0) & a(1) & a(2) & a(3)", '1010000100100111 0011000100101101'],
  ["array: range of arrays", "type m is array (natural range <>) of std_logic_vector(3 downto 0); signal p : m(0 to 1) := (\"0001\", \"0010\"); signal a : m(0 to 3);", "a <= (0 to 1 => p, others => v);", "a(0) & a(1) & a(2) & a(3)", '0001001010101010 0001001000110011'],
  ["array: descending", "type m is array (natural range <>) of std_logic_vector(3 downto 0); signal p : m(1 downto 0) := (\"0001\", \"0010\"); signal a : m(3 downto 0);", "a <= (v, p, h);", "a(3) & a(2) & a(1) & a(0)", '1010000100100111 0011000100101101'],
  ["array: elements are nested", "type m is array (0 to 1) of std_logic_vector(3 downto 0); signal a : m;", "a <= ((v(3 downto 2), h(1 downto 0)), h);", "a(0) & a(1)", '10110111 00011101'],
  ["array open constant", "type m is array (natural range <>) of std_logic_vector(3 downto 0); constant p : m(0 to 1) := (\"0001\", \"0010\"); constant c : m := (p, p);", "", "c(0) & c(1) & c(2) & c(3)", '0001001000010010 0001001000010010'],
  ["record", "type r is record x : std_logic_vector(7 downto 0); y : std_logic; end record; signal a : r;", "a <= ((v, h), b);", "a.x & a.y", '101001111 001111010'],
  ["integers", "type m is array (natural range <>) of integer range 0 to 15; signal p : m(0 to 1) := (3, 4); signal a : m(0 to 3);", "a <= (p, 5, 6);", "std_logic_vector(to_unsigned(a(0), 4)) & std_logic_vector(to_unsigned(a(1), 4)) & std_logic_vector(to_unsigned(a(2), 4)) & std_logic_vector(to_unsigned(a(3), 4))", '0011010001010110 0011010001010110'],
  ["string", "signal s : string(1 to 5) := (\"abc\", 'd', 'e');", "", "std_logic_vector(to_unsigned(character'pos(s(4)), 8)) & std_logic_vector(to_unsigned(character'pos(s(2)), 8))", '0110010001100010 0110010001100010'],
  ['moving slices', `signal n : integer range 1 to 3 := 2; ${Z8}`, 'process (all) begin z <= (v(n downto 0), h(3 downto 0), b); end process;', 'z', '01001111 01111010'],
  ["bit_vector", "signal p : bit_vector(1 downto 0) := \"10\"; signal z : bit_vector(3 downto 0);", "z <= (p, '1', '1');", "to_stdlogicvector(z)", '1011 1011'],
  ['constant bounds', `constant c : std_logic_vector := (std_logic_vector'("1010"), std_logic_vector'("011")); ${IMAGE}`, '', "im(c'left) & im(c'right) & im(c'length) & c(1 to 2)", '00000110011101 00000110011101'],
  ['signed open constant', `constant c : signed := ('1', '0', '1'); ${Z8}`, 'z <= std_logic_vector(resize(c, 8));', 'z', '11111101 11111101'],
  ['signed parts open constant', `constant c : signed := (signed'("10"), '1'); ${Z8}`, 'z <= std_logic_vector(resize(c, 8));', 'z', '11111101 11111101'],
  ['signed parts compare', `signal p : signed(1 downto 0) := "10"; ${Z8}`, "z <= (others => '1') when signed'(p, '1') < 0 else (others => '0');", 'z', '11111111 11111111'],
  ["signed ranges", "signal p : signed(3 downto 0) := \"1000\"; signal z : signed(7 downto 0);", "z <= (3 downto 0 => p, others => p(3));", "std_logic_vector(z)", '11111000 11111000'],
  ["signed whole", "signal p : signed(7 downto 0) := \"10000001\"; signal z : signed(7 downto 0);", "z <= (7 downto 0 => p);", "std_logic_vector(z)", '10000001 10000001'],
  ['array pos others', `${WORDS}signal a : m(0 to 3);`, 'a <= (p, others => v);', 'a(0) & a(1) & a(2) & a(3)', '0001001010101010 0001001000110011'],
  ['array desc ranges', `${WORDS}signal a : m(3 downto 0);`, 'a <= (3 downto 2 => p, 1 downto 0 => pd);', 'a(3) & a(2) & a(1) & a(0)', '0001001001001000 0001001001001000'],
  ['array mixed directions', `${WORDS}signal a : m(0 to 3);`, 'a <= (pd, p);', 'a(0) & a(1) & a(2) & a(3)', '0100100000010010 0100100000010010'],
  ['array slices', `${WORDS}signal a, c : m(0 to 3);`, 'c <= (v, h, v, h); a <= (c(2 to 3), c(0 to 1));', 'a(0) & a(1) & a(2) & a(3)', '1010011110100111 0011110100111101'],
  ['array named open', `${WORDS}constant c : m := (0 to 1 => p, 2 to 3 => pd);`, '', 'c(0) & c(1) & c(2) & c(3)', '0001001001001000 0001001001001000'],
  ["array of arrays: elements", "type r is array (0 to 1) of std_logic_vector(1 downto 0); type q is array (0 to 1) of r; signal a : q; signal e : r := (\"01\", \"10\");", "a <= (e, e);", "a(0)(0) & a(0)(1) & a(1)(0) & a(1)(1)", '01100110 01100110'],
  ["array of arrays: parts", "type r is array (0 to 1) of std_logic_vector(1 downto 0); type q is array (natural range <>) of r; constant e : q(0 to 1) := ((\"01\", \"10\"), (\"11\", \"00\")); signal a : q(0 to 2);", "a <= (e, (v(1 downto 0), \"11\"));", "a(0)(0) & a(0)(1) & a(1)(0) & a(1)(1) & a(2)(0) & a(2)(1)", '011011001011 011011001111'],
  ["records array", "type r is record x : std_logic_vector(1 downto 0); end record; type q is array (natural range <>) of r; constant e : q(0 to 1) := ((x => \"01\"), (x => \"10\")); signal a : q(0 to 2);", "a <= (e, (x => \"11\"));", "a(0).x & a(1).x & a(2).x", '011011 011011'],
  ['function call array', `${WORDS}function f(x : m) return m is begin return x; end; signal a : m(0 to 3);`, 'a <= f((p, pd));', 'a(0) & a(1) & a(2) & a(3)', '0001001001001000 0001001001001000'],
  ['function returns array', `${WORDS}function f(x, y : m) return m is begin return (x, y); end; signal a : m(0 to 3);`, 'a <= f(p, pd);', 'a(0) & a(1) & a(2) & a(3)', '0001001001001000 0001001001001000'],
  ["overload constrained", "subtype b8 is std_logic_vector(7 downto 0); function f(x : b8) return std_logic_vector is begin return x & \"0\"; end; function f(x : integer) return std_logic_vector is begin return \"000000000\"; end; signal z : std_logic_vector(8 downto 0);", "z <= f((v, h));", "z", '101001110 001111010'],
  ['procedure argument', `${Z8} procedure pr(x : in std_logic_vector(7 downto 0); signal y : out std_logic_vector(7 downto 0)) is begin y <= x; end;`, 'pr((v, h), z);', 'z', '10100111 00111101'],
  ['case expression', `${Z8} subtype b3 is std_logic_vector(2 downto 0);`, `process (all) begin case b3'(v(1 downto 0), h(0)) is when "101" => z <= x"11"; when "111" => z <= x"22"; when others => z <= x"33"; end case; end process;`, 'z', '00010001 00100010'],
  ['slice target', `${Z8}`, 'z(7 downto 6) <= "11"; z(5 downto 0) <= (v, h(1 downto 0));', 'z', '11101011 11001101'],
  ["slice ascending target", "signal z : std_logic_vector(2 to 9);", "z <= (2 to 5 => v, 6 to 9 => h);", "z", '10100111 00111101'],
  ['range list', `${Z8}`, 'z <= (7 downto 4 | 3 downto 0 => v);', 'z', '10101010 00110011'],
  ['null part', `${Z8}`, 'z <= (v(0 downto 1), v, h);', 'z', '10100111 00111101'],
  ['one-bit vector', `${Z8}`, 'z <= (v(2 downto 0), h(0 downto 0), h);', 'z', '01010111 01111101'],
  ['one-bit vector others', `${Z8}`, 'z <= (v, others => h(0));', 'z', '10101111 00111111'],
  ['dynamic index part', `${WORDS}signal n : integer range 0 to 1 := 1; ${Z8}`, 'z <= (p(n), pd(n));', 'z', '00100100 00100100'],
  ["string ranges", "signal s : string(1 to 5) := (1 to 3 => \"abc\", others => 'd');", "", "std_logic_vector(to_unsigned(character'pos(s(3)), 8)) & std_logic_vector(to_unsigned(character'pos(s(4)), 8))", '0110001101100100 0110001101100100'],
  ['string open', `constant s : string := ("abc", "de"); ${IMAGE}`, '', "im(s'length) & std_logic_vector(to_unsigned(character'pos(s(5)), 8))", '010101100101 010101100101'],
  ["string concat", "signal s : string(1 to 4) := ('a' & 'b', \"cd\");", "", "std_logic_vector(to_unsigned(character'pos(s(2)), 8)) & std_logic_vector(to_unsigned(character'pos(s(4)), 8))", '0110001001100100 0110001001100100'],
  ['enum array', `type e is (E0, E1, E2); type q is array (natural range <>) of e; constant p : q(0 to 1) := (E1, E2); signal a : q(0 to 2); ${IMAGE}`, 'a <= (E0, p);', "im(e'pos(a(0))) & im(e'pos(a(1))) & im(e'pos(a(2)))", '000000010010 000000010010'],
  ['boolean array', `type q is array (natural range <>) of boolean; constant p : q(0 to 1) := (true, false); signal a : q(0 to 2); ${IMAGE}`, 'a <= (p, true);', "im(boolean'pos(a(0))) & im(boolean'pos(a(1))) & im(boolean'pos(a(2)))", '000100000001 000100000001'],
  ['port map', `component dummy is end component; ${Z8}`, 'u1 : entity work.pass port map ((v, h), z);', 'z', '10100111 00111101'],
  ['port map by ranges', `${Z8}`, 'u1 : entity work.pass port map (i => (7 downto 4 => h, 3 downto 0 => v), o => z);', 'z', '01111010 11010011'],
  ['port initial value', `${Z8}`, 'u1 : entity work.pass port map (o => z);', 'z', '01101001 01101001'],
  ['generic map', `${Z8}`, `u1 : entity work.pass generic map (("1100", "01", '1', '1')) port map (o => z);`, 'z', '10101110 10101110'],];
const REFUSED = [
  ['others vector', `${Z8}`, 'z <= (others => v);', 'z'],
  ['index vector', `${Z8}`, "z <= (7 => v, others => '0');", 'z'],
  ['short range', `${Z8}`, "z <= (7 downto 5 => v, others => '0');", 'z'],
  ['too short', `${Z8}`, 'z <= (v, h(2 downto 0));', 'z'],
  ['too long', `${Z8}`, 'z <= (v, h, b);', 'z'],
  ['nested', `${Z8}`, 'z <= ((v(3 downto 2), h(1 downto 0)), h);', 'z'],
  ['array bad length', `${WORDS}signal a : m(0 to 3);`, 'a <= (p, v);', 'a(0)'],
  ['array range length', `${WORDS}signal a : m(0 to 3);`, 'a <= (0 to 2 => p, 3 => v);', 'a(0)'],
  ['array index of array', `${WORDS}signal a : m(0 to 3);`, 'a <= (0 => p, others => v);', 'a(0)'],];
const LIB = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const PASS = `${LIB}entity pass is generic (g : std_logic_vector(7 downto 0) := ("0000", "0000")); port (i : in std_logic_vector(7 downto 0) := ("0110", "1", "001"); o : out std_logic_vector(7 downto 0)); end;
architecture a of pass is begin o <= i xor g; end;\n`;
const bench = ([, decls, stmts, read]) => `${/work\.pass/.test(stmts) ? PASS : ''}${LIB}entity tb is end;
architecture x of tb is
  signal v : std_logic_vector(3 downto 0) := "1010"; signal h : std_logic_vector(3 downto 0) := "0111"; signal u : std_logic_vector(0 to 3) := "1000"; signal b : std_logic := '1';
  function text(x : std_logic_vector) return string is alias a : std_logic_vector(1 to x'length) is x; variable r : string(1 to x'length);
  begin for i in a'range loop if a(i) = '1' then r(i) := '1'; elsif a(i) = '0' then r(i) := '0'; else r(i) := 'X'; end if; end loop; return r; end;
  ${decls}
begin
  ${stmts}
  process begin
    wait for 1 ns; report text(${read});
    v <= "0011"; u <= "0010"; h <= "1101"; b <= '0'; wait for 1 ns; report text(${read}); wait;
  end process;
end;
`;

test('#11965 simulated: the values are GHDL\'s, with no warning', () => {
  for (const c of TAKEN) assert.deepEqual([c[0], ...outW(bench(c))], [c[0], ...c[4].split(' ')]);
});
test('#11965 what GHDL refuses is an error, said in Portuguese too', () => {
  const said = REFUSED.map((c) => [c[0], ...elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text: bench(c) }]), 'tb').diags.map((m) => `${m.severity}: ${m.message}`)]);
  const one = 'error: aggregate gives an array to one element: give one of its elements, as in v(0), or, in VHDL-2008, give it to a range of as many indexes, 7 downto 4 => v';
  assert.deepEqual(said, [
    ['others vector', one], ['index vector', one], ['short range', 'error: aggregate has a part of 4 elements for a range of 3'],
    ['too short', 'error: aggregate of 7 elements for an array of 8'], ['too long', 'error: aggregate of 9 elements for an array of 8'],
    ['nested', 'error: aggregate of 4 elements for an array of 1'], ['array bad length', 'error: aggregate of 3 elements for an array of 4'],
    ['array range length', 'error: aggregate has a part of 2 elements for a range of 3'], ['array index of array', one],
  ]);
  assert.equal(hdlText(one.slice(7)), 'o agregado dá um array a um só elemento: dê um dos seus elementos, como em v(0), ou, em VHDL-2008, dê-o a uma gama com outros tantos índices, 7 downto 4 => v');
  assert.equal(hdlText('aggregate has a part of 4 elements for a range of 3'), 'o agregado tem uma parte de 4 elementos para uma gama de 3');
  assert.equal(hdlText('aggregate has a part of 1 element for a range of 3'), 'o agregado tem uma parte de 1 elemento para uma gama de 3');
  assert.equal(hdlText('aggregate of 7 elements for an array of 8'), 'agregado de 7 elementos para um array de 8');
});

// the same, as a circuit
const circuit = (set, decls = '') => `${LIB}entity t is port (v, h : in std_logic_vector(3 downto 0); b : in std_logic; z : out std_logic_vector(7 downto 0)); end;
architecture a of t is ${decls} begin ${set} end;\n`;
const CIRCUITS = {
  'two slices': ['z <= (v, h);'],
  'bits and slices': ["z <= ('1', v, \"01\", b);"],
  'by ranges': ['z <= (3 downto 0 => v, 7 downto 4 => h);'],
  'a range and others': ['z <= (6 downto 3 => v, others => b);'],
  'in its place and others': ['z <= (v, others => b);'],
  'unsigned': ['z <= std_logic_vector(unsigned\'(unsigned(h), unsigned(v)) + 1);'],
  'signed': ["z <= std_logic_vector(resize(signed'(signed(v), b), 8));"],
  "a function's argument and result": ['z <= f(g(v, h));', 'function f(x : std_logic_vector(7 downto 0)) return std_logic_vector is begin return not x; end; function g(x, y : std_logic_vector) return std_logic_vector is begin return (y, x); end;'],
  'a constant': ['z <= (v, h) xor C;', 'constant C : std_logic_vector(7 downto 0) := ("1100", "01", \'0\', \'1\');'],
  'a register': ["process (b) begin if rising_edge(b) then z <= (h(1 downto 0), v, h(3 downto 2)); end if; end process;"],
  'an array of vectors: its elements': ['m(0) <= v; m(1) <= h; n <= (m(1 to 1), m(0 to 0)); z <= (n(0), n(1));', 'type mt is array (natural range <>) of std_logic_vector(3 downto 0); signal m, n : mt(0 to 1);'],
};
test('#11965 synthesized: the netlist does as the simulation', { timeout: 300000 }, async () => {
  const got = [];
  for (const [name, form] of Object.entries(CIRCUITS)) {
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: circuit(...form) }], top: 't', sim: { cycles: 40 } });
    got.push([name, r.status, r.mismatch ?? null, r.warnings.map((w) => w.replace(/ See .*/, '')).sort(), r.reason ?? null]);
  }
  const lists = ['m', 'n'].map((m) => `Warning: Replacing memory \\${m} with list of registers.`);   // (Yosys's, of any small array)
  assert.deepEqual(got, Object.keys(CIRCUITS).map((name) => [name, 'pass', null, /^an array/.test(name) ? lists : [], null]));
});
test('#11965 Check Syntax: no message in VHDL-2008; VHDL-93 refuses it as before', () => {
  const said = (set, vhdl2008) => {
    const sources = [{ path: 't.vhd', lang: 'vhdl', vhdl2008, text: circuit(set) }], lib = compile(sources), d = elaborate(lib, 't');
    return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true, sources })].map((m) => `${m.severity}: ${m.message}`);
  };
  const old = 'error: An element of std_logic_vector is a std_logic, and v is a std_logic_vector: take one of its bits, as in v(0). (VHDL-2008 accepts it)';
  for (const set of ['z <= (v, h(3 downto 1), h(0) and b);', 'z <= (7 downto 4 => v, 3 downto 1 => h(3 downto 1), 0 => h(0) and b);']) {
    assert.deepEqual(said(set, true), []);
    assert.equal(said(set, false)[0], old);
  }
});

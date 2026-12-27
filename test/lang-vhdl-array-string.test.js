// A string literal for an array of std_logic, bit, character or of an enumeration of characters that the design declares
// (#11311, IEEE 1076-1993 7.3.1): the aggregate of its characters. The values are GHDL 6.1.0's; synthesized, the simulation
// against the netlist. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { diffSynth } from './diff-synth.js';

const TYPES = `type m_t is array (0 to 1) of std_logic; type u_t is array (natural range <>) of std_logic; type b_t is array (3 downto 0) of bit;
 type ch_t is array (1 to 3) of character; type e_t is ('a', 'b', c); type en_t is array (0 to 2) of e_t; type mm_t is array (0 to 1) of m_t;
 type r_t is record m : m_t; n : integer; end record; type bo_t is array (0 to 1) of boolean;`;
const bench = (decl, run, value) => `library ieee; use ieee.std_logic_1164.all;
entity tb is end; architecture a of tb is ${TYPES}
 function img(v : m_t) return string is begin return std_logic'image(v(0)) & std_logic'image(v(1)); end;
 function imgu(v : u_t) return string is begin if v'length = 0 then return ""; end if; return std_logic'image(v(v'left)) & imgu(v(v'left + 1 to v'right)); end;
 ${decl}
begin process begin ${run} report ${value}; wait; end process; end;`;

// [declaration, statements, what is reported, GHDL's]
const VALUES = [
  ['signal m : m_t := "01";', '', 'img(m)', "'0''1'"], ['constant m : m_t := "HL";', '', 'img(m)', "'H''L'"], ['signal m : m_t;', 'm <= "10"; wait for 1 ns;', 'img(m)', "'1''0'"],
  ['signal m : m_t;', 'm(0 to 1) <= "1Z"; wait for 1 ns;', 'img(m)', "'1''Z'"], ['signal m : m_t := m_t\'("01");', '', 'img(m)', "'0''1'"], ['signal m : m_t := ("01");', '', 'img(m)', "'0''1'"],
  ['constant m : u_t := "0110";', '', "imgu(m) & integer'image(m'length) & integer'image(m'left)", "'0''1''1''0'40"], ['constant m : u_t := "";', '', "integer'image(m'length)", '0'],
  ['constant k : u_t(5 downto 3) := "011";', '', "std_logic'image(k(5)) & std_logic'image(k(3))", "'0''1'"], ['', '', 'imgu("0X1")', "'0''X''1'"], ['', '', 'img("01")', "'0''1'"],
  ['signal b : b_t := x"5";', '', "bit'image(b(3)) & bit'image(b(2)) & bit'image(b(0))", "'0''1''1'"], ['constant k : ch_t := "xyz";', '', 'k(1) & k(3)', 'xz'], ['constant k : ch_t := "012";', '', 'k(1) & k(3)', '02'],
  ['constant k : en_t := "aba";', '', "e_t'image(k(1)) & e_t'image(k(2))", "'b''a'"], ['constant k : mm_t := ("01", "10");', '', 'img(k(0)) & img(k(1))', "'0''1''1''0'"],
  ['constant k : r_t := ("01", 3);', '', 'img(k.m)', "'0''1'"], ['signal s : r_t;', 's.m <= "01"; wait for 1 ns;', 'img(s.m)', "'0''1'"],
  ['constant m : u_t := "01" & "1";', '', 'imgu(m)', "'0''1''1'"], ['constant k : mm_t := "01" & "10";', '', 'img(k(0)) & img(k(1))', "'0''1''1''0'"], ['constant k : ch_t := "ab" & "c";', '', 'k(1) & k(3)', 'ac'],
  ['signal m : m_t := "01";', '', 'boolean\'image(m = "01") & boolean\'image(m = "11") & boolean\'image(m = "011") & boolean\'image("01" = m) & boolean\'image(m /= "01")', 'truefalsefalsetruefalse'],
];
test('#11311 a string literal for an array the design declares: given, passed, joined, compared; no warnings', () => {
  for (const [decl, run, value, want] of VALUES) assert.deepEqual(outW(bench(decl, run, value)), [want], `${decl} ${run} ${value}`);
});

test('#11311 a literal of another length, or with a character that is no value of the elements: an error that says it', () => {
  const first = (decl) => { const [d] = diags(bench(decl, '', '"x"')); return `${d.severity}: ${d.message}`; };
  assert.equal(first('signal m : m_t := "011";'), 'error: the string "011" has 3 elements, and its array has 2');
  assert.equal(first('constant m : m_t := "0g";'), 'error: \'g\' is not a std_logic value (in the string "0g")');
  assert.equal(first('constant k : en_t := "ab0";'), 'error: \'0\' is not a value of the array\'s elements (in the string "ab0")');
  assert.equal(first('signal m : bo_t := "01";'), 'error: array value expected');
});

const ARRAYS = `type m_t is array (0 to 3) of std_logic; type u_t is array (natural range <>) of std_logic; type tt_t is array (0 to 3) of m_t;`;
const Q = 'q <= m(0) & m(1) & m(2) & m(3);';
const BUILT = {
  'a register, its initial value and a constant': [`signal m : m_t := "0110"; constant K : u_t := "1010"; begin process (clk) begin if rising_edge(clk) then if d = "0000" then m <= "1001"; elsif d(3) = '1' then m <= "0100"; else m(1) <= d(0); end if; end if; end process; g : for i in 0 to 3 generate q(i) <= m(i) xor K(i); end generate; end;`,
    ['Warning: Replacing memory \\m with list of registers. See t_syn.v:17, t_syn.v:9']],
  'a table of them': [`constant R : tt_t := ("0001", "0110", "0100", "1011"); begin process (clk) begin if rising_edge(clk) then q <= d(3 downto 1) & R(to_integer(unsigned(d(1 downto 0))))(to_integer(unsigned(d(3 downto 2)))); end if; end process; end;`, []],
  'a function\'s actuals': [`function f(v : m_t; w : u_t; i : integer) return std_logic is begin return v(i) xor w(i); end; begin g : for i in 0 to 3 generate process (clk) begin if rising_edge(clk) then q(i) <= d(i) xor f("0011", "01" & "10", i); end if; end process; end generate; end;`, []],
  'joined': [`signal m : m_t; begin process (clk) begin if rising_edge(clk) then m <= "01" & d(1) & "1"; end if; end process; ${Q} end;`, ['Warning: Replacing memory \\m with list of registers. See t_syn.v:10']],
};
test('#11311 synthesized: the netlist does as the simulation (the warnings: Yosys\'s, of any small array)', { timeout: 600000 }, async () => {
  for (const [name, [body, warnings]] of Object.entries(BUILT)) {
    const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity t is port (clk : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of t is ${ARRAYS} ${body}\n`;
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 80 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, warnings, false], `${name}: ${r.reason ?? ''}`);
  }
});

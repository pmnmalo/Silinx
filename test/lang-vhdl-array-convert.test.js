// VHDL's conversions between arrays (#11320, IEEE 1076-1993 7.3.5): to an array type the design declares, with bounds or with none,
// from another such array or from a vector, and std_logic_vector, unsigned… of such an array. The elements correspond left to right. The
// values are GHDL 6.1.0's; synthesized, the simulation against the netlist. No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diags, outW } from './lang-util.js';
import { diffSynth } from './diff-synth.js';

const bench = (value) => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity tb is end; architecture a of tb is
 type m_t is array (0 to 2) of std_logic; type u_t is array (natural range <>) of std_logic; type d_t is array (2 downto 0) of std_logic;
 type i_t is array (0 to 1) of integer; type iu_t is array (natural range <>) of integer; type s_t is array (0 to 1) of std_logic_vector(1 downto 0);
 function img(v : u_t) return string is begin
  if v'length = 0 then return ""; end if;
  if v'ascending then return std_logic'image(v(v'left)) & img(v(v'left + 1 to v'right)); end if;
  return std_logic'image(v(v'left)) & "d" & img(v(v'left - 1 downto v'right)); end;
 function n(v : u_t) return string is begin return integer'image(v'length) & integer'image(v'left) & integer'image(v'right); end;
 function sum(v : iu_t) return integer is variable s : integer := 0; begin for i in v'range loop s := s * 10 + v(i); end loop; return s; end;
 signal m : m_t := ('0', '1', '1'); signal d : d_t := ('0', '1', '1'); signal u : u_t(4 to 5) := ('1', '0');
 signal v : std_logic_vector(3 downto 0) := "1010"; signal i1 : i_t := (3, 4); signal s1 : s_t := ("01", "10");
begin process begin wait for 1 ns; report ${value}; wait; end process; end;`;

test('#11320 the value and the bounds of a conversion; no warning', () => {
  const rows = { 'img(u_t(m))': "'0''1''1'", 'n(u_t(m))': '302', 'img(u_t(d))': "'0'd'1'd'1'd", 'n(u_t(d))': '320', 'n(u_t(u))': '245', 'img(u_t(m(0 to 1)))': "'0''1'", 'img(u_t(m) & "11")': "'0''1''1''1''1'",
    'img(u_t(v))': "'1'd'0'd'1'd'0'd", 'n(u_t(unsigned(v)))': '430', 'img(u_t(m_t(d)))': "'0''1''1'", 'img(u_t(d_t(m)))': "'0'd'1'd'1'd", "integer'image(sum(iu_t(i1)))": '34',
    "std_logic'image(m_t(d)(0)) & std_logic'image(d_t(m)(0)) & std_logic'image(m_t(v(2 downto 0))(1))": "'0''1''1'", "integer'image(to_integer(unsigned(std_logic_vector(m(1 to 2)))))": '3',
    "integer'image(to_integer(unsigned(std_logic_vector(m))))": '3', "integer'image(to_integer(unsigned(d_t(m))))": '3', "integer'image(to_integer(signed(u)))": '-2' };
  for (const [value, want] of Object.entries(rows)) assert.deepEqual(outW(bench(value)), [want], value);
});

test('#11320 a value that is no array of the same elements, or of another length: an error, never an internal one', () => {
  const said = (value) => diags(bench(value)).map((x) => `${x.severity}: ${x.message}`);
  for (const value of ['n(u_t(i1))', 'n(u_t(s1))', 'n(u_t(3))']) assert.deepEqual(said(value), ["error: a conversion to 'u_t' of a value that is no array of the same elements"], value);
  assert.deepEqual(said("integer'image(to_integer(unsigned(i1)))"), ["error: a conversion to 'unsigned' of a value that is no array of the same elements"]);
  assert.deepEqual(said('img(u_t(m_t(v)))'), ["error: a conversion to 'm_t', of 3 elements, of an array of 4"]);
});

const REGISTERS = (at) => [`Warning: Replacing memory \\m with list of registers. See ${at}`];
const LOAD = 'begin process (clk) begin if rising_edge(clk) then m(0) <= d(3); m(1) <= d(2); m(2) <= d(1); m(3) <= d(0); end if; end process;';
const BUILT = {
  'a slice of an array to std_logic_vector, and a slice of the conversion': [`${LOAD} q <= std_logic_vector(m(1 to 2)) & std_logic_vector(m)(1 downto 0); end;`, REGISTERS('t_syn.v:11')],
  'an element of a conversion': [`${LOAD} q <= m_t(d)(1) & d_t(m)(1) & std_logic_vector(d_t(m))(0) & '1'; end;`, REGISTERS('t_syn.v:11')],
  'an array to std_logic_vector': ["begin process (clk) begin if rising_edge(clk) then m(0) <= d(3); m(1) <= d(2); m(3) <= d(0); end if; end process; m(2) <= '1'; q <= std_logic_vector(m); end;", REGISTERS('t_syn.v:17, t_syn.v:11')],
  'a vector to an array': ['begin process (clk) begin if rising_edge(clk) then m <= m_t(d); end if; end process; q <= m(0) & m(1) & m(2) & m(3); end;', REGISTERS('t_syn.v:11')],
  'an array to one of the opposite direction': ['begin process (clk) begin if rising_edge(clk) then m(0) <= d(3); m(1) <= d(2); m(2) <= d(1); m(3) <= d(0); x <= d_t(m); end if; end process; q <= x(3) & x(2) & x(1) & x(0); end;',
    ['Warning: Replacing memory \\x with list of registers. See t_syn.v:15', ...REGISTERS('t_syn.v:11')]],
};
test('#11320 synthesized: the netlist does as the simulation (the warnings: Yosys\'s, of any small array)', { timeout: 600000 }, async () => {
  for (const [name, [body, warnings]] of Object.entries(BUILT)) {
    const text = `library ieee; use ieee.std_logic_1164.all;
entity t is port (clk : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture a of t is type m_t is array (0 to 3) of std_logic; type d_t is array (3 downto 0) of std_logic; signal m : m_t; signal x : d_t;
${body}\n`;
    const r = await diffSynth({ name, sources: [{ path: 't.vhd', lang: 'vhdl', text }], top: 't', sim: { cycles: 80 } });
    assert.deepEqual([r.status, r.mismatch ?? null, r.warnings, !!r.idle], ['pass', null, warnings, false], `${name}: ${r.reason ?? ''}`);
  }
});

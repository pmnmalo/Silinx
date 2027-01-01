// VHDL-2008's ?= ?/= ?< ?<= ?> ?>= give a std_ulogic, '1', '0' or 'X' (IEEE 1076-2008 9.2.3, #11992), not a boolean: given to a signal, kept in
// a vector, in a condition, and synthesized with a '-' of a constant left out. The values are GHDL 6.1.0's (--std=08; its 'U' is an 'X' here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { toVerilog } from '../core/synth-verilog.js';

const USE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const src = text => [{ path: 't.vhd', lang: 'vhdl', vhdl2008: true, text: USE + text }];
const checked = text => hdlCheck({ path: 't.vhd', sources: src(text), lint: false }).diags.map(d => d.message);
const said = (body, decls = '', vars = '') => {
  const text = `entity t is end;\narchitecture a of t is\n${decls}\nbegin\nprocess\n${vars}\nbegin\n${body}\nwait; end process;\nend;`;
  assert.deepEqual(checked(text), []);
  const r = simulate(src(text), 't', { until: 1e7 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(d => d.message), []);
  return r.sim.log.map(l => l.text.trim());
};

test('#11992 the order of each pair of std_logic values, and with an unknown or a -', () => {
  const CH = 'UX01ZWLH-', bit = c => ({ 0: 0, L: 0, 1: 1, H: 1 })[c], out = [], lines = [];
  for (const x of CH) for (const y of CH) {
    const a = bit(x), b = bit(y), known = a !== undefined && b !== undefined, s = v => (known ? (v ? "'1'" : "'0'") : "'X'");
    lines.push(`a := '${x}'; b := '${y}'; report std_logic'image(a ?< b) & std_logic'image(a ?<= b) & std_logic'image(a ?> b) & std_logic'image(a ?>= b);`);
    out.push(s(a < b) + s(a <= b) + s(a > b) + s(a >= b));
  }
  assert.deepEqual(said(lines.join('\n'), '', 'variable a, b : std_logic;'), out);
});

test('#11992 of vectors, unsigned, signed, integers and bits: numeric_std\'s are X with any unknown bit', () => {
  assert.deepEqual(said(`v := "0X01"; w := "1101"; report to_string(v ?= w) & to_string(v ?/= w); report to_string(unsigned(v) ?= unsigned(w)) & to_string(signed(v) ?/= signed(w));
    report to_string(unsigned(v) ?= 13) & to_string(-3 ?/= signed(v)) & to_string(unsigned(v) ?< 3);
    v := "0--1"; report to_string(unsigned(v) ?= unsigned'("0111")) & to_string(unsigned(v) ?= 7) & to_string(signed(v) ?/= 7) & to_string(unsigned(v) ?= 30);
    u := "000101"; report to_string(u ?= unsigned'("0101")) & to_string(u ?< unsigned'("0111")) & to_string(b ?= "01") & to_string(b ?/= "01") & to_string(bit'('1') ?= '0');
    report to_string(signed'("1101") ?= signed'("101")) & to_string(7 ?> u) & to_string(-3 ?= signed'("1101"));`, '',
  'variable v, w : std_logic_vector(3 downto 0); variable u : unsigned(5 downto 0); variable b : bit_vector(1 downto 0) := "01";'),
  ['01', 'XX', 'XXX', '1100', '11100', '111']);
});

test('#11992 in the conditions of an if, a while, an exit, an assert, beside a std_logic, a bit', () => {
  assert.deepEqual(said(`wait for 1 ns; if v ?= "01--" then report "a"; end if; if v ?= "01--" and c then report "b"; end if; if not (v ?= "00--") then report "c"; end if;
    if (v ?= "0110") = '1' then report "d"; end if; while c ?= '1' loop report "e"; exit when v ?/= "1111"; end loop; assert v ?= "1---" report "f";
    if ?? (c ?= '1') then report "g" & bit'image(q); end if; if x ?= '1' then report "no"; end if;`,
  'signal v : std_logic_vector(3 downto 0) := "0110"; signal c : std_logic := \'1\'; signal bv : bit_vector(1 downto 0) := "10"; signal x : std_logic; signal q : bit;').slice(0, -1), ['a', 'b', 'c', 'd', 'e', 'f']);
});

const D = `entity d is port (v, w : in std_logic_vector(3 downto 0); q : out std_logic_vector(0 to 15)); end;
architecture a of d is constant k : std_logic_vector(3 downto 0) := "-1-0"; begin
  q(0) <= v ?= "01--"; q(1) <= "1--0" ?/= v; q(2) <= v ?= w; q(3) <= v ?= k; q(4) <= signed(v) ?= signed'("1-01"); q(5) <= v ?= "0X01"; q(6) <= v ?= "----";
  q(7) <= '1' when std_match(v, "0--1") else '0'; q(8) <= v ?/= w; q(9) <= unsigned(v) ?< 5; q(10) <= unsigned(v) ?>= unsigned(w); q(11) <= signed(v) ?> -2;
  q(12) <= signed(v) ?<= signed(w); q(13) <= not (v ?= "1--1") and w(0); q(14) <= signed(v) ?= signed'("-01"); q(15) <= v(0) ?= '-'; end;`;

test('#11992 synthesized: the Verilog gives what the simulation does, for every value', () => {
  assert.deepEqual(checked(D), []);
  const design = elaborate(compile(src(D)), 'd');
  assert.deepEqual(design.diags.map(x => x.message), []);
  const loop = 'for i in 0 to 255 loop (v, w) <= std_logic_vector(to_unsigned(i, 8)); wait for 1 ns; report to_string(q); end loop; wait;';
  const tb = `\nlibrary ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\nentity t is end;\narchitecture a of t is signal v, w : std_logic_vector(3 downto 0); signal q : std_logic_vector(0 to 15); begin u : entity work.d port map (v, w, q); process begin ${loop} end process; end;`;
  const want = simulate(src(D + tb), 't', { until: 1e7 }).sim.log.map(l => l.text.trim());
  const v = toVerilog(design).text;
  const sim = simulate([{ path: 't.v', lang: 'verilog', text: `${v}\nmodule t; reg [3:0] v, w; wire [0:15] q; integer i; d u(.v(v), .w(w), .q(q)); initial for (i = 0; i < 256; i = i + 1) begin {v, w} = i; #1 $display("%b", q); end endmodule` }], 't', { until: 1e7 });
  // (q(5): "0X01" is equal to no value of the hardware's, an 'X' or a '0' in the simulation)
  const but5 = s => s.slice(0, 5) + s.slice(6);
  assert.equal(want.length, 256);
  assert.deepEqual(sim.sim.log.map(l => l.text.trim()).map(but5), want.map(but5));
  assert.ok(want.every(s => 'X0'.includes(s[5])) && sim.sim.log.every(l => l.text.trim()[5] === '0'));
});

test('#11992 a - chosen as it runs, of a table\'s row, is simulated and not synthesized', () => {
  const text = `entity d is port (v : in std_logic_vector(3 downto 0); i : in unsigned(0 downto 0); q : out std_logic); end;
architecture a of d is type m is array (0 to 1) of std_logic_vector(3 downto 0); constant k : m := ("01--", "1111"); begin q <= v ?= k(to_integer(i)); end;`;
  assert.deepEqual(checked(text), []);
  assert.throws(() => toVerilog(elaborate(compile(src(text)), 'd')), /a comparison with a '-' chosen as it runs \(\?=, \?\/=, std_match\) cannot be synthesized/);
});

test('#11992 one given to a boolean, or joined with one, is an error that says how to write it; a condition by itself takes it', () => {
  const of = s => checked(`entity t is end;\narchitecture a of t is signal v : std_logic_vector(3 downto 0); signal b, c : boolean; begin\n${s}\nend;`);
  assert.deepEqual(of('b <= v ?= "01--";'), ['b is a boolean, and v ?= "01--" is a std_logic: write (v ?= "01--") = \'1\'.']);
  assert.deepEqual(of('process (v, c) begin if v ?= "01--" and c then b <= true; end if; end process;'), ["No 'and' takes a std_logic and a boolean: compare the std_logic, as in a = '1'."]);
  assert.deepEqual(of('process (v, c) begin if v ?= "01--" then b <= c; end if; if (v ?= "01--") = \'1\' and c then b <= true; end if; end process;'), []);
});

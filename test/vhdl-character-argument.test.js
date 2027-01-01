// A VHDL character literal given to a subprogram's parameter, slv('A') (#12088): the character, in the simulation and in the
// circuit, where it was 0 with no message. The values are GHDL 6.1.0's (--std=93).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { translateSource } from '../core/translate.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const POS = "function n(c : character) return integer is begin return character'pos(c); end;";
const SLV = "function slv(c : character) return std_logic_vector is begin return std_logic_vector(to_unsigned(character'pos(c), 8)); end;";
const int = x => `report integer'image(${x});`, char = x => `report character'image(${x});`;
// what the bench reports; Check Syntax, the elaboration and the simulation say nothing else
const said = (d, s, v = '', units = '', c = '') => {
  const text = `${units && `${USE}\n${units}\n`}${USE}\nentity tb is end;\narchitecture a of tb is\n${d}\nbegin\n${c}\nprocess\n${v}\nbegin\nwait for 1 ns;\n${s}\nwait; end process;\nend;`;
  const sources = [{ path: 't.vhd', lang: 'vhdl', text }];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources, lint: false }).diags.map(x => x.message), []);
  const r = simulate(sources, 'tb', { until: 1e6 });
  assert.deepEqual([...(r.errors ?? []), ...r.design.diags].map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind !== 'note').map(l => l.text), []);
  return r.sim.log.map(l => l.text.trim());
};

test("#12088 a function's character parameter is given the literal: a letter, a digit, a space, by its name, by default", () => {
  assert.deepEqual(said(POS.replace('c : character', "c : character := 'Q'"), [int("n('A')"), int("n('0')"), int("n('1')"), int("n(' ')"), int("n(c => 'z')"), int('n')].join(' ')),
    ['65', '48', '49', '32', '122', '81']);
});

test('#12088 a function that gives its parameter back, or the next character, called in itself', () => {
  assert.deepEqual(said("function same(x : character) return character is begin return x; end; function nx(x : character) return character is begin return character'succ(x); end; signal c : character;",
    `${char("same('a')")} ${char("nx(nx('a'))")} c <= nx('a'); wait for 1 ns; ${char('c')} if same('a') = 'a' then report "same"; end if;`),
  ["'a'", "'c'", "'b'", 'same']);
});

test("#12088 a procedure's, beside a string, and a literal qualified: character'('0')", () => {
  assert.deepEqual(said(`${POS} procedure p(c : character; s : string) is begin report c & s & integer'image(character'pos(c)); end;`,
    `p('x', "yz"); p(s => "yz", c => '0'); ${int("n(character'('0'))")} ${int("n(character'('A'))")}`), ['xyz120', '0yz48', '48', '65']);
});

test('#12088 an overloaded function takes the literal where its parameter is a character; a string and a std_logic stay as they are', () => {
  assert.deepEqual(said("function f(c : character) return integer is begin return character'pos(c); end; function f(c : string) return integer is begin return c'length; end;",
    [int("f('A')"), int("f('1')"), int('f("AB")'), int('f("1")')].join(' ')), ['65', '49', '2', '1']);
  assert.deepEqual(said("function f(c : character) return integer is begin return character'pos(c); end; function f(c : std_logic) return integer is begin return 1; end;", int("f('A')")), ['65']);
  assert.deepEqual(said('function f(x : std_logic) return std_logic is begin return not x; end; function g(x : bit) return bit is begin return not x; end;',
    "report std_logic'image(f('0')); report bit'image(g('1'));"), ["'1'", "'0'"]);
});

test("#12088 a subtype of character, a string's element, and a type of the design with such literals", () => {
  assert.deepEqual(said(`subtype up is character range 'A' to 'Z'; function u(c : up) return integer is begin return character'pos(c); end; ${POS}
    type h is ('0', '1', 'A', 'B'); function f(c : h) return integer is begin return h'pos(c); end;`,
  [int("u('C')"), int('n(s(2))'), int("f('A')"), int("f('1')")].join(' '), 'variable s : string(1 to 2) := "Hi";'), ['67', '105', '2', '1']);
});

test("#12088 a case on the parameter, beside an integer, nested, an array's element, a default of '1'", () => {
  assert.deepEqual(said(`function h(c : character) return integer is begin case c is when '0' to '9' => return character'pos(c) - 48; when 'A' to 'F' => return character'pos(c) - 55; when others => return 99; end case; end;
    function g(c : character; k : integer) return integer is begin return character'pos(c) + k; end;
    function up(c : character) return character is begin if c >= 'a' and c <= 'z' then return character'val(character'pos(c) - 32); end if; return c; end;
    ${POS.replace('c : character', "c : character := '1'")} type ca is array (0 to 2) of character; constant k : ca := ('0', '1', 'A');`,
  ["h('0')", "h('1')", "h('C')", "h('x')", "g('A', 1)", "g(k => 2, c => '1')", "n(up('a'))", "n(up(up('0')))", 'n(k(1))', 'n'].map(int).join(' ')),
  ['0', '1', '12', '99', '66', '51', '65', '48', '49', '49']);
});

test("#12088 '0' and '1' of functions of std_logic and of bit stay theirs; overloads told apart by their other argument or by a qualified literal", () => {
  assert.deepEqual(said("function v(x : std_logic) return integer is begin if x = '1' then return 1; elsif x = '0' then return 0; else return 2; end if; end; function b(x : bit) return integer is begin return bit'pos(x); end;",
    ["v('1')", "v('0')", "v('Z')", "b('1')", "b('0')"].map(int).join(' ')), ['1', '0', '2', '1', '0']);
  for (const type of ['std_logic', 'bit', 'std_ulogic']) {
    const two = ["function f(c : character; x : integer) return integer is begin return character'pos(c); end;", `function f(c : ${type}; x : boolean) return integer is begin return 7; end;`];
    for (const d of [two, [...two].reverse()]) assert.deepEqual(said(d.join(' '), ["f('1', 3)", "f('1', true)", "f('0', 3)"].map(int).join(' ')), ['49', '7', '48'], type);
  }
  assert.deepEqual(said("function f(c : character) return integer is begin return character'pos(c); end; function f(c : std_logic) return integer is begin return 7; end;",
    ["f(std_logic'('1'))", "f(character'('1'))"].map(int).join(' ')), ['7', '49']);
});

test("#12088 a procedure's that drives a signal, and a package's function", () => {
  assert.deepEqual(said("signal s : std_logic_vector(7 downto 0); procedure p(c : character; signal y : out std_logic_vector(7 downto 0)) is begin y <= std_logic_vector(to_unsigned(character'pos(c), 8)); end;",
    `p('0', s); wait for 1 ns; ${int('to_integer(unsigned(s))')} p('A', s); wait for 1 ns; ${int('to_integer(unsigned(s))')}`), ['48', '65']);
  assert.deepEqual(said('', ["work.p.n('A')", "n('0')"].map(int).join(' '), '', `package p is function n(c : character) return integer; end;\npackage body p is ${POS} end;\nuse work.p.all;`), ['65', '48']);
});

test("#12088 a generic's and a port's literal, by place, by name and through a component", () => {
  assert.deepEqual(said("signal x, y, z : integer; component u is generic (g : character := '0'); port (c : in character; y : out integer); end component;", ['x', 'y', 'z'].map(int).join(' '), '',
    "entity u is generic (g : character := '0'); port (c : in character; y : out integer); end;\narchitecture r of u is begin y <= character'pos(g) * 1000 + character'pos(c); end;",
    "a1 : entity work.u generic map ('1') port map ('A', x); a2 : entity work.u port map (c => '1', y => y); a3 : u generic map (g => 'A') port map ('0', z);"), ['49065', '48049', '65048']);
});

test('#12088 the circuit has the character, by a function, a procedure, a case and an instance; a literal of the design\'s own type its position', async () => {
  const text = `${USE}
entity u is generic (g : character := '0'); port (c : in character; y : out std_logic_vector(7 downto 0)); end;
architecture r of u is begin y <= std_logic_vector(to_unsigned(character'pos(c) + character'pos(g) - 48, 8)); end;
${USE}
entity g is port (a : in std_logic_vector(1 downto 0); y, p, h, i : out std_logic_vector(7 downto 0)); end;
architecture r of g is ${SLV} constant k : character := 'B'; type own is ('1', '0', 'A');
  procedure put(c : character; signal o : out std_logic_vector(7 downto 0)) is begin o <= slv(c); end;
  function hex(c : character) return integer is begin case c is when '0' to '9' => return character'pos(c) - 48; when 'A' to 'F' => return character'pos(c) - 55; when others => return 99; end case; end;
  function at(c : own) return integer is begin return own'pos(c); end;
begin
  with a select y <= slv('A') when "00", slv(k) when "01", slv('0') when "10", slv(character'('1')) when others;
  process (a) begin if a(0) = '1' then put('1', p); else put('A', p); end if; end process;
  h <= std_logic_vector(to_unsigned(hex('C') + 16 * at('0') + 64 * at('A'), 8)) when a(0) = '1' else std_logic_vector(to_unsigned(hex('1'), 8));
  e : entity work.u generic map ('1') port map ('A', i);
end;`;
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: [{ path: 't.vhd', lang: 'vhdl', text }] }).diags.map(x => x.message), []);
  const lines = [], syn = await synthesizeOpen(elaborate(compile([{ path: 't.vhd', lang: 'vhdl', text }]), 'g'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const nl = readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top });
  const out = runCells(nl, { clocks: [], sim: {}, stim: [0n, 1n, 2n, 3n].map(a => ({ a })), outs: ['y', 'p', 'h', 'i'] });
  assert.deepEqual(out.map(o => ['y', 'p', 'h', 'i'].map(n => Number(o[n].v))), [[65, 65, 1, 66], [66, 49, 156, 66], [48, 65, 1, 66], [49, 49, 156, 66]]);
});

test('#12088 to Verilog, which has no character: refused with its reason, as before, nothing translated wrong', () => {
  const r = translateSource(`${USE}\nentity g is port (y : out std_logic_vector(7 downto 0)); end;\narchitecture r of g is\n${SLV}\nbegin y <= slv('A'); end;`, { path: 't.vhd', to: 'verilog' });
  assert.deepEqual(r.errors, [{ line: 2, message: "the type 'character' (not declared in this unit) cannot be translated to Verilog" }]);
});

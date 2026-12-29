// The parts of a signal or an output port that nothing assigns (#11592). The words, the ranges and the values are XST 14.7's
// (Spartan-3E, 20 pairs of designs, VHDL and Verilog, each with its twin whose every bit is assigned and which says nothing, and 10
// more, 2026-12-29).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { primitiveSources } from '../core/unisim.js';
import { hintFor, hintText } from '../core/hints.js';

const HEAD = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const said = (lang, text, top = 't') => {
  const sources = [{ path: lang === 'vhdl' ? 't.vhd' : 't.v', lang, text }], lib = compile([...primitiveSources(sources), ...sources]), d = elaborate(lib, top);
  return [...lib.errors, ...d.diags, ...designChecks(lib, d, { sources })].map(x => `${x.severity} ${x.line} ${x.tool}: ${x.message}`);
};
const vhdl = (decl, body, ports = 'clk, a : in std_logic; n : out std_logic_vector(3 downto 0)', before = '') =>
  said('vhdl', `${before}${HEAD}entity t is port (${ports}); end t;\narchitecture r of t is\n${decl}\nbegin\n${body}\nend r;\n`);
const verilog = (body, ports = 'input a, output [3:0] n', before = '') => said('verilog', `${before}module t(${ports});\n${body}\nendmodule\n`);
const signal = (line, name, value) => `warning ${line} Silinx:653: Signal <${name}> is used but never assigned. This sourceless signal will be automatically connected to value ${value}.`;
const A = 'a : in std_logic; n : out std_logic_vector(3 downto 0)', S = 'signal s : std_logic_vector(3 downto 0);';
const clocked = b => `process (clk) begin if rising_edge(clk) then ${b} end if; end process;`;

test('#11592 a vector\'s bits: a range, two ranges, in VHDL and in Verilog; none missing: nothing', () => {
  assert.deepEqual(vhdl(S, 's(3 downto 2) <= a & not a;\nn <= s;', A), [signal(4, 's<1:0>', '00')]);
  assert.deepEqual(vhdl(S, 's <= a & not a & a & a;\nn <= s;', A), []);
  assert.deepEqual(vhdl(S, 's(2) <= a;\ns(0) <= not a;\nn <= s;', A), [signal(4, 's<3>', '0'), signal(4, 's<1>', '0')]);
  assert.deepEqual(verilog('wire [3:0] s;\nassign s[3:2] = {a, ~a};\nassign n = s;'), [signal(2, 's<1:0>', '00')]);
  assert.deepEqual(verilog('wire [3:0] s;\nassign s[2] = a;\nassign s[0] = ~a;\nassign n = s;'), [signal(2, 's<3>', '0'), signal(2, 's<1>', '0')]);
  assert.deepEqual(verilog('wire [3:0] s;\nassign s[3:2] = {a, ~a};\nassign s[1:0] = {a, a};\nassign n = s;'), []);
});

test('#11592 the initial value is the one named', () => {
  assert.deepEqual(vhdl('signal s : std_logic_vector(3 downto 0) := "0101";', 's(3 downto 2) <= a & not a;\nn <= s;', A), [signal(4, 's<1:0>', '01')]);
  assert.deepEqual(verilog("reg [3:0] s = 4'b0101;\nalways @(posedge clk) s[3:2] <= {a, ~a};\nassign n = s;", 'input clk, input a, output [3:0] n'), [signal(2, 's<1:0>', '01')]);
});

test('#11592 an index\'s and a loop\'s reach', () => {
  assert.deepEqual(vhdl(S, `${clocked('for k in 0 to 2 loop s(k) <= a; end loop;')}\nn <= s;`), [signal(4, 's<3>', '0')]);
  assert.deepEqual(vhdl(S, `${clocked('for k in 0 to 3 loop s(k) <= a; end loop;')}\nn <= s;`), []);
  const IN = w => `input clk, input a, input ${w}i, output [3:0] n`;
  assert.deepEqual(verilog('reg [3:0] s;\nalways @(posedge clk) s[i] <= a;\nassign n = s;', IN('')), [signal(2, 's<3:2>', '00')]);
  assert.deepEqual(verilog('reg [3:0] s;\nalways @(posedge clk) s[i] <= a;\nassign n = s;', IN('[1:0] ')), []);
});

test('#11592 an output port: the top\'s, and an inner unit\'s, said of the inner unit alone', () => {
  assert.deepEqual(vhdl('', 'n(3 downto 2) <= a & not a;', A), ['warning 2 Silinx:1306: Output <n<1:0>> is never assigned.']);
  assert.deepEqual(verilog('assign n[3:2] = {a, ~a};'), ['warning 1 Silinx:1306: Output <n<1:0>> is never assigned.']);
  const sub = `${HEAD}entity u is port (a : in std_logic; y : out std_logic_vector(3 downto 0)); end u;\narchitecture r of u is begin y(3 downto 2) <= a & not a; end r;\n`;
  const inner = line => [`warning ${line} Silinx:1305: Output <y<1:0>> is never assigned. Tied to value 00.`];
  assert.deepEqual(vhdl(S, 'i : entity work.u port map (a => a, y => s);\nn <= not s;', A, sub), inner(2));
  assert.deepEqual(vhdl('', 'i : entity work.u port map (a => a, y => n);', A, sub), inner(2));
  assert.deepEqual(verilog('wire [3:0] s;\nu i(.a(a), .y(s));\nassign n = ~s;', undefined, 'module u(input a, output [3:0] y);\nassign y[3:2] = {a, ~a};\nendmodule\n'), inner(1));
  // (part of a signal, on an instance's narrower output)
  const two = `${HEAD}entity u is port (a : in std_logic; y : out std_logic_vector(1 downto 0)); end u;\narchitecture r of u is begin y <= a & not a; end r;\n`;
  assert.deepEqual(vhdl(S, 'i : entity work.u port map (a => a, y => s(3 downto 2));\nn <= not s;', A, two), [signal(7, 's<1:0>', '00')]);
});

test('#11592 an array\'s element and a record\'s field', () => {
  const ARR = 'type m is array (0 to 3) of std_logic_vector(3 downto 0); signal s : m;', P = 'a : in std_logic; i : in std_logic_vector(1 downto 0); n : out std_logic_vector(3 downto 0)';
  const drive = l => l.map(k => `s(${k}) <= a & a & a & a;`).join(' ');
  assert.deepEqual(vhdl(ARR, `${drive([0, 1, 2])}\nn <= s(to_integer(unsigned(i)));`, P), [signal(4, 's<3>', '0000')]);
  assert.deepEqual(vhdl(ARR, `${drive([0, 1, 2, 3])}\nn <= s(to_integer(unsigned(i)));`, P), []);
  const REC = 'type p is record x, y : std_logic_vector(1 downto 0); end record; signal s : p;';
  assert.deepEqual(vhdl(REC, 's.x <= a & not a;\nn <= s.x & s.y;', A), [signal(4, 's.y', '00')]);
  assert.deepEqual(vhdl(REC, 's.x <= a & not a; s.y <= a & a;\nn <= s.x & s.y;', A), []);
});

test('#11592 nothing said: bits nothing reads, bits not known, a procedure, a Verilog initial block', () => {
  assert.deepEqual(vhdl(S, 's(3 downto 2) <= a & not a;\nn <= s(3 downto 2);', 'a : in std_logic; n : out std_logic_vector(1 downto 0)'), []);
  assert.deepEqual(verilog('reg [3:0] s; integer k;\nalways @(posedge clk) for (k = 0; k < 3; k = k + 1) s[k] <= a;\nassign n = s;', 'input clk, input a, output [3:0] n'), []);
  const proc = 'procedure put(signal x : out std_logic_vector(3 downto 0); v : in std_logic) is begin x(1 downto 0) <= v & v; end put;';
  assert.deepEqual(vhdl(`${S}\n${proc}`, `process (clk) begin if rising_edge(clk) then s(3 downto 2) <= a & a; put(s, a); end if; end process;\nn <= s;`), []);
  assert.deepEqual(verilog("reg [3:0] s = 4'b1111;\ninitial s[2] = 1'b0;\nassign n = s & {4{a}};"), []);
});

test('#11592 a range read in part, an ascending vector', () => {
  assert.deepEqual(vhdl(S, 's(3 downto 2) <= a & not a;\nn <= s(3 downto 1);', 'a : in std_logic; n : out std_logic_vector(2 downto 0)'), [signal(4, 's<1>', '0')]);
  assert.deepEqual(vhdl('signal s : std_logic_vector(0 to 3);', 's(0 to 1) <= a & not a;\nn <= s;', A), [signal(4, 's<2:3>', '00')]);
});

test('#11592 several elements of an array, part of one, its initial value', () => {
  const ARR = (init = '') => `type m is array (0 to 3) of std_logic_vector(3 downto 0); signal s : m${init};`, P = 'a : in std_logic; i : in std_logic_vector(1 downto 0); n : out std_logic_vector(3 downto 0)';
  const run = (drive, init) => vhdl(ARR(init), `${drive}\nn <= s(to_integer(unsigned(i)));`, P), put = l => l.map(k => `s(${k}) <= a & a & a & a;`).join(' ');
  assert.deepEqual(run(put([0, 3])), ['warning 4 Silinx:1781: Signal <s<1:2>> is used but never assigned. Tied to default value.']);
  assert.deepEqual(run(put([0, 2])), [signal(4, 's<1>', '0000'), signal(4, 's<3>', '0000')]);
  assert.deepEqual(run(`${put([0, 1, 2])} s(3)(3 downto 2) <= a & a;`), [signal(4, 's<3><1:0>', '00')]);
  assert.deepEqual(run(put([0, 1, 2]), ' := (3 => "0101", others => "0000")'), [signal(4, 's<3>', '0101')]);
  assert.deepEqual(run(put([0, 1, 2, 3]), ' := (3 => "0101", others => "0000")'), []);
});

test('#11592 several fields of a record, part of one', () => {
  const REC = 'type p is record x, y, z : std_logic_vector(1 downto 0); end record; signal s : p;', n = '\nn <= s.x & (s.y xor s.z);';
  assert.deepEqual(vhdl(REC, `s.x <= a & not a;${n}`, A), [signal(4, 's.y', '00'), signal(4, 's.z', '00')]);
  assert.deepEqual(vhdl(REC, `s.x <= a & not a; s.y(1) <= a; s.z <= a & a;${n}`, A), [signal(4, 's.y<0>', '0')]);
  assert.deepEqual(vhdl(REC, `s.x <= a & not a; s.y <= a & a; s.z <= a & a;${n}`, A), []);
});

test('#11592 an output port with a default value: an inner unit\'s names it', () => {
  const D = 'std_logic_vector(3 downto 0) := "0101"';
  assert.deepEqual(vhdl('', 'n(3 downto 2) <= a & not a;', `a : in std_logic; n : out ${D}`), ['warning 2 Silinx:1306: Output <n<1:0>> is never assigned.']);
  const sub = `${HEAD}entity u is port (a : in std_logic; y : out ${D}); end u;\narchitecture r of u is begin y(3 downto 2) <= a & not a; end r;\n`;
  assert.deepEqual(vhdl(S, 'i : entity work.u port map (a => a, y => s);\nn <= not s;', A, sub), ['warning 2 Silinx:1305: Output <y<1:0>> is never assigned. Tied to value 01.']);
});

test('#11592 a primitive on some bits: those it drives and those it reads', () => {
  const buf = (ks, more = '') => said('vhdl', `${HEAD}library unisim; use unisim.vcomponents.all;\nentity t is port (clk : in std_logic; n : out std_logic_vector(3 downto 0)); end t;
architecture r of t is signal s, b : std_logic_vector(3 downto 0); begin\n${ks.map(k => `b${k} : BUFG port map (I => s(${k}), O => b(${k})); s(${k}) <= clk;`).join('\n')}\n${more}\nend r;\n`);
  // (s(0) is neither read nor assigned: another message in XST, Xst:1780, that Silinx does not give)
  assert.deepEqual(buf([1, 2, 3], 'n <= b(3 downto 1) & clk;'), []);
  assert.deepEqual(buf([1, 2, 3], 'n <= b;'), [signal(4, 'b<0>', '0')]);
  assert.deepEqual(buf([0, 1, 2, 3], 'n <= b;'), []);
});

test('#11592 silenced on its line; each message has its help, in English and in Portuguese', () => {
  assert.deepEqual(vhdl(`${S} -- silinx: ignore unassigned-signal`, 's(3 downto 2) <= a & not a;\nn <= s;', A), []);
  const help = (check, message) => { const h = hintFor({ check, message }); return [h?.id, ...['en', 'pt'].map(l => /'([^']+)'/.exec(hintText({ check, message }, l).explain)[1])]; };
  for (const name of ['s<1:0>', 's<3>', 's<3><1:0>', 's.y', 's.y<0>']) assert.deepEqual(help('unassigned-signal', signal(1, name, '0').split('Silinx:653: ')[1]), ['unassigned-signal-bits', name, name]);
  assert.deepEqual(help('unassigned-signal', 'Signal <s<1:2>> is used but never assigned. Tied to default value.'), ['unassigned-signal-bits', 's<1:2>', 's<1:2>']);
  assert.deepEqual(help('unassigned-output', 'Output <y<1:0>> is never assigned. Tied to value 00.'), ['unassigned-output-bits', 'y<1:0>', 'y<1:0>']);
  assert.equal(hintFor({ check: 'unassigned-signal', message: signal(1, 's', 'GND').split('Silinx:653: ')[1] }).id, 'unassigned-signal');
});

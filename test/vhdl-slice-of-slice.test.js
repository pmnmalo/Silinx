// VHDL: a slice or an index of a slice whose bounds are known at run time only (#11434), which keeps its prefix's indexes, and a slice of a
// parameter given such a slice, past the parameter's own bounds (#11435). The values, and where the simulation stops, are GHDL 6.1.0's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { synthesisInput } from '../core/synth-front.js';
import { designOf, diffCycles } from './compiled-diff.js';
import { checkCModel } from './corpus/writers-c-model.mjs';
import { noCC } from './c-helpers.js';

const USE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const design = (h, l, body) => `${USE}entity t is end entity;
architecture a of t is
  signal s : unsigned(7 downto 0) := x"A5";
  function part(v : unsigned; k : integer) return integer is begin return to_integer(v(k downto v'low)); end function;
begin
  process
    variable g : unsigned(7 downto 0) := x"A5"; variable z : unsigned(0 to 7) := x"A5"; variable b : std_logic;
    variable h : integer := ${h}; variable l : integer := ${l}; variable n : integer;
  begin
    wait for 5 ns;
    ${body}
    report integer'image(n);
    wait;
  end process;
end architecture;
`;
/** What the design says, with no warning at its elaboration. */
function said(h, l, body) {
  const r = simulate([{ path: 't.vhd', text: design(h, l, body) }], 't', { until: 1e6 });
  assert.deepEqual([...r.errors, ...r.lib.errors, ...r.design.diags].map(m => m.message), [], body);
  return r.sim.log.map(m => m.text);
}
const read = x => `n := to_integer(${x});`, bit = x => `b := ${x}; if b = '1' then n := 1; elsif b = '0' then n := 0; end if;`;
const gives = rows => { for (const [h, l, body, value] of rows) assert.deepEqual(said(h, l, body), [String(value)], body); };
const stops = rows => { for (const [h, l, body, what] of rows) assert.deepEqual(said(h, l, body), [`${what} (in t/process_7)`, 'simulation finished ($error) at 5 ns'], body); };

test('#11434 a slice of a run-time slice: the bits of its prefix\'s indexes, descending and ascending, of bounds constant or not', () => {
  gives([[6, 2, read('g(h downto l)(5 downto 3)'), 4], [6, 2, read('s(h downto l)(5 downto 3)'), 4], [6, 2, read('g(h downto l)(h - 1 downto l + 1)'), 4], [6, 2, read('g(6 downto 2)(h - 1 downto l + 1)'), 4],
    [6, 2, read('z(l to h)(3 to 5)'), 1], [6, 2, read('z(l to h)(l + 1 to h - 1)'), 1], [6, 2, read('g(h downto l)(5 downto 3)(4 downto 3)'), 0], [6, 2, read('g(h downto l)(h - 1 downto l)(5 downto 3)'), 4],
    [6, 2, read('z(1 to 7)(l to h)(3 to 5)'), 1], [6, 2, "n := g(h downto l)(5 downto 3)'left;", 5], [1, 2, read('g(h downto l)(9 downto 10)'), 0]]);
});

test('#11434 an index of one', () => {
  gives([[6, 2, bit('g(h downto l)(5)'), 1], [6, 2, bit('g(h downto l)(l)'), 1], [6, 2, bit('g(h downto l)(5 downto 3)(4)'), 0], [6, 2, bit('z(l to h)(h - 1)'), 1]]);
});

test('#11434 assigned: the bits of its prefix\'s indexes alone', () => {
  gives([[6, 2, `g(h downto l)(5 downto 3) := "011"; ${read('g')}`, 157], [6, 2, `g(h downto l)(h - 1 downto l + 1) := "011"; ${read('g')}`, 157], [6, 2, `g(h downto l)(4) := '1'; ${read('g')}`, 181],
    [6, 2, `z(l to h)(3 to 5) := "011"; ${read('z')}`, 173], [6, 2, `s(h downto l)(5 downto 3) <= "011"; wait for 1 ns; ${read('s')}`, 157]]);
});

test('#11434 outside the slice it is of, or that one outside its vector: an error', () => {
  stops([[6, 2, read('g(h downto l)(7 downto 3)'), 'slice 7 downto 3 out of range 6 downto 2'], [6, 2, read('g(h downto l)(h - 1 downto l)(h downto l + 1)'), 'slice 6 downto 3 out of range 5 downto 2'],
    [6, 2, bit('g(h downto l)(7)'), 'index 7 out of range 6 downto 2'], [6, 2, 'g(h downto l)(7 downto 3) := "00110";', 'slice 7 downto 3 out of range 6 downto 2'],
    [6, 2, "g(h downto l)(7) := '0';", 'index 7 out of range 6 downto 2'], [6, 3, read('z(l to h)(2 to 4)'), 'slice 2 to 4 out of range 3 to 6'],
    [9, 2, read('g(h downto l)(5 downto 3)'), 'slice 9 downto 2 out of range 7 downto 0'], [9, 2, 'g(h downto l)(5 downto 3) := "011";', 'slice 9 downto 2 out of range 7 downto 0']]);
});

test('#11435 a slice of a parameter past its own bounds: an error; in them, its value', () => {
  stops([[4, 2, 'n := part(g(h downto l), 6);', 'slice 6 downto 2 out of range 4 downto 2'], [6, 2, 'n := part(g(h downto l)(6 downto 3), 7);', 'slice 7 downto 3 out of range 6 downto 3']]);
  gives([[6, 2, 'n := part(g(h downto l), 5);', 9], [6, 2, 'n := part(g(7 downto l)(h downto 3), 5);', 4], [6, 2, 'n := part(g(h downto l), 1);', 0]]);
});

test('#11434 a change of the first slice\'s bounds alone runs a concurrent assignment and a process (all) again, a target\'s too', () => {
  const run = (item, change) => {
    const text = `${USE}entity t is end entity;
architecture a of t is
  signal g : unsigned(7 downto 0) := x"A5"; signal h : integer := 6; signal l : integer := 2; signal y : std_logic; signal w : unsigned(2 downto 0);
begin
  ${item}
  process begin wait for 5 ns; report "changed"; ${change} wait for 5 ns; report "goes on"; wait; end process;
end architecture;
`;
    const r = simulate([{ path: 't.vhd', text }], 't', { until: 1e6 });
    assert.deepEqual([...r.errors, ...r.lib.errors, ...r.design.diags].map(m => m.message), [], item);
    return r.sim.log.map(m => m.text);
  };
  const out = (what, p) => ['changed', `${what} (in t/${p}_6)`, 'simulation finished ($error) at 5 ns'];
  assert.deepEqual(run('y <= g(h downto l)(5);', 'h <= 4;'), out('index 5 out of range 4 downto 2', 'assign'));
  assert.deepEqual(run('y <= g(h downto l)(3);', 'l <= 4;'), out('index 3 out of range 6 downto 4', 'assign'));
  assert.deepEqual(run('w <= g(h downto l)(5 downto 3);', 'h <= 4;'), out('slice 5 downto 3 out of range 4 downto 2', 'assign'));
  assert.deepEqual(run('process (all) begin w <= g(h downto l)(5 downto 3); end process;', 'l <= 4;'), out('slice 5 downto 3 out of range 6 downto 4', 'process'));
  assert.deepEqual(run("w(h - 4 downto 0)(1) <= '1';", 'h <= 4;'), out('index 1 out of range 0 downto 0', 'assign'));
  assert.deepEqual(run("process (all) begin w <= \"000\"; w(h - 4 downto 0)(1) <= '1'; end process;", 'h <= 4;'), out('index 1 out of range 0 downto 0', 'process'));
  assert.deepEqual(run('y <= g(h downto l)(5);', 'h <= 7;'), ['changed', 'goes on']);
});

const PORTS = `${USE}entity t is port (g : in unsigned(7 downto 0); h, l : in unsigned(1 downto 0); y0, y1, y2, y3 : out unsigned(7 downto 0)); end entity;
architecture a of t is signal hi : integer range 0 to 7 := 7; signal lo : integer range 0 to 7;
begin
  hi <= to_integer(h) + 4; lo <= to_integer(l);
  y0 <= resize(g(hi downto lo)(4 downto 3), 8);
  y1 <= resize(g(hi downto lo)(hi - 1 downto lo), 8);
  y2 <= "0000000" & g(hi downto lo)(hi);
  process (g, hi, lo) begin y3 <= g; y3(hi downto lo)(4 downto 3) <= "10"; end process;
end architecture;
`;

test('#11434 synthesized, in the compiled simulator and in the C model: as in the simulation, no warnings', async () => {
  const src = [{ path: 't.vhd', lang: 'vhdl', text: PORTS }], d = designOf(src, 't');
  assert.deepEqual([...d.lib.errors, ...d.diags].map(m => m.message), []);
  assert.deepEqual((await synthesisInput(d)).warnings, []);
  const r = await diffCycles(src, 't', { cycles: 256, inputs: k => ({ g: (k * 89 + 23) % 256, h: k % 4, l: (k >> 2) % 4 }) });
  assert.deepEqual([r.mismatches, r.log.map(m => m.text)], [[], []]);
  assert.ok(r.bits >= 256 * 32, `${r.bits} bits compared`);
});

test('#11434 the C model', { skip: noCC }, () => {
  assert.deepEqual(checkCModel({ path: 't.vhd', lang: 'vhdl', top: 't', text: PORTS }), { status: 'pass' });
});

// VHDL: numeric_std's functions and operators of vectors that name no type, literals and what is made of them, resize("110", 5), "110" / 2, are of the type
// that is wanted: a signed's assigned to a signed, beside one, as its actual, in its field, returned (#12049). The values are GHDL 6.1.0's (--std=93 and --std=08).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runCells } from './diff-synth.js';

const USE = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;';
const source = (text, std = '93') => [{ path: 't.vhd', lang: 'vhdl', text, std, vhdl2008: std === '2008' }];
const bench = (d, s) => `${USE}\nentity tb is end;\narchitecture a of tb is\n${d}\nbegin\nprocess begin\n${s} wait; end process;\nend;`;
// what the bench reports after each statement, [statement, integer shown], with no message of any kind besides, Check Syntax's too
const values = (d, list, std) => {
  const src = source(bench(d, list.map(([s, x]) => `${s} wait for 1 ns; report integer'image(${x});`).join('\n')), std), r = simulate(src, 'tb', { until: 1e8 });
  assert.deepEqual([...(r.errors ?? []), ...(r.design?.diags ?? [])].map(x => x.message), []);
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(x => x.message), []);
  assert.deepEqual(r.sim.log.filter(l => l.kind === 'warning').map(l => l.text), []);
  return r.sim.log.map((l, k) => `${list[k][0] || list[k][1]} ${l.text.trim()}`);
};
const agree = (d, list, std) => assert.deepEqual(values(d, list, std), list.map(([s, x, v]) => `${s || x} ${v}`));
const VECTORS = `signal s : signed(4 downto 0); signal t : signed(2 downto 0); signal p : signed(5 downto 0); signal u : unsigned(4 downto 0); signal b : std_logic := '1'; signal z : std_logic := '0';
signal h : boolean; constant m2 : signed(4 downto 0) := "11110"; type rs is record x : signed(4 downto 0); end record; signal r : rs; type ts is array (0 to 1) of signed(4 downto 0); signal q : ts;
function f(x : signed) return signed is begin return x; end; function g(x : signed(4 downto 0)) return integer is begin return to_integer(x); end; function rt return signed is begin return resize("110", 5); end;
function o(x : std_logic_vector) return integer is begin return 100; end; function o(x : signed) return integer is begin return to_integer(x); end; procedure pr(x : in signed; signal y : out signed) is begin y <= x; end;`;
const into = (l, list) => list.map(([x, v]) => [`${l} <= ${x};`, `to_integer(${l})`, v]);
const WANTED = [
  ...into('s', [['resize("110", 5)', -2], ['resize(b & "10", 5)', -2], ['resize("1" & "10", 5)', -2], ['resize(b & b & z, 5)', -2], ['resize("110" and "111", 5)', -2], ['resize(not "001", 5)', -2], ['resize(resize("110", 4), 5)', -2],
    ['resize("110", 4) & "1"', -3], ["signed'(resize(\"110\", 5))", -2], ['f(resize("110", 5))', -2], ['resize("110", 5) + 1', -1], ['"00001" + resize("110", 5)', -1], ['m2 + resize("110", 5)', -4], ['resize("110", 5) - m2', 0],
    ['not resize("110", 5)', 1], ['resize(abs "110", 5)', 2], ['resize("110" / 2, 5)', -1], ['rt', -2]]),
  ...into('t', [['shift_right("110", 1)', -1], ['shift_right(b & "10", 1)', -1], ['abs "110"', 2], ['"110" / 2', -1], ['"110" / "010"', -1], ['"110" rem 2', 0], ['-"110"', 2], ['shift_left("110", 1)', -4], ['rotate_right("110", 1)', 3], ['"110" + "001"', -1]]),
  ...into('p', [['"110" * "110"', 4], ['"110" * 2', -4], ['2 * "110"', -4], ['t * "110"', 2]]),
  ...[['resize("110", 5) = m2', 1], ['m2 = resize("110", 5)', 1], ['resize("111", 5) > m2', 1], ["\"110\" / 2 = signed'(\"111\")", 1]].map(([x, v]) => [`h <= ${x};`, "boolean'pos(h)", v]),
  ['r <= (x => resize("110", 5));', 'to_integer(r.x)', -2], ['q <= (resize("110", 5), resize("101", 5));', 'to_integer(q(0)) * 100 + to_integer(q(1))', -203], ['pr(resize("110", 5), s);', 'to_integer(s)', -2],
  ['', 'g(resize("110", 5))', -2], ['', 'o(resize("110", 5))', -2], ['', 'to_integer(m2 + resize("110", 5))', -4],
  // (an unsigned's, as before)
  ...into('u', [['resize("110", 5)', 6], ['shift_right("11000", 1)', 12], ['"11000" / 2', 12], ['resize(b & "10", 5)', 6], ["unsigned'(resize(\"110\", 5))", 6], ['resize("110", 5) + 1', 7], ['not resize("110", 5)', 25], ['"11000" mod 7', 3]])];

test('#12049 numeric_std of literals alone is a signed where one is wanted: assigned, an operand, an argument, a field, returned', () => {
  for (const std of ['93', '2008']) agree(VECTORS, WANTED, std);
});

test('#12049 the circuit gives the same, with no message', async () => {
  const src = source(`${USE}
entity t is port (clk, b : in std_logic; s, x : out signed(4 downto 0); u : out unsigned(4 downto 0)); end;
architecture a of t is signal n : signed(4 downto 0); function rt return signed is begin return resize("110", 5); end;
begin process (clk) begin if rising_edge(clk) then n <= resize(b & "10", 5) + 1; u <= resize(b & "10", 5); end if; end process; s <= n; x <= rt; end;`), lines = [];
  assert.deepEqual(hdlCheck({ path: 't.vhd', sources: src, lint: false }).diags.map(x => x.message), []);
  const syn = await synthesizeOpen(elaborate(compile(src), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /warning/i.test(l)), []);
  const out = runCells(readYosysJson(syn.files[`${syn.top}.json`], { top: syn.top }), { clocks: ['clk'], sim: {}, stim: [0n, 0n, 0n, 1n, 1n, 1n].map(b => ({ b })), outs: ['s', 'x', 'u'] });
  const seen = out.map(o => ['s', 'x', 'u'].map(n => BigInt.asUintN(5, o[n].v).toString(2).padStart(5, '0')).join(' '));
  assert.deepEqual([seen[2], seen[5]], ['00011 11110 00010', '11111 11110 00110']);   // (2 + 1, -2 + 1)
});

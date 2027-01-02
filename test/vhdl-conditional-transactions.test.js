// A conditional or a selected assignment whose chosen branch says nothing (#12148): no last else, or unaffected. It makes no transaction, and a
// change that waits still comes; and a branch of several elements makes each. The changes of s and their times (ns) are GHDL 6.1.0's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { diffSynth } from './diff-synth.js';

const LIBS = 'library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;\n';
const STIMULI = "en<='1'; wait for 12 ns; en<='0'; wait for 30 ns; en<='1'; wait for 3 ns; en<='0'; wait for 2 ns; en<='1'; wait for 40 ns; en<='0'; wait;";
/** The changes of s in the bench of the statements: 'time value, …', no warning. */
function changes(statements, type = "std_logic := '0'", stimuli = STIMULI) {
  const text = `${LIBS}entity tb is end;
architecture r of tb is
  signal s : ${type}; signal en : std_logic := '0'; signal v : std_logic_vector(1 downto 0) := "00"; signal a : std_logic := '0';
begin
  ${statements}
  process begin ${stimuli} end process;
  a <= not a after 7 ns when now < 100 ns else '0'; v <= en & a;
  process (s) begin report to_string(s); end process;
end;
`, r = simulate([{ path: 't.vhd', lang: 'vhdl', text, vhdl2008: true }], 'tb', { until: 2e5 });
  assert.deepEqual(r.errors.map(e => e.message), []);
  return r.sim.log.filter(e => e.kind === 'note').map(e => `${e.time / 1e3} ${e.text}`).join(', ');
}

// [name, the statements, the changes, s's type]
const FORMS = [
  [`a clock that stops: the change that waits still comes`, `s <= not s after 10 ns when en = '1';`, `0 0, 10 1, 20 0, 52 1, 62 0, 72 1, 82 0, 92 1`],
  [`else unaffected`, `s <= not s after 10 ns when en = '1' else unaffected;`, `0 0, 10 1, 20 0, 52 1, 62 0, 72 1, 82 0, 92 1`],
  [`two conditions, no last else`, `s <= '1' after 5 ns when en = '1' else '0' after 9 ns when a = '1';`, `0 0, 5 1, 21 0, 47 1, 100 0`],
  [`unaffected in the middle`, `s <= '1' after 5 ns when en = '1' else unaffected when a = '1' else '0' after 2 ns;`, `0 0, 5 1, 16 0, 52 1, 89 0`],
  [`with … select, unaffected when others`, `with v select s <= '1' after 5 ns when "10", '0' after 3 ns when "01", unaffected when others;`, `0 0, 5 1, 15 0, 47 1, 94 0`],
  [`with … select?`, `with v select? s <= a after 5 ns when "1-", unaffected when others;`, `0 0, 12 1, 47 0, 54 1, 61 0, 68 1, 75 0, 82 1, 89 0`],
  [`a guard on a vector`, `s <= "10" & en & a after 6 ns when v = "11";`, `0 0000, 13 1001, 55 1011, 62 1010, 69 1011, 76 1010, 83 1011, 90 1010`, 'std_logic_vector(3 downto 0) := "0000"'],
  [`a guard on one bit of a vector`, `s <= a & "01" & en after 6 ns when v(1) = '1';`, `0 0000, 6 0011, 13 1011, 18 1010, 48 0010, 53 0011, 55 1011, 62 0011, 69 1011, 76 0011, 83 1011, 90 0011, 93 0010`, 'std_logic_vector(3 downto 0) := "0000"'],
  [`parts of a vector, each with its condition`, `s(2) <= a after 6 ns when en = '1'; s(3) <= '1'; s(1 downto 0) <= v after 4 ns when v(0) = '1';`, `0 0000, 0 1000, 11 1011, 13 1111, 16 1101, 48 1001, 53 1011, 55 1111, 62 1011, 69 1111, 76 1011, 83 1111, 90 1011, 95 1001`, 'std_logic_vector(3 downto 0) := "0000"'],
  [`two elements and a condition`, `s <= '1' after 4 ns, '0' after 20 ns when en = '1';`, `0 0, 4 1, 20 0, 46 1, 67 0`],
  [`two elements in each branch`, `s <= '1' after 4 ns, '0' after 9 ns when en = '1' else 'X' after 1 ns, 'Z' after 3 ns;`, `0 0, 4 1, 9 0, 13 X, 15 Z, 46 X, 51 1, 56 0, 88 X, 90 Z`],
  [`transport`, `s <= transport a after 10 ns when en = '1';`, `0 0, 17 1, 52 0, 59 1, 66 0, 73 1, 80 0, 87 1, 94 0`],
  [`reject … inertial`, `s <= reject 2 ns inertial a after 10 ns when en = '1';`, `0 0, 17 1, 52 0, 59 1, 66 0, 73 1, 80 0, 87 1, 94 0`],
  [`two drivers, no delay: each keeps its own value, not the resolved one`, `s <= '1' when en = '1'; s <= a when en = '0';`, `0 0, 0 X, 12 1, 14 X, 21 1, 28 X, 35 1, 42 X, 91 1, 98 X, 105 1, 105 X`],
  [`unaffected alone`, `s <= unaffected;`, `0 0`],
  [`in a process (VHDL-2008)`, `process (en, s, a) begin s <= not s after 10 ns when en = '1'; end process;`, `0 0, 10 1, 20 0, 52 1, 62 0, 72 1, 82 0, 92 1`],
  [`in a process, two elements`, `process (en, a) begin s <= '1' after 4 ns, '0' after 9 ns when en = '1' else unaffected; end process;`, `0 0, 4 1, 16 0, 46 1, 93 0`],
  [`in a process, over an assignment before it`, `process (en, a) begin s <= a; s <= '1' when en = '1'; end process;`, `0 0, 0 1, 14 0, 21 1, 28 0, 35 1, 42 0, 42 1, 45 0, 47 1, 87 0, 91 1, 98 0, 105 1, 105 0`],
];
for (const [name, statements, expected, type] of FORMS) test(`#12148 ${name}`, () => assert.equal(changes(statements, type), expected));

test('#12148 a change that waits is kept when the condition becomes true again', () =>
  assert.equal(changes("s <= '1' after 20 ns when en = '1' else unaffected;", undefined, "en<='1'; wait for 5 ns; en<='0'; wait for 5 ns; en<='1'; wait;"), '0 0, 20 1'));

test('#12148 the synthesis is as before: a latch and its warning with no else, none at a clock\'s edge or with every branch', async () => {
  for (const [statement, latch, clock] of [["y <= a when en = '1';", true], ["y <= a when en = '1' else unaffected;", true], ["y <= a when en = '1' else b when e2 = '1';", true],
    ['y <= a when rising_edge(clk);', false, 'clk'], ["y <= a when en = '1' else b;", false]]) {
    const text = `${LIBS}entity t is port (clk, en, e2 : in std_logic; a, b : in std_logic_vector(3 downto 0); y : out std_logic_vector(3 downto 0)); end;\narchitecture r of t is begin ${statement} end;\n`;
    const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text, vhdl2008: true }], top: 't', clock, sim: { cycles: 100, clock }, seed: 3 });
    assert.equal(r.status, 'pass', r.reason);
    assert.deepEqual(r.warnings.map(w => w.replace(/ from process .*/, '')), latch ? ['Warning: Latch inferred for signal `\\t.\\y\''] : [], statement);
  }
});

// Refused before ("statements after the clock edge branch"): a part or an aggregate given at a clock's edge, its own value written in the place of an else
for (const [name, statements, registers, decls = ''] of [
  ['each bit in a generate', 'g : for i in 0 to 3 generate y(i) <= a(i) when rising_edge(clk); end generate;', { FDRE: 4 }],
  ['each bit in a generate, after a reset', "g : for i in 0 to 3 generate y(i) <= '0' when en = '1' else a(i) when rising_edge(clk); end generate;", { FDCE: 4 }],
  ['separate bits and a part', 'y(0) <= a(0) when rising_edge(clk); y(1) <= a(1) when rising_edge(clk); y(3 downto 2) <= b(1 downto 0) when rising_edge(clk);', { FDRE: 4 }],
  ['an aggregate', '(u, v) <= a(1 downto 0) when rising_edge(clk); y <= "00" & u & v;', { FDRE: 2 }, 'signal u, v : std_logic;'],
]) test(`#12148 ${name}, given at a clock's edge: flip-flops, no warning`, async () => {
  const text = `${LIBS}entity t is port (clk, en : in std_logic; a, b : in std_logic_vector(3 downto 0); y : out std_logic_vector(3 downto 0)); end;\narchitecture r of t is ${decls} begin ${statements} end;\n`;
  const r = await diffSynth({ name: 't', sources: [{ path: 't.vhd', lang: 'vhdl', text, vhdl2008: true }], top: 't', clock: 'clk', sim: { cycles: 100, clock: 'clk' }, seed: 3 });
  assert.deepEqual([r.status, r.reason ?? null, r.warnings], ['pass', null, []]);
  assert.deepEqual(Object.fromEntries(Object.entries(r.cells).filter(([k]) => /^(FD|LD)/.test(k))), registers);
});

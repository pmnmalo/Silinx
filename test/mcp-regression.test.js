// The MCP server's verification plan and regression (#8704, server/mcp-regression.js): verification_plan reads a
// project's plan (none: its regression runs its test benches) and writes it, its problems refused; regression runs every
// check of the plan and every other test bench (a VHDL one and a Verilog one, a random one per seed, a proof through
// verify, its counterexample not written), keeps its result in build/regression.json, the plan read against it; only
// some items; a plan with problems refused; the escapes (a bug found late, its test run by every regression: kept, back);
// an example's plan (isqrt-fpga's) copied with the project.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

const CNT = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is port (clk, rst, en : in std_logic; q : out std_logic_vector(3 downto 0)); end cnt;
architecture rtl of cnt is
  signal c : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then
      if rst = '1' then c <= (others => '0'); elsif en = '1' then c <= c + 1; end if;
    end if;
  end process;
  q <= std_logic_vector(c);
end rtl;
`;
const REF = `module cnt_ref (input clk, rst, en, output [3:0] q);
  reg [3:0] c = 0;
  assign q = c;
  always @(posedge clk) if (rst) c <= 0; else if (en) c <= c + 1;
endmodule
`;
// a directed bench (VHDL): ten counts, then its end message, its clock left running
const TB_CNT = `library ieee; use ieee.std_logic_1164.all;
entity tb_cnt is end;
architecture sim of tb_cnt is
  signal clk, rst : std_logic := '1';
  signal en : std_logic := '1';
  signal q : std_logic_vector(3 downto 0);
begin
  uut: entity work.cnt port map (clk => clk, rst => rst, en => en, q => q);
  clk <= not clk after 5 ns;
  process begin
    wait for 12 ns; rst <= '0';
    wait for 100 ns;
    assert q = "1010" report "q is not 10" severity error;
    report "Simulation finished OK" severity note;
    wait;
  end process;
end;
`;
// a random bench (Verilog): its value the seed's, a cover point each way
const TB_RAND = `module tb_rand;
  integer v;
  initial begin
    v = $urandom % 2;
    if (v == 0) $display("even"); // @cover even
    else $display("odd"); // @cover odd
    $finish;
  end
endmodule
`;
const D = 'xc3s250e';

before(async () => {
  tmp = await scratchEnv('silinx-mcp-regression-');
  await ok('new_project', { name: 'r' });
  await ok('write_file', { project: 'r', path: `${D}/src/cnt.vhd`, text: CNT });
  await ok('set_top', { project: 'r', top: 'cnt' });
  await ok('write_file', { project: 'r', path: `${D}/sim/cnt_ref.v`, text: REF });
  await ok('write_file', { project: 'r', path: `${D}/sim/tb_cnt.vhd`, text: TB_CNT });
  await ok('write_file', { project: 'r', path: `${D}/sim/tb_rand.v`, text: TB_RAND });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const item = (id, method, check, what = `${id} is checked`) => ({ id, module: 'cnt', what, method, check });

test('#8704 no plan: the regression runs the test benches; its result kept', async () => {
  let r = await ok('verification_plan', { project: 'r' });
  assert.equal(r.text, 'r has no verification plan (verification.json): its regression runs its test benches.');
  assert.deepEqual([r.data.exists, r.data.items, r.data.problems, r.data.lastRun], [false, [], [], null]);
  r = await ok('regression', { project: 'r' });
  assert.equal(r.text, ['passed: tb_cnt at 112 ns; coverage: statements 5/5 (100%), branches 4/5 (80%), toggles 11/14 (78%)',
    'passed: tb_rand at 0 ns; coverage: statements 4/5 (80%), branches 1/2 (50%), cover points 1/2 (50%)',
    'Regression: 2 checks, 2 passed, 0 failed, 0 did not finish, 0 did not run.'].join('\n'));
  assert.deepEqual(r.data.counts, { passed: 2, failed: 0, timeout: 0, error: 0, done: 0, kept: 0 });
  assert.equal(r.data.path, 'build/regression.json');
  const kept = JSON.parse((await ok('read_file', { project: 'r', path: 'build/regression.json' })).text);
  assert.deepEqual(kept.checks.map(c => [c.bench, c.status]), [['tb_cnt', 'passed'], ['tb_rand', 'passed']]);
  assert.match(kept.at, /^\d{4}-\d\d-\d\dT/);
});

test('#8704 the plan written and read; its problems refused', async () => {
  await fails('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt', seeds: [1] }), item('count', 'formal', { proof: 'assertions' })] },
    'the plan is not written: item \'count\': check: seeds: a random item\'s; item \'count\': id: another item has it');
  assert.equal((await ok('verification_plan', { project: 'r' })).data.exists, false, 'nothing written');
  const items = [item('count', 'directed', { bench: 'tb_cnt' }, 'it counts from reset'), item('parity', 'random', { bench: 'tb_rand', seeds: [1, 2, 3, 4] }),
    item('same', 'formal', { proof: 'equivalence', reference: 'cnt_ref' }, 'it is its reference')];
  let r = await ok('verification_plan', { project: 'r', items });
  assert.equal(r.text, 'Verification plan written: 3 items (verification.json).');
  const text = (await ok('read_file', { project: 'r', path: 'verification.json' })).text;
  assert.deepEqual(JSON.parse(text), { version: 1, items });
  r = await ok('verification_plan', { project: 'r' });
  assert.equal(r.text, ['Verification plan of r: 3 items.',
    'count (cnt, directed: tb_cnt): it counts from reset [not run]',
    'parity (cnt, random: tb_rand, seeds 1, 2, 3, 4): parity is checked [not run]',
    'same (cnt, formal: equivalence with cnt_ref): it is its reference [not run]'].join('\n'));
});

test('#8704 the regression of the plan: each item\'s checks, a proof through verify, the items\' verdicts; only some items; the plan read against it', async () => {
  let r = await ok('regression', { project: 'r' });
  const lines = r.text.split('\n');
  assert.deepEqual(lines.filter(l => /^(passed|FAILED|did not)/.test(l)).map(l => l.replace(/; coverage: .*/, '')), ['passed: tb_cnt at 112 ns',
    'passed: tb_rand (seed 1) at 0 ns', 'passed: tb_rand (seed 2) at 0 ns', 'passed: tb_rand (seed 3) at 0 ns', 'passed: tb_rand (seed 4) at 0 ns',
    'passed: cnt: equivalence with cnt_ref (proved)']);
  assert.deepEqual(lines.slice(lines.indexOf('The verification plan:')), ['The verification plan:', '  done: count (cnt, directed): its test bench passes',
    '  done: parity (cnt, random): its test bench passes with 4 seeds, every cover point reached (2)', '  done: same (cnt, formal): proved',
    'Regression: 6 checks, 6 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 3 of 3 items done.']);
  assert.equal((await P.fileTree('r')).filter(f => /verify_cnt/.test(f)).length, 0, 'no counterexample written');
  r = await ok('verification_plan', { project: 'r' });
  assert.deepEqual(r.text.split('\n').slice(1), ['count (cnt, directed: tb_cnt): it counts from reset [done: its test bench passes]',
    'parity (cnt, random: tb_rand, seeds 1, 2, 3, 4): parity is checked [done: its test bench passes with 4 seeds, every cover point reached (2)]',
    'same (cnt, formal: equivalence with cnt_ref): it is its reference [done: proved]']);
  assert.deepEqual(r.data.lastRun.counts, { passed: 6, failed: 0, timeout: 0, error: 0, done: 3, kept: 0 });
  // (only some items: theirs, the other benches left out)
  r = await ok('regression', { project: 'r', items: ['count'] });
  assert.equal(r.text, ['passed: tb_cnt at 112 ns; coverage: statements 5/5 (100%), branches 4/5 (80%), toggles 11/14 (78%)', 'The verification plan:',
    '  done: count (cnt, directed): its test bench passes', 'Regression: 1 check, 1 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 1 of 1 item done.'].join('\n'));
  assert.deepEqual(r.data.only, ['count']);
  await fails('regression', { project: 'r', items: ['count', 'nope'] }, 'items: no item \'nope\' in the plan');
});

test('#8704 an item not done: a bench that fails, a seed that misses a cover point, a bench that is gone; a plan with problems refused', async () => {
  await ok('write_file', { project: 'r', path: `${D}/sim/tb_cnt.vhd`, text: TB_CNT.replace('"1010"', '"0011"') });
  await ok('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt' }), item('parity', 'random', { bench: 'tb_rand', seeds: [2] }),
    item('gone', 'directed', { bench: 'tb_gone' })] });
  const r = await ok('regression', { project: 'r' });
  const lines = r.text.split('\n');
  assert.deepEqual(lines.slice(0, 2), ['FAILED: tb_cnt at 112 ns; coverage: statements 5/5 (100%), branches 4/5 (80%), toggles 11/14 (78%)', `  q is not 10 (${D}/sim/tb_cnt.vhd:13)`]);
  assert.deepEqual(lines.slice(lines.indexOf('The verification plan:')), ['The verification plan:', '  NOT DONE: count (cnt, directed): tb_cnt FAILED',
    '  NOT DONE: parity (cnt, random): cover point odd never reached', '  NOT DONE: gone (cnt, directed): tb_gone did not run',
    'Regression: 3 checks, 1 passed, 1 failed, 0 did not finish, 1 did not run; the plan: 0 of 3 items done.']);
  await ok('write_file', { project: 'r', path: `${D}/sim/tb_cnt.vhd`, text: TB_CNT });
  await ok('write_file', { project: 'r', path: 'verification.json', text: '{"version": 1, "items": [{"id": "x"}]}' });
  await fails('regression', { project: 'r' }, 'verification.json: item \'x\': module: the module it verifies; item \'x\': what: what is checked, a sentence; item \'x\': method: directed, random, formal; item \'x\': check: { bench }: fix the plan first (verification_plan)');
  const v = await ok('verification_plan', { project: 'r' });
  assert.deepEqual(v.data.problems.length, 4);
  assert.ok(v.text.split('\n').includes('WARNING: item \'x\': module: the module it verifies'));
  await ok('verification_plan', { project: 'r', items: [] });
  assert.equal((await ok('verification_plan', { project: 'r' })).text, 'Verification plan of r: 0 items.');
});

test('#8704 the escapes: written with their problems refused, their tests run by every regression, kept or back, read against the last run', async () => {
  const esc = { id: 'skip9', module: 'cnt', seen: 'the display skipped 9 on the board', foundBy: 'board', date: '2026-12-10', cause: 'the enable was sampled a cycle late', test: 'tb_cnt' };
  await fails('verification_plan', { project: 'r', escapes: [{ ...esc, date: '2026-13-01' }] }, 'the plan is not written: escape \'skip9\': date: when it was found, YYYY-MM-DD');
  let r = await ok('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt' })], escapes: [esc] });
  assert.equal(r.text, 'Verification plan written: 1 item, 1 escape (verification.json).');
  r = await ok('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt' }), item('parity', 'random', { bench: 'tb_rand', seeds: [1, 2] })] });
  assert.deepEqual(r.data.escapes, [esc], 'items written alone: the escapes kept');
  r = await ok('regression', { project: 'r' });
  const lines = r.text.split('\n');
  assert.deepEqual(lines.slice(lines.indexOf('The escapes:')), ['The escapes:', '  kept: skip9 (cnt, found on the board on 2026-12-10): its test passes',
    'Regression: 3 checks, 3 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done; the escapes: 1 of 1 kept.']);
  r = await ok('verification_plan', { project: 'r' });
  assert.deepEqual(r.text.split('\n').slice(-2), ['Escapes:', 'skip9 (cnt, found by board on 2026-12-10, test tb_cnt): the display skipped 9 on the board; cause: the enable was sampled a cycle late [kept: its test passes]']);
  // (the bug back: its test fails)
  await ok('write_file', { project: 'r', path: `${D}/sim/tb_cnt.vhd`, text: TB_CNT.replace('"1010"', '"1001"') });
  r = await ok('regression', { project: 'r' });
  assert.ok(r.text.split('\n').includes('  BACK: skip9 (cnt, found on the board on 2026-12-10): tb_cnt FAILED'), r.text);
  assert.deepEqual(r.data.counts.kept, 0);
  await ok('write_file', { project: 'r', path: `${D}/sim/tb_cnt.vhd`, text: TB_CNT });
  await ok('verification_plan', { project: 'r', items: [], escapes: [] });
});

test('#8704 an example with a plan: isqrt-fpga\'s, copied with the project, its regression: both items done', async () => {
  await ok('new_project_from_example', { example: 'isqrt-fpga', name: 'q' });
  let r = await ok('verification_plan', { project: 'q' });
  assert.deepEqual(r.text.split('\n').map(l => l.replace(/\): .*/, ')')), ['Verification plan of q: 2 items.', 'display (isqrt_top, directed: tb_isqrt)', 'c-function (isqrt, random: tb_isqrt_random)']);
  r = await ok('regression', { project: 'q' });
  assert.deepEqual(r.text.split('\n').slice(-4), ['The verification plan:', '  done: display (isqrt_top, directed): its test bench passes',
    '  done: c-function (isqrt, random): its test bench passes, every cover point reached (3)', 'Regression: 2 checks, 2 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done.']);
});

test('#8707 an item\'s least mutation score through the MCP: written, read, and the regression\'s verdict by it', async () => {
  let r = await ok('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt', mutation: 60 })] });
  r = await ok('verification_plan', { project: 'r' });
  assert.match(r.text.split('\n')[1], /^count \(cnt, directed: tb_cnt, mutation score at least 60%\): /);
  r = await ok('regression', { project: 'r' });
  assert.ok(r.text.split('\n').includes('  done: count (cnt, directed): its test bench passes; mutation score 82% (9 of 11 mutants killed, at least 60%)'), r.text);
  assert.deepEqual(r.data.items[0].mutation, { min: 60, score: 82, killed: 9, live: 11, survived: r.data.items[0].mutation.survived });
  assert.equal(r.data.items[0].mutation.survived.length, 2);
  // (above its score: not done, its survivors under it)
  await ok('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt', mutation: 90 })] });
  r = await ok('regression', { project: 'r' });
  const lines = r.text.split('\n');
  const at = lines.indexOf('  NOT DONE: count (cnt, directed): mutation score 82%, at least 90% wanted (9 of 11 mutants killed)');
  assert.ok(at > 0, r.text);
  assert.ok(lines[at + 1].startsWith('    survived: ') && lines[at + 2].startsWith('    survived: '), r.text);
  await fails('verification_plan', { project: 'r', items: [item('count', 'directed', { bench: 'tb_cnt', mutation: 120 })] }, "the plan is not written: item 'count': check: mutation: the least mutation score, 0 to 100 (%)");
  await ok('verification_plan', { project: 'r', items: [] });
});

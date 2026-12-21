// The verification plan and the regression (#8704, the verification roadmap's phase 3, #8659): core/verification-plan.js's
// format and its problems, core/regression.js's checks (a plan's, a random item's seeds, the other test benches), a
// test bench's run (it passes when it ends with no error: $finish, nothing left to happen, its end message; it fails on
// an error or a failed assertion; it does not finish; it does not compile), in VHDL and in Verilog, its coverage, the
// items' verdicts (directed, random with its cover points over its seeds, formal), the escapes (their problems, their
// tests run every time, kept or back) and the report's lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlan, checkPlan, planText, emptyPlan, PLAN_PATH } from '../core/verification-plan.js';
import { benchesOf, regressionChecks, runBench, runRegression, regressionLines } from '../core/regression.js';
import { compile } from '../core/compile.js';

// a 4-bit counter, and its test benches
const CNT_V = `module cnt (input clk, input rst, output reg [3:0] q);
  always @(posedge clk) if (rst) q <= 0; else q <= q + 1;
endmodule
`;
const TB_V = (body, name = 'tb_cnt') => `module ${name};
  reg clk = 0, rst = 1;
  wire [3:0] q;
  cnt uut (.clk(clk), .rst(rst), .q(q));
  always #5 clk = ~clk;
${body}
endmodule
`;
const PASS_V = TB_V(`  initial begin
    #12 rst = 0;
    #100 if (q !== 4'd10) $error("q is %0d, not 10", q);
    $display("TEST PASSED");
  end`);
const FINISH_V = TB_V(`  initial begin
    #12 rst = 0;
    #100 $finish;
  end`, 'tb_finish');
const FAIL_V = TB_V(`  initial begin
    #12 rst = 0;
    #100 if (q !== 4'd3) $error("q is %0d, not 3", q);
    $display("TEST PASSED");
  end`, 'tb_fail');
const FREE_V = TB_V(`  initial #12 rst = 0;`, 'tb_free');
// a bench whose value comes from $urandom: the seed's; its cover points, one only hit when the value is odd
const RAND_V = `module tb_rand;
  integer v;
  initial begin
    v = $urandom % 2;
    if (v == 0) $display("even"); // @cover even
    else $display("odd"); // @cover odd
    $finish;
  end
endmodule
`;
const CNT_VHD = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cntv is port (clk, rst : in std_logic; q : out unsigned(3 downto 0)); end;
architecture rtl of cntv is
  signal r : unsigned(3 downto 0) := (others => '0');
begin
  process (clk) begin if rising_edge(clk) then if rst = '1' then r <= (others => '0'); else r <= r + 1; end if; end if; end process;
  q <= r;
end;
`;
const TB_VHD = (check, name = 'tb_cntv') => `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity ${name} is end;
architecture sim of ${name} is
  signal clk, rst : std_logic := '1';
  signal q : unsigned(3 downto 0);
begin
  uut: entity work.cntv port map (clk => clk, rst => rst, q => q);
  clk <= not clk after 5 ns;
  process begin
    wait for 12 ns; rst <= '0';
    wait for 100 ns;
    assert q = ${check} report "q is " & integer'image(to_integer(q)) severity error;
    report "Simulation finished OK" severity note;
    wait;
  end process;
end;
`;

const src = (path, text, role = 'design') => ({ path, lang: path.endsWith('.vhd') ? 'vhdl' : 'verilog', text, role });
const DESIGN = [src('src/cnt.v', CNT_V), src('src/cntv.vhd', CNT_VHD)];
const SIMS = [src('sim/tb_cnt.v', PASS_V, 'sim'), src('sim/tb_finish.v', FINISH_V, 'sim'), src('sim/tb_fail.v', FAIL_V, 'sim'), src('sim/tb_free.v', FREE_V, 'sim'),
  src('sim/tb_rand.v', RAND_V, 'sim'), src('sim/tb_cntv.vhd', TB_VHD('10'), 'sim'), src('sim/tb_cntv_bad.vhd', TB_VHD('3', 'tb_cntv_bad'), 'sim')];
const SRCS = [...DESIGN, ...SIMS];
const BENCHES = benchesOf(compile(SRCS), f => f.startsWith('sim/'));

const item = (id, method, check, module = 'cnt') => ({ id, module, what: `${id} is checked`, method, check });

test('#8704 the plan: no file an empty plan; its text; a right plan has no problems', () => {
  assert.equal(PLAN_PATH, 'verification.json');
  for (const none of [null, undefined, '', '  \n']) assert.deepEqual(parsePlan(none), { plan: emptyPlan(), problems: [] });
  const plan = { version: 1, items: [item('count', 'directed', { bench: 'tb_cnt' }), item('rand', 'random', { bench: 'tb_rand', seeds: [1, 2, 3], time_ns: 500, end: 'done' }),
    item('same', 'formal', { proof: 'equivalence', reference: 'cnt_ref', depth: 30 }), item('asserts', 'formal', { proof: 'assertions' }),
    item('never', 'formal', { proof: 'property', property: 'never', state: 'err' }), item('excl', 'formal', { proof: 'property', property: 'exclusive', outputs: ['a', 'b'] })] };
  assert.deepEqual(checkPlan(plan), []);
  const text = planText(plan);
  assert.ok(text.startsWith('{\n  "version": 1,\n  "items": [\n    {\n      "id": "count",') && text.endsWith('}\n'));
  assert.deepEqual(parsePlan(text), { plan, problems: [] });
  assert.equal(planText({ items: [] }), '{\n  "version": 1,\n  "items": []\n}\n', 'its version first, written when it has none');
});

test('#8704 the plan\'s problems, each naming its item', () => {
  assert.deepEqual(parsePlan('{ x').problems.length, 1);
  assert.match(parsePlan('{ x').problems[0], /^verification\.json is not JSON: /);
  assert.deepEqual(parsePlan('[1]'), { plan: emptyPlan(), problems: ['verification.json: not a plan (an object with its items)'] });
  assert.deepEqual(parsePlan('{"version": 2, "items": []}').problems, ['version 2: this Silinx reads version 1 of the plan']);
  const probs = items => checkPlan({ items });
  assert.deepEqual(probs([{ id: '9x', module: 'a b', what: ' ', method: 'fuzz', check: { bench: 'tb' } }]),
    ['item \'9x\': id: a name of letters, digits, \'_\', \'.\' and \'-\' (a letter first, at most 64)', 'item \'9x\': module: the module it verifies', 'item \'9x\': what: what is checked, a sentence', 'item \'9x\': method: directed, random, formal']);
  assert.deepEqual(probs([item('a', 'directed', { bench: 'tb' }), item('A', 'directed', { bench: 'tb' })]), ['item \'A\': id: another item has it']);
  assert.deepEqual(probs([7]), ['item 1: not an item']);
  assert.deepEqual(probs([item('a', 'directed', null)]), ['item \'a\': check: { bench }']);
  assert.deepEqual(probs([item('a', 'formal', null)]), ['item \'a\': check: { proof }']);
  assert.deepEqual(probs([item('a', 'directed', { bench: 'tb', seeds: [1] })]), ['item \'a\': check: seeds: a random item\'s']);
  assert.deepEqual(probs([item('a', 'directed', { proof: 'assertions' })]), ['item \'a\': check: a directed item\'s is a test bench, not a proof', 'item \'a\': check: bench: the test bench (its module)']);
  assert.deepEqual(probs([item('a', 'random', { bench: 'tb', seeds: [] })]), ['item \'a\': check: seeds: 1 to 100 seeds']);
  assert.deepEqual(probs([item('a', 'random', { bench: 'tb', seeds: [0] })]), ['item \'a\': check: seeds: whole numbers from 1 to 4294967295']);
  assert.deepEqual(probs([item('a', 'random', { bench: 'tb', seeds: [3, 3] })]), ['item \'a\': check: seeds: a seed twice']);
  assert.deepEqual(probs([item('a', 'random', { bench: 'tb', time_ns: 0, end: '' })]), ['item \'a\': check: time_ns: more than 0, at most 1000000000 ns', 'item \'a\': check: end: the message that ends the bench']);
  assert.deepEqual(probs([item('a', 'formal', { proof: 'guess' })]), ['item \'a\': check: proof: equivalence, assertions, property']);
  assert.deepEqual(probs([item('a', 'formal', { proof: 'equivalence', bench: 'tb' })]), ['item \'a\': check: a proof has no test bench', 'item \'a\': check: reference: the reference module']);
  assert.deepEqual(probs([item('a', 'formal', { proof: 'assertions', reference: 'r', depth: 1001 })]), ['item \'a\': check: reference: an equivalence\'s only', 'item \'a\': check: depth: 1 to 1000 cycles']);
  assert.deepEqual(probs([item('a', 'formal', { proof: 'property', property: 'reach' })]), ['item \'a\': check: state: the state of the drawing']);
  assert.deepEqual(probs([item('a', 'formal', { proof: 'property', property: 'exclusive', outputs: ['x'] })]), ['item \'a\': check: outputs: two or more 1-bit outputs']);
  assert.deepEqual(probs([item('a', 'formal', { proof: 'property', property: 'returns' })]), ['item \'a\': check: state: the state of the drawing']);   // (#8774)
  assert.deepEqual(probs([item('a', 'formal', { proof: 'property', property: 'always' })]), ['item \'a\': check: property: never, reach, exclusive, returns']);
});

test('#8704 the test benches: the simulation files\' modules with no ports; the checks of a plan in order, a random item\'s seeds, the other benches once', () => {
  assert.deepEqual(BENCHES.map(b => b.module), ['tb_cnt', 'tb_cntv', 'tb_cntv_bad', 'tb_fail', 'tb_finish', 'tb_free', 'tb_rand']);
  assert.deepEqual(BENCHES[0], { module: 'tb_cnt', file: 'sim/tb_cnt.v' });
  const plan = { items: [item('rand', 'random', { bench: 'tb_rand', seeds: [4, 9] }), item('count', 'directed', { bench: 'TB_CNT' }), item('again', 'directed', { bench: 'tb_cnt' }),
    item('gone', 'directed', { bench: 'tb_gone' }), item('same', 'formal', { proof: 'equivalence', reference: 'cnt_ref' })] };
  const checks = regressionChecks(plan, BENCHES);
  assert.deepEqual(checks.map(c => [c.id, c.kind, c.items]), [
    ['bench:tb_rand#4', 'bench', ['rand']], ['bench:tb_rand#9', 'bench', ['rand']], ['bench:tb_cnt', 'bench', ['count', 'again']],
    ['bench:tb_gone', 'missing', ['gone']], ['proof:same', 'proof', ['same']],
    ['bench:tb_cntv', 'bench', []], ['bench:tb_cntv_bad', 'bench', []], ['bench:tb_fail', 'bench', []], ['bench:tb_finish', 'bench', []], ['bench:tb_free', 'bench', []]]);
  assert.deepEqual(checks[0], { id: 'bench:tb_rand#4', kind: 'bench', module: 'cnt', bench: 'tb_rand', file: 'sim/tb_rand.v', seed: 4, timeNs: null, end: null, items: ['rand'], escapes: [] });
  assert.deepEqual(checks[4].proof, { proof: 'equivalence', reference: 'cnt_ref' });
  // (a time or an end of its own: a run of its own)
  assert.deepEqual(regressionChecks({ items: [item('a', 'directed', { bench: 'tb_cnt' }), item('b', 'directed', { bench: 'tb_cnt', time_ns: 50 })] }, BENCHES).slice(0, 2).map(c => c.id), ['bench:tb_cnt', 'bench:tb_cnt@50']);
  assert.deepEqual(regressionChecks(emptyPlan(), []), []);
});

test('#8704 a test bench\'s run: it passes when it ends with no error (its end message, $finish, nothing left to happen), in Verilog and in VHDL', () => {
  let r = runBench(SRCS, 'tb_cnt');
  assert.deepEqual([r.status, r.endedNs, r.messages], ['passed', 112, []]);
  assert.equal(r.coverage.summary, 'Coverage of tb_cnt: statements 3/3 (100%), branches 2/2 (100%), toggles 11/12 (91%)');
  r = runBench(SRCS, 'tb_finish');
  assert.deepEqual([r.status, r.endedNs, r.messages], ['passed', 112, []]);
  r = runBench(SRCS, 'tb_cntv');
  assert.deepEqual([r.status, r.endedNs, r.messages], ['passed', 112, []], 'VHDL: its "Simulation finished OK"');
  // (nothing left to happen: a bench with no clock)
  r = runBench([src('sim/tb_none.v', 'module tb_none; reg a; initial begin a = 0; #3 a = 1; end endmodule\n', 'sim')], 'tb_none');
  assert.deepEqual([r.status, r.endedNs], ['passed', null], 'nothing left to happen: the simulator does not say when');
  assert.equal(regressionLines({ checks: [{ kind: 'bench', bench: 'tb_none', seed: null, ...r, coverage: null }], items: [], counts: { passed: 1, failed: 0, timeout: 0, error: 0 } })[0], 'passed: tb_none (nothing left to happen)');
  // (its own end message)
  r = runBench(SRCS, 'tb_free', { end: 'never said' , timeNs: 200 });
  assert.equal(r.status, 'timeout');
});

test('#8704 a test bench\'s run: it fails on an error or a failed assertion; it does not finish; it does not compile', () => {
  let r = runBench(SRCS, 'tb_fail');
  assert.deepEqual([r.status, r.endedNs, r.messages], ['failed', 112, ['q is 10, not 3 (sim/tb_fail.v:8)']]);
  r = runBench(SRCS, 'tb_cntv_bad');
  assert.deepEqual([r.status, r.endedNs, r.messages], ['failed', 112, ['q is 10 (sim/tb_cntv_bad.vhd:12)']]);
  r = runBench(SRCS, 'tb_free', { timeNs: 1000 });
  assert.deepEqual([r.status, r.endedNs, r.messages], ['timeout', 1000, ['it was still running at 1000 ns: give it a time_ns in the plan, or end it ($finish, std.env.finish, or report "Simulation finished OK")']]);
  r = runBench(SRCS, 'tb_free', { timeNs: 1e6, limits: { steps: 10, timeoutS: 60 } });
  assert.equal(r.status, 'timeout');
  assert.match(r.messages[0], /^it stopped at its limit of 10 time steps in 1000 ns: /);
  let t = 0;
  r = runBench(SRCS, 'tb_free', { timeNs: 1e9, now: () => (t += 61000) });
  assert.match(r.messages[0], /^it stopped at its time limit \(60 s\): /);
  r = runBench([src('sim/tb_x.v', 'module tb_x; nope u (); endmodule\n', 'sim')], 'tb_x');
  assert.equal(r.status, 'error');
  assert.equal(r.coverage, null);
  assert.equal(r.messages.length, 1);
  assert.deepEqual(runBench(SRCS, 'tb_nothing').messages.length, 1);
});

test('#8704 a random bench\'s seed: the simulation\'s; the same seed the same run', () => {
  const odd = [1, 2, 3, 4, 5, 6, 7, 8].map(seed => runBench(SRCS, 'tb_rand', { seed }).coverage.units.find(u => u.module === 'tb_rand').points.find(p => p.name === 'odd').count);
  assert.ok(odd.includes(0) && odd.includes(1), `both values among the seeds: ${odd}`);
  assert.deepEqual(runBench(SRCS, 'tb_rand', { seed: 3 }).coverage.totals, runBench(SRCS, 'tb_rand', { seed: 3 }).coverage.totals);
});

test('#8704 the regression: each item\'s verdict (directed, random over its seeds and its cover points, formal) and its report', async () => {
  // (the seeds that give an even value, and one that gives an odd one)
  const parity = seed => (runBench(SRCS, 'tb_rand', { seed }).coverage.units.find(u => u.module === 'tb_rand').points.find(p => p.name === 'odd').count ? 'odd' : 'even');
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const even = seeds.filter(s => parity(s) === 'even'), odd = seeds.filter(s => parity(s) === 'odd');
  const proofs = { same: { status: 'proved' }, asserts: { status: 'bounded', messages: ['no failure in 20 cycles'] }, oops: { status: 'failed', messages: ['cycle 3: q differs'] } };
  const plan = { items: [item('count', 'directed', { bench: 'tb_cnt' }), item('vhdl', 'directed', { bench: 'tb_cntv' }, 'cntv'),
    item('half', 'random', { bench: 'tb_rand', seeds: [even[0]] }), item('both', 'random', { bench: 'tb_rand', seeds: [even[0], odd[0]] }),
    item('same', 'formal', { proof: 'equivalence', reference: 'cnt_ref' }), item('asserts', 'formal', { proof: 'assertions' }), item('oops', 'formal', { proof: 'equivalence', reference: 'cnt_ref' }),
    item('gone', 'directed', { bench: 'tb_gone' })] };
  const seen = [];
  const r = await runRegression(plan, { benches: BENCHES.filter(b => !['tb_free'].includes(b.module)), srcs: SRCS, prove: async c => proofs[c.items[0]], onCheck: c => seen.push(c.id) });
  assert.deepEqual(seen, r.checks.map(c => c.id));
  assert.deepEqual(r.items.map(i => [i.id, i.done, i.why]), [
    ['count', true, 'its test bench passes'], ['vhdl', true, 'its test bench passes'],
    ['half', false, 'cover point odd never reached'], ['both', true, 'its test bench passes with 2 seeds, every cover point reached (2)'],
    ['same', true, 'proved'], ['asserts', false, 'bounded, not proved'], ['oops', false, 'failed'], ['gone', false, 'tb_gone did not run']]);
  assert.deepEqual(r.counts, { passed: 7, failed: 3, timeout: 0, error: 1, done: 4, kept: 0 });
  const lines = regressionLines(r);
  const RAND = 'coverage: statements 4/5 (80%), branches 1/2 (50%), cover points 1/2 (50%)';
  assert.deepEqual(lines, [
    'passed: tb_cnt at 112 ns; coverage: statements 3/3 (100%), branches 2/2 (100%), toggles 11/12 (91%)',
    'passed: tb_cntv at 112 ns; coverage: statements 5/5 (100%), branches 4/4 (100%), toggles 11/12 (91%)',
    `passed: tb_rand (seed ${even[0]}) at 0 ns; ${RAND}`, `passed: tb_rand (seed ${odd[0]}) at 0 ns; ${RAND}`,
    'passed: cnt: equivalence with cnt_ref (proved)',
    'passed: cnt: assertions (bounded)', '  no failure in 20 cycles',
    'FAILED: cnt: equivalence with cnt_ref (failed)', '  cycle 3: q differs',
    'did not run: tb_gone', '  no test bench tb_gone in the project',
    'FAILED: tb_cntv_bad at 112 ns; coverage: statements 5/5 (100%), branches 4/4 (100%), toggles 11/12 (91%)', '  q is 10 (sim/tb_cntv_bad.vhd:12)',
    'FAILED: tb_fail at 112 ns; coverage: statements 3/3 (100%), branches 2/2 (100%), toggles 11/12 (91%)', '  q is 10, not 3 (sim/tb_fail.v:8)',
    'passed: tb_finish at 112 ns; coverage: statements 3/3 (100%), branches 2/2 (100%), toggles 10/12 (83%)',
    'The verification plan:',
    '  done: count (cnt, directed): its test bench passes', '  done: vhdl (cntv, directed): its test bench passes',
    '  NOT DONE: half (cnt, random): cover point odd never reached', '  done: both (cnt, random): its test bench passes with 2 seeds, every cover point reached (2)',
    '  done: same (cnt, formal): proved', '  NOT DONE: asserts (cnt, formal): bounded, not proved', '  NOT DONE: oops (cnt, formal): failed', '  NOT DONE: gone (cnt, directed): tb_gone did not run',
    'Regression: 11 checks, 7 passed, 3 failed, 0 did not finish, 1 did not run; the plan: 4 of 8 items done.']);
  assert.deepEqual(r.checks.find(c => c.id === 'proof:asserts').outcome, 'bounded');
  // (a proof that throws: it did not run)
  const t = await runRegression({ items: [item('p', 'formal', { proof: 'assertions' })] }, { benches: [], srcs: [], prove: async () => { throw new Error('Yosys is gone'); } });
  assert.deepEqual([t.checks[0].status, t.checks[0].messages, t.items[0].why], ['error', ['Yosys is gone'], 'error']);
  // (nothing to run)
  assert.deepEqual(regressionLines(await runRegression(emptyPlan(), { benches: [], srcs: [] })), ['Regression: 0 checks, 0 passed, 0 failed, 0 did not finish, 0 did not run.']);
});

const ESC = (id, test, more = {}) => ({ id, module: 'cnt', seen: 'the count skipped 9 on the board', foundBy: 'board', date: '2026-12-10', cause: 'the carry was one bit short', test, ...more });

test('#8704 the escapes: their problems, each naming its escape', () => {
  assert.deepEqual(checkPlan({ items: [], escapes: [ESC('wrap', 'tb_cnt'), ESC('teach', 'tb_fail', { foundBy: 'teacher', date: '2024-02-29' })] }), []);
  assert.deepEqual(checkPlan({ items: [], escapes: [{ id: 'x' }] }), ['escape \'x\': module: the module the bug was in', 'escape \'x\': seen: what was seen, a sentence',
    'escape \'x\': foundBy: board, teacher, student, other', 'escape \'x\': date: when it was found, YYYY-MM-DD', 'escape \'x\': cause: its cause, a sentence',
    'escape \'x\': test: the test bench that keeps its case']);
  assert.deepEqual(checkPlan({ items: [], escapes: [ESC('a', 'tb'), ESC('A', 'tb', { date: '2026-02-30' })] }), ['escape \'A\': id: another escape has it', 'escape \'A\': date: when it was found, YYYY-MM-DD']);
  assert.deepEqual(checkPlan({ items: [], escapes: [ESC('m', 'tb', { date: '2026-13-01' })] }), ['escape \'m\': date: when it was found, YYYY-MM-DD'], 'a month that is none');
  assert.deepEqual(checkPlan({ items: [], escapes: [7] }), ['escape 1: not an escape']);
  assert.deepEqual(checkPlan({ items: [], escapes: {} }), ['escapes: a list']);
  // (an item and an escape may share an id: their own lists)
  assert.deepEqual(checkPlan({ items: [item('a', 'directed', { bench: 'tb' })], escapes: [ESC('a', 'tb')] }), []);
});

test('#8704 the escapes in the regression: each one\'s test run every time, kept while it passes, back when it fails, its test gone', async () => {
  const plan = { items: [item('count', 'directed', { bench: 'tb_cnt' })], escapes: [ESC('wrap', 'tb_cnt'), ESC('teach', 'tb_fail', { foundBy: 'teacher' }), ESC('gone', 'tb_gone', { foundBy: 'student' })] };
  const checks = regressionChecks(plan, BENCHES);
  assert.deepEqual(checks.slice(0, 3).map(c => [c.id, c.kind, c.items, c.escapes]), [['bench:tb_cnt', 'bench', ['count'], ['wrap']], ['bench:tb_fail', 'bench', [], ['teach']], ['bench:tb_gone', 'missing', [], ['gone']]]);
  assert.ok(!checks.slice(3).some(c => c.bench === 'tb_fail'), 'an escape\'s bench not run again as one of the others');
  const r = await runRegression(plan, { benches: BENCHES.filter(b => ['tb_cnt', 'tb_fail'].includes(b.module)), srcs: SRCS });
  assert.deepEqual(r.escapes.map(e => [e.id, e.kept, e.why]), [['wrap', true, 'its test passes'], ['teach', false, 'tb_fail FAILED'], ['gone', false, 'tb_gone did not run']]);
  assert.deepEqual(r.counts, { passed: 1, failed: 1, timeout: 0, error: 1, done: 1, kept: 1 });
  const lines = regressionLines(r);
  assert.deepEqual(lines.slice(lines.indexOf('The escapes:')), ['The escapes:', '  kept: wrap (cnt, found on the board on 2026-12-10): its test passes',
    '  BACK: teach (cnt, found by a teacher on 2026-12-10): tb_fail FAILED', '  BACK: gone (cnt, found by a student on 2026-12-10): tb_gone did not run',
    'Regression: 3 checks, 1 passed, 1 failed, 0 did not finish, 1 did not run; the plan: 1 of 1 item done; the escapes: 1 of 3 kept.']);
});

test('#8709 a bench that reports its failures as printed ERROR lines ($display, a VHDL note), then ends: failed, with that line; its OK lines and a WARNING do not fail it', () => {
  const v = (body) => src('sim/tb_p.v', `module tb_p;\n  initial begin\n${body}\n    $finish;\n  end\nendmodule\n`, 'sim');
  let r = runBench([v('    $display("ERROR: the display shows 3, expected 4");\n    $display("ERROR: 1 check(s) failed");')], 'tb_p');
  assert.deepEqual([r.status, r.messages], ['failed', ['ERROR: the display shows 3, expected 4 (sim/tb_p.v:2)', 'ERROR: 1 check(s) failed (sim/tb_p.v:2)']]);
  r = runBench([v('    $display("WARNING: slow");\n    $display("errors: 0");\n    $display("Simulation finished OK");')], 'tb_p');
  assert.deepEqual([r.status, r.messages], ['passed', []]);
  const vhd = src('sim/tb_q.vhd', 'entity tb_q is end tb_q;\narchitecture sim of tb_q is\nbegin\n  process begin\n    report "ERROR: LD0 is off";\n    wait;\n  end process;\nend sim;\n', 'sim');
  r = runBench([vhd], 'tb_q');
  assert.deepEqual([r.status, r.messages], ['failed', ['ERROR: LD0 is off (sim/tb_q.vhd:5)']]);
});

test('#8707 an item\'s least mutation score: its bench\'s mutation check on its module once it passes; done at or above it, not done below it with its survivors; a formal item\'s refused', async () => {
  assert.deepEqual(checkPlan({ items: [item('a', 'directed', { bench: 'tb_cnt', mutation: 101 }), item('b', 'random', { bench: 'tb_cnt', mutation: 50.5 }), item('c', 'formal', { proof: 'assertions', mutation: 50 })] }),
    ["item 'a': check: mutation: the least mutation score, 0 to 100 (%)", "item 'b': check: mutation: the least mutation score, 0 to 100 (%)", "item 'c': check: mutation: a test bench's, not a proof's"]);
  const run = async (min, bench = 'tb_cnt') => {
    const plan = { items: [item('count', 'directed', { bench, mutation: min })] };
    return runRegression(plan, { benches: BENCHES.filter(b => b.module === bench), srcs: SRCS });
  };
  // (a bench that checks nothing: below the score, its survivors under it)
  let r = await run(50, 'tb_finish');
  assert.deepEqual(regressionLines(r).slice(1), ['The verification plan:', '  NOT DONE: count (cnt, directed): mutation score 0%, at least 50% wanted (0 of 4 mutants killed)',
    '    survived: src/cnt.v:2: rst inverted (condition inverted)', '    survived: src/cnt.v:2: 0 → 1 (constant)', '    survived: src/cnt.v:2: + → - (operator)', '    survived: src/cnt.v:2: 1 → 2 (constant)',
    'Regression: 1 check, 1 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 0 of 1 item done.']);
  assert.deepEqual(r.items[0].mutation, { min: 50, score: 0, killed: 0, live: 4, survived: ['src/cnt.v:2: rst inverted (condition inverted)', 'src/cnt.v:2: 0 → 1 (constant)', 'src/cnt.v:2: + → - (operator)', 'src/cnt.v:2: 1 → 2 (constant)'] });
  // (one that checks the count: at its score, done)
  r = await run(100);
  assert.deepEqual(r.items.map(i => [i.done, i.why]), [[true, 'its test bench passes; mutation score 100% (4 of 4 mutants killed, at least 100%)']]);
  // (its bench failing: no mutation check, the bench's verdict)
  r = await run(10, 'tb_fail');
  assert.deepEqual(r.items.map(i => [i.done, i.why, i.mutation]), [[false, 'tb_fail FAILED', undefined]]);
});

test('#9297 an item\'s mutation check says each of its mutants (onMutant), and what it throws ends the run: Stop between two mutants', async () => {
  const srcs = [{ path: 'src/cnt.v', lang: 'verilog', text: CNT_V }, { path: 'sim/tb.v', lang: 'verilog', text: PASS_V, role: 'sim' }];
  const plan = { items: [{ id: 'count', module: 'cnt', what: 'x', method: 'directed', check: { bench: 'tb_cnt', mutation: 50 } }] };
  const ctx = { srcs, benches: benchesOf(compile(srcs), f => f.startsWith('sim/')), files: new Map() };
  let n = 0;
  const r = await runRegression(plan, { ...ctx, onMutant: async () => { n++; } });
  assert.equal(r.items[0].done, true);
  assert.equal(n, 4);
  n = 0;
  await assert.rejects(runRegression(plan, { ...ctx, onMutant: async () => { n++; throw new Error('stopped'); } }), /^Error: stopped$/);
  assert.equal(n, 1);
});

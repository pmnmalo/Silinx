// The MCP server's Test Bench Wizard and I/O Pin Planning (#2674, #5877: server/mcp-test-bench.js, server/mcp-pin-planning.js): self-checking
// test benches of the examples' modules (combinational, sequential with its clock and reset), in VHDL and in Verilog,
// their vectors generated or given, their expected outputs from the design, simulated: TEST PASSED, or the mismatch
// and TEST FAILED; a skeleton; a constraints file on the board's pins, or on pins given; the wizards' refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
// the test bench run: its messages, and whether it failed
const run = async (project, top) => { const s = await ok('simulate', { project, top, time_ns: 100000, signals: [] }); assert.deepEqual(s.data.warnings, []); return { log: s.data.log.map(l => l.text), failed: s.data.failed }; };
const RUN = 'Run it with simulate (top: the test bench): the log shows each mismatch and TEST PASSED / TEST FAILED.';

before(async () => {
  tmp = await scratchEnv('silinx-mcp-test-bench-');
  for (const ex of ['gates-fpga', 'blinky-fpga', 'traffic-fpga', 'isqrt-fpga']) await ok('new_project_from_example', { name: ex.replace(/-fpga$/, ''), example: ex });
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('test_bench_wizard: gates, every combination, the expected outputs from the design; TEST PASSED in VHDL and in Verilog', async () => {
  for (const [lang, ext, L, log] of [['vhdl', 'vhd', 'VHDL', ['TEST PASSED: 16 vector(s)']], ['verilog', 'v', 'Verilog', ['TEST PASSED: 16 vector(s)', 'simulation finished ($finish) at 160 ns']]]) {
    const r = await ok('test_bench_wizard', { project: 'gates', name: `tb_auto_${ext}`, language: lang, expected: 'design' });
    assert.equal(r.text, [`Test Bench Wizard: created basys2/sim/tb_auto_${ext}.${ext} (${L}), the test bench tb_auto_${ext} of gates.`, 'Combinational test, settling time 10 ns', 'Reset: none',
      'Vectors: 16 (exhaustive); expected values: 16 vector(s) checked.', RUN].join('\n'));
    assert.equal((await P.readProject('gates')).files.find(f => f.path === `basys2/sim/tb_auto_${ext}.${ext}`)?.role, 'sim');
    assert.deepEqual(await run('gates', `tb_auto_${ext}`), { log, failed: false });
  }
});

test('#6801 test_bench_wizard: the four choices of its language; a VHDL-2008 test bench of its own, TEST PASSED', async () => {
  const r = await ok('test_bench_wizard', { project: 'gates', name: 'tb_auto_08', language: 'vhdl-2008', expected: 'design' });
  assert.equal(r.text.split('\n')[0], 'Test Bench Wizard: created basys2/sim/tb_auto_08.vhd (VHDL), the test bench tb_auto_08 of gates.');
  assert.equal((await P.readProject('gates')).files.find(f => f.path === 'basys2/sim/tb_auto_08.vhd')?.vhdlStandard, '2008');
  assert.deepEqual(await run('gates', 'tb_auto_08'), { log: ['TEST PASSED: 16 vector(s)'], failed: false });
  await ok('test_bench_wizard', { project: 'gates', name: 'tb_auto_pp', language: 'project', expected: 'design' });
  assert.equal('vhdlStandard' in (await P.readProject('gates')).files.find(f => f.path === 'basys2/sim/tb_auto_pp.vhd'), false);
});

test('test_bench_wizard: blinky\'s prescaler, sequential (its clock and reset guessed), counting vectors, in VHDL and in Verilog', async () => {
  for (const [lang, log] of [['vhdl', ['TEST PASSED: 6 vector(s)']], ['verilog', ['TEST PASSED: 6 vector(s)', 'simulation finished ($finish) at 160 ns']]]) {
    const r = await ok('test_bench_wizard', { project: 'blinky', module: 'prescaler', name: `tb_pre_${lang}`, language: lang, stimulus: 'count', count: 6, expected: 'design' });
    assert.equal(r.text.split('\n').slice(1, 4).join('\n'), 'Clock: clk, 20 ns (sequential test, one vector per clock cycle)\nReset: rst, active \'1\' for 2 clock cycle(s)\nVectors: 6 (count); expected values: 6 vector(s) checked.');
    assert.deepEqual([r.data.clock, r.data.reset], ['clk', 'rst']);
    assert.deepEqual(await run('blinky', `tb_pre_${lang}`), { log, failed: false });
  }
});

test('test_bench_wizard: given vectors, one expected value wrong: the mismatch and TEST FAILED; walking vectors; a skeleton', async () => {
  const zero = { phase2: '0', phase1: '0', phase0: '0', blink: '0' };
  await ok('test_bench_wizard', { project: 'traffic', module: 'lamps', name: 'tb_given', stimulus: 'vectors', vectors: [{ inputs: zero, expected: { car_g: '1', car_r: '0' } }, { inputs: { ...zero, phase0: '1' }, expected: { car_g: '1' } }] });
  assert.deepEqual(await run('traffic', 'tb_given'), { log: ['vector 1: phase2=0 phase1=0 phase0=1 blink=0 -> expected --1--, got 01010', 'TEST FAILED: 1 of 2 vector(s) wrong'], failed: true });
  const w = await ok('test_bench_wizard', { project: 'traffic', module: 'lamps', name: 'tb_walk', stimulus: 'walking', expected: 'design', language: 'verilog' });
  assert.equal(w.data.vectors, 10);
  assert.deepEqual(await run('traffic', 'tb_walk'), { log: ['TEST PASSED: 10 vector(s)', 'simulation finished ($finish) at 100 ns'], failed: false });
  // random vectors, their outputs only reported
  const n = await ok('test_bench_wizard', { project: 'traffic', module: 'lamps', name: 'tb_rnd', stimulus: 'random', count: 5, seed: 7 });
  assert.match(n.text, /\nVectors: 5 \(random\); expected values: none \(the outputs are only reported\)\.\n/);
  const sk = await ok('test_bench_wizard', { project: 'traffic', module: 'top', name: 'tb_sk', stimulus: 'none' });
  assert.equal(sk.text, ['Test Bench Wizard: created basys2/sim/tb_sk.vhd (VHDL), the test bench tb_sk of top.', 'Clock: clk, 20 ns', 'Reset: none',
    'Vectors: none — a skeleton: write the stimulus (set the inputs, wait, check the outputs) where the comments show.', RUN].join('\n'));
  assert.match((await ok('check_syntax', { project: 'traffic', top: 'tb_sk', simulation: true })).text, /^Process "Check Syntax" of <tb_sk> completed successfully \(\d+ signals?, \d+ process(?:es)?\)\.$/);
});

test('test_bench_wizard: traffic\'s timer, its port named done (#2740): the bench\'s own is tb_done, TEST PASSED in VHDL and in Verilog', async () => {
  for (const [lang, log] of [['vhdl', ['TEST PASSED: 8 vector(s)']], ['verilog', ['TEST PASSED: 8 vector(s)', 'simulation finished ($finish) at 200 ns']]]) {
    await ok('test_bench_wizard', { project: 'traffic', module: 'timer', name: `tb_timer_${lang}`, language: lang, stimulus: 'random', count: 8, expected: 'design' });
    assert.deepEqual(await run('traffic', `tb_timer_${lang}`), { log, failed: false });
  }
});

test('#8689 test_bench_wizard: constrained-random vectors in sequences, the seed, the cover points; TEST PASSED in VHDL and in Verilog, coverage counting them', async () => {
  const args = { project: 'gates', stimulus: 'constrained', seed: 5, constraints: 'sw inside {[0:3], 15};', sequences: [{ name: 'low', count: 4, constraints: 'sw < 4;' }, { name: 'mixed', count: 12 }], expected: 'design' };
  for (const [lang, ext, L, log] of [['vhdl', 'vhd', 'VHDL', ['TEST PASSED: 16 vector(s) (seed 5)']], ['verilog', 'v', 'Verilog', ['TEST PASSED: 16 vector(s) (seed 5)', 'simulation finished ($finish) at 160 ns']]]) {
    const r = await ok('test_bench_wizard', { ...args, name: `tb_rand_${ext}`, language: lang });
    assert.equal(r.text, [`Test Bench Wizard: created basys2/sim/tb_rand_${ext}.${ext} (${L}), the test bench tb_rand_${ext} of gates.`, 'Combinational test, settling time 10 ns', 'Reset: none',
      'Vectors: 16 (constrained); expected values: 16 vector(s) checked.',
      'Seed 5: the same seed gives the same vectors; the first mismatch is reported with its cycle and the seed.',
      'Sequence low: vectors 0 to 3, sw < 4;', 'Sequence mixed: vectors 4 to 15',
      'Cover points: sw_0_to_3, sw_15, sequence_low, sequence_mixed (simulate with coverage counts them).', RUN].join('\n'));
    assert.deepEqual([r.data.seed, r.data.sequences, r.data.coverPoints], [5, [{ name: 'low', from: 0, count: 4 }, { name: 'mixed', from: 4, count: 12 }], ['sw_0_to_3', 'sw_15']]);
    assert.deepEqual(await run('gates', `tb_rand_${ext}`), { log, failed: false });
    // (the Coverage report counts the cover points: the bins of sw the vectors hold, each sequence's vectors)
    const text = await P.readFile('gates', `basys2/sim/tb_rand_${ext}.${ext}`);
    const rows = [...text.matchAll(lang === 'vhdl' ? /^ {4}\d+ => "([01]{4})"/gm : /vin\[\d+\] = 4'b([01]{4});/g)].map(m => parseInt(m[1], 2)).slice(0, 16);
    assert.equal(rows.length, 16);
    assert.ok(rows.slice(0, 4).every(v => v < 4) && rows.every(v => v < 4 || v === 15));
    const c = await ok('simulate', { project: 'gates', top: `tb_rand_${ext}`, time_ns: 100000, signals: [], coverage: 'full' });
    const points = c.data.coverage.units.find(u => u.bench).points.map(x => `${x.name}=${x.count}`);
    assert.deepEqual(points, [`sw_0_to_3=${rows.filter(v => v < 4).length}`, `sw_15=${rows.filter(v => v === 15).length}`, 'sequence_low=4', 'sequence_mixed=12']);
  }
  // (the same seed, the same vectors; another, others)
  const again = await ok('test_bench_wizard', { ...args, name: 'tb_rand_again', language: 'vhdl' });
  const body = async (f) => (await P.readFile('gates', f)).replace(/tb_rand_\w+/g, 'tb');
  assert.equal(await body('basys2/sim/tb_rand_again.vhd'), await body('basys2/sim/tb_rand_vhd.vhd'));
  await ok('test_bench_wizard', { ...args, seed: 6, name: 'tb_rand_other', language: 'vhdl' });
  assert.notEqual(await body('basys2/sim/tb_rand_other.vhd'), await body('basys2/sim/tb_rand_vhd.vhd'));
  assert.ok(again.text);
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_c1', constraints: 'sw < 3;' }, 'constraints, sequences: with stimulus constrained');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_c2', stimulus: 'constrained', constraints: 'sw > 20;' }, 'constraint: sw: "sw > 20;" cannot all be met');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_c3', stimulus: 'constrained', constraints: 'led == 1;' }, 'constraint: unknown variable \'led\' in "led == 1;"');
});

test('#8689 test_bench_wizard: a reference model\'s expected values, in C and in Python; a wrong model\'s first mismatch with the seed; the model\'s refusals', async () => {
  // (gates: a 4-bit prime detector, led both 1 for 2, 3, 5, 7, 11, 13)
  await P.writeFile('gates', 'basys2/sim/prime.c', '#include <stdint.h>\n/* the reference: led 11 for a prime */\nuint8_t model(uint8_t sw) {\n  return (sw == 2 || sw == 3 || sw == 5 || sw == 7 || sw == 11 || sw == 13) ? 3 : 0;\n}\n');
  await P.writeFile('gates', 'basys2/sim/prime.py', 'PRIMES = {2, 3, 5, 7, 11, 13}\n\ndef model(t):\n    return {"led": 3 if t["sw"] in PRIMES else 0}\n');
  await P.writeFile('gates', 'basys2/sim/wrong.py', 'def check(t):\n    return {"LED": 3 if t["sw"] in (2, 3, 5, 7, 11) else 0}\n');
  const args = { project: 'gates', stimulus: 'constrained', seed: 9, count: 40, expected: 'model' };
  for (const [model, lang, ext] of [['basys2/sim/prime.c', 'vhdl', 'vhd'], ['basys2/sim/prime.py', 'verilog', 'v']]) {
    const r = await ok('test_bench_wizard', { ...args, model, name: `tb_model_${ext}`, language: lang });
    assert.ok(r.text.includes(`Vectors: 40 (constrained); expected values: 40 vector(s) checked.\nExpected values: the reference model ${model}'s (model).\nSeed 9:`), r.text);
    const log = await run('gates', `tb_model_${ext}`);
    assert.deepEqual([log.log[0], log.failed], ['TEST PASSED: 40 vector(s) (seed 9)', false]);
  }
  // (a model that forgets 13: the first vector of sw = 13 its first mismatch, then TEST FAILED, each with the seed)
  await ok('test_bench_wizard', { ...args, model: 'basys2/sim/wrong.py', model_function: 'check', name: 'tb_wrong' });
  const rows = [...(await P.readFile('gates', 'basys2/sim/tb_wrong.vhd')).matchAll(/^ {4}(\d+) => "([01]{4})"/gm)].slice(0, 40).map(m => parseInt(m[2], 2));
  const k = rows.indexOf(13), n = rows.filter(v => v === 13).length;
  assert.ok(k >= 0, rows.join(','));
  const bad = await ok('simulate', { project: 'gates', top: 'tb_wrong', time_ns: 100000, signals: [] });
  assert.deepEqual([bad.data.log.map(l => l.text), bad.data.failed], [[`first mismatch: vector ${k} (seed 9): sw=1101 -> expected 00, got 11`, `TEST FAILED: ${n} of 40 vector(s) wrong (seed 9)`], true]);
  // (a latency: the first vector unchecked, each later one compared with the one before's model)
  const lat = await ok('test_bench_wizard', { ...args, count: 8, model: 'basys2/sim/prime.c', latency: 1, name: 'tb_latency' });
  assert.ok(lat.text.includes('expected values: 7 vector(s) checked.\nExpected values: the reference model basys2/sim/prime.c\'s (model, compared 1 cycle(s) later).'), lat.text);
  // (the failing seed kept as a directed test: its vectors, no generator, the same mismatch)
  const d = await ok('test_bench_wizard', { ...args, model: 'basys2/sim/wrong.py', model_function: 'check', directed: true });
  assert.ok(d.text.startsWith('Test Bench Wizard: created basys2/sim/tb_gates_seed9.vhd (VHDL), the test bench tb_gates_seed9 of gates.'), d.text);
  assert.ok(!d.text.includes('Seed 9') && !/seed|@cover/i.test((await P.readFile('gates', 'basys2/sim/tb_gates_seed9.vhd')).replace(/tb_gates_seed9/g, '')));
  const dr = await ok('simulate', { project: 'gates', top: 'tb_gates_seed9', time_ns: 100000, signals: [] });
  assert.equal(dr.data.log.at(-1).text, `TEST FAILED: ${n} of 40 vector(s) wrong`);
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_m0', directed: true }, 'directed: with stimulus constrained');
  await fails('test_bench_wizard', { ...args, name: 'tb_m1' }, 'expected model: give the model\'s file');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_m2', model: 'basys2/sim/prime.c' }, 'model: with expected model');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_m3', latency: 2 }, 'model_function, latency: with expected model');
  await fails('test_bench_wizard', { ...args, name: 'tb_m4', model: 'basys2/src/gates.vhd' }, 'model: basys2/src/gates.vhd is no C (.c) or Python (.py) file');
  await fails('test_bench_wizard', { ...args, name: 'tb_m5', model: 'basys2/sim/none.c' }, 'model: no file basys2/sim/none.c in the project');
  await fails('test_bench_wizard', { ...args, name: 'tb_m6', model: 'basys2/sim/prime.c', model_function: 'other' }, 'model: no function \'other\' defined in the C source');
  await fails('test_bench_wizard', { ...args, name: 'tb_m7', model: 'basys2/sim/wrong.py' }, 'model: no function \'model\' defined in the Python source');
  await fails('test_bench_wizard', { ...args, name: 'tb_m8', model: 'basys2/sim/prime.py', latency: 40 }, 'model: the latency must be 0 to 39 cycles');
});

test('#8696 test_bench_wizard: isqrt\'s C function made into hardware, its handshake guessed: constrained-random transactions checked against isqrt.c; TEST PASSED in VHDL and in Verilog; the refusals', async () => {
  const args = { project: 'isqrt', module: 'isqrt', stimulus: 'constrained', seed: 3, count: 30, constraints: 'n inside {[0:15], [240:255]};', expected: 'model', model: 'basys2/src/isqrt.c', model_function: 'isqrt' };
  for (const [lang, ext] of [['vhdl', 'vhd'], ['verilog', 'v']]) {
    const r = await ok('test_bench_wizard', { ...args, name: `tb_hs_${ext}`, language: lang });
    assert.deepEqual(r.text.split('\n').slice(0, 6), [`Test Bench Wizard: created basys2/sim/tb_hs_${ext}.${ext} (${lang === 'vhdl' ? 'VHDL' : 'Verilog'}), the test bench tb_hs_${ext} of isqrt.`,
      'Clock: ap_clk, 20 ns', "Reset: ap_rst, active '1' for 2 clock cycle(s)", 'Vectors: 30 (constrained); expected values: 30 vector(s) checked.',
      'Handshake: each vector a transaction: ap_start raised, ap_done waited for (at most 1000 cycle(s)), the outputs read then (remainder when remainder_ap_vld says it is valid); ap_idle, ap_ready not checked.',
      "Expected values: the reference model basys2/src/isqrt.c's (isqrt)."]);
    assert.deepEqual(r.data.handshake, { start: 'ap_start', done: 'ap_done', valid: { remainder: 'remainder_ap_vld' }, ignore: ['ap_idle', 'ap_ready'], timeoutCycles: 1000 });
    const log = await run('isqrt', `tb_hs_${ext}`);
    assert.deepEqual([log.log[0], log.failed], ['TEST PASSED: 30 vector(s) (seed 3)', false], lang);
  }
  // (handshake false: one vector per clock cycle, the model's outputs then compared with every output of the module:
  // refused, ap_return not the only one its parameters leave out)
  await fails('test_bench_wizard', { ...args, name: 'tb_cycle', handshake: false }, 'model: isqrt returns a value: it is the output of the module the parameters leave out, and they leave ap_done, ap_idle, ap_ready, remainder_ap_vld, ap_return');
  // (a handshake given: a short timeout, its own; a module with no handshake to guess)
  const t = await ok('test_bench_wizard', { ...args, name: 'tb_short', handshake: { timeout_cycles: 3 } });
  assert.deepEqual(t.data.handshake.timeoutCycles, 3);
  const short = await run('isqrt', 'tb_short');
  assert.equal(short.failed, true);
  assert.match(short.log[0], /^vector \d+: no ap_done within 3 cycle\(s\)$/);
  await fails('test_bench_wizard', { project: 'isqrt', module: 'sevenseg', name: 'tb_seg', handshake: true }, 'handshake: the module has no ap_start and ap_done to guess it from: give {start, done}');
  await fails('test_bench_wizard', { project: 'isqrt', module: 'isqrt', name: 'tb_skel', stimulus: 'none', handshake: true }, 'handshake: a skeleton has no transactions');
  await fails('test_bench_wizard', { ...args, name: 'tb_bad', handshake: { done: 'n' } }, "handshake: the done 'n' is not a one-bit output");
  await fails('test_bench_wizard', { ...args, name: 'tb_clk', clock: '', handshake: true }, 'handshake: a clock is needed (the transactions are counted in its cycles)');
});

test('test_bench_wizard: the wizard\'s refusals', async () => {
  await fails('test_bench_wizard', { project: 'gates', module: 'nosuch' }, 'no design module \'nosuch\' in the project');
  await fails('test_bench_wizard', { project: 'gates', name: '1tb' }, 'Enter a valid test bench name (a letter, then letters, digits and _).');
  await fails('test_bench_wizard', { project: 'gates', name: 'process' }, '\'process\' is a reserved word of VHDL: choose another name.');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_gates', language: 'verilog' }, 'A module named \'tb_gates\' already exists in basys2. Choose another name.');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_gates' }, 'basys2/sim/tb_gates.vhd already exists: choose another name.');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_auto_vhd' }, 'basys2/sim/tb_auto_vhd.vhd already exists: choose another name.');
  await fails('test_bench_wizard', { project: 'blinky', module: 'prescaler', name: 'tb_x', clock: 'rst', reset: 'rst' }, 'The clock and the reset must be different ports.');
  await fails('test_bench_wizard', { project: 'blinky', module: 'prescaler', name: 'tb_x', clock: 'tick' }, 'clock: \'tick\' is not a one-bit input of prescaler (clk, rst)');
  await fails('test_bench_wizard', { project: 'blinky', module: 'prescaler', name: 'tb_x', period_ns: 1 }, 'The clock period must be at least 2 ns.');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_x', stimulus: 'vectors' }, 'stimulus vectors: give the vectors');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_x', vectors: [] }, 'vectors: with stimulus vectors');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_x', stimulus: 'vectors', vectors: [{ inputs: { nosuch: '1' } }] }, 'vector 0: no port \'nosuch\' to set or check');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_x', stimulus: 'vectors', vectors: [{ inputs: { sw: '1-01' } }] }, 'vector 0, input sw: an input cannot be \'-\'');
  await fails('test_bench_wizard', { project: 'gates', name: 'tb_x', stimulus: 'none', expected: 'design' }, 'expected design: a skeleton has no vectors');
  assert.ok(!fs.existsSync(path.join(P.projectDir('gates'), 'basys2/sim/tb_x.vhd')));
});

test('#5877 pin_planning: the top\'s ports on the board\'s pins; with no board, the pins given; the refusals', async () => {
  const r = await ok('pin_planning', { project: 'traffic', clear: true, auto: true });
  assert.match(r.text, /^I\/O Pin Planning: saved basys2\/constraints\/top\.ucf for top: 24 of 24 net\(s\) on a pin of the Digilent Basys2\.\nAuto-assign: 24 I\/Os assigned from Digilent Basys2/);
  const ucf = fs.readFileSync(path.join(P.projectDir('traffic'), 'basys2/constraints/top.ucf'), 'utf8');
  // (the board's pins, those the file had: nothing changed, the file as New Project wrote it, its first line too, #10805)
  assert.match(ucf, /^# UCF for top 'top' on Digilent Basys2 \(xc3s250e-4-cp132\), generated by Silinx\n/);
  assert.match(ucf, /NET "clk" +LOC = "B8"/);
  assert.equal((await ok('check_constraints', { project: 'traffic' })).text, 'Started : "Check Constraints" of basys2/constraints/top.ucf.\nProcess "Check Constraints" completed successfully');
  await ok('new_project', { name: 'n' });
  await ok('write_file', { project: 'n', path: 'xc3s250e/src/a.v', text: 'module a(input clk, input [1:0] sw, output [1:0] led);\n  assign led = sw;\nendmodule\n' });
  await fails('pin_planning', { project: 'n', pins: { clk: 'p1' } }, "the project 'n' has no top module: set_top first");
  await ok('set_top', { project: 'n', top: 'a' });
  await fails('pin_planning', { project: 'n', auto: true }, 'auto: the project has no board to assign its pins from');
  const n = await ok('pin_planning', { project: 'n', pins: { clk: 'p1', 'sw<0>': 'P2' } });
  // (its constraints file its top's since set_top, #8302, not written yet: made)
  const F = n.data.path;
  assert.equal(F, 'xc3s250e/constraints/a.ucf');
  assert.equal(n.text, `I/O Pin Planning: created ${F} for a: 2 of 5 net(s) on a pin.\nWARNING: no pin for sw<1>, led<1>, led<0>.`);
  assert.equal(fs.readFileSync(path.join(P.projectDir('n'), F), 'utf8'), '# UCF generated by Silinx I/O Pin Planning for top \'a\' (xc3s250e-4-cp132)\n\nNET "clk"    LOC = "P1" ;\nNET "sw<0>"  LOC = "P2" ;\n# NET "sw<1>"  LOC = "" ;  # unassigned\n# NET "led<0>" LOC = "" ;  # unassigned\n# NET "led<1>" LOC = "" ;  # unassigned\n');
  assert.equal((await P.readProject('n')).constraints, F);
  // again: the file edited, the pins it has kept
  assert.equal((await ok('pin_planning', { project: 'n', pins: { 'led<0>': 'P3' } })).text, `I/O Pin Planning: saved ${F} for a: 3 of 5 net(s) on a pin.\nWARNING: no pin for sw<1>, led<1>.`);
  await fails('pin_planning', { project: 'n', pins: { 'sw<1>': 'p1' } }, 'The pin P1 is given to clk and sw<1>.');
  await fails('pin_planning', { project: 'n', pins: { 'sw<2>': 'P3' } }, 'pins: \'sw<2>\' is not a net of a (clk, sw<1>, sw<0>, led<1>, led<0>)');
});

test('#11282 test_bench_wizard: on a bench of several devices, location sim makes the bench\'s own, as the project\'s row\'s [Add]; simulated; its place told', async () => {
  await ok('new_project_from_example', { name: 'two', example: 'uart-two-fpga' });
  await ok('write_file', { project: 'two', path: 'src/gc.v', text: 'module gc(input a, output y);\n  assign y = ~a;\nendmodule\n' });
  const r = await ok('test_bench_wizard', { project: 'two', module: 'gc', location: 'sim', language: 'verilog', expected: 'design' });
  assert.equal(r.text.split('\n')[0], 'Test Bench Wizard: created sim/tb_gc.v (Verilog), the test bench tb_gc of gc.');
  assert.equal((await run('two', 'tb_gc')).log[0], 'TEST PASSED: 2 vector(s)');
  const b = (await ok('project_info', { project: 'two' })).data.simulationTree.benches.find((x) => x.name === 'tb_gc');
  assert.deepEqual([b.uut.module, b.place, b.device], ['gc', 'bench', undefined]);
});

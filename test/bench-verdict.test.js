// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// One judgement of a test bench's run (#11306, core/bench-verdict.js): what a bench prints of its own failure (the Test
// Bench Wizard's TEST FAILED, a banner's, ERROR: …, a UVM error's report) and what is none (a count of none, the words
// inside a sentence, UVM's summary). Who asks it, each on benches with right and wrong expected values: the regression's
// run, in Verilog, SystemVerilog and VHDL, the reference model's random benches (#8689) and a UVM one too, the mutation
// check, an exercise's test bench, a lab's simulation. A run that never ends is neither passed nor failed. The MCP's simulate:
// test/mcp-simulate-verdict.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import fs from 'node:fs';
import { runBench } from '../core/regression.js';
import { mutationCheck } from '../core/mutation.js';
import { compile, elaborate } from '../core/compile.js';
import { generateTestbench, tbPorts } from '../core/testbench.js';
import { randomVectors } from '../core/testbench-random.js';
import { runTestbench } from '../core/grade-sim.js';
import { CHECKS } from '../core/labs-check.js';
import { uvmSources } from '../core/uvm-lib.js';
import { viewHdl } from '../core/view-hdl.js';

test('#11306 the rule: which printed lines say that a bench failed, and which do not', async () => {
  const { saysFailure, runFailures, runFailed } = await import('../core/bench-verdict.js');
  const failed = ['TEST FAILED', 'TEST FAILED: 3 of 8 vector(s) wrong', 'TEST FAILED: 10 of 20 vector(s) wrong', '  TEST FAILED!', '*** TEST FAILED ***', 'TEST FAILED at 100 ns', 'TEST FAILED: q is 0, not 1', 'TEST FAILED: 0.5 V expected',
    'the results\nTEST FAILED', "VERIFY FAILED: 'a' differs from its reference 'b' at clock cycle 3", 'ERROR: the display shows 3', 'UVM_ERROR tb.sv(85) @ 20: uvm_test_top.env.sb [SB] bad', 'UVM_FATAL @ 0: reporter [X] bad'];
  const not = ['TEST PASSED: 8 vector(s)', 'TEST FAILED: 0', 'TEST FAILED: 0 of 8', 'TEST FAILED = 0', 'TEST FAILED (0)', 'TEST FAILED: 0 errors', '0 failed', 'errors: 0', 'No test failed', 'TESTS FAILED: 0', 'vector 3 failed over to the next',
    'Ends with TEST PASSED / TEST FAILED.', 'the last TEST FAILED before', 'test failed', 'WARNING: slow', 'UVM_ERROR :    0', 'UVM_ERROR :   31', 'UVM_FATAL :    0', 'UVM_INFO @ 0: reporter [X] TEST FAILED', ''];
  assert.deepEqual(failed.filter(l => !saysFailure(l)), []);
  assert.deepEqual(not.filter(l => saysFailure(l)), []);
  const log = [{ kind: 'print', text: 'TEST FAILED' }, { kind: 'warning', text: 'TEST FAILED' }, { kind: 'note', text: 'TEST FAILED' }, { kind: 'note', text: 'fine' }, { kind: 'error', text: 'x' }, { kind: 'failure', text: 'y' }];
  assert.deepEqual(runFailures(log).map(e => log.indexOf(e)), [0, 2, 4, 5]);
  assert.deepEqual([runFailed([]), runFailed([], 'finish'), runFailed([], 'error'), runFailed([], 'failure'), runFailed([log[0]])], [false, false, true, true, true]);
});

// an inverter in each language, and the Test Bench Wizard's bench of it, its expected values right or wrong
const DUT = {
  verilog: { path: 'src/inv.v', lang: 'verilog', text: 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n' },
  systemverilog: { path: 'src/inv.sv', lang: 'verilog', text: 'module inv(input logic a, output logic y);\n  always_comb y = !a;\nendmodule\n' },
  vhdl: { path: 'src/inv.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture rtl of inv is begin y <= not a; end rtl;\n' },
};
const EXT = { verilog: 'v', systemverilog: 'sv', vhdl: 'vhd' };
function wizard(l, right) {
  const dut = DUT[l], ports = tbPorts(elaborate(compile([dut]), 'inv'), dut.lang === 'vhdl' ? { a: 'std_logic', y: 'std_logic' } : {});
  const vector = a => ({ in: { a }, exp: { y: right === (a === '0') ? '1' : '0' } });
  const text = generateTestbench({ name: 'tb_inv', lang: dut.lang, uut: { name: 'inv', params: [] }, ports, clock: null, reset: null, vectors: [vector('0'), vector('1')], settleNs: 10 });
  return [dut, { path: `sim/tb_inv.${EXT[l]}`, lang: dut.lang, role: 'sim', text }];
}
const noWarnings = (srcs, top) => { const lib = compile(srcs), d = elaborate(lib, top); assert.deepEqual([...lib.errors, ...d.diags].map(x => x.message), []); };

for (const l of Object.keys(DUT)) {
  test(`#11306 the wizard's test bench in ${l}: right expected values pass, wrong ones fail with its TEST FAILED line, no warnings`, () => {
    const good = wizard(l, true), bad = wizard(l, false);
    noWarnings(good, 'tb_inv'); noWarnings(bad, 'tb_inv');
    const ok = runBench(good, 'tb_inv'), ko = runBench(bad, 'tb_inv');
    assert.deepEqual([ok.status, ok.messages], ['passed', []]);
    assert.equal(ko.status, 'failed');
    assert.match(ko.messages.at(-1), /^TEST FAILED: 2 of 2 vector\(s\) wrong \(sim\/tb_inv\./);
  });
}

// the reference model's random benches (#8689): a register, `wrong` its expected values made wrong
const REG = {
  verilog: { path: 'src/r.v', lang: 'verilog', text: 'module r(input clk, input [3:0] d, output reg [3:0] q);\n  always @(posedge clk) q <= d;\nendmodule\n' },
  vhdl: { path: 'src/r.vhd', lang: 'vhdl', text: 'library ieee; use ieee.std_logic_1164.all;\nentity r is port (clk : in std_logic; d : in std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end r;\narchitecture rtl of r is begin\n  process (clk) begin if rising_edge(clk) then q <= d; end if; end process;\nend rtl;\n' },
};
for (const lang of ['verilog', 'vhdl']) {
  test(`#11306 #8689 a random bench in ${lang}: right values pass, one wrong value fails with the seed`, () => {
    const bus = (name, dir) => ({ name, dir, width: 4, kind: 'slv', left: 3, right: 0, desc: true, bus: true });
    const ports = [{ name: 'clk', dir: 'in', width: 1, kind: 'sl' }, bus('d', 'in'), bus('q', 'out')];
    const run = wrong => {
      const { vectors, random } = randomVectors([ports[1]], { seed: 7, constraints: 'd != 0;', sequences: [{ name: 'any', count: 8 }] }, lang);
      const exp = vectors.map((v, k) => ({ q: wrong && k === 2 ? v.in.d.replace(/./, b => (b === '0' ? '1' : '0')) : v.in.d }));
      const text = generateTestbench({ name: 'tb_r', lang, uut: { name: 'r', params: [] }, ports, clock: { port: 'clk', periodNs: 20 }, reset: null, vectors: vectors.map((v, k) => ({ ...v, exp: exp[k] })), random });
      const srcs = [REG[lang], { path: `sim/tb_r.${EXT[lang]}`, lang, role: 'sim', text }];
      noWarnings(srcs, 'tb_r');
      return runBench(srcs, 'tb_r');
    };
    const ok = run(false), ko = run(true);
    assert.deepEqual([ok.status, ok.messages], ['passed', []]);
    assert.equal(ko.status, 'failed');
    assert.match(ko.messages.at(-1), /TEST FAILED: 1 of 8 vector\(s\) wrong \(seed 7\)/);
  });
}

test('#11306 a UVM test bench: its UVM_ERRORs fail it, its summary\'s counts of none do not (examples/isqrt-sim)', async () => {
  const { uvmLibraryFiles } = await import('../server/uvm-lib.js');
  const read = f => fs.readFileSync(new URL(`../examples/isqrt-sim/${f}`, import.meta.url), 'utf8'), lib = uvmSources(await uvmLibraryFiles());
  const run = c => runBench([...lib, { path: 'src/isqrt.c.v', lang: 'verilog', text: viewHdl('src/isqrt.c', c, { lang: 'verilog' }).text }, { path: 'sim/tb_isqrt_uvm.sv', lang: 'verilog', role: 'sim', text: read('sim/tb_isqrt_uvm.sv') }], 'tb_isqrt_uvm');
  const ok = run(read('src/isqrt.c')), ko = run(read('src/isqrt.c').replace('root = root + 1;', 'root = root + 2;'));
  assert.deepEqual([ok.status, ok.messages], ['passed', []]);
  assert.equal(ko.status, 'failed');
  assert.match(ko.messages[0], /^UVM_ERROR .*\[SB\] isqrt\(\d+\) gave \d+ remainder \d+/);
});

test('#11306 a run that never ends did not finish, and one that says TEST FAILED before its time has failed', () => {
  const tb = body => [{ path: 'sim/tb.v', lang: 'verilog', role: 'sim', text: `module tb;\n  reg clk = 0;\n  always #5 clk = ~clk;\n  initial begin #20; ${body} end\nendmodule\n` }];
  assert.equal(runBench(tb(''), 'tb', { timeNs: 1000 }).status, 'timeout');
  assert.equal(runBench(tb('$display("0 failed");'), 'tb', { timeNs: 1000 }).status, 'timeout');
  assert.equal(runBench(tb('$display("TEST FAILED");'), 'tb', { timeNs: 1000 }).status, 'failed');
});

test('#11306 the mutation check: the wizard\'s Verilog bench kills the mutants it sees, and is refused when it fails on the design', async () => {
  const and = { path: 'src/g.v', lang: 'verilog', text: 'module g(input a, input b, output y);\n  assign y = a & b;\nendmodule\n' };
  const bench = one => {
    const ports = tbPorts(elaborate(compile([and]), 'g'), {});
    const vectors = ['00', '01', '10', '11'].map(v => ({ in: { a: v[0], b: v[1] }, exp: { y: v === '11' ? one : '0' } }));
    return { path: 'sim/tb_g.v', lang: 'verilog', role: 'sim', text: generateTestbench({ name: 'tb_g', lang: 'verilog', uut: { name: 'g', params: [] }, ports, clock: null, reset: null, vectors, settleNs: 10 }) };
  };
  const good = await mutationCheck({ srcs: [and, bench('1')], bench: 'tb_g' });
  assert.equal(good.error, undefined);
  assert.ok(good.counts.killed > 0);
  assert.deepEqual([good.counts.survived, good.score, good.weak], [0, 1, false]);
  const bad = await mutationCheck({ srcs: [and, bench('0')], bench: 'tb_g' });
  assert.match(bad.error, /^tb_g does not pass on the design itself \(failed: /);
});

test('#11306 an exercise\'s test bench that prints TEST FAILED: Wrong Answer with its line; the same words printed by the submission are not the bench\'s', async () => {
  const limits = { simNs: 1000, steps: 1e6 };
  const grade = (l, right, sub) => { const [dut, tb] = wizard(l, right); return runTestbench([sub ?? dut], { top: 'tb_inv', files: [tb] }, { limits }); };
  for (const l of Object.keys(DUT)) assert.deepEqual(await grade(l, true), { verdict: 'AC', messages: [] }, l);
  const r = await grade('verilog', false);
  assert.equal(r.verdict, 'WA');
  assert.match(r.messages.at(-1), /^TEST FAILED: 2 of 2 vector\(s\) wrong at \d+ ns \(sim\/tb_inv\.v line \d+\)$/);
  const says = { ...DUT.verilog, text: DUT.verilog.text.replace('endmodule', '  initial $display("TEST FAILED");\nendmodule') };
  assert.deepEqual(await grade('verilog', true, says), { verdict: 'AC', messages: [] });
});

test('#11306 a lab\'s simulation: a bench that prints TEST FAILED is an error of it, unless the step allows errors', async () => {
  const checkFinal = (srcs, more) => CHECKS.simulate.run({ check: 'simulate', time_ns: 200, ...more }, { project: async () => ({ simTop: 'tb_inv' }), sources: async () => srcs });
  assert.deepEqual(await checkFinal(wizard('verilog', true)), []);
  assert.match((await checkFinal(wizard('verilog', false))).at(-1), /^the simulation reported an error at \d+ ns: TEST FAILED: 2 of 2 vector\(s\) wrong/);
  assert.deepEqual(await checkFinal(wizard('verilog', false), { errors: true }), []);
});

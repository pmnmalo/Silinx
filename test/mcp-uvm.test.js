// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// Accellera's UVM library through the MCP (#8665 part 3e): a project whose test bench uses UVM (`include "uvm_macros.svh",
// import uvm_pkg::*) simulated by `simulate` with the library added, as the interface's Simulate does (core/uvm-lib.js
// withUvm): its test run by run_test, its phases, an objection, uvm_info and the report's summary in the log, no warning.
// Part 4 (#9087): a test bench with a sequence, a driver, a monitor, a scoreboard, an agent and an environment. Part 5
// (#9113): isqrt-fpga's C function's hardware under a UVM test bench, simulated, and run by `regression` with its others.
// #9118: Simulate's plusargs, +UVM_TESTNAME.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-uvm-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const TB = `\`include "uvm_macros.svh"
module tb;
  import uvm_pkg::*;
  class my_test extends uvm_test;
    \`uvm_component_utils(my_test)
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    task run_phase(uvm_phase phase);
      phase.raise_objection(this);
      \`uvm_info("TEST", "hello from run_phase", UVM_LOW)
      #10;
      \`uvm_error("TEST", "a check failed")
      phase.drop_objection(this);
    endtask
  endclass
  initial run_test("my_test");
endmodule
`;

test('#8665 simulate: a UVM test bench, the library added; run_test, its phases, uvm_info and uvm_error, the summary', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'u' });
  await ok('write_file', { project: 'u', path: 'sim/tb.sv', text: TB });
  await ok('set_top', { project: 'u', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'u', time_ns: 100 });
  assert.deepEqual([r.data.failed, r.data.warnings], [true, []]);   // (its uvm_error, #11306)
  const log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.ok(log.includes('print: UVM_INFO sim/tb.sv(9) @ 0: uvm_test_top [TEST] hello from run_phase'), log.join('\n'));
  assert.ok(log.includes('print: UVM_ERROR sim/tb.sv(11) @ 10: uvm_test_top [TEST] a check failed'), log.join('\n'));
  assert.ok(log.includes('print: UVM_ERROR :    1'), log.join('\n'));
  assert.equal(log.at(-1), 'note: simulation finished ($finish) at 10 ns');
});

// (part 4, #9087: the test bench as a course writes it, test/fixtures/uvm-adder-tb.sv, its package and its adder behind an
// interface in one file: its scoreboard's count and UVM's summary in the log, no warning)
test('#9087 simulate: a UVM test bench with a sequence, a driver, a monitor, a scoreboard, an agent, an environment', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'adder' });
  await ok('write_file', { project: 'adder', path: 'sim/tb.sv', text: fs.readFileSync(new URL('./fixtures/uvm-adder-tb.sv', import.meta.url), 'utf8') });
  await ok('set_top', { project: 'adder', sim_top: 'tb' });
  const r = await ok('simulate', { project: 'adder', time_ns: 200 });
  assert.deepEqual([r.data.failed, r.data.warnings], [false, []]);
  const log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.ok(log.includes('print: UVM_INFO sim/tb.sv(88) @ 100: uvm_test_top.env.sb [SB] 4 right, 0 wrong'), log.join('\n'));
  assert.deepEqual(log.filter(l => /UVM_(ERROR|FATAL) :/.test(l)), ['print: UVM_ERROR :    0', 'print: UVM_FATAL :    0']);
  assert.equal(log.at(-1), 'note: simulation finished ($finish) at 100 ns');
});

// (part 5, #9113: examples/isqrt-sim's sim/tb_isqrt_uvm.sv, #9116, added to a project of isqrt-fpga, the C function's hardware (Silinx HLS)
// its device: simulate runs it; regression runs it with the example's directed and random benches, all passing)
test('#9113 simulate and regression: a UVM test bench of isqrt-fpga\'s C function, with its plan\'s two other benches', { timeout: 300000 }, async () => {
  await ok('new_project_from_example', { example: 'isqrt-fpga', name: 'q' });
  await ok('write_file', { project: 'q', path: 'sim/tb_isqrt_uvm.sv', text: fs.readFileSync(new URL('../examples/isqrt-sim/sim/tb_isqrt_uvm.sv', import.meta.url), 'utf8') });
  let r = await ok('simulate', { project: 'q', top: 'tb_isqrt_uvm', time_ns: 20000 });
  assert.deepEqual([r.data.failed, r.data.warnings], [false, []]);
  const log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.ok(log.includes('print: UVM_INFO sim/tb_isqrt_uvm.sv(130) @ 10670: uvm_test_top.env.sb [SB] 32 right, 0 wrong'), log.join('\n'));
  assert.deepEqual(log.filter(l => /UVM_(ERROR|FATAL) :/.test(l)), ['print: UVM_ERROR :    0', 'print: UVM_FATAL :    0']);
  assert.equal(log.at(-1), 'note: simulation finished ($finish) at 10670 ns');
  r = await ok('regression', { project: 'q' });
  assert.deepEqual(r.data.checks.map(c => [c.bench, c.status, c.endedNs, c.messages]), [['tb_isqrt', 'passed', 409611, []], ['tb_isqrt_random', 'passed', 17540, []], ['tb_isqrt_uvm', 'passed', 10670, []]]);
  assert.equal(r.text.split('\n').at(-1), 'Regression: 3 checks, 3 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done.');
});

// (#9118: Simulate's plusargs, set_process_properties simulation.plusargs: +UVM_TESTNAME runs another test than run_test's
// argument, as UVM without its C reads it, $value$plusargs, its line saying so; none again, run_test's)
const TWO = TB.replace('  initial run_test', `  class other_test extends uvm_test;
    \`uvm_component_utils(other_test)
    function new(string name, uvm_component parent); super.new(name, parent); endfunction
    task run_phase(uvm_phase phase);
      phase.raise_objection(this);
      \`uvm_info("OTHER", "the other test", UVM_LOW)
      phase.drop_objection(this);
    endtask
  endclass
  initial run_test`);
// (#9140: the plusargs reach UVM's command line, uvm_cmdline_processor: +UVM_VERBOSITY=UVM_NONE hides the reports of
// UVM_LOW, the other test's and run_test's; +UVM_DUMP_CMDLINE_ARGS lists them as UVM read them)
test('#9140 simulate with plusargs: +UVM_VERBOSITY through UVM\'s command line, as the interface\'s Simulate', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'pv' });
  await ok('write_file', { project: 'pv', path: 'sim/tb.sv', text: TWO });
  await ok('set_top', { project: 'pv', sim_top: 'tb' });
  await ok('set_process_properties', { project: 'pv', simulation: { plusargs: '+UVM_TESTNAME=other_test +UVM_VERBOSITY=UVM_NONE +UVM_DUMP_CMDLINE_ARGS' } });
  const r = await ok('simulate', { project: 'pv', time_ns: 100 });
  const log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.ok(!log.some(l => /\[(OTHER|TEST|RNTST)\]/.test(l)), log.join('\n'));
  assert.deepEqual(log.filter(l => /WARNING|ERROR|FATAL/.test(l)), ['print: UVM_WARNING :    0', 'print: UVM_ERROR :    0', 'print: UVM_FATAL :    0']);
  assert.deepEqual(log.filter(l => /\[DUMPARGS\] idx/.test(l)), [0, 1, 2].map(k => `print: UVM_INFO @ 0: reporter [DUMPARGS] idx=${k} arg=[${['+UVM_TESTNAME=other_test', '+UVM_VERBOSITY=UVM_NONE', '+UVM_DUMP_CMDLINE_ARGS'][k]}]`));
  assert.ok(log.includes('print: UVM_INFO :    4'), log.join('\n'));   // (the release notes and the three arguments)
});

test('#9118 simulate with plusargs: +UVM_TESTNAME runs another test; set_process_properties simulation.plusargs, its errors', { timeout: 300000 }, async () => {
  await ok('new_project', { name: 'pa' });
  await ok('write_file', { project: 'pa', path: 'sim/tb.sv', text: TWO });
  await ok('set_top', { project: 'pa', sim_top: 'tb' });
  let r = await ok('set_process_properties', { project: 'pa', simulation: { plusargs: '+UVM_TESTNAME=other_test  +X' } });
  assert.equal(r.text, 'pa: Simulate\'s plusargs are +UVM_TESTNAME=other_test +X.');
  assert.deepEqual(r.data.simulation, { plusargs: '+UVM_TESTNAME=other_test +X' });
  assert.equal(JSON.parse((await ok('read_file', { project: 'pa', path: 'silinx.json' })).text).system.simulate.plusargs, '+UVM_TESTNAME=other_test +X');
  r = await ok('simulate', { project: 'pa', time_ns: 100 });
  assert.ok(r.text.split('\n').includes('Plusargs: +UVM_TESTNAME=other_test +X'), r.text);
  let log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  for (const l of ['print: UVM_INFO @ 0: reporter [RNTST] Running test other_test...', 'print: UVM_INFO sim/tb.sv(20) @ 0: uvm_test_top [OTHER] the other test']) assert.ok(log.includes(l), log.join('\n'));
  assert.ok(!log.some(l => /hello from run_phase/.test(l)), log.join('\n'));
  assert.deepEqual(log.filter(l => /UVM_(ERROR|FATAL) :/.test(l)), ['print: UVM_ERROR :    0', 'print: UVM_FATAL :    0']);
  // (none again: run_test's own)
  r = await ok('set_process_properties', { project: 'pa', simulation: { plusargs: null } });
  assert.equal(r.text, 'pa: Simulate has no plusargs.');
  r = await ok('simulate', { project: 'pa', time_ns: 100 });
  assert.ok(!r.text.includes('Plusargs:'), r.text);
  log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.ok(log.includes('print: UVM_INFO sim/tb.sv(9) @ 0: uvm_test_top [TEST] hello from run_phase'), log.join('\n'));
  assert.equal(JSON.parse((await ok('read_file', { project: 'pa', path: 'silinx.json' })).text).system, undefined);
  r = await call('set_process_properties', { project: 'pa', simulation: { plusargs: 'UVM_TESTNAME=x' } });
  assert.deepEqual([r.isError, r.text], [true, 'set_process_properties: simulation: plusargs: each begins with + and a name (UVM_TESTNAME=x)']);
});

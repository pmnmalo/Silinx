// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// Accellera's UVM library through the MCP (#8665 part 3e): a project whose test bench uses UVM (`include "uvm_macros.svh",
// import uvm_pkg::*) simulated by `simulate` with the library added, as the interface's Simulate does (core/uvm-lib.js
// withUvm): its test run by run_test, its phases, an objection, uvm_info and the report's summary in the log, no warning.
// Part 4 (#9087): a test bench with a sequence, a driver, a monitor, a scoreboard, an agent and an environment.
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
  assert.deepEqual([r.data.failed, r.data.warnings], [false, []]);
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

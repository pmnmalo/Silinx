// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench is a design module of the simulation (#9135, the maintainer's decision of 2026-12-20; #2674: the MCP does
// what the Simulation tab does): a bench that holds a circuit is listed by project_info among the modules Simulate runs
// (simulationModules, by the project's name, as the Design pane names it), set_top takes it as the simulation top, simulate
// runs it with its HDL made in memory, test_bench_wizard makes its test bench, which simulate runs and which passes; a bench
// with no circuit is none. In a Circuit project (the example gates-circuit) and a single device's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-mcp-sim-bench-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { isError: r.isError, text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent };
}
async function ok(name, args = {}) {
  const r = await call(name, args);
  assert.equal(r.isError, false, r.text);
  return r;
}
const listLine = (text) => text.split('\n').find((l) => l.startsWith('  modules to simulate'));

test('#9135 a Circuit project: its bench listed, simulated, its test bench made by the wizard and passing', async () => {
  await ok('new_project_from_example', { example: 'gates-circuit', name: 'gc' });
  let info = await ok('project_info', { project: 'gc' });
  assert.deepEqual(info.data.simulationModules, [{ module: 'bench', name: 'gc' }]);
  assert.equal(listLine(info.text), '  modules to simulate (the Simulation tab\'s list): gc (bench)');
  // (no HDL file made of it: the project's files as they were)
  assert.deepEqual(info.data.files.map((f) => f.path ?? f), ['bench.circ.json']);
  // the bench as the simulation top: its HDL made in memory, its ports the circuit's switches and LED
  await ok('set_top', { project: 'gc', sim_top: 'bench' });
  const sim = await ok('simulate', { project: 'gc', time_ns: 100, signals: ['sw', 'prime'] });
  assert.equal(sim.data.top, 'bench');
  assert.deepEqual(Object.keys(sim.data.signals).sort(), ['prime', 'sw']);
  // the wizard: by default the module chosen to simulate, the bench
  const tb = await ok('test_bench_wizard', { project: 'gc' });
  assert.match(tb.text, /tb_bench/);
  info = await ok('project_info', { project: 'gc' });
  assert.deepEqual(info.data.files.map((f) => f.path ?? f), ['bench.circ.json', 'sim/tb_bench.vhd']);
  assert.deepEqual(info.data.simulationModules, [{ module: 'tb_bench', name: 'tb_bench', testBench: true }, { module: 'bench', name: 'gc' }]);
  assert.deepEqual(info.data.simulationTree.benches.map((b) => [b.name, b.uut]), [['tb_bench', { module: 'bench', inst: 'uut' }]]);
  await ok('set_top', { project: 'gc', sim_top: 'tb_bench' });
  const run = await ok('simulate', { project: 'gc', time_ns: 1000 });
  assert.match(run.text, /TEST PASSED: 16 vector\(s\)/);
  assert.doesNotMatch(run.text, /WARNING|ERROR|TEST FAILED/);
});

test('#9135 a project whose bench holds no circuit: no bench among the modules to simulate', async () => {
  await ok('new_project', { name: 'nb', board: 'basys2' });
  await ok('write_file', { project: 'nb', path: 'basys2/src/top.v', text: 'module top(input a, output y); assign y = a; endmodule\n' });
  await ok('set_top', { project: 'nb', top: 'top' });
  const info = await ok('project_info', { project: 'nb' });
  assert.deepEqual(info.data.simulationModules, [{ module: 'top', name: 'top' }]);
  assert.equal(listLine(info.text), '  modules to simulate (the Simulation tab\'s list): top');
  const r = await call('set_top', { project: 'nb', sim_top: 'bench' });
  assert.equal(r.isError, true);
});

test('#9135 new_source test_bench: the bench as its module (New Source\'s Test Bench), its skeleton compiled and simulated, no warnings', async () => {
  await ok('new_project_from_example', { example: 'gates-circuit', name: 'gs' });
  const r = await ok('new_source', { project: 'gs', type: 'test_bench', name: 'tb_gates', module: 'bench', location: 'sim' });
  assert.match(r.text, /sim\/tb_gates\.vhd/);
  const text = (await ok('read_file', { project: 'gs', path: 'sim/tb_gates.vhd' })).text;
  assert.match(text, /entity work\.bench|component bench|\bbench\b/i);
  const info = await ok('project_info', { project: 'gs' });
  assert.deepEqual(info.data.simulationTree.benches.map((b) => [b.name, b.uut?.module]), [['tb_gates', 'bench']]);
  await ok('set_top', { project: 'gs', sim_top: 'tb_gates' });
  const run = await ok('simulate', { project: 'gs', time_ns: 100 });
  assert.doesNotMatch(run.text, /WARNING|ERROR/);
  // (a module neither an HDL file's nor the bench's: refused, as before)
  const bad = await call('new_source', { project: 'gs', type: 'test_bench', name: 'tb_x', module: 'nothing', location: 'sim' });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /no module 'nothing' in the project's HDL files$/);
});

test('#9135 a bench of several devices with no circuit (two FPGAs and their cable): not among the modules to simulate', async () => {
  await ok('new_project_from_example', { example: 'uart-two-fpga', name: 'two' });
  const info = await ok('project_info', { project: 'two' });
  const names = info.data.simulationModules.map((m) => m.module);
  assert.ok(names.length > 0 && !names.includes('bench'), String(names));
  assert.doesNotMatch(listLine(info.text), /\(bench\)|\bbench\b/);
});

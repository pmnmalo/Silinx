// The MCP's simulation-only example (#9116): list_examples lists isqrt-sim among a circuit's examples, simulation: true, its
// test bench; new_project_from_example makes it with no device on its bench (start circuit, as a Circuit example: its
// only start, refused as a single device's or with a board), opened on its test bench; simulate runs its class-based
// test bench (its covergroup's bins all hit) and its UVM one; regression both, its plan's two items done.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { CIRCUIT_ORDER } from '../core/examples.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-sim-example-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

test('#9116 list_examples: isqrt-sim a simulation-only example, a circuit\'s start, after the Circuit examples; none of a single device\'s', async () => {
  const c = await ok('list_examples', { start: 'circuit' });
  assert.deepEqual(c.data.examples.map(e => e.name).slice(-3), [CIRCUIT_ORDER.at(-1), 'isqrt-sim', 'reaction-chip']);
  assert.deepEqual(c.data.examples.at(-1), { name: 'reaction-chip', starts: ['circuit'], circuitType: 'digital', simulation: true, boardType: null, top: null, simTop: 'tb_reaction', board: null, device: null, files: 6 });   // (#11130)
  assert.deepEqual(c.data.examples.at(-2), { name: 'isqrt-sim', starts: ['circuit'], circuitType: 'digital', simulation: true, boardType: null, top: null, simTop: 'tb_isqrt_cov', board: null, device: null, files: 4 });
  assert.equal(c.text.split('\n').at(-2), 'isqrt-sim: a simulation-only example (modules and their test benches, no device), test bench tb_isqrt_cov, 4 file(s)');
  // (the others say nothing of it)
  assert.ok(c.data.examples.slice(0, -2).every(e => e.simulation === undefined));
  const s = await ok('list_examples', { start: 'single' });
  assert.ok(!s.data.examples.some(e => e.name === 'isqrt-sim'));
  assert.ok(s.data.examples.some(e => e.name === 'isqrt-fpga'));
});

test('#9116 new_project_from_example isqrt-sim: no device on its bench, its sources and test benches, opened on its test bench; a single device\'s start or a board refused', { timeout: 300000 }, async () => {
  await fails('new_project_from_example', { example: 'isqrt-sim', name: 's1', start: 'single' }, 'isqrt-sim is not a single example (it starts with circuit)');
  await fails('new_project_from_example', { example: 'isqrt-sim', name: 's2', board: 'basys2' }, 'start circuit: a circuit has no board');
  const m = await ok('new_project_from_example', { example: 'isqrt-sim', name: 'qs' });
  assert.match(m.text, /^Project 'qs' made from the example isqrt-sim: no device on its bench, its modules and test benches simulated \(simulate, its test bench tb_isqrt_cov; regression, every one of its verification plan\)\. New Project opens it on sim\/tb_isqrt_cov\.sv\. It is untrusted/);
  assert.deepEqual([m.data.board, m.data.top, m.data.simTop, m.data.opens], [null, null, 'tb_isqrt_cov', 'sim/tb_isqrt_cov.sv']);
  const info = await ok('project_info', { project: 'qs' });
  assert.equal(info.text.split('\n')[0], 'qs: no device on its bench, top (none), test bench tb_isqrt_cov');
  for (const l of ['tb_isqrt_cov : isqrt (test bench)', 'tb_isqrt_uvm : isqrt (test bench)']) assert.ok(info.text.includes(l), info.text);
  // its class-based test bench: every bin hit, every answer right, no warning (its calls those of
  // test/isqrt-sim-example.test.js's simulate(): UVM's library, which its hierarchy does not use, not compiled with it, #9117)
  let r = await ok('simulate', { project: 'qs', time_ns: 100000 });
  assert.deepEqual([r.data.failed, r.data.warnings], [false, []]);
  const log = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.deepEqual(log, ['print: 92 calls, 0 wrong, coverage 100.00%', 'note: simulation finished ($finish) at 29230 ns']);
  // (#9117: its run compiled without the library, the UVM test bench left out, it outside its hierarchy; the UVM test
  // bench's with it, as Check Syntax of every file)
  const { elaborateView } = await import('../server/mcp-util.js');
  const paths = async opts => (await elaborateView('qs', { sim: true, ...opts })).srcs.map(s => s.path).filter(p => !p.startsWith('uvm/') || p === 'uvm/silinx_uvm_pkg.sv');
  assert.ok(!(await paths({ hierarchy: true })).some(p => /uvm/.test(p)));
  assert.deepEqual((await paths({ top: 'tb_isqrt_uvm', hierarchy: true })).filter(p => /uvm/.test(p)), ['uvm/silinx_uvm_pkg.sv', 'sim/tb_isqrt_uvm.sv']);
  assert.deepEqual((await paths({})).filter(p => /uvm/.test(p)), ['uvm/silinx_uvm_pkg.sv', 'sim/tb_isqrt_uvm.sv']);
  // its UVM one, the library added
  r = await ok('simulate', { project: 'qs', top: 'tb_isqrt_uvm', time_ns: 20000 });
  assert.deepEqual([r.data.failed, r.data.warnings], [false, []]);
  const uvm = r.data.log.map(l => `${l.kind}: ${l.text}`);
  assert.ok(uvm.includes('print: UVM_INFO sim/tb_isqrt_uvm.sv(130) @ 10670: uvm_test_top.env.sb [SB] 32 right, 0 wrong'), uvm.join('\n'));
  assert.deepEqual(uvm.filter(l => /UVM_(ERROR|FATAL) :/.test(l)), ['print: UVM_ERROR :    0', 'print: UVM_FATAL :    0']);
  // both by the regression, its plan's items done
  r = await ok('regression', { project: 'qs' });
  assert.deepEqual(r.data.checks.map(c => [c.bench, c.status, c.endedNs, c.messages]), [['tb_isqrt_cov', 'passed', 29230, []], ['tb_isqrt_uvm', 'passed', 10670, []]]);
  assert.equal(r.text.split('\n').at(-1), 'Regression: 2 checks, 2 passed, 0 failed, 0 did not finish, 0 did not run; the plan: 2 of 2 items done.');
});

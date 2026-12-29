// The MCP's run_process of an FPGA that uses a Library module its Modules do not list (#11288): built, the module listed and
// said, alone and beside another device alike; nothing the second time, its build not out of date; Check Syntax writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

await scratchEnv('silinx-library-used-');
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const mcp = mcpTools(handle), ok = async (name, args) => (await mcp.ok(name, args)).text;
const bench = (p) => P.readFile(p, 'bench.circ.json'), modules = async (p) => JSON.parse(await bench(p)).parts.find((x) => x.id === 'F1').modules;
const SAID = /^basys2: gate \(lib\/gate\.v\), inv \(lib\/inv\.v\) used and not in its Modules: added$/gm;
await ok('tool_sets', { enable: ['all'] });

async function project(name, others) {
  await ok('new_project', { name, board: 'basys2' });
  for (const [path, text] of Object.entries({ 'lib/gate.v': 'module gate(input a, output y);\n  inv i(.a(a), .y(y));\nendmodule\n', 'lib/inv.v': 'module inv(input a, output y);\n  assign y = ~a;\nendmodule\n',
    'lib/spare.v': 'module spare(input a, output y);\n  assign y = a;\nendmodule\n', 'basys2/src/top.v': 'module top(input sw, output led);\n  gate u(.a(sw), .y(led));\nendmodule\n',
    'basys2/constraints/top.ucf': 'NET "sw" LOC = "P11";\nNET "led" LOC = "M5";\n' })) await ok('write_file', { project: name, path, text });
  await ok('set_top', { project: name, top: 'top' });
  if (others) await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: [{ op: 'add', type: 'arduino-uno', at: [0, 300] }] });
}

for (const [name, others, node] of [['alone', false, {}], ['beside', true, { node: 'basys2' }]]) test(`#11288 ${name}: Check Syntax adds nothing; the first build lists what it uses, the second says nothing`, async () => {
  await project(name, others);
  const was = await bench(name);
  await ok('check_syntax', { project: name, top: 'top' });
  assert.equal(await bench(name), was);
  const first = await ok('run_process', { project: name, process: 'synthesize', ...node });
  assert.equal((first.match(SAID) ?? []).length, 1, first);
  assert.deepEqual(await modules(name), ['gate', 'inv']);
  const now = await bench(name), second = await ok('run_process', { project: name, process: 'synthesize', ...node });
  assert.doesNotMatch(second, /not in its Modules/);
  assert.equal(await bench(name), now);
});

test('#11288 Build All beside another device: listed once, then its build is up to date', async () => {
  await project('all', true);
  const first = await ok('run_process', { project: 'all', process: 'build', node: 'basys2' });
  assert.equal((first.match(SAID) ?? []).length, 1, first);
  assert.deepEqual(await modules('all'), ['gate', 'inv']);
  const { readBuildPlan } = await import('../server/bench-plan.js'), plan = await readBuildPlan('all'), e = (plan.entries ?? plan.nodes ?? plan).find((x) => x.id === 'basys2');
  assert.equal(e.state, 'up to date', e.reason);
});

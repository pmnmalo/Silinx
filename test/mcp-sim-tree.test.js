// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's project_info says the Simulation tab's list (#8840, #2674: core/sim-hierarchy.js, as the tab's; the
// design's hierarchy with each test bench under the module it tests before, #8650): the test benches, each with its
// instances under it, its unit under test marked, one with none listed too; in its data (simulationTree) and its text.
// None with no test bench.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-mcp-sim-tree-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent };
}
const HEAD = '  simulation tree (the Simulation tab\'s: the test benches, each with its unit under test):';
// (the tree's lines of project_info's text, as they are under its heading)
const treeLines = (text) => { const l = text.split('\n'), i = l.indexOf(HEAD); return i < 0 ? null : l.slice(i + 1).filter((x, k, all) => all.slice(0, k + 1).every((y) => y.startsWith('    '))); };

test('#8840 project_info: the Simulation tab\'s list, each test bench with its unit under test', async () => {
  await ok('new_project', { name: 'st', board: 'basys2' });
  const files = {
    'src/inv.v': 'module inv(input a, output y); assign y = ~a; endmodule\n',
    'src/mid.v': 'module mid(input a, output y); inv i1(.a(a), .y(y)); endmodule\n',
    'src/top.v': 'module top(input a, output y, output z); mid m1(.a(a), .y(y)); inv u2(.a(a), .y(z)); endmodule\n',
    'sim/tb_top.v': 'module tb_top; reg a; wire y, z; top uut(.a(a), .y(y), .z(z)); endmodule\n',
  };
  for (const [path, text] of Object.entries(files)) await ok('write_file', { project: 'st', path, text });
  await ok('set_top', { project: 'st', top: 'top' });
  let info = await ok('project_info', { project: 'st' });
  assert.deepEqual(treeLines(info.text), ['    tb_top (test bench)', '      uut : top (unit under test)', '        m1 : mid', '          i1 : inv', '        u2 : inv']);
  // a test bench of a submodule: listed as any other, not under that submodule; one with no unit under test listed too
  await ok('write_file', { project: 'st', path: 'sim/tb_inv.v', text: 'module tb_inv; reg a; wire y; inv dut(.a(a), .y(y)); endmodule\n' });
  await ok('write_file', { project: 'st', path: 'sim/tb_none.v', text: 'module tb_none; initial $finish; endmodule\n' });
  info = await ok('project_info', { project: 'st' });
  assert.deepEqual(treeLines(info.text), ['    tb_inv (test bench)', '      dut : inv (unit under test)', '    tb_none (test bench)', '    tb_top (test bench)', '      uut : top (unit under test)', '        m1 : mid', '          i1 : inv', '        u2 : inv']);
  const t = info.data.simulationTree;
  assert.deepEqual(t.benches.map((b) => [b.name, b.uut]), [['tb_inv', { module: 'inv', inst: 'dut' }], ['tb_none', null], ['tb_top', { module: 'top', inst: 'uut' }]]);
  assert.deepEqual(t.benches[2].children.map((c) => [c.inst, c.module, c.uut]), [['uut', 'top', true]]);
  // (the Simulation view's roots as before)
  assert.deepEqual(info.data.hierarchy.simulation, ['tb_inv', 'tb_none', 'tb_top']);
});

test('#8650 project_info: no Simulation tab\'s tree with no test bench', async () => {
  await ok('new_project', { name: 'nt', board: 'basys2' });
  await ok('write_file', { project: 'nt', path: 'src/top.v', text: 'module top(input a, output y); assign y = a; endmodule\n' });
  await ok('set_top', { project: 'nt', top: 'top' });
  const info = await ok('project_info', { project: 'nt' });
  assert.equal(info.data.simulationTree, undefined);
  assert.equal(treeLines(info.text), null);
});

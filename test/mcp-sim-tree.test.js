// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's project_info says the Simulation tab's tree (#8650, #2674: core/sim-hierarchy.js, as the tab's): the
// design's hierarchy, the top first, each test bench under the module it tests (a submodule's under that submodule's first
// row), a module with none still a row, a test bench with no unit under test last; in its data (simulationTree) and its
// text. None with no test bench.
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
const HEAD = '  simulation tree (the Simulation tab\'s: each test bench under the module it tests):';
// (the tree's lines of project_info's text, as they are under its heading)
const treeLines = (text) => { const l = text.split('\n'), i = l.indexOf(HEAD); return i < 0 ? null : l.slice(i + 1).filter((x, k, all) => all.slice(0, k + 1).every((y) => y.startsWith('    '))); };

test('#8650 project_info: the Simulation tab\'s tree, each test bench under the module it tests', async () => {
  await ok('new_project', { name: 'st', board: 'basys2' });
  const files = {
    'src/inv.v': 'module inv(input a, output y); assign y = ~a; endmodule\n',
    'src/mid.v': 'module mid(input a, output y); inv i1(.a(a), .y(y)); endmodule\n',
    'src/top.v': 'module top(input a, output y, output z); mid m1(.a(a), .y(y)); inv u2(.a(a), .y(z)); endmodule\n',
    'sim/tb_top.v': 'module tb_top; reg a; wire y, z; top uut(.a(a), .y(y), .z(z)); endmodule\n',
  };
  for (const [path, text] of Object.entries(files)) await ok('write_file', { project: 'st', path, text });
  await ok('set_top', { project: 'st', top: 'top' });
  // (one test bench: under the top)
  let info = await ok('project_info', { project: 'st' });
  assert.deepEqual(treeLines(info.text), ['    top', '      tb_top (test bench)', '      m1 : mid', '        i1 : inv', '      u2 : inv']);
  // a test bench of a submodule (its first row), one of a module not in the hierarchy's rows… none: last
  await ok('write_file', { project: 'st', path: 'sim/tb_inv.v', text: 'module tb_inv; reg a; wire y; inv dut(.a(a), .y(y)); endmodule\n' });
  await ok('write_file', { project: 'st', path: 'sim/tb_none.v', text: 'module tb_none; initial $finish; endmodule\n' });
  info = await ok('project_info', { project: 'st' });
  assert.deepEqual(treeLines(info.text), ['    top', '      tb_top (test bench)', '      m1 : mid', '        i1 : inv', '          tb_inv (test bench)', '      u2 : inv', '    tb_none (test bench, no unit under test)']);
  const t = info.data.simulationTree;
  assert.deepEqual(t.rows.map((r) => [r.module, r.inst, r.benches]), [['top', null, [{ name: 'tb_top', inst: 'uut' }]]]);
  assert.deepEqual(t.rows[0].children[0].children[0].benches, [{ name: 'tb_inv', inst: 'dut' }]);
  assert.deepEqual(t.loose, [{ name: 'tb_none', uut: null }]);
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

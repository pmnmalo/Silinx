// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's project_info says the Simulation tab's list (#8840, #8875, #2674: core/sim-hierarchy.js, as the tab's; the
// design's hierarchy with each test bench under the module it tests before, #8650): the project's line (#9129), the test
// benches under it, each naming the module it tests (`tb : module`, #9131), its instances under it, its unit under test marked, one with none listed too; a Circuit project's too; a bench of
// several devices' under each device; in its data (simulationTree) and its text. None with no test bench.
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
const HEAD = '  simulation tree (the Simulation tab\'s: the project, its test benches under it, each with the module it tests):';
// (the lines under the project's line `project`, #9129: one level deeper)
const under = (project, lines) => [`    ${project}`, ...lines.map((l) => `  ${l}`)];
// (the tree's lines of project_info's text, as they are under its heading)
const treeLines = (text) => { const l = text.split('\n'), i = l.indexOf(HEAD); return i < 0 ? null : l.slice(i + 1).filter((x, k, all) => all.slice(0, k + 1).every((y) => y.startsWith('    '))); };

test('#8840 project_info: the Simulation tab\'s list, each test bench with its unit under test', async () => {
  await ok('new_project', { name: 'st', board: 'basys2' });
  const files = {
    'basys2/src/inv.v': 'module inv(input a, output y); assign y = ~a; endmodule\n',
    'basys2/src/mid.v': 'module mid(input a, output y); inv i1(.a(a), .y(y)); endmodule\n',
    'basys2/src/top.v': 'module top(input a, output y, output z); mid m1(.a(a), .y(y)); inv u2(.a(a), .y(z)); endmodule\n',
    'sim/tb_top.v': 'module tb_top; reg a; wire y, z; top uut(.a(a), .y(y), .z(z)); endmodule\n',
  };
  for (const [path, text] of Object.entries(files)) await ok('write_file', { project: 'st', path, text });
  await ok('set_top', { project: 'st', top: 'top' });
  let info = await ok('project_info', { project: 'st' });
  assert.deepEqual(treeLines(info.text), under('st', ['    tb_top : top (test bench)', '      uut : top (unit under test)', '        m1 : mid', '          i1 : inv', '        u2 : inv']));
  // a test bench of a submodule: listed as any other, not under that submodule; one with no unit under test listed too
  await ok('write_file', { project: 'st', path: 'sim/tb_inv.v', text: 'module tb_inv; reg a; wire y; inv dut(.a(a), .y(y)); endmodule\n' });
  await ok('write_file', { project: 'st', path: 'sim/tb_none.v', text: 'module tb_none; initial $finish; endmodule\n' });
  info = await ok('project_info', { project: 'st' });
  assert.deepEqual(treeLines(info.text), under('st', ['    tb_inv : inv (test bench)', '      dut : inv (unit under test)', '    tb_none (test bench)', '    tb_top : top (test bench)', '      uut : top (unit under test)', '        m1 : mid', '          i1 : inv', '        u2 : inv']));
  const t = info.data.simulationTree;
  assert.equal(t.top, 'st');
  assert.deepEqual(t.benches.map((b) => [b.name, b.uut]), [['tb_inv', { module: 'inv', inst: 'dut' }], ['tb_none', null], ['tb_top', { module: 'top', inst: 'uut' }]]);
  assert.deepEqual(t.benches[2].children.map((c) => [c.inst, c.module, c.uut]), [['uut', 'top', true]]);
  // (the Simulation view's roots as before)
  assert.deepEqual(info.data.hierarchy.simulation, ['tb_inv', 'tb_none', 'tb_top']);
});

test('#8650 project_info: no Simulation tab\'s tree with no test bench', async () => {
  await ok('new_project', { name: 'nt', board: 'basys2' });
  await ok('write_file', { project: 'nt', path: 'basys2/src/top.v', text: 'module top(input a, output y); assign y = a; endmodule\n' });
  await ok('set_top', { project: 'nt', top: 'top' });
  const info = await ok('project_info', { project: 'nt' });
  assert.equal(info.data.simulationTree, undefined);
  assert.equal(treeLines(info.text), null);
});

test('#8875 project_info: each test bench names the module it tests; a Circuit project\'s list too', async () => {
  await ok('new_project', { name: 'cst', start: 'circuit' });
  await ok('write_file', { project: 'cst', path: 'basys2/src/inv.v', text: 'module inv(input a, output y); assign y = ~a; endmodule\n' });
  await ok('write_file', { project: 'cst', path: 'sim/tb_inv.v', text: 'module tb_inv; reg a; wire y; inv uut(.a(a), .y(y)); endmodule\n' });
  const info = await ok('project_info', { project: 'cst' });
  assert.deepEqual(treeLines(info.text), under('cst', ['    tb_inv : inv (test bench)', '      uut : inv (unit under test)']));
  assert.deepEqual(info.data.simulationTree.benches.map((b) => [b.name, b.uut?.module, 'device' in b]), [['tb_inv', 'inv', false]]);
});

test('#8875 project_info: a bench of several devices\' test benches under each device, each naming the module it tests', async () => {
  await ok('new_project', { name: 'mst', start: 'multi' });
  await ok('edit_circuit', { project: 'mst', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 0] }, { op: 'add', type: 'fpga-basys2', at: [100, 0] }] });
  const ids = (await ok('project_info', { project: 'mst' })).data.deviceDetails.filter((n) => n.kind === 'fpga').map((n) => n.id);
  assert.equal(ids.length, 2, String(ids));
  for (const [id, m] of [[ids[0], 'alpha'], [ids[1], 'beta']]) {
    await ok('write_file', { project: 'mst', path: `${id}/src/${m}.v`, text: `module ${m}(input a, output y); assign y = a; endmodule\n` });
    await ok('write_file', { project: 'mst', path: `${id}/sim/tb_${m}.v`, text: `module tb_${m}; reg a; wire y; ${m} uut(.a(a), .y(y)); endmodule\n` });
  }
  const info = await ok('project_info', { project: 'mst' });
  assert.deepEqual(treeLines(info.text), under('mst', [`    ${ids[0]}:`, '      tb_alpha : alpha (test bench)', '        uut : alpha (unit under test)', `    ${ids[1]}:`, '      tb_beta : beta (test bench)', '        uut : beta (unit under test)']));
  assert.deepEqual(info.data.simulationTree.benches.map((b) => [b.device, b.name, b.uut?.module]), [[ids[0], 'tb_alpha', 'alpha'], [ids[1], 'tb_beta', 'beta']]);
});

test('#11282 #11308 project_info: a test bench of one name in the device, the bench and the Library, each under its own', async () => {
  await ok('new_project', { name: 'own', board: 'basys2' });
  for (const [dir, m] of [['basys2/', 'alpha'], ['', 'beta'], ['lib/', 'gamma']]) {
    await ok('write_file', { project: 'own', path: `${dir}${dir === 'lib/' ? '' : 'src/'}${m}.v`, text: `module ${m}(input a, output y); assign y = a; endmodule\n` });
    await ok('write_file', { project: 'own', path: `${dir}sim/tb.v`, text: `module tb; reg a; wire y; ${m} uut(.a(a), .y(y)); endmodule\n` });
  }
  const info = await ok('project_info', { project: 'own' });
  assert.deepEqual(treeLines(info.text), under('own', ['    basys2:', '      tb : alpha (test bench)', '        uut : alpha (unit under test)',
    '    tb : beta (test bench)', '      uut : beta (unit under test)', '    Library (lib/):', '      tb : gamma (test bench)', '        uut : gamma (unit under test)']));
  assert.deepEqual(info.data.simulationTree.benches.map((b) => [b.device ?? b.place, b.name, b.uut?.module]), [['basys2', 'tb', 'alpha'], ['bench', 'tb', 'beta'], ['lib', 'tb', 'gamma']]);
});

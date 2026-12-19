// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A circuit's ICs in project_info's `instances` (#8223), as the Design pane's Hierarchy: each IC `U1 : SN74LS04` ({ kind:
// 'ic', instance, chip, type }) and each virtual chip on the bench's row, in the natural order of their instances; a Circuit
// project's (its instances listed now, its modules no chip uses after its chips, their names alone); a circuit module's ICs
// under its row (lock-circuit's sync), not its HDL's part modules; a project with a device, after the device's row.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-circuit-ics-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const text = r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, '');
  assert.equal(r.isError, false, text);
  return { text, data: r.structuredContent };
}
// (the hierarchy's lines of project_info's text, up to the next of its sections)
const hierarchy = (text) => {
  const l = text.split('\n'), i = l.indexOf('  instances (the Design pane\'s Hierarchy):');
  assert.ok(i >= 0, text);
  const rest = l.slice(i + 1);
  return rest.slice(0, rest.findIndex((x) => !/^ {4}/.test(x)) + 1 || rest.length).filter((x) => /^ {4}/.test(x));
};
const V = (n) => `module ${n}(input a, output y);\n  assign y = a;\nendmodule\n`;

test('#8223 a Circuit project: its ICs and its virtual chip on its bench\'s row, then its module no chip uses', async () => {
  await ok('new_project_from_example', { name: 'gc', example: 'gates-circuit' });
  let { text, data } = await ok('project_info', { project: 'gc' });
  assert.deepEqual(hierarchy(text), ['    gc (bench.circ.json)', '      U1 : SN74LS04', '      U2 : SN74LS10', '      U3 : SN74LS10', '      U4 : SN74LS20']);
  assert.deepEqual(data.instances.children[0], { kind: 'ic', instance: 'U1', chip: 'SN74LS04', type: '7404', children: [] });
  // (a 4000's, a virtual chip of a module: in the natural order, U5 before U10; a module no chip uses its name alone, last)
  await ok('write_file', { project: 'gc', path: 'src/helper.v', text: V('helper') });
  await ok('write_file', { project: 'gc', path: 'src/spare.v', text: V('spare') });
  const bench = JSON.parse(await P.readFile('gc', 'bench.circ.json'));
  bench.parts.push({ id: 'U10', type: '4011', x: 40, y: 2 }, { id: 'U5', type: 'module:helper', x: 52, y: 2 });
  await P.writeFile('gc', 'bench.circ.json', JSON.stringify(bench, null, 1));
  ({ text, data } = await ok('project_info', { project: 'gc' }));
  assert.deepEqual(hierarchy(text), ['    gc (bench.circ.json)', '      U1 : SN74LS04', '      U2 : SN74LS10', '      U3 : SN74LS10', '      U4 : SN74LS20', '      U5 : helper [virtual]', '      U10 : CD4011B', '      spare']);
  assert.deepEqual(data.instances.children.map((r) => r.kind), ['ic', 'ic', 'ic', 'ic', 'chip', 'ic', 'module']);
  // (no warning)
  assert.ok(!/WARNING|ERROR/.test(text), text);
});

test('#8223 a circuit module\'s IC under its row (lock-circuit\'s sync), not its HDL\'s part module', async () => {
  await ok('new_project_from_example', { name: 'lc', example: 'lock-circuit' });
  const { text } = await ok('project_info', { project: 'lc' });
  const h = hierarchy(text);
  assert.deepEqual(h.slice(h.indexOf('        synchroniser : sync'), h.indexOf('        synchroniser : sync') + 2), ['        synchroniser : sync', '          U1 : SN74LS175']);
  assert.ok(!h.some((l) => /sn74ls175/.test(l)), h.join('\n'));
  assert.ok(!/WARNING|ERROR/.test(text), text);
});

test('#8223 a project with a device: the bench\'s ICs on its row, after the device\'s', async () => {
  await ok('new_project_from_example', { name: 'bc', example: 'blinky-esp32c3' });
  const { text } = await ok('project_info', { project: 'bc' });
  assert.deepEqual(hierarchy(text), ['    bc (bench.circ.json)', '      esp32c3', '      U1 : SN74LS595', '      U2 : SN74LS595']);
  assert.ok(!/WARNING|ERROR/.test(text), text);
});

// #6874: a module placed on the bench is an instance of it on the bench's row, its own instances under it to any depth,
// in a project with no device and in one with a board alike
const INC = 'module inc(input [1:0] a, output [1:0] y);\n  assign y = a + 1;\nendmodule\n';
const INC2 = 'module inc2(input [1:0] a, output [1:0] y);\n  wire [1:0] m;\n  inc u0 (.a(a), .y(m));\n  inc u1 (.a(m), .y(y));\nendmodule\n';
test('#6874 a module placed on the bench: its row on the bench\'s, its own instances under it; with no device and with a board', async () => {
  for (const [name, args, device] of [['m0', { start: 'circuit' }, []], ['m1', { board: 'basys2' }, ['      Basys2 (xc3s250e-4-cp132)']]]) {
    await ok('new_project', { name, ...args });
    await ok('write_file', { project: name, path: 'src/inc.v', text: INC });
    await ok('write_file', { project: name, path: 'src/inc2.v', text: INC2 });
    const bench = JSON.parse(await P.readFile(name, 'bench.circ.json'));
    bench.parts.push({ id: 'U1', type: 'module:inc2', x: 52, y: 2 });
    await P.writeFile(name, 'bench.circ.json', JSON.stringify(bench, null, 1));
    const { text, data } = await ok('project_info', { project: name });
    assert.deepEqual(hierarchy(text), [`    ${name} (bench.circ.json)`, ...device, '      U1 : inc2 [virtual]', '        u0 : inc', '        u1 : inc'], name);
    const chip = data.instances.children.find((r) => r.kind === 'chip');
    assert.deepEqual([chip.instance, chip.module, chip.children.map((c) => [c.kind, c.instance, c.module, c.children.length])],
      ['U1', 'inc2', [['instance', 'u0', 'inc', 0], ['instance', 'u1', 'inc', 0]]], name);
    assert.ok(!/WARNING|ERROR/.test(text), text);
  }
});

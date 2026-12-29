// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP on two FPGA devices sharing a Library top (#8300, #8301): blinky-fpga with a second Basys2, fpga, its top moved
// to the Library (lib/top.vhd) and made fpga's top too; fpga names no constraints file, its silinx.json's constraints its
// file (fpga/constraints/top.ucf), as the maintainer's project had them. project_info's flowFiles lists that file once, the
// device's; check_constraints finds its device; pin_planning with node plans fpga's pins in that file and records it as
// fpga's, the interface's I/O Pin Planning of that device (web/js/bench-constraints-ui.js openNodePins); its refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-library-top-devices-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${text}`); };
const parts = async (p) => JSON.parse(await P.readFile(p, 'bench.circ.json')).parts.map((x) => [x.label, x.module ?? null, x.constraints ?? null]);

// blinky-fpga's two Basys2 sharing lib/top.vhd, fpga's constraints file in its folder, named by the project, not by fpga
async function twoDevices(name) {
  await ok('new_project_from_example', { name, example: 'blinky-fpga' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [60, 0], label: 'fpga' }] });
  await ok('copy_module', { project: name, module: 'top', to: 'fpga', as: 'library', submodules: false });
  await ok('set_top', { project: name, top: 'top', node: 'fpga' });
  await P.writeFile(name, 'fpga/constraints/top.ucf', await P.readFile(name, 'basys2/constraints/top.ucf'));
  await P.updateProject(name, (x) => ({ ...x, constraints: 'fpga/constraints/top.ucf' }));
  // (fpga's part naming no constraints file, as a bench of before had it: set_top records its top's since #8302)
  const bench = JSON.parse(await P.readFile(name, 'bench.circ.json'));
  for (const x of bench.parts.filter((q) => q.label === 'fpga')) delete x.constraints;
  await P.writeFile(name, 'bench.circ.json', `${JSON.stringify(bench, null, 2)}\n`);
}

test('#8300 #8301 a device naming no constraints file: its folder\'s listed once, checked as its own, its pins planned by pin_planning node and the file recorded', async () => {
  await twoDevices('b2');
  assert.deepEqual(await parts('b2'), [['basys2', 'top', 'basys2/constraints/top.ucf'], ['fpga', 'top', null]]);
  // (#8300: before, fpga/constraints/top.ucf twice, the project's and fpga's)
  const info = await ok('project_info', { project: 'b2' });
  assert.deepEqual(info.data.flowFiles, [{ path: 'basys2/constraints/top.ucf', kind: 'constraints', node: 'basys2' }, { path: 'fpga/constraints/top.ucf', kind: 'constraints', node: 'fpga' }]);
  // (#8301: its device's, fpga's top's ports on its board)
  const c = await ok('check_constraints', { project: 'b2', file: 'fpga/constraints/top.ucf' });
  assert.match(c.text, /^Started : "Check Constraints" of fpga\/constraints\/top\.ucf\.\nProcess "Check Constraints" completed successfully$/, c.text);
  // (with no node, a project of several devices says so: before, 'has no top module: set_top first')
  await fails('pin_planning', { project: 'b2', auto: true }, "the project 'b2' has several devices: say which device's pins (node)");
  const r = await ok('pin_planning', { project: 'b2', node: 'fpga', auto: true });
  assert.equal(r.text, 'I/O Pin Planning: saved fpga/constraints/top.ucf for top: 27 of 27 net(s) on a pin of the Digilent Basys2.\nAuto-assign: 27 I/Os assigned from Digilent Basys2.\nfpga/constraints/top.ucf is fpga\'s constraints file.');
  assert.deepEqual({ ...r.data, unassigned: r.data.unassigned.length, untrusted: undefined }, { project: 'b2', node: 'fpga', path: 'fpga/constraints/top.ucf', module: 'top', assigned: 27, nets: 27, unassigned: 0, untrusted: undefined });
  assert.deepEqual(await parts('b2'), [['basys2', 'top', 'basys2/constraints/top.ucf'], ['fpga', 'top', 'fpga/constraints/top.ucf']]);
  // (again: saved, nothing more recorded; a pin given, taken off)
  const again = await ok('pin_planning', { project: 'b2', node: 'FPGA', pins: { 'led<0>': '' } });
  assert.equal(again.text, 'I/O Pin Planning: saved fpga/constraints/top.ucf for top: 26 of 27 net(s) on a pin of the Digilent Basys2.\nWARNING: no pin for led<0>.');
  assert.doesNotMatch(await P.readFile('b2', 'fpga/constraints/top.ucf'), /^NET\s+"?led<0>"?\s+LOC/im);
  assert.match(await P.readFile('b2', 'basys2/constraints/top.ucf'), /^NET\s+"?led<0>"?\s+LOC/im);   // (basys2's as it was)
});

test('#8301 pin_planning node: a device with no file gets <id>/constraints/<module>.ucf; its refusals (no such device, no top module), the file unchanged', async () => {
  await twoDevices('b3');
  fs.rmSync(path.join(P.projectDir('b3'), 'fpga'), { recursive: true, force: true });
  const r = await ok('pin_planning', { project: 'b3', node: 'fpga', auto: true });
  assert.equal(r.text, 'I/O Pin Planning: created fpga/constraints/top.ucf for top: 27 of 27 net(s) on a pin of the Digilent Basys2.\nAuto-assign: 27 I/Os assigned from Digilent Basys2.\nfpga/constraints/top.ucf is fpga\'s constraints file.');
  await fails('pin_planning', { project: 'b3', node: 'nexys9' }, "node: no FPGA device 'nexys9' on the bench (basys2, fpga)");
  // (its top unset: the interface's message, its file as it was)
  await ok('unset_top', { project: 'b3', top: 'top', node: 'fpga' });
  const before = await P.readFile('b3', 'fpga/constraints/top.ucf');
  await fails('pin_planning', { project: 'b3', node: 'fpga', auto: true }, 'fpga: an FPGA with no module');
  assert.equal(await P.readFile('b3', 'fpga/constraints/top.ucf'), before);
});

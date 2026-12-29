// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// #7631: a project's shape as list_projects and project_info say it. A processor board's single device project (its embedded
// profile a System's too) its board, no FPGA device; a multi-device project said so, no board nor device of its own; an FPGA
// single device project its board and device, as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-project-shapes-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
};

test('#7631 list_projects and project_info: a processor board\'s project its board alone, a multi-device project said so, an FPGA\'s its board and device', async () => {
  await ok('tool_sets', { enable: ['all'] });
  await ok('new_project', { name: 'FpgaOne', start: 'single', board: 'basys2' });
  await ok('new_project', { name: 'PicoOne', start: 'single', board: 'pico-w' });
  await ok('new_project', { name: 'Multi', start: 'circuit' });
  for (const op of [{ op: 'add', type: 'fpga-basys2', at: [0, 0] }, { op: 'add', type: 'arduino-uno', at: [900, 0] }]) await ok('edit_circuit', { project: 'Multi', path: 'bench.circ.json', operations: [op] });
  const l = await ok('list_projects', {});
  assert.deepEqual(l.data.projects.map((p) => [p.name, p.devices.length, p.board, p.device]),
    [['FpgaOne', 1, 'basys2', 'xc3s250ecp132-4'], ['Multi', 2, null, null], ['PicoOne', 1, 'pico-w', null]]);
  assert.deepEqual(l.text.split('\n').filter((x) => !/^\[End of untrusted/.test(x) && x).map((x) => x.replace(/; Kept in the workspace folder\.$/, '')),
    ['FpgaOne: top (none), basys2 (xc3s250ecp132-4)', 'Multi: on its bench basys2, uno', 'PicoOne: top (none), pico-w']);
  // (#8950: the devices by their names, their nodes' and folders', as the rest of the MCP takes them; their part ids kept in data)
  assert.deepEqual(l.data.projects.find((p) => p.name === 'Multi').devices.map((d) => [d.id, d.name, d.kind]), [['F1', 'basys2', 'fpga'], ['A1', 'uno', 'mcu']]);
  const first = async (n) => (await ok('project_info', { project: n })).text.split('\n')[0];
  assert.equal(await first('Multi'), 'Multi: several devices on its bench, test bench (none)');
  assert.equal((await ok('project_info', { project: 'Multi' })).data.device, null);
  assert.equal(await first('PicoOne'), 'PicoOne: one device on its bench, the Raspberry Pi Pico W (RP2040)');
  assert.equal(await first('FpgaOne'), 'FpgaOne: top (none), test bench (none), basys2 (xc3s250ecp132-4), constraints basys2/constraints/top.ucf');
});

test('#7925 regression: project_info and list_projects by what the bench holds, whatever the profile: no device, the bench\'s tree alone; two devices on a Digital Logic profile\'s bench, each its node, none of the project\'s own', async () => {
  await ok('new_project', { name: 'Bare', start: 'multi' });
  const info = await ok('project_info', { project: 'Bare' });
  // (its profile a System's; its bench holds nothing: the bench's tree, no device under it, no devices' line)
  assert.deepEqual([info.data.devices, info.data.tree?.kind, info.data.tree?.children], [[], 'bench', []]);
  assert.doesNotMatch(info.text, /^ {2}devices: /m);
  const listed = (await ok('list_projects', {})).data.projects.find((p) => p.name === 'Bare');
  assert.deepEqual([listed.top, listed.board, listed.device], [null, null, null]);
  // (two devices written on a bench whose project's profile is Digital Logic: each a node of the bench's tree, the project
  // none of its own; before, its profile said it had no board and its default device)
  await ok('new_project', { name: 'Drawn', start: 'circuit' });
  const parts = [{ id: 'F1', type: 'fpga-basys2', label: 'basys2', x: 0, y: 0 }, { id: 'A1', type: 'arduino-uno', label: 'uno', x: 60, y: 0 }];
  await rewrite(ok, { project: 'Drawn', path: 'bench.circ.json', text: JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', parts, wires: [] }) });
  const two = await ok('project_info', { project: 'Drawn' });
  // (format 6, #7925: a multi-device project, what its bench holds; its tree's top its bench, #6633)
  assert.deepEqual([two.data.devices.map((d) => d.kind), two.data.device, two.data.board, two.data.tree.kind, two.data.tree.system], [['fpga', 'mcu'], null, null, 'bench', true]);
  assert.match(two.text, /^Drawn: several devices on its bench/);
  assert.match(two.text, /^ {2}devices: /m);
  const drawn = (await ok('list_projects', {})).data.projects.find((p) => p.name === 'Drawn');
  assert.deepEqual([drawn.top, drawn.board, drawn.device], [null, null, null]);
});

test('#11289 the first FPGA board placed with a label keeps it, as one beside others does: its folder, its constraints file, its new source; another folder\'s sources not taken', async () => {
  const place = async (project, op) => (await ok('edit_circuit', { project, path: 'bench.circ.json', operations: [{ op: 'add', at: [0, 0], ...op }] })).text;
  const part = (project) => JSON.parse(fs.readFileSync(path.join(process.env.SILINX_WORKSPACE, project, 'bench.circ.json'), 'utf8')).parts.find((p) => p.id === 'F1');
  for (const start of ['multi', 'circuit']) {
    const p = `Named_${start}`;
    await ok('new_project', { name: p, start });
    const text = await place(p, { type: 'fpga-basys2', label: 'aa' });
    assert.match(text, /its folder aa\/, its constraints file aa\/constraints\/top\.ucf/);
    assert.doesNotMatch(text, /basys2\/|WARNING|ERROR/);
    assert.deepEqual((await ok('project_info', { project: p })).data.devices.map((d) => d.name), ['aa']);
    assert.equal(part(p).constraints, 'aa/constraints/top.ucf');
    const s = await ok('new_source', { project: p, type: 'module', name: 'top', language: 'vhdl-93' });
    assert.match(s.text, /aa\/src\/top\.vhd/);
    // (a second one named as asked too)
    await place(p, { type: 'fpga-basys2', label: 'bb', at: [300, 0] });
    assert.deepEqual((await ok('project_info', { project: p })).data.devices.map((d) => d.name), ['aa', 'bb']);
  }
  // (taken off and another placed, named as placing would name a second one: its own folder, not the board's, whose sources stay out)
  await ok('new_project', { name: 'Again', start: 'multi' });
  await place('Again', { type: 'fpga-basys2' });
  assert.deepEqual((await ok('project_info', { project: 'Again' })).data.devices.map((d) => d.name), ['basys2']);
  await ok('new_source', { project: 'Again', type: 'module', name: 'old', language: 'vhdl-93' });
  await ok('edit_circuit', { project: 'Again', path: 'bench.circ.json', operations: [{ op: 'delete', id: 'F1' }] });
  const text = await place('Again', { type: 'fpga-basys2', label: 'fpga' });
  assert.doesNotMatch(text, /old\.vhd/);
  assert.deepEqual((await ok('project_info', { project: 'Again' })).data.devices.map((d) => d.name), ['fpga']);
});

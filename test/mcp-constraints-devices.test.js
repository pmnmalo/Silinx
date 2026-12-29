// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// check_constraints on a bench whose devices' tops have one name (#11532): each device's file against its own top, its ports
// and its language, in both orders of the devices; a net of the other's top an error; a device whose top is the Library's.
// Exact errors and warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

const tmp = await scratchEnv('silinx-constraints-devices-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok, call } = mcpTools(handle);

const V = 'module gate(input a, output y);\n  assign y = a;\nendmodule\n';
const VHD = 'library ieee; use ieee.std_logic_1164.all;\nentity gate is port (P : in std_logic; Q : out std_logic); end gate;\narchitecture r of gate is\nbegin\n  Q <= P;\nend r;\n';
const ucf = (...nets) => nets.map((n, i) => `NET "${n}" LOC = "${['P11', 'M5', 'L3'][i]}";\n`).join('');
async function bench(name, ids, files) {
  await ok('new_project', { name, start: 'multi' });
  await ok('edit_circuit', { project: name, path: 'bench.circ.json', operations: ids.map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 300, 0], label })) });
  for (const [path, text] of Object.entries(files)) await ok('write_file', { project: name, path, text });
  for (const node of ids) await ok('set_top', { project: name, top: 'gate', node });
}
const check = async (project, id) => { const r = await call('check_constraints', { project, file: `${id}/constraints/gate.ucf` }); return [r.data.errors, r.data.warnings].map((l) => l.map((d) => `${d.line}: ${d.message}`)); };

for (const ids of [['aa', 'bb'], ['bb', 'aa']]) {
  test(`#11532 each device's file against its own top (${ids.join(', ')})`, async () => {
    const name = `c_${ids.join('_')}`;
    // (VHDL's names in any case: bb's top's language its own too)
    await bench(name, ids, { 'aa/src/gate.v': V, 'bb/src/gate.vhd': VHD, 'aa/constraints/gate.ucf': ucf('a', 'y'), 'bb/constraints/gate.ucf': ucf('p', 'q') });
    assert.deepEqual(await check(name, 'aa'), [[], []]);
    assert.deepEqual(await check(name, 'bb'), [[], []]);
    await ok('write_file', { project: name, path: 'aa/constraints/gate.ucf', text: ucf('a', 'y', 'p') });
    assert.deepEqual(await check(name, 'aa'), [["3: NET \"p\" does not exist in the top module 'gate' (no port named 'p')"], []]);
  });
}

test('#11532 a device whose top is the Library\'s, another with its own of the name', async () => {
  await bench('lib', ['aa', 'bb'], { 'lib/gate.v': V, 'bb/src/gate.vhd': VHD, 'aa/constraints/gate.ucf': ucf('a', 'y'), 'bb/constraints/gate.ucf': ucf('p', 'q') });
  assert.deepEqual(await check('lib', 'aa'), [[], []]);
  assert.deepEqual(await check('lib', 'bb'), [[], []]);
});

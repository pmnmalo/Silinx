// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A device's own folder is not renamed by hand (#11645): rename_file (Rename Folder's guard) refuses it, of two devices and
// of one alone, nothing changed, and the device renamed on the bench takes it along; a bench whose device's folder went
// away (another program's rename) has Check Bench, Try it and Simulate say that its top is another device's. Before, the folder was
// renamed with no message, and Try it ran the other device's module of that name.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-folder-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const { ok, call } = mcpTools(handle);
const P = await import('../server/projects.js');
const BENCH = 'bench.circ.json';
const top = not => `module top(input sw, output led);\n  assign led = ${not}sw;\nendmodule\n`;
async function make(project, devices) {
  await ok('new_project', { name: project, start: 'multi' });
  await ok('edit_circuit', { project, path: BENCH, operations: devices.map((label, i) => ({ op: 'add', type: 'fpga-basys2', at: [i * 500, 0], label })) });
  for (const [i, d] of devices.entries()) {
    await ok('write_file', { project, path: `${d}/src/top.v`, text: top(i ? '~' : '') });
    await ok('set_top', { project, top: 'top', ...(devices.length > 1 ? { node: d } : {}) });
  }
}
const refusal = d => `rename_file: ${d} is the folder of the device ${d}: rename the device in its Properties (Name), its folder goes with it`;

test('#11645 the folder of a device, one of two and one alone: refused, nothing changed; a folder in it renamed', async () => {
  for (const [p, devices, d] of [['two', ['d1', 'd2'], 'd2'], ['one', ['d1'], 'd1']]) {
    await make(p, devices);
    const files = await P.fileTree(p), bench = await P.readFile(p, BENCH);
    const r = await call('rename_file', { project: p, from: d, to: 'other' });
    assert.deepEqual([r.isError, r.text], [true, refusal(d)], p);
    assert.deepEqual([await P.fileTree(p), await P.readFile(p, BENCH)], [files, bench], p);
    await ok('rename_file', { project: p, from: `${d}/src`, to: `${d}/hdl` });
    assert.ok((await P.fileTree(p)).includes(`${d}/hdl/top.v`), p);
  }
});

test('#11645 the device\'s folder taken away by another program: Check Bench says its top is another device\'s, Try it and Simulate refused; back, neither', async () => {
  await make('away', ['d1', 'd2']);
  const say = async () => (await call('check_drawing', { project: 'away', file: BENCH })).text.split('\n').filter(l => /^ERROR/.test(l));
  assert.deepEqual(await say(), []);
  const dir = P.projectDir('away'), aside = path.join(tmp, 'd2-aside');
  fs.renameSync(path.join(dir, 'd2'), aside);
  const why = "d2: its top module 'top' is in d1/src/top.v, neither in its folder nor in the Library";
  assert.deepEqual(await say(), [`ERROR: ${why}`]);
  const t = await call('try_it', { project: 'away', device: 'd2', time_ns: 1000 });
  assert.equal(t.isError, true, t.text);
  assert.ok(t.text.includes(why), t.text);
  assert.equal((await call('try_it', { project: 'away', device: 'd1', time_ns: 1000 })).isError, false);
  const s = await call('simulate', { project: 'away', time_ns: 1000 });
  assert.deepEqual([s.isError, s.text.includes(why)], [true, true], s.text);
  // (put back under another name, no device's: still not its own; renamed to the device's name, taken)
  fs.renameSync(aside, path.join(dir, 'two'));
  assert.deepEqual(await say(), [`ERROR: ${why}`]);
  await ok('rename_file', { project: 'away', from: 'two', to: 'd2' });
  assert.deepEqual(await say(), []);
});

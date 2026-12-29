// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A device's own folder is not renamed by hand (#11645): rename_file (Rename Folder's guard) refuses it, of two devices,
// nothing changed, and the device renamed on the bench takes it along; of a device alone it renames the device (#11666); a bench whose device's folder went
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

test('#11645 the folder of a device, one of two: refused, nothing changed; a folder in it renamed, of one alone too', async () => {
  for (const [p, devices, d] of [['two', ['d1', 'd2'], 'd2'], ['one', ['d1'], 'd1']]) {
    await make(p, devices);
    const files = await P.fileTree(p), bench = await P.readFile(p, BENCH);
    if (p === 'two') {
      const r = await call('rename_file', { project: p, from: d, to: 'other' });
      assert.deepEqual([r.isError, r.text], [true, refusal(d)], p);
      assert.deepEqual([await P.fileTree(p), await P.readFile(p, BENCH)], [files, bench], p);
    }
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

test('#11666 the folder of a device alone renamed: the device with it, as edit_circuit\'s label; it is checked, built and run as before; a name no device takes refused', async () => {
  const part = async p => JSON.parse(await P.readFile(p, BENCH)).parts[0];
  const said = (from, to, links = '') => `Rename: ${from} → ${to}${links}. The device ${from} renamed ${to}, its folder with it.`;
  const nothing = async (p) => { const r = await call('check_drawing', { project: p, file: BENCH }); assert.doesNotMatch(r.text, /ERROR|WARNING/, p); };
  await make('alone', ['d1']);
  await ok('pin_planning', { project: 'alone', pins: { sw: 'P11', led: 'M5' } });
  await make('same', ['d1']);
  await ok('pin_planning', { project: 'same', pins: { sw: 'P11', led: 'M5' } });
  assert.equal((await ok('rename_file', { project: 'alone', from: 'd1', to: 'lab3' })).text, said('d1', 'lab3'));
  // (the same as by the device's name)
  await ok('edit_circuit', { project: 'same', path: BENCH, operations: [{ op: 'set', id: (await part('same')).id, label: 'lab3' }] });
  assert.deepEqual([await part('alone'), await P.fileTree('alone')], [await part('same'), await P.fileTree('same')]);
  const { label, constraints } = await part('alone'), pj = await P.readProject('alone');
  assert.deepEqual([label, constraints, pj.constraints, pj.top, pj.files.map(f => f.path)], ['lab3', 'lab3/constraints/top.ucf', 'lab3/constraints/top.ucf', 'top', ['lab3/src/top.v']]);
  await nothing('alone');
  const built = await ok('run_process', { project: 'alone', process: 'bitstream' });
  assert.doesNotMatch(built.text, /ERROR|WARNING/);
  assert.equal((await call('try_it', { project: 'alone', device: 'lab3', time_ns: 1000 })).isError, false);
  // (names the device cannot have: as its own rename, nothing changed)
  const before = [await P.fileTree('alone'), await P.readFile('alone', BENCH)];
  for (const [to, why] of [['lab-3', /^rename_file: 'lab-3' is no device's name: a letter, then letters, digits and _$/], ['build2/x', /^rename_file: 'build2\/x' is no device's name/], ['labs', /^rename_file: labs is a reserved name of the project/]]) {
    const r = await call('rename_file', { project: 'alone', from: 'lab3', to });
    assert.equal(r.isError, true, to);
    assert.match(r.text, why);
  }
  assert.deepEqual([await P.fileTree('alone'), await P.readFile('alone', BENCH)], before);
  // (a processor board: its program with it, which its part named in the folder gone)
  await ok('new_project', { name: 'mcu', start: 'single', board: 'pico' });
  assert.equal((await ok('rename_file', { project: 'mcu', from: 'pico', to: 'blinker' })).text, said('pico', 'blinker'));
  const m = await part('mcu');
  assert.deepEqual([m.label, m.firmware], ['blinker', 'blinker/main.py']);
  assert.ok((await P.fileTree('mcu')).includes('blinker/main.py'));
  await nothing('mcu');
  // (its drawings' links followed, and said)
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'drawn' });
  await ok('project_info', { project: 'drawn' });
  assert.equal((await ok('rename_file', { project: 'drawn', from: 'basys2', to: 'lab3' })).text, said('basys2', 'lab3', ' (the link of lab3/src/lamps.bool.json, lab3/src/traffic.fsm.json updated)'));
  assert.equal(JSON.parse(await P.readFile('drawn', 'lab3/src/traffic.fsm.json')).generatedFile, 'lab3/src/traffic.vhd');
});

test('#11655 a device\'s sources in a folder of no device: Check Bench warns, Try it runs them, its build does not find them; back in its folder, no warning', async () => {
  await make('stray', ['d1', 'd2']);
  const warned = async () => (await call('check_drawing', { project: 'stray', file: BENCH })).text.split('\n').filter(l => /^(ERROR|WARNING)/.test(l) && !/joins nothing|no constraints file/.test(l));
  assert.deepEqual(await warned(), []);
  // (each its own top; the folder renamed on the disk, and in the project's description, by another program)
  await ok('write_file', { project: 'stray', path: 'd2/src/top.v', text: top('~').replace('module top', 'module other') });
  await ok('set_top', { project: 'stray', top: 'other', node: 'd2' });
  const dir = P.projectDir('stray'), list = path.join(dir, 'silinx.json');
  const move = (from, to) => { fs.renameSync(path.join(dir, from), path.join(dir, to)); fs.writeFileSync(list, fs.readFileSync(list, 'utf8').replaceAll(`"${from}/`, `"${to}/`)); };
  move('d2', 'two');
  assert.deepEqual(await warned(), ["WARNING: d2: its top module 'other' is in two/src/top.v, in no device's folder: its build does not find it; put it in d2/"]);
  assert.equal((await call('try_it', { project: 'stray', device: 'd2', time_ns: 1000 })).isError, false);
  const b = await call('run_process', { project: 'stray', process: 'bitstream', node: 'd2' });
  assert.deepEqual([b.isError, b.text.includes("d2: the module 'other' does not elaborate: top module 'other' not found")], [true, true], b.text);
  move('two', 'd2');
  assert.deepEqual(await warned(), []);
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device's folder read from its project (#7013, core/import-source.js): where its new sources, test benches,
// constraints and imported files go: its folder's sub-folders, a project of before's root as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ON_BENCH } from '../core/project-devices.js';
import { withBenchDevices } from '../core/bench-shape.js';
import { deviceDir, deviceSub, inDevice, importSourcePath, importSourceFile, newDeviceFolder, inDeviceLocation, renamedPath } from '../core/import-source.js';
import { newProjectJson, newProjectDirs } from '../core/project-defaults.js';

const moved = { files: [{ path: 'basys2/src/top.vhd' }, { path: 'basys2/sim/tb_top.vhd' }], constraints: 'basys2/constraints/top.ucf' };
const before = { files: [{ path: 'src/top.vhd' }, { path: 'sim/tb_top.vhd' }], constraints: 'constraints/top.ucf' };

test('#7013 a project\'s device folder: its constraints\' folder, else the one every file of its list is in', () => {
  assert.equal(deviceDir(moved), 'basys2');
  assert.equal(deviceDir({ files: [], constraints: 'nexys2_2/constraints/top.ucf' }), 'nexys2_2', 'a new project: its constraints alone');
  assert.equal(deviceDir({ files: [{ path: 'xc3s250e/ps/main.c' }] }), 'xc3s250e');
  assert.equal(deviceDir(before), null, 'a project of before');
  assert.equal(deviceDir({ ...moved, files: [...moved.files, { path: 'lib/x.vhd' }, { path: 'src/other.vhd' }] }), 'basys2', 'its constraints\' folder: a file of the user\'s elsewhere');
  assert.equal(deviceDir({ files: [{ path: 'lib/src/x.vhd' }], constraints: 'constraints/top.ucf' }), null, 'its constraints at the root');
  assert.equal(deviceDir({ files: [{ path: 'basys2/src/top.vhd' }, { path: 'rtl/other.vhd' }] }), null, 'no constraints: a file outside it');
  // (#7733: the Library's and the bench's own files, lib/ and the root's src/ and sim/, do not change it)
  assert.equal(deviceDir({ files: [{ path: 'basys2/src/top.vhd' }, { path: 'src/other.vhd' }, { path: 'sim/tb.vhd' }, { path: 'lib/x.vhd' }] }), 'basys2', 'no constraints: lib/ and the bench\'s');
  assert.equal(deviceDir({ files: [{ path: 'lib/x.vhd' }, { path: 'src/y.vhd' }] }), null, 'no device\'s file');
  assert.equal(deviceDir({ files: [{ path: 'basys2/src/top.vhd' }, { path: 'nexys2/src/x.vhd' }] }), null, 'no constraints: two folders');
  assert.equal(deviceDir({ files: [{ path: 'basys2/src/top.vhd' }, { path: 'basys2/lib/x.vhd' }] }), null, 'no constraints: a file in no sub-folder of its');
  assert.equal(deviceDir({ files: [{ path: 'basys2/src/top.vhd' }, { path: 'basys2/sim/tb.vhd' }] }), 'basys2');
  assert.equal(deviceDir({ files: [{ path: '2x/src/top.vhd' }] }), null, 'not a name');
  assert.equal(deviceDir({ files: [], constraints: null }), null);
  assert.equal(deviceDir(null), null);
  // (#11539: several devices on its bench, one alone with files yet: no lone device's folder; an instrument beside one is none)
  const on = (...kinds) => ({ files: [{ path: 'nexys3/src/a0.vhd' }], [ON_BENCH]: kinds.map((kind, k) => ({ id: `D${k}`, kind })) });
  assert.deepEqual([on('fpga'), on('fpga', 'fpga'), on('fpga', 'mcu'), on('fpga', 'instrument')].map(deviceDir), ['nexys3', null, null, 'nexys3']);
  assert.equal(inDeviceLocation(on('fpga', 'mcu'), 'uno'), 'uno');
});

test('#7013 a new file\'s folder: the device\'s sub-folder, else the root\'s', () => {
  assert.equal(deviceSub(moved, 'src'), 'basys2/src');
  assert.equal(deviceSub(moved, 'sim'), 'basys2/sim');
  assert.equal(deviceSub(moved, 'constraints'), 'basys2/constraints');
  assert.equal(deviceSub(before, 'src'), 'src');
  assert.equal(deviceSub(null, 'sim'), 'sim');
  // (a project's own folder, a guided lab's labs/, at its root, #7299)
  assert.equal(deviceSub(moved, 'labs'), 'labs');
  assert.equal(deviceSub(moved, 'ps'), 'basys2/ps');
  assert.equal(inDevice(moved, 'sim/tb_x.vhd'), 'basys2/sim/tb_x.vhd');
  assert.equal(inDevice(moved, 'labs/l1.md'), 'labs/l1.md', 'not a sub-folder of a device');
  assert.equal(inDevice(moved, 'sim'), 'sim', 'a folder\'s name alone');
  assert.equal(inDevice(before, 'sim/tb_x.vhd'), 'sim/tb_x.vhd');
});

test('#7013 an imported file in the device\'s folder: its sources, test benches, constraints and PS program', () => {
  assert.equal(importSourcePath('a.vhd', 'design', null, { device: 'basys2' }), 'basys2/src/a.vhd');
  assert.equal(importSourcePath('tb.vhd', 'sim', null, { device: 'basys2' }), 'basys2/sim/tb.vhd');
  assert.equal(importSourcePath('pins.ucf', 'design', null, { device: 'basys2' }), 'basys2/constraints/pins.ucf');
  assert.equal(importSourcePath('main.c', 'design', null, { device: 'zybo', ps: true }), 'zybo/ps/main.c');
  // (a System's node's folder as before, its node given; a project of before at its root)
  assert.equal(importSourcePath('a.vhd', 'design', 'fpga', { device: 'basys2' }), 'fpga/a.vhd');
  assert.equal(importSourcePath('a.vhd', 'design'), 'src/a.vhd');
  const c = importSourceFile('a.vhd', new TextEncoder().encode('entity a is end;'), 'design', null, { device: 'basys2' });
  assert.equal(c.path, 'basys2/src/a.vhd');
  assert.equal(c.warning, null);
});

test('#7013 a new project\'s device folder: its board\'s id, else its chip\'s part; its constraints and folders in it', () => {
  assert.equal(newDeviceFolder('basys2', null), 'basys2');
  assert.equal(newDeviceFolder('nexys2-1200', null), 'nexys2_1200');
  assert.equal(newDeviceFolder(null, { part: 'xc3s250e' }), 'xc3s250e');
  assert.equal(newDeviceFolder(null, null), 'device');
  const j = newProjectJson('p', { board: 'basys2', folder: 'basys2' });
  assert.equal(j.constraints, 'basys2/constraints/top.ucf');
  assert.equal(deviceDir(j), 'basys2');
  assert.equal(newProjectJson('p', { board: 'basys2' }).constraints, 'constraints/top.ucf', 'no folder: at its root as before');
  assert.deepEqual(newProjectDirs(null, 'basys2'), ['basys2/src', 'basys2/sim', 'basys2/constraints']);
  assert.deepEqual(newProjectDirs('single', 'basys2'), ['basys2/src', 'basys2/sim', 'basys2/constraints']);
  assert.deepEqual(newProjectDirs('circuit', 'basys2'), ['src', 'sim'], 'a Circuit project\'s at its root (#7892: its start)');
  assert.deepEqual(newProjectDirs(null), ['src', 'sim', 'constraints']);
});

test('#7341 a New Source Location typed outside the device\'s folder resolved in it; its own, labs/, one leaving the project as typed', () => {
  const pj = { constraints: 'basys2/constraints/top.ucf', files: [{ path: 'basys2/src/top.vhd' }] };
  assert.deepEqual(['fsm', 'rtl/alu/', ' src ', '', 'basys2/src', 'BASYS2/sim', 'labs', 'labs/x', 'Build/rtl', '../out', '/abs'].map((l) => inDeviceLocation(pj, l)),
    ['basys2/fsm', 'basys2/rtl/alu', 'basys2/src', 'basys2', 'basys2/src', 'BASYS2/sim', 'labs', 'labs/x', 'Build/rtl', '../out', '/abs']);
  // (a project of before, a System's: as typed)
  assert.deepEqual([inDeviceLocation({ constraints: 'constraints/top.ucf', files: [{ path: 'src/top.vhd' }] }, 'fsm'), inDeviceLocation(null, 'src/')], ['fsm', 'src']);
});

test('#7409 a rename\'s new path: a file of the device\'s folder typed outside it in it; another, and its own, as typed', () => {
  const pj = { constraints: 'basys2/constraints/top.ucf', files: [{ path: 'basys2/src/top.vhd' }, { path: 'lib/m.vhd' }] };
  assert.deepEqual(['rtl/core/a.vhd', './rtl/a.vhd', ' a.vhd ', 'basys2/rtl/a.vhd', 'Basys2/src/a.vhd', 'labs/a.vhd', 'build/a.vhd'].map((t) => renamedPath(pj, 'basys2/src/a.vhd', t)),
    ['basys2/rtl/core/a.vhd', 'basys2/rtl/a.vhd', 'basys2/a.vhd', 'basys2/rtl/a.vhd', 'Basys2/src/a.vhd', 'labs/a.vhd', 'build/a.vhd']);
  // (lib/, the project's shared scope, as typed, in any case: the Library, #7428; a folder only named like it in the device's)
  assert.deepEqual(['lib/a.vhd', 'LIB/x/a.vhd', './lib/a.vhd', 'library/a.vhd', 'libs/a.vhd'].map((t) => renamedPath(pj, 'basys2/src/a.vhd', t)),
    ['lib/a.vhd', 'LIB/x/a.vhd', 'lib/a.vhd', 'basys2/library/a.vhd', 'basys2/libs/a.vhd']);
  // (its folder itself, a file outside it (the Library's, the bench's), a project of before: as typed)
  assert.deepEqual([renamedPath(pj, 'basys2', 'lab3'), renamedPath(pj, 'lib/m.vhd', 'rtl/m.vhd'), renamedPath(pj, 'bench.circ.json', 'x.circ.json'),
    renamedPath({ constraints: 'constraints/top.ucf', files: [{ path: 'src/top.vhd' }] }, 'src/a.vhd', 'rtl/a.vhd')], ['lab3', 'rtl/m.vhd', 'x.circ.json', 'rtl/a.vhd']);
});

test('#7733 a rename\'s new path in a multi-device project: a device\'s file typed outside its folder in it; into another device\'s, lib/, its own path as typed; another file as typed', () => {
  // (several devices on its bench, #7925: what its bench holds, no type of project read)
  const pj = { onBench: [{ id: 'U1', kind: 'fpga', board: 'basys2' }, { id: 'F2', kind: 'fpga', board: 'nexys2' }], files: [{ path: 'u1/a.vhd' }, { path: 'u1/sim/tb.vhd' }, { path: 'f2/b.vhd' }, { path: 'lib/c.vhd' }, { path: 'src/d.vhd' }] };
  assert.deepEqual(['rtl/a.vhd', ' a2.vhd ', 'U1/x/a.vhd', 'f2/a.vhd', 'lib/a.vhd', 'labs/a.vhd'].map((t) => renamedPath(pj, 'u1/a.vhd', t)),
    ['u1/rtl/a.vhd', 'u1/a2.vhd', 'U1/x/a.vhd', 'f2/a.vhd', 'lib/a.vhd', 'labs/a.vhd']);
  assert.equal(renamedPath(pj, 'u1/sim/tb.vhd', 'sim/tb2.vhd'), 'u1/sim/tb2.vhd');
  // (the Library's, the bench's own, a folder itself: as typed)
  assert.deepEqual([renamedPath(pj, 'lib/c.vhd', 'rtl/c.vhd'), renamedPath(pj, 'src/d.vhd', 'rtl/d.vhd'), renamedPath(pj, 'u1', 'u3')], ['rtl/c.vhd', 'rtl/d.vhd', 'u3']);
});

test('#11755 a file renamed into the folder of a device of the bench with no file yet goes there; an instrument has no folder', () => {
  const pj = { onBench: [{ id: 'F1', name: 'fa', kind: 'fpga', board: 'basys2' }, { id: 'fb', kind: 'fpga', board: 'basys2' }, { id: 'scope', kind: 'instrument' }], files: [{ path: 'fb/src/top.v' }] };
  assert.deepEqual(['fa/src/top.v', './fa/top.v', 'FA/top.v', 'rtl/top.v', 'fab/top.v', 'scope/top.v'].map((t) => renamedPath(pj, 'fb/src/top.v', t)),
    ['fa/src/top.v', 'fa/top.v', 'FA/top.v', 'fb/rtl/top.v', 'fb/fab/top.v', 'fb/scope/top.v']);
  // (its folder's name its label's, not its part's id on the bench)
  assert.equal(renamedPath(pj, 'fb/src/top.v', 'F1/top.v'), 'fb/F1/top.v');
  const parts = [{ id: 'F1', type: 'fpga-basys2', label: 'fa' }, { id: 'fb', type: 'fpga-basys2', label: 'fb' }, { id: 'F3', type: 'fpga-basys2' }];
  assert.deepEqual(withBenchDevices({}, JSON.stringify({ parts })).onBench.map((d) => [d.id, d.name]), [['F1', 'fa'], ['fb', undefined], ['F3', undefined]]);
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project's Library (#7428, the two scopes' phase C, core/bench-layout.js's): lib/ and lib/sim/; a Library module's place
// (New Source's), kind of device and test bench; the refusal of its name; a device's Modules the Library's alone, one
// Library drawing listed by two devices of different families (an FPGA's HDL, a microcontroller's code made for its pins).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LIB_DIR, LIB_SIM, inLibrary, LIBRARY_NODE } from '../core/bench-layout.js';
import { takenMessage } from '../core/module-names.js';
import { deviceKind, devicePlace, DEVICE_SOURCES, deviceViews } from '../core/source-types.js';
import { simOf } from '../core/import-source.js';
import { listedFiles } from '../core/bench-fpga-project.js';
import { listedCode, listedDrawings } from '../core/listed-code.js';

test('#7428 lib/ and lib/sim/: a path the Library\'s in any case, none other', () => {
  assert.deepEqual([LIB_DIR, LIB_SIM], ['lib', 'lib/sim']);
  for (const p of ['lib/a.vhd', 'LIB/a.vhd', 'lib/sim/tb_a.vhd', 'Lib/x.fsm.json']) assert.equal(inLibrary(p), true, p);
  for (const p of ['src/lib/a.vhd', 'library/a.vhd', 'lib', 'basys2/lib/a.vhd', null, undefined, '']) assert.equal(inLibrary(p), false, String(p));
});

test('#7428 a Library module\'s place: lib/, a test bench lib/sim/, in a design\'s languages; its kind HDL and drawings, both views', () => {
  assert.deepEqual(devicePlace({ nodes: [LIBRARY_NODE] }, { id: 'lib', dir: 'src', preferred: 'verilog' }),
    { node: 'lib', location: 'lib', lang: 'verilog', kind: 'library', device: null });
  assert.equal(devicePlace({ nodes: [LIBRARY_NODE] }, { id: 'lib', dir: 'sim' }).location, 'lib/sim');
  assert.equal(deviceKind(LIBRARY_NODE), 'library');
  assert.deepEqual(DEVICE_SOURCES.library, ['boolean', 'circuit', 'module', 'schematic', 'fsm', 'asm', 'petri', 'test_bench', 'package']);   // (its circuits the benches' sub-circuits, #7716, #7863)
  assert.deepEqual(deviceViews('library'), { gates: true, hdl: true });
  // (a Library module's test bench lib/sim/, whatever the project; another's as before)
  const pj = { files: [{ path: 'basys2/src/top.vhd' }] };
  assert.equal(simOf(pj, 'lib/common.vhd'), 'lib/sim');
  assert.equal(simOf({}, 'lib/common.vhd'), 'lib/sim');
  assert.equal(simOf(pj, 'src/blink.vhd'), 'sim');
  assert.equal(simOf(pj, 'basys2/src/top.vhd'), 'basys2/sim');
});

test('#7428 a name taken: a Library module\'s says so, its file named; another\'s as before', () => {
  assert.equal(takenMessage('common', { name: 'common', file: 'lib/common.vhd' }),
    "'common' is a Library module (lib/common.vhd): a device's or the bench's module cannot have its name. Choose another name.");
  assert.equal(takenMessage('core', { name: 'core', file: 'basys2/src/core.vhd' }), "A module named 'core' already exists in basys2. Choose another name.");
  assert.equal(takenMessage('x', undefined), "A module named 'x' already exists.");
});

test('#7428 a device\'s Modules the Library\'s alone: one Library drawing listed by an FPGA and a microcontroller, one file for both', async () => {
  const FSM = fs.readFileSync(path.join(import.meta.dirname, '..', 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
  const files = ['lib/traffic.fsm.json', 'lib/traffic.vhd', 'src/other.fsm.json', 'src/other.vhd', 'fpga/own.vhd', 'uno/main.ino'];
  const modules = [{ name: 'traffic', file: 'lib/traffic.vhd' }, { name: 'other', file: 'src/other.vhd' }, { name: 'own', file: 'fpga/own.vhd' }];
  // (the FPGA: the Library's HDL file; a module of the bench's src/ no Library module, said; one in its folder its own)
  const fpga = { id: 'fpga', kind: 'fpga', board: 'basys2', modules: ['traffic', 'other', 'own'] };
  assert.deepEqual(listedFiles(fpga, modules), { files: ['lib/traffic.vhd'], missing: ['other'] });
  // (the microcontroller: the same drawing, its C made for its pins in its build; src/'s no Library drawing)
  const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', lang: 'c', modules: ['traffic', 'other'], interfaces: [] };
  assert.deepEqual(listedDrawings(uno, files), { drawings: ['lib/traffic.fsm.json'], missing: ['other'] });
  const r = await listedCode(uno, files, async (f) => (f === 'lib/traffic.fsm.json' ? FSM : ''));
  assert.deepEqual(r.units.map((u) => [u.file, u.from]), [['traffic.c', 'lib/traffic.fsm.json']]);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.lines.filter((l) => /^(WARNING|ERROR)/.test(l)), ['WARNING: uno: its module other (its Modules) is no drawing of the Library (lib/)']);
  assert.equal(r.lines[0], 'uno: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)');
});

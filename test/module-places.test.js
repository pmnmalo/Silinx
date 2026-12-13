// The places a module moves between (#7603, core/module-places.js): a file's place (the Library, a device's folder, the
// bench), a place said, a project's devices (a multi-device project's nodes that hold sources; a single device's folder)
// and the places a module's menu offers (the others).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BENCH, LIBRARY, placeOfFile, placeText, devicesOf, movePlaces } from '../core/module-places.js';
import { withBenchDevices } from '../core/bench-shape.js';

const read = (f) => JSON.parse(fs.readFileSync(new URL(`../examples/uart-avr/${f}`, import.meta.url), 'utf8'));

test('#7603 a file\'s place: the Library, a device\'s folder, else the bench (the root\'s own folders)', () => {
  assert.deepEqual(['lib/x.vhd', 'lib/sim/tb_x.vhd', 'fpga/uart.vhd', 'basys2/src/top.vhd', 'src/chip.vhd', 'sim/tb.vhd', 'labs/l1.vhd', 'top.vhd'].map(placeOfFile),
    [LIBRARY, LIBRARY, 'fpga', 'basys2', BENCH, BENCH, BENCH, BENCH]);
  assert.deepEqual([placeText(BENCH), placeText(LIBRARY), placeText('fpga')], ['the bench', 'the Library', 'fpga']);
});

test('#7603 a multi-device project\'s places: its nodes that hold sources (not its bench\'s instruments), the bench, the Library; the module\'s own left out', () => {
  // (read with its bench, as the project is opened, #7925: what its bench holds, no type of project read)
  const bench = read('bench/bench.circ.json'), pj = withBenchDevices(read('silinx.json'), bench);
  assert.deepEqual(devicesOf(pj, bench).map((d) => [d.id, d.kind]), [['uno', 'mcu'], ['fpga', 'fpga']]);
  assert.deepEqual(movePlaces(pj, bench, 'fpga'), [{ id: 'uno', label: 'uno' }, { id: BENCH, label: 'Bench' }, { id: LIBRARY, label: 'Library' }]);
  assert.deepEqual(movePlaces(pj, bench, LIBRARY).map((p) => p.id), ['uno', 'fpga', BENCH]);
  // (no bench read: no device)
  assert.deepEqual(devicesOf(pj, null), []);
});

test('#7603 a single device\'s places: its folder, its top; none for a project of before (its files at its root)', () => {
  const pj = { name: 's', board: 'basys2', top: 'top', preferredLanguage: 'vhdl', files: [{ path: 'basys2/src/top.vhd' }], constraints: 'basys2/constraints/top.ucf' };
  assert.deepEqual(devicesOf(pj, null), [{ id: 'basys2', kind: 'fpga', lang: 'vhdl', module: 'top', modules: [] }]);
  assert.deepEqual(movePlaces(pj, null, BENCH).map((p) => p.id), ['basys2', LIBRARY]);
  assert.deepEqual(devicesOf({ name: 'o', board: 'basys2', files: [{ path: 'src/top.vhd' }] }, null), []);
});

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The code of the drawn modules a microcontroller node lists (#7193's step 3, core/listed-code.js): its drawings outside
// its folder found by their module's name, each made for the node's pins in its language, beside its own sources in its
// build; a name of no drawing said; a node of no CPU's, or listing nothing, none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { listedDrawings, listedCode } from '../core/listed-code.js';

const FSM = fs.readFileSync(path.join(import.meta.dirname, '..', 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const files = ['src/traffic.fsm.json', 'src/traffic.vhd', 'uno/clock.ino', 'uno/lamp.fsm.json', 'bench/bench.circ.json'];
const read = async (p) => (p.endsWith('.fsm.json') ? FSM : '');

test('#7193 the drawings a node lists: outside its folder, by their module\'s name in any case; its own folder\'s and an unknown name apart', () => {
  assert.deepEqual(listedDrawings({ id: 'uno', modules: ['Traffic', 'lamp', 'nope'] }, files), { drawings: ['src/traffic.fsm.json'], missing: ['lamp', 'nope'] });
  assert.deepEqual(listedDrawings({ id: 'uno' }, files), { drawings: [], missing: [] });
});

test('#7193 a microcontroller\'s listed drawing made in its language for its pins: its C for an Uno, its MicroPython for an ESP32; said', async () => {
  const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', lang: 'c', modules: ['traffic', 'gone'], interfaces: [] };
  const r = await listedCode(uno, files, read);
  assert.deepEqual(r.units.map((u) => [u.file, u.from]), [['traffic.c', 'src/traffic.fsm.json']]);
  assert.match(r.units[0].text, /\btraffic_tick\s*\(/);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.lines, ['System node uno: its modules from outside its folder, made for its pins: traffic.c (src/traffic.fsm.json)',
    'WARNING: System node uno: its module gone (its Modules) is no drawing of the project']);
  const esp = await listedCode({ id: 'esp', kind: 'mcu', board: 'esp32-devkit', lang: 'micropython', modules: ['traffic'], interfaces: [] }, files, read);
  assert.deepEqual(esp.units.map((u) => u.file), ['traffic.py']);
});

test('#7193 none for an FPGA node or a node listing nothing', async () => {
  assert.deepEqual(await listedCode({ id: 'fpga', kind: 'fpga', modules: ['traffic'] }, files, read), { units: [], lines: [], errors: [] });
  assert.deepEqual(await listedCode({ id: 'uno', kind: 'mcu', board: 'arduino-uno', lang: 'c' }, files, read), { units: [], lines: [], errors: [] });
});

test('#7388 a MicroPython board\'s listed drawing made in MicroPython, its node\'s language unset or the project\'s C; a micro:bit\'s and CircuitPython\'s not made yet, said', async () => {
  for (const board of ['esp32-devkitc', 'pico', 'pico2']) {
    const r = await listedCode({ id: 'b', kind: 'mcu', board, modules: ['traffic'], interfaces: [] }, files, read, 'vhdl');
    assert.deepEqual([r.units.map((u) => u.file), r.errors], [['traffic.py'], []], board);
    assert.match(r.units[0].text, /^(import|from) /m, board);
  }
  // (a micro:bit's: its pins not the generator's, not made, said; not the ESP32's code)
  const mb = await listedCode({ id: 'mb', kind: 'mcu', board: 'microbit-v2', modules: ['traffic'], interfaces: [] }, files, read);
  assert.deepEqual(mb, { units: [], lines: [], errors: ['ERROR: System node mb: src/traffic.fsm.json: a drawing\'s MicroPython for the BBC micro:bit v2 is not made yet: only an ESP32\'s and a Pico\'s are'] });
  const cp = await listedCode({ id: 'cp', kind: 'mcu', board: 'pico', runtime: 'circuitpython', modules: ['traffic'], interfaces: [] }, files, read);
  assert.deepEqual(cp, { units: [], lines: [], errors: ['ERROR: System node cp: src/traffic.fsm.json: a drawing\'s code for CircuitPython is not made yet: only MicroPython\'s is'] });
});

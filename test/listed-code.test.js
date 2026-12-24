// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The code of the drawn modules a microcontroller node lists (#7193's step 3, core/listed-code.js): its drawings outside
// its folder found by their module's name, each made for the node's pins in its language, beside its own sources in its
// build; a name of no drawing said; a node of no CPU's, or listing nothing, none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { listedDrawings, listedCode, withListed } from '../core/listed-code.js';

const FSM = fs.readFileSync(path.join(import.meta.dirname, '..', 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const files = ['lib/traffic.fsm.json', 'lib/traffic.vhd', 'uno/clock.ino', 'uno/lamp.fsm.json', 'bench.circ.json'];
const read = async (p) => (p.endsWith('.fsm.json') ? FSM : '');

test('#7193 the drawings a node lists: outside its folder, by their module\'s name in any case; its own folder\'s and an unknown name apart', () => {
  assert.deepEqual(listedDrawings({ id: 'uno', modules: ['Traffic', 'lamp', 'nope'] }, files), { drawings: ['lib/traffic.fsm.json'], missing: ['lamp', 'nope'] });
  assert.deepEqual(listedDrawings({ id: 'uno' }, files), { drawings: [], missing: [] });
});

test('#7193 a microcontroller\'s listed drawing made in its language for its pins: its C for an Uno, its MicroPython for an ESP32; said', async () => {
  const uno = { id: 'uno', kind: 'mcu', board: 'arduino-uno', lang: 'c', modules: ['traffic', 'gone'], interfaces: [] };
  const r = await listedCode(uno, files, read);
  assert.deepEqual(r.units.map((u) => [u.file, u.from]), [['traffic.c', 'lib/traffic.fsm.json']]);
  assert.match(r.units[0].text, /\btraffic_tick\s*\(/);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.lines, ['uno: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)',
    'WARNING: uno: its module gone (its Modules) is no drawing of the Library (lib/)']);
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
  assert.deepEqual(mb, { units: [], lines: [], errors: ['ERROR: mb: lib/traffic.fsm.json: a drawing\'s MicroPython for the BBC micro:bit v2 is not made yet: only an ESP32\'s and a Pico\'s are'] });
  const cp = await listedCode({ id: 'cp', kind: 'mcu', board: 'pico', runtime: 'circuitpython', modules: ['traffic'], interfaces: [] }, files, read);
  assert.deepEqual(cp, { units: [], lines: [], errors: ['ERROR: cp: lib/traffic.fsm.json: a drawing\'s code for CircuitPython is not made yet: only MicroPython\'s is'] });
});

test('#7842 an STM32\'s and an MSP430\'s listed drawing made in C on their registers; withListed puts it beside the node\'s sources', async () => {
  for (const [board, inc] of [['nucleo-f401re', '#include "stm32.h"'], ['nucleo-f446re', '#include "stm32.h"'], ['bluepill', '#include "stm32.h"'], ['blackpill', '#include "stm32.h"'], ['msp-exp430g2et', '#include <msp430.h>'], ['msp-exp430fr2433', '#include <msp430.h>']]) {
    const r = await listedCode({ id: 'n', kind: 'mcu', board, modules: ['traffic'], interfaces: [] }, files, read, 'vhdl');
    assert.deepEqual([r.units.map((u) => u.file), r.errors, r.lines], [['traffic.c'], [], ['n: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)']], board);
    assert.ok(r.units[0].text.split('\n').includes(inc), board);
  }
  const own = withListed('n', ['n/main.c', 'n/traffic.c'], async (f) => `own ${f}`, [{ file: 'traffic.c', text: 'listed' }, { file: 'lamp.c', text: 'lamp' }]);
  assert.deepEqual(own.sources, ['n/main.c', 'n/traffic.c', 'n/lamp.c'], 'a listed module\'s file once');
  assert.deepEqual([await own.read('n/main.c'), await own.read('n/traffic.c'), await own.read('n/lamp.c')], ['own n/main.c', 'listed', 'lamp']);
  assert.deepEqual(withListed('n', ['n/main.c'], read).sources, ['n/main.c']);
});

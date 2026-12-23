// The Raspberry Pi Pico's examples (#5874, core/examples.js PROCESSOR_EXAMPLES.rp2040): the FPGA examples' designs in
// MicroPython on a shield (#5898: LD0..LD7, BTN0..BTN3, SW0..SW3, a 16x2 LCD), each a single device project of the Pico (a
// System of its node and its shield's circuit node); made with the MCP server, checked (no warning) and run as the Board
// Emulator runs it (try_it with controls: the shield's buttons and switches, set once MicroPython has started), its
// LEDs, its LCD and its warnings asserted; uart-pico's echo on the Pico's console, by its stimulus file.
// stopwatch-pico's, clock-pico's and lock-pico's in test/processor-examples-pico-stopwatch.test.js (#6991: each file within a
// test file's 15 minutes); the helpers in test/processor-examples-pico-lib.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { ok, lines, EX, PICO, sysName, press, picoRuns } from './processor-examples-pico-lib.mjs';

const { made, emulate } = picoRuns({ create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a) });   // (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)

test('#5874 the Pico\'s examples: single device projects of the Pico with its shield (the System\'s two nodes), main.py; the shield\'s parts and the pins they are on; checked, no warning', async () => {
  assert.deepEqual(PICO, ['blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico']);
  for (const n of PICO) {
    const pj = JSON.parse(fs.readFileSync(path.join(EX(n), 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [n, true, 'pico', ''], n);
    const sys = readBenchModel(fs.readFileSync(path.join(EX(n), 'bench/bench.circ.json'), 'utf8'), { path: sysName(n) }).system;   // (the example's, format 3's, read as its copy's at the root, #7426)
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [['pico', 'mcu', 'pico', 'pico/main.py'], ['bench', 'circuit', 'bench.circ.json', null]], n);
    const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(EX(n), 'bench/bench.circ.json'), 'utf8')));
    assert.deepEqual(m.parts.map(p => p.id), ['RP1', ...[...Array(8).keys()].map(i => `LD${i}`), ...[0, 1, 2, 3].flatMap(i => [`BTN${i}`, `RB${i}`]), 'SW0', 'SW1', 'SW2', 'SW3', 'LCD1'], n);
    assert.equal(m.parts[0].label, 'pico', n);
    const p = await made(n);
    const c = await ok('check_drawing', { project: p.name, file: p.sys });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
  }
  // (but its System's name and its board's own settings, its part's since #6477)
  const shield = (x) => { const c = JSON.parse(fs.readFileSync(path.join(EX(x), 'bench/bench.circ.json'), 'utf8')); delete c.system; c.parts = c.parts.map(({ firmware, lang, runtime, interfaces, ...q }) => q); return c; };
  assert.deepEqual(shield('blinky-pico'), shield('lock-pico'), 'one shield for all');
});

test('#5874 blinky-pico: the knight rider on LD0..LD7, a step every 400 ms, counted on the LCD; SW1 the binary counter; BTN1 faster', async () => {
  const p = await made('blinky-pico');
  assert.deepEqual(await emulate(p, 1300), [['LD2'], ['Knight rider    ', 'Steps 0002  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 700]]), [['LD1'], ['Binary counter  ', 'Steps 0002  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 700), ['BTN1', 900]]), [['LD6'], ['Knight rider    ', 'Steps 0006  sp 3']]);
});

test('#5874 traffic-pico: the cars\' green (LD5) and the pedestrians\' red (LD1) until BTN0; then yellow (LD6); SW1 night, the yellow flashing', async () => {
  const p = await made('traffic-pico');
  assert.deepEqual(await emulate(p, 1500), [['LD1', 'LD5'], ['Cars: green     ', '                ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW1', 700]]), [[], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 1750, [['SW1', 700]]), [['LD6'], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 6600, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']]);
});

test('#5874 uart-pico: its Simulation Properties\' stimulus types "Hi" on the console, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning', async () => {
  const p = await made('uart-pico');
  const s = await ok('simulate', { project: p.name, top: p.sys });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { 'pico.repl': 'HiHello from Silinx!\r\n' }]);
  // ('i', 0x69: LD0, LD3, LD5, LD6)
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD0', 'LD3', 'LD5', 'LD6']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

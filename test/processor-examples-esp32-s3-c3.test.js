// The ESP32-S3-DevKitC-1's and the ESP32-C3-DevKitM-1's examples (#6645, core/examples.js PROCESSOR_EXAMPLES.esp32,
// scripts/esp32-examples.mjs): the DevKitC's six on their shields, the S3's its 22 GPIOs, the C3's its LEDs and LCD on
// two 74HC595s; the files what the script makes; each a single device project of its board (its node and its bench), checked
// (no warning) and run as the Board Emulator runs it, its LEDs and LCD as the DevKitC's (test/processor-examples-esp32
// .test.js's same controls and times); New Project's and the MCP's: each board its own examples, another's refused. The C3's runs:
// test/processor-examples-esp32-c3.test.js (#10022: each file within a test file's 15 minutes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './server-helpers.js';
import { PROCESSOR_EXAMPLES, exampleBoardOf } from '../core/examples.js';
import { examplesFit } from '../core/processor-board.js';
import { normalizeCircuit } from '../core/circuit.js';
import { boardExamples, NAMES } from '../scripts/esp32-examples.mjs';
import { BOARDS, call, ok, lines, made, esp32BoardTests } from './processor-examples-esp32-s3-c3-lib.mjs';

test('#6645 the examples: the DevKitC\'s, the S3\'s, the C3\'s; their boards by their suffix; each board its own, another\'s not', () => {
  assert.deepEqual(PROCESSOR_EXAMPLES.esp32, [...NAMES.map(n => `${n}-esp32`), ...NAMES.map(n => `${n}-esp32s3`), ...NAMES.map(n => `${n}-esp32c3`), ...NAMES.map(n => `${n}-devkitv1`), ...NAMES.map(n => `${n}-xiaoc3`), ...NAMES.map(n => `${n}-xiaos3`), ...NAMES.map(n => `${n}-supermini`), ...NAMES.map(n => `${n}-nanoesp32`), ...NAMES.map(n => `${n}-d1mini`), ...NAMES.map(n => `${n}-nodemcu`)]);
  assert.deepEqual(['blinky-esp32', 'blinky-esp32s3', 'uart-esp32c3', 'uart-devkitv1', 'uart-xiaoc3', 'uart-xiaos3', 'uart-supermini', 'uart-nanoesp32', 'uart-d1mini', 'uart-nodemcu', 'blinky-pico', 'gates-fpga'].map(exampleBoardOf), ['esp32-devkitc', 'esp32-s3-devkitc', 'esp32-c3-devkitm', 'esp32-devkit-v1', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1', null, null]);
  const b = ['esp32-devkitc', 'esp32-s3-devkitc', 'esp32-c3-devkitm', 'esp32-devkit-v1', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1'];
  assert.deepEqual(b.map(f => b.map(t => examplesFit(f, t))), b.map((_, i) => b.map((__, j) => i === j)));
});

test('#6645 the examples\' files are scripts/esp32-examples.mjs\'s', () => {
  const files = boardExamples(ROOT);
  assert.equal(Object.keys(files).length, 190);   // (19 a board, but the DevKitC's, written by hand: the S3's, the C3's, the ESP32 DevKit V1's, the XIAOs', the SuperMini's, the Nano ESP32's, the D1 mini's, the NodeMCU's and the Nano 33 BLE Rev2's)
  for (const [f, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(ROOT, f), 'utf8'), text, f);
});

test('#6645 each a single device project of its board: its node, its bench\'s parts; checked, no warning', async () => {
  for (const [k, board] of Object.entries(BOARDS)) {
    for (const n of NAMES.map(x => `${x}-${k}`)) {
      const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', n, 'silinx.json'), 'utf8'));
      assert.deepEqual([pj.name, pj.board, pj.top], [n, board, ''], n);
      const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', n, 'bench/bench.circ.json'), 'utf8')));
      assert.deepEqual([m.parts[0].type, m.parts[0].label, m.parts[0].firmware], [board, k, `${k}/main.py`], n);
      assert.deepEqual(m.parts.filter(p => p.type === '74595').map(p => p.id), k !== 'esp32s3' ? ['U1', 'U2'] : [], n);
      const p = await made(n);
      const c = await ok('check_drawing', { project: p.name, file: p.sys });
      assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
    }
  }
});

// (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)
esp32BoardTests('esp32s3', { create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a), simulate: a => ok('simulate', a) });

test('#6645 new_project_from_example: the DevKitC\'s on the C3\'s refused, its own named; the S3\'s on its own board', async () => {
  const r = await call('new_project_from_example', { name: 'x1', example: 'blinky-esp32', board: 'esp32-c3-devkitm' });
  assert.deepEqual([r.isError, r.text], [true, 'new_project_from_example: board: blinky-esp32 is wired to the ESP32 DevKitC\'s pins, not the ESP32-C3-DevKitM-1\'s: its own is blinky-esp32c3']);
  const s = await ok('new_project_from_example', { name: 'x2', example: 'lock-esp32s3' });
  assert.equal(lines(s.text)[0], 'Project \'x2\' made from the example lock-esp32s3 for the ESP32-S3-DevKitC-1: its firmware esp32s3/main.py. New Project opens it on bench.circ.json.');
});

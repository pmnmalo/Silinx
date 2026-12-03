// The ESP32-S3-DevKitC-1's and the ESP32-C3-DevKitM-1's examples (#6645, core/examples.js PROCESSOR_EXAMPLES.esp32,
// scripts/esp32-examples.mjs): the DevKitC's six on their shields, the S3's its 22 GPIOs, the C3's its LEDs and LCD on
// two 74HC595s; the files what the script makes; each a single device project of its board (its node and its bench), checked
// (no warning) and run as the Board Emulator runs it, its LEDs and LCD as the DevKitC's (test/processor-examples-esp32
// .test.js's same controls and times); New Project's and the MCP's: each board its own examples, another's refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES, exampleBoardOf } from '../core/examples.js';
import { examplesFit } from '../core/processor-board.js';
import { normalizeCircuit } from '../core/circuit.js';
import { boardExamples, NAMES } from '../scripts/esp32-examples.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-esp32-s3-c3-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const BOARDS = { esp32s3: 'esp32-s3-devkitc', esp32c3: 'esp32-c3-devkitm' };
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  return { name, sys: 'bench/bench.circ.json' };
}
// the board and its shield emulated to `ms`, [control, at ms, on (default true)] each: the LEDs lit, the LCD's rows; no
// warning nor error
async function emulate(p, ms, controls = []) {
  const s = await ok('simulate', { project: p.name, top: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([k]) => k), b.lcds.LCD1.lines];
}
const press = (b, at) => [[b, at], [b, at + 100, false]];

test('#6645 the examples: the DevKitC\'s, the S3\'s, the C3\'s; their boards by their suffix; each board its own, another\'s not', () => {
  assert.deepEqual(PROCESSOR_EXAMPLES.esp32, [...NAMES.map(n => `${n}-esp32`), ...NAMES.map(n => `${n}-esp32s3`), ...NAMES.map(n => `${n}-esp32c3`)]);
  assert.deepEqual(['blinky-esp32', 'blinky-esp32s3', 'uart-esp32c3', 'blinky-pico', 'gates-fpga'].map(exampleBoardOf), ['esp32-devkitc', 'esp32-s3-devkitc', 'esp32-c3-devkitm', null, null]);
  const b = ['esp32-devkitc', 'esp32-s3-devkitc', 'esp32-c3-devkitm'];
  assert.deepEqual(b.map(f => b.map(t => examplesFit(f, t))), [[true, false, false], [false, true, false], [false, false, true]]);
});

test('#6645 the examples\' files are scripts/esp32-examples.mjs\'s', () => {
  const files = boardExamples(ROOT);
  assert.equal(Object.keys(files).length, 38);
  for (const [f, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(ROOT, f), 'utf8'), text, f);
});

test('#6645 each a single device project of its board: its node, its bench\'s parts; checked, no warning', async () => {
  for (const [k, board] of Object.entries(BOARDS)) {
    for (const n of NAMES.map(x => `${x}-${k}`)) {
      const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', n, 'silinx.json'), 'utf8'));
      assert.deepEqual([pj.name, pj.board, pj.top], [n, board, ''], n);
      const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', n, 'bench/bench.circ.json'), 'utf8')));
      assert.deepEqual([m.parts[0].type, m.parts[0].label, m.parts[0].firmware], [board, k, `${k}/main.py`], n);
      assert.deepEqual(m.parts.filter(p => p.type === '74595').map(p => p.id), k === 'esp32c3' ? ['U1', 'U2'] : [], n);
      const p = await made(n);
      const c = await ok('check_drawing', { project: p.name, file: p.sys });
      assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`System ${n.replace(/-/g, '_')}: 2 nodes, 0 links`, [], []], n);
    }
  }
});

for (const k of Object.keys(BOARDS)) {
  test(`#6645 blinky-${k}: the knight rider, counted on the LCD; SW1 the binary counter; BTN1 faster`, async () => {
    const p = await made(`blinky-${k}`);
    assert.deepEqual(await emulate(p, 1300), [['LD3'], ['Knight rider    ', 'Steps 0003  sp 5']]);
    assert.deepEqual(await emulate(p, 1300, [['SW1', 700]]), [['LD0', 'LD1'], ['Binary counter  ', 'Steps 0003  sp 5']]);
    assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 700), ['BTN1', 900]]), [['LD6'], ['Knight rider    ', 'Steps 0006  sp 3']]);
  });

  test(`#6645 traffic-${k}: green until BTN0, then yellow; SW1 night`, async () => {
    const p = await made(`traffic-${k}`);
    assert.deepEqual(await emulate(p, 1500), [['LD1', 'LD5'], ['Cars: green     ', '                ']]);
    assert.deepEqual(await emulate(p, 1750, [['SW1', 700]]), [['LD6'], ['Night           ', '                ']]);
    assert.deepEqual(await emulate(p, 6600, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']]);
  });

  test(`#6645 stopwatch-${k}: BTN0 start / stop, BTN1 laps, BTN3 recall`, async () => {
    const p = await made(`stopwatch-${k}`);
    // (the C3's a hundredth later: its LCD written through the 74HC595s, a row taking longer, its loop's start later)
    assert.deepEqual(await emulate(p, 1800, [...press('BTN0', 700), ...press('BTN1', 1200), ['BTN1', 1400]]), [['LD1'], [`Time    01.0${k === 'esp32c3' ? 8 : 7}   `, 'Laps 02  running']]);
    assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN1', 1200), ...press('BTN0', 1400), ['BTN3', 1700]]), [['LD0'], [`Lap 01  00.${k === 'esp32c3' ? 50 : 49}   `, 'Laps 01  stopped']]);
  });

  test(`#6645 clock-${k}: HH:MM, the seconds; BTN3 / BTN2 hours / minutes + 1`, async () => {
    const p = await made(`clock-${k}`);
    assert.deepEqual(await emulate(p, 1300), [['LD0', 'LD7'], ['     00:00      ', '24-hour         ']]);
    assert.deepEqual(await emulate(p, 1500, [...press('BTN3', 700), ['BTN3', 900], ['BTN2', 1100]]), [['LD0', 'LD7'], ['     02:01      ', '24-hour         ']]);
  });

  test(`#6645 lock-${k}: SW3..SW0 the digit, BTN0 Enter: 2 0 2 6 opens`, async () => {
    const p = await made(`lock-${k}`);
    assert.deepEqual(await emulate(p, 1000, [['SW0', 650], ['SW2', 650]]), [['LD4', 'LD6'], ['Code _ _ _ _    ', 'Digit 5         ']]);
    const code = [['SW1', 650], ...press('BTN0', 800), ['SW1', 1000, false], ...press('BTN0', 1100), ['SW1', 1300], ...press('BTN0', 1400), ['SW2', 1600], ...press('BTN0', 1700)];
    assert.deepEqual(await emulate(p, 3000, code), [['LD0', 'LD5', 'LD6'], ['Code 2 0 2 6    ', 'Open            ']]);
  });

  test(`#6645 uart-${k}: its stimulus types "Hi" on its console, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning`, async () => {
    const p = await made(`uart-${k}`);
    const s = await ok('simulate', { project: p.name, top: p.sys });
    assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { [`${k}.repl`]: 'Hi\nHello from Silinx!\n' }]);
    assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k2]) => k2), ['LD0', 'LD3', 'LD5', 'LD6']);
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  });
}

test('#6645 new_project_from_example: the DevKitC\'s on the C3\'s refused, its own named; the S3\'s on its own board', async () => {
  const r = await call('new_project_from_example', { name: 'x1', example: 'blinky-esp32', board: 'esp32-c3-devkitm' });
  assert.deepEqual([r.isError, r.text], [true, 'new_project_from_example: board: blinky-esp32 is wired to the ESP32 DevKitC\'s pins, not the ESP32-C3-DevKitM-1\'s: its own is blinky-esp32c3']);
  const s = await ok('new_project_from_example', { name: 'x2', example: 'lock-esp32s3' });
  assert.equal(lines(s.text)[0], 'Single device project \'x2\' made from the example lock-esp32s3 for the ESP32-S3-DevKitC-1: its firmware esp32s3/main.py. New Project opens it on bench/bench.circ.json.');
});

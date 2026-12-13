// The ESP32 DevKitC's examples (#5874, core/examples.js PROCESSOR_EXAMPLES.esp32): the FPGA examples' designs in
// MicroPython on a shield (#5898: LD0..LD7, BTN0..BTN3, SW0..SW3, a 16x2 LCD), each a single device project of the ESP32 (a
// System of its node and its shield's circuit node); made with the MCP server, checked (no warning) and run as the Board
// Emulator runs it (simulate with controls: the shield's buttons and switches), its LEDs, its LCD and its warnings
// asserted; uart-esp32's echo on the ESP32's console, a line at a time, by its stimulus file (#6171).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { exampleSystem } from './example-system.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-esp32-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const EX = name => path.join(ROOT, 'examples', name);
// (the DevKitC's: the S3's and the C3's are test/processor-examples-esp32-s3-c3.test.js's, #6645)
const ESP = PROCESSOR_EXAMPLES.esp32.filter(n => n.endsWith('-esp32'));
// (its System file: its shield's or its bench's, #6477)
const sysName = n => exampleSystem(n).file;
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  return { name, sys: sysName(example) };
}
// the ESP32 and its shield emulated to `ms`, [control, at ms, on (default true)] each: the LEDs lit, the LCD's rows; no
// warning nor error
async function emulate(p, ms, controls = []) {
  const s = await ok('try_it', { project: p.name, bench: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([k]) => k), b.lcds.LCD1.lines];
}
// a button pressed at `at` (ms) and let go 100 ms later
const press = (b, at) => [[b, at], [b, at + 100, false]];

test('#5874 the ESP32\'s examples: single device projects of the ESP32 with its shield (the System\'s two nodes), main.py; the shield\'s parts and the pins they are on; checked, no warning', async () => {
  assert.deepEqual(ESP, ['blinky-esp32', 'traffic-esp32', 'stopwatch-esp32', 'clock-esp32', 'lock-esp32', 'uart-esp32']);
  for (const n of ESP) {
    const pj = JSON.parse(fs.readFileSync(path.join(EX(n), 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [n, true, 'esp32-devkitc', ''], n);
    const sys = readBenchModel(fs.readFileSync(path.join(EX(n), 'bench/bench.circ.json'), 'utf8'), { path: sysName(n) }).system;   // (the example's, format 3's, read as its copy's at the root, #7426)
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [['esp32', 'mcu', 'esp32-devkitc', 'esp32/main.py'], ['bench', 'circuit', 'bench.circ.json', null]], n);
    const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(EX(n), 'bench/bench.circ.json'), 'utf8')));
    assert.deepEqual(m.parts.map(p => p.id), ['E1', ...[...Array(8).keys()].map(i => `LD${i}`), ...[0, 1, 2, 3].flatMap(i => [`BTN${i}`, `RB${i}`]), 'SW0', 'SW1', 'SW2', 'SW3', 'LCD1'], n);
    assert.equal(m.parts[0].label, 'esp32', n);
    const p = await made(n);
    const c = await ok('check_drawing', { project: p.name, file: p.sys });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 2 devices, 0 cables`, [], []], n);
  }
  // (but its System's name and its board's own settings, its part's since #6477)
  const shield = (x) => { const c = JSON.parse(fs.readFileSync(path.join(EX(x), 'bench/bench.circ.json'), 'utf8')); delete c.system; c.parts = c.parts.map(({ firmware, lang, runtime, interfaces, ...q }) => q); return c; };
  assert.deepEqual(shield('blinky-esp32'), shield('lock-esp32'), 'one shield for all');
});

test('#5874 blinky-esp32: the knight rider on LD0..LD7, a step every 400 ms, counted on the LCD; SW1 the binary counter; BTN1 faster', async () => {
  const p = await made('blinky-esp32');
  assert.deepEqual(await emulate(p, 1300), [['LD3'], ['Knight rider    ', 'Steps 0003  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 700]]), [['LD0', 'LD1'], ['Binary counter  ', 'Steps 0003  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 700), ['BTN1', 900]]), [['LD6'], ['Knight rider    ', 'Steps 0006  sp 3']]);
});

test('#5874 traffic-esp32: the cars\' green (LD5) and the pedestrians\' red (LD1) until BTN0; then yellow (LD6); SW1 night, the yellow flashing', async () => {
  const p = await made('traffic-esp32');
  assert.deepEqual(await emulate(p, 1500), [['LD1', 'LD5'], ['Cars: green     ', '                ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW1', 700]]), [[], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 1750, [['SW1', 700]]), [['LD6'], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 6600, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']]);
});

test('#5874 stopwatch-esp32: BTN0 start / stop, BTN1 laps (LD0..LD7 their count), BTN3 recall, BTN2 clear', async () => {
  const p = await made('stopwatch-esp32');
  assert.deepEqual(await emulate(p, 1800, [...press('BTN0', 700), ...press('BTN1', 1200), ['BTN1', 1400]]), [['LD1'], ['Time    01.07   ', 'Laps 02  running']]);
  assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN1', 1200), ...press('BTN0', 1400), ['BTN3', 1700]]), [['LD0'], ['Lap 01  00.49   ', 'Laps 01  stopped']]);
  assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN0', 1100), ['BTN2', 1600]]), [[], ['Time    00.00   ', 'Laps 00  stopped']]);
});

test('#5874 clock-esp32: HH:MM, its colon blinking, the seconds on LD0..LD5, LD7 each second\'s first half; BTN3 / BTN2 hours / minutes + 1, BTN0 MM:SS, SW1 12-hour', async () => {
  const p = await made('clock-esp32');
  assert.deepEqual(await emulate(p, 1300), [['LD0', 'LD7'], ['     00:00      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1500, [...press('BTN3', 700), ['BTN3', 900], ['BTN2', 1100]]), [['LD0', 'LD7'], ['     02:01      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1300, [['BTN0', 700]]), [['LD0', 'LD7'], ['     00:01      ', 'Minutes:seconds ']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 650], ...press('BTN3', 700), ...press('BTN3', 900), ['BTN3', 1100]]), [['LD0', 'LD7'], ['     03:00      ', '12-hour AM      ']]);
});

test('#5874 lock-esp32: SW3..SW0 the digit (LD7..LD4), BTN0 Enter: 2 0 2 6 opens (LD0); a wrong one locks out 3 s (LD2)', async () => {
  const p = await made('lock-esp32');
  assert.deepEqual(await emulate(p, 1000, [['SW0', 650], ['SW2', 650]]), [['LD4', 'LD6'], ['Code _ _ _ _    ', 'Digit 5         ']]);
  const code = [['SW1', 650], ...press('BTN0', 800), ['SW1', 1000, false], ...press('BTN0', 1100), ['SW1', 1300], ...press('BTN0', 1400), ['SW2', 1600], ...press('BTN0', 1700)];
  assert.deepEqual(await emulate(p, 3000, code), [['LD0', 'LD5', 'LD6'], ['Code 2 0 2 6    ', 'Open            ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _    ', 'Wait 3 s        ']]);
});

test('#6171 uart-esp32: its Simulation Properties\' stimulus types the line "Hi" on the console, echoed, LD0..LD7 its last character; BTN0 sends the message (a Timer watching it while input() waits); no warning', async () => {
  const p = await made('uart-esp32');
  const s = await ok('simulate', { project: p.name, top: p.sys });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { 'esp32.repl': 'Hi\nHello from Silinx!\n' }]);
  // ('i', 0x69: LD0, LD3, LD5, LD6)
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD0', 'LD3', 'LD5', 'LD6']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

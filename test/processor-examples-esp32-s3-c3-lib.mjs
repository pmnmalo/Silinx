// The ESP32-S3-DevKitC-1's and the ESP32-C3-DevKitM-1's examples' tests (#6645), shared by
// test/processor-examples-esp32-s3-c3.test.js (the generator's files, the projects and the S3's runs) and
// test/processor-examples-esp32-c3.test.js (the C3's runs) and test/processor-examples-xiaoc3.test.js and -xiaos3.test.js (the XIAOs', #10123; #10022: each file within a test file's 15 minutes): the MCP
// server in a scratch folder, the examples made and run as the Board Emulator runs them, their LEDs and LCD as the
// DevKitC's (test/processor-examples-esp32.test.js's same controls and times).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-esp32-s3-c3-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
export async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
export const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
export const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
export const BOARDS = { esp32s3: 'esp32-s3-devkitc', esp32c3: 'esp32-c3-devkitm', devkitv1: 'esp32-devkit-v1', xiaoc3: 'xiao-esp32c3', xiaos3: 'xiao-esp32s3', supermini: 'esp32c3-supermini', nanoesp32: 'nano-esp32', d1mini: 'd1-mini', nodemcu: 'nodemcu-v1', nano33ble: 'nano-33-ble' };
export async function made(example, create = a => ok('new_project_from_example', a)) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await create({ name, example });
  return { name, sys: 'bench.circ.json' };
}
// the board and its shield emulated to `ms`, [control, at ms, on (default true)] each: the LEDs lit, the LCD's rows; no
// warning nor error
async function emulated(tryIt, p, ms, controls = []) {
  const s = await tryIt({ project: p.name, bench: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([k]) => k), b.lcds.LCD1.lines];
}
const press = (b, at) => [[b, at], [b, at + 100, false]];

/** A board's examples run (k: esp32s3, esp32c3, xiaoc3, xiaos3): their LEDs, LCD and console, no warning; by the MCP server's tools, their
 *  calls the test file's (create, tryIt, simulate), so that a change to a tool chooses it (#8675, #10022). */
export function esp32BoardTests(k, { create, tryIt, simulate }) {
  const make = example => made(example, create), emulate = (...a) => emulated(tryIt, ...a);
  test(`#6645 blinky-${k}: the knight rider, counted on the LCD; SW1 the binary counter; BTN1 faster`, async () => {
    const p = await make(`blinky-${k}`);
    assert.deepEqual(await emulate(p, 1300), [['LD3'], ['Knight rider    ', 'Steps 0003  sp 5']]);
    assert.deepEqual(await emulate(p, 1300, [['SW1', 700]]), [['LD0', 'LD1'], ['Binary counter  ', 'Steps 0003  sp 5']]);
    assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 700), ['BTN1', 900]]), [['LD6'], ['Knight rider    ', 'Steps 0006  sp 3']]);
  });

  test(`#6645 traffic-${k}: green until BTN0, then yellow; SW1 night`, async () => {
    const p = await make(`traffic-${k}`);
    assert.deepEqual(await emulate(p, 1500), [['LD1', 'LD5'], ['Cars: green     ', '                ']]);
    assert.deepEqual(await emulate(p, 1750, [['SW1', 700]]), [['LD6'], ['Night           ', '                ']]);
    assert.deepEqual(await emulate(p, 6600, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']]);
  });

  test(`#6645 stopwatch-${k}: BTN0 start / stop, BTN1 laps, BTN3 recall`, async () => {
    const p = await make(`stopwatch-${k}`);
    // (the C3's and the XIAOs' a hundredth later: its LCD written through the 74HC595s, a row taking longer, its loop's start later)
    assert.deepEqual(await emulate(p, 1800, [...press('BTN0', 700), ...press('BTN1', 1200), ['BTN1', 1400]]), [['LD1'], [`Time    01.0${k === 'esp32s3' ? 7 : 8}   `, 'Laps 02  running']]);
    assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN1', 1200), ...press('BTN0', 1400), ['BTN3', 1700]]), [['LD0'], [`Lap 01  00.${k === 'esp32s3' ? 49 : 50}   `, 'Laps 01  stopped']]);
  });

  test(`#6645 clock-${k}: HH:MM, the seconds; BTN3 / BTN2 hours / minutes + 1`, async () => {
    const p = await make(`clock-${k}`);
    assert.deepEqual(await emulate(p, 1300), [['LD0', 'LD7'], ['     00:00      ', '24-hour         ']]);
    assert.deepEqual(await emulate(p, 1500, [...press('BTN3', 700), ['BTN3', 900], ['BTN2', 1100]]), [['LD0', 'LD7'], ['     02:01      ', '24-hour         ']]);
  });

  test(`#6645 lock-${k}: SW3..SW0 the digit, BTN0 Enter: 2 0 2 6 opens`, async () => {
    const p = await make(`lock-${k}`);
    assert.deepEqual(await emulate(p, 1000, [['SW0', 650], ['SW2', 650]]), [['LD4', 'LD6'], ['Code _ _ _ _    ', 'Digit 5         ']]);
    const code = [['SW1', 650], ...press('BTN0', 800), ['SW1', 1000, false], ...press('BTN0', 1100), ['SW1', 1300], ...press('BTN0', 1400), ['SW2', 1600], ...press('BTN0', 1700)];
    assert.deepEqual(await emulate(p, 3000, code), [['LD0', 'LD5', 'LD6'], ['Code 2 0 2 6    ', 'Open            ']]);
  });

  test(`#6645 uart-${k}: its stimulus types "Hi" on its console, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning`, async () => {
    const p = await make(`uart-${k}`);
    const s = await simulate({ project: p.name, top: p.sys });
    assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { [`${k}.repl`]: 'Hi\nHello from Silinx!\n' }]);
    assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k2]) => k2), ['LD0', 'LD3', 'LD5', 'LD6']);
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  });
}

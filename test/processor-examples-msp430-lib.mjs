// The MSP430 LaunchPads' examples' tests (#6648's phase 6), shared by test/processor-examples-msp430.test.js (the
// generator's files and the MSP-EXP430G2ET's runs) and test/processor-examples-msp430-2.test.js (the MSP-EXP430FR2433's;
// #9257: each file within a test file's 15 minutes): the MCP server in a scratch folder, msp430-elf-gcc, the examples made
// and run as the Board Emulator runs them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');
export const gcc = await serverMsp430Gcc();

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-msp430-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
export const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
export const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
export const SYS = 'bench.circ.json';   // (a copy's bench at its root, #7426; the example's, format 3's, in bench/: EX_SYS)
export const EX_SYS = 'bench/bench.circ.json';
export async function made(example, create = a => ok('new_project_from_example', a)) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await create({ name, example });
  return name;
}
// the board and its shield emulated to `ms`, the shield's controls [control, at ms, on] (BTN0..BTN3: pressed while on;
// SW0..SW3): the LEDs lit, the LCD's rows, its terminal; no warning nor error
async function emulated(tryIt, name, k, ms, controls = []) {
  const s = await tryIt({ project: name, bench: SYS, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([x]) => x), b.lcds.LCD1.lines.map(l => l.trimEnd()), s.data.terminals[`${k}.usb`]];
}
// a button pressed at `at` (ms) and let go 100 ms later
const press = (b, at) => [[b, at], [b, at + 100, false]];

/** A LaunchPad's examples run (k: g2et, fr2433): their LEDs, LCD, USB serial terminal and warnings; by the MCP server's
 *  tools, their calls the test file's (create, tryIt, simulate), so that a change to a tool chooses it (#8675, #10022). */
export function msp430BoardTests(k, { create, tryIt, simulate }) {
  const make = example => made(example, create), emulate = (...a) => emulated(tryIt, ...a);
  test(`#6648 blinky-${k}: the knight rider on LD0..LD7, a step every 400 ms, its steps and speed on the LCD; SW1 the binary counter; BTN1 faster`, async () => {
    const name = await make(`blinky-${k}`);
    assert.deepEqual(await emulate(name, k, 1300), [['LD3'], ['Knight rider', 'Steps 0003  sp 5'], '']);
    assert.deepEqual((await emulate(name, k, 1300, [['SW1', 700]]))[0], ['LD0', 'LD1']);
    assert.deepEqual((await emulate(name, k, 1300, [...press('BTN1', 700)]))[1], ['Knight rider', 'Steps 0004  sp 4']);
  });

  test(`#6648 traffic-${k} and stopwatch-${k}: the cars' green until BTN0, then yellow; the stopwatch started, a lap`, async () => {
    const t = await make(`traffic-${k}`);
    assert.deepEqual(await emulate(t, k, 1500, press('BTN0', 700)), [['LD1', 'LD5'], ['Cars: green', ''], '']);
    assert.deepEqual(await emulate(t, k, 5500, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow', ''], '']);
    // (started at 700 ms; a loop of 10 ms asleep and the LCD's two rows shifted through the 74HC595s at 8 MHz, a few ms
    // more than the STM32 boards': its last time shown by 1.8 s 1.08 s, theirs 1.09 s)
    const sw = await make(`stopwatch-${k}`);
    assert.deepEqual(await emulate(sw, k, 1800, [...press('BTN0', 700), ...press('BTN1', 1200)]), [['LD0'], ['Time    01.08', 'Laps 01  running'], '']);
  });

  test(`#6648 clock-${k} and lock-${k}: the seconds on LD0..LD5, LD7 each second's first half; BTN3 hours + 1; a wrong digit locks out 3 s (LD2)`, async () => {
    const c = await make(`clock-${k}`);
    assert.deepEqual(await emulate(c, k, 1300), [['LD0', 'LD7'], ['     00:00', '24-hour'], '']);
    assert.deepEqual((await emulate(c, k, 1300, press('BTN3', 700)))[1], ['     01:00', '24-hour']);
    const lock = await make(`lock-${k}`);
    assert.deepEqual(await emulate(lock, k, 1000, [['SW1', 650]]), [['LD5'], ['Code _ _ _ _', 'Digit 2'], '']);
    assert.deepEqual(await emulate(lock, k, 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _', 'Wait 3 s'], '']);
  });

  test(`#6648 uart-${k}: its stimulus types "Hi" on its USB serial terminal, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning`, async () => {
    const name = await make(`uart-${k}`);
    const s = await simulate({ project: name, top: SYS });
    assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { [`${k}.usb`]: 'HiHello from Silinx!\r\n' }]);
    // ('i', 0x69, its last: LD0, LD3, LD5, LD6)
    assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([x]) => x), ['LD0', 'LD3', 'LD5', 'LD6']);
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  });
}

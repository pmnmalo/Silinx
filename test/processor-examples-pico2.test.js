// The Raspberry Pi Pico's examples on the Pico 2 (#6644; the Pico's: test/processor-examples-pico.test.js): each made on
// the Pico 2 (new_project_from_example's board, as New Project's), its node's board and its bench's part the Pico 2's, and
// run as the Board Emulator runs it, its RP2350 emulated on MicroPython's own firmware (#7038: core/bench-sim-rp2350-emu.js;
// the firmware from the tests' shared folder, SILINX_RP2040_CACHE): the same LEDs and LCD as on the Pico at the same
// times, its firmware's boot too (but where its timing is its own), no warning; uart-pico's echo on its console
// (sys.stdin read a character at a time, its REPL's line ends), by its stimulus file.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { exampleSystem } from './example-system.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-pico2-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const PICO = PROCESSOR_EXAMPLES.rp2040;
// (its System file: its bench's, #6477)
const sysName = n => exampleSystem(n).file;
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example, board: 'pico2' });
  return { name, sys: sysName(example) };
}
// the Pico and its shield emulated to `ms`, [control, at ms, on (default true)] each: the LEDs lit, the LCD's rows; no
// warning nor error
async function emulate(p, ms, controls = []) {
  const s = await ok('try_it', { project: p.name, bench: p.sys, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([k]) => k), b.lcds.LCD1.lines];
}
// a button pressed at `at` (ms) and let go 100 ms later
const press = (b, at) => [[b, at], [b, at + 100, false]];

test('#6644 the Pico\'s examples made on the Pico 2: its node\'s board and its bench\'s part the Pico 2\'s; checked, no warning', async () => {
  assert.deepEqual(PICO, ['blinky-pico', 'traffic-pico', 'stopwatch-pico', 'clock-pico', 'lock-pico', 'uart-pico']);
  for (const n of PICO) {
    const p = await made(n);
    const info = await ok('project_info', { project: p.name });
    assert.deepEqual(info.data.deviceDetails.map(x => [x.id, x.kind, x.board ?? null]), [['pico', 'mcu', 'pico2'], ['bench', 'circuit', null]], n);
    const c = await ok('check_drawing', { project: p.name, file: p.sys });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
  }
});

test('#6644 blinky-pico on the Pico 2: the knight rider on LD0..LD7, a step every 400 ms, counted on the LCD; SW1 the binary counter; BTN1 faster', async () => {
  const p = await made('blinky-pico');
  // (the Pico's: its firmware's boot as the Pico's)
  assert.deepEqual(await emulate(p, 1300), [['LD2'], ['Knight rider    ', 'Steps 0002  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 700]]), [['LD1'], ['Binary counter  ', 'Steps 0002  sp 5']]);
  assert.deepEqual(await emulate(p, 1300, [...press('BTN1', 700), ['BTN1', 900]]), [['LD6'], ['Knight rider    ', 'Steps 0006  sp 3']]);
});

test('#6644 traffic-pico on the Pico 2: the cars\' green (LD5) and the pedestrians\' red (LD1) until BTN0; then yellow (LD6); SW1 night, the yellow flashing', async () => {
  const p = await made('traffic-pico');
  assert.deepEqual(await emulate(p, 1500), [['LD1', 'LD5'], ['Cars: green     ', '                ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW1', 700]]), [[], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 1750, [['SW1', 700]]), [['LD6'], ['Night           ', '                ']]);
  assert.deepEqual(await emulate(p, 6600, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow    ', '                ']]);
});

test('#6644 stopwatch-pico on the Pico 2: BTN0 start / stop, BTN1 laps (LD0..LD7 their count), BTN3 recall, BTN2 clear', async () => {
  const p = await made('stopwatch-pico');
  assert.deepEqual(await emulate(p, 1800, [...press('BTN0', 700), ...press('BTN1', 1200), ['BTN1', 1400]]), [['LD1'], ['Time    01.08   ', 'Laps 02  running']]);   // (as the Pico's; its loop skips hundredths, 01.07 to 01.09 by its phase: 01.07 before the QMI's 0.05 ms at its start, #11271)
  assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN1', 1200), ...press('BTN0', 1400), ['BTN3', 1700]]), [['LD0'], ['Lap 01  00.50   ', 'Laps 01  stopped']]);
  assert.deepEqual(await emulate(p, 2000, [...press('BTN0', 700), ...press('BTN0', 1100), ['BTN2', 1600]]), [[], ['Time    00.00   ', 'Laps 00  stopped']]);
});

test('#6644 clock-pico on the Pico 2: HH:MM, its colon blinking, the seconds on LD0..LD5, LD7 each second\'s first half; BTN3 / BTN2 hours / minutes + 1, BTN0 MM:SS, SW1 12-hour', async () => {
  const p = await made('clock-pico');
  assert.deepEqual(await emulate(p, 1300), [['LD0', 'LD7'], ['     00:00      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1500, [...press('BTN3', 700), ['BTN3', 900], ['BTN2', 1100]]), [['LD0', 'LD7'], ['     02:01      ', '24-hour         ']]);
  assert.deepEqual(await emulate(p, 1300, [['BTN0', 700]]), [['LD0', 'LD7'], ['     00:01      ', 'Minutes:seconds ']]);
  assert.deepEqual(await emulate(p, 1300, [['SW1', 650], ...press('BTN3', 700), ...press('BTN3', 900), ['BTN3', 1100]]), [['LD0', 'LD7'], ['     03:00      ', '12-hour AM      ']]);
});

test('#6644 lock-pico on the Pico 2: SW3..SW0 the digit (LD7..LD4), BTN0 Enter: 2 0 2 6 opens (LD0); a wrong one locks out 3 s (LD2)', async () => {
  const p = await made('lock-pico');
  assert.deepEqual(await emulate(p, 1000, [['SW0', 650], ['SW2', 650]]), [['LD4', 'LD6'], ['Code _ _ _ _    ', 'Digit 5         ']]);
  const code = [['SW1', 650], ...press('BTN0', 800), ['SW1', 1000, false], ...press('BTN0', 1100), ['SW1', 1300], ...press('BTN0', 1400), ['SW2', 1600], ...press('BTN0', 1700)];
  assert.deepEqual(await emulate(p, 3000, code), [['LD0', 'LD5', 'LD6'], ['Code 2 0 2 6    ', 'Open            ']]);
  assert.deepEqual(await emulate(p, 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _    ', 'Wait 3 s        ']]);
});

test('#6644 uart-pico on the Pico 2: its Simulation Properties\' stimulus types "Hi" on the console, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning', async () => {
  const p = await made('uart-pico');
  const s = await ok('simulate', { project: p.name, top: p.sys });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { 'pico.repl': 'HiHello from Silinx!\r\n' }]);   // (its REPL's line ends, as the Pico's)
  // ('i', 0x69: LD0, LD3, LD5, LD6)
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD0', 'LD3', 'LD5', 'LD6']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

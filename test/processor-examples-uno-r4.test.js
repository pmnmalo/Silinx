// The Arduino Uno R4 Minima's and WiFi's examples (#10124, core/examples.js PROCESSOR_EXAMPLES.avr): the STM32 boards' programs in C on
// the MSP430 LaunchPads' shield at 5 V (scripts/uno-r4-examples.mjs). Their files are what the generator makes; each made
// with the MCP server, checked (no warning) and run as the Board Emulator runs it, its firmware built first by clang: its
// LEDs, its LCD, its serial terminal, its board's own LEDs and its warnings; uart's echo by its stimulus file; on another
// Arduino refused, each board's own example named.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES, exampleBoardOf } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { examplesFit } from '../core/processor-board.js';
import { unoR4Examples, BOARDS, NAMES } from '../scripts/uno-r4-examples.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-uno-r4-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const SYS = 'bench.circ.json';
for (const [K, { board: BOARD }] of Object.entries(BOARDS)) {
const NAME = K === 'unor4' ? 'Arduino Uno R4 Minima' : 'Arduino Uno R4 WiFi';
const made = async (n) => { const name = `${n}_${K}_${++id}`; await ok('new_project_from_example', { name, example: `${n}-${K}` }); return name; };
// the board and its shield run to `ms`, the shield's controls [control, at ms, on]: the LEDs lit, the LCD's rows, its terminal
async function emulated(name, ms, controls = []) {
  const s = await ok('try_it', { project: name, bench: SYS, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([x]) => x), b.lcds.LCD1.lines.map(l => l.trimEnd()), s.data.terminals[`${K}.usb`]];
}
const press = (b, at) => [[b, at], [b, at + 100, false]];

test(`#10124 ${K}: the Uno R4's examples: single device projects of the board with its shield, its C; as scripts/uno-r4-examples.mjs makes them; checked, no warning; no firmware shipped`, async () => {
  const files = unoR4Examples();
  for (const [file, text] of Object.entries(files)) assert.equal(fs.readFileSync(path.join(ROOT, file), 'utf8'), text, file);
  assert.deepEqual(PROCESSOR_EXAMPLES.avr.filter(e => e.endsWith(`-${K}`)), NAMES.map(n => `${n}-${K}`));
  for (const n of NAMES) {
    const ex = `${n}-${K}`, dir = path.join(ROOT, 'examples', ex);
    assert.equal(exampleBoardOf(ex), BOARD);
    const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [ex, true, BOARD, ''], ex);
    const sys = readBenchModel(fs.readFileSync(path.join(dir, 'bench/bench.circ.json'), 'utf8'), { path: SYS }).system;
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [[K, 'mcu', BOARD, `${K}/build/${K}.hex`], ['bench', 'circuit', SYS, null]], ex);
    assert.ok(!fs.existsSync(path.join(dir, K, 'build')), `${ex}: no .hex shipped (#7787)`);
    const c = await ok('check_drawing', { project: await made(n), file: SYS });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n}_${K}: 1 device, 0 cables`, [], []], ex);
  }
});

test(`#10124 on another Arduino: an Uno's example refused on the Uno R4 and ${K}: the Uno R4's on the Uno, each board's own named`, async () => {
  assert.deepEqual([examplesFit('arduino-uno', BOARD), examplesFit(BOARD, 'arduino-uno'), examplesFit('arduino-uno', 'arduino-nano'), examplesFit(BOARD, BOARD)], [false, false, true, true]);
  const a = await call('new_project_from_example', { name: `a_${K}`, example: 'blinky-arduino', board: BOARD });
  assert.equal(a.isError, true);
  assert.ok(a.text.includes(`blinky-arduino is wired to the Arduino Uno's pins, not the ${NAME}'s: its own is blinky-${K}`), a.text);
  const b = await call('new_project_from_example', { name: `b_${K}`, example: `blinky-${K}`, board: 'arduino-uno' });
  assert.equal(b.isError, true);
  assert.ok(b.text.includes(`blinky-${K} is wired to the ${NAME}'s pins, not the Arduino Uno's: its own is blinky-arduino`), b.text);
});

test(`#10124 blinky-${K}: the knight rider, a step every 400 ms, its steps and speed on the LCD; SW1 the binary counter; BTN1 faster`, async () => {
  const name = await made('blinky');
  assert.deepEqual(await emulated(name, 1300), [['LD3'], ['Knight rider', 'Steps 0003  sp 5'], '']);
  assert.deepEqual((await emulated(name, 1300, [['SW1', 700]]))[0], ['LD0', 'LD1']);
  assert.deepEqual((await emulated(name, 1300, press('BTN1', 700)))[1], ['Knight rider', 'Steps 0004  sp 4']);
});

test(`#10124 traffic-${K} and stopwatch-${K}: the cars' green until BTN0, then yellow; the stopwatch started, a lap`, async () => {
  const t = await made('traffic');
  assert.deepEqual(await emulated(t, 1500, press('BTN0', 700)), [['LD1', 'LD5'], ['Cars: green', ''], '']);
  assert.deepEqual(await emulated(t, 5500, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow', ''], '']);
  const sw = await made('stopwatch');
  assert.deepEqual(await emulated(sw, 1800, [...press('BTN0', 700), ...press('BTN1', 1200)]), [['LD0'], ['Time    01.09', 'Laps 01  running'], '']);
});

test(`#10124 clock-${K} and lock-${K}: the seconds on LD0..LD5, LD7 each second's first half; BTN3 hours + 1; a wrong digit locks out 3 s (LD2)`, async () => {
  const c = await made('clock');
  assert.deepEqual(await emulated(c, 1300), [['LD0', 'LD7'], ['     00:00', '24-hour'], '']);
  assert.deepEqual((await emulated(c, 1300, press('BTN3', 700)))[1], ['     01:00', '24-hour']);
  const lock = await made('lock');
  assert.deepEqual(await emulated(lock, 1000, [['SW1', 650]]), [['LD5'], ['Code _ _ _ _', 'Digit 2'], '']);
  assert.deepEqual(await emulated(lock, 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _', 'Wait 3 s'], '']);
});

test(`#10124 uart-${K}: its stimulus types "Hi" on its serial terminal (its board's serial port), echoed, LD0..LD7 its last character; BTN0 sends the message; no warning`, async () => {
  const s = await ok('simulate', { project: await made('uart'), top: SYS });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { [`${K}.usb`]: 'HiHello from Silinx!\r\n' }]);
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([x]) => x), ['LD0', 'LD3', 'LD5', 'LD6']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});
}

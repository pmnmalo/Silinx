// The STM32 boards' examples (#6647's phase 6, core/examples.js PROCESSOR_EXAMPLES.stm32): the FPGA examples' designs in
// C on the Pico's shield (LD0..LD7, BTN0..BTN3, SW0..SW3, the LCD 16x2, scripts/stm32-examples.mjs), on the Nucleo-F401RE,
// the Blue Pill and the Black Pill (#10122), the same main.c on each, each board's pins in its board.c. Their files are what the generator makes,
// their firmware the .hex clang builds (no warning); each made with the MCP server, checked (no warning) and run as the
// Board Emulator runs it (simulate with the shield's controls): its LEDs, its LCD, its USB serial terminal and its
// warnings asserted; uart's echo by its stimulus file.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { clangRun } from './stm32-lib.mjs';
import { PROCESSOR_EXAMPLES, exampleBoardOf } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { stm32Examples, exampleHex, BOARDS, NAMES } from '../scripts/stm32-examples.mjs';

// (the SHA-256 of each example's .hex, clang's build of its C: as it shipped until #7787, made again for #9790's own LED and pull-downs)
const SHIPPED = {
  'blinky-nucleo': 'ca09a03857c3736d2d4cd549a401c4352ce36115710f7d68c1a41d0c52bd6473',
  'traffic-nucleo': 'fedb6d559448ebb9dcdf936e74d990fb46eab0add055bdc3191249a978494b0d',
  'stopwatch-nucleo': 'b7d21c215fda5569560b9759e32bd6e36c19ee67465f043ac3236929d113e47f',
  'clock-nucleo': '8fc10478f2ed45acb25523bd028abccf598ba292f0b06eeac65625e6f21dbe87',
  'lock-nucleo': '7ebf2133f9e6ae9b0501fe83ead3a0334c936385031e278f071d15bcb354be55',
  'uart-nucleo': 'c86779a2168f8d2866664bcdda6303141a6f2521c5bbe7d3c393cd657d42674c',
  'blinky-nucleof446': '558f332cd2693cb4d16d2ec8ad27d41dd6c259569bb9020dec1a8f1ab80e9ece',
  'traffic-nucleof446': '377e8da065ef81a6410eb1f746eb5a24beca7bb14dffab50a4f5723bb7d533aa',
  'stopwatch-nucleof446': '82fd5e74f6f635d755af2b1b5dfdd2334c30cffbd3b844a7ae486f1a02672c64',
  'clock-nucleof446': '53d9950eebae1ba7c3953e59fb6152a5063d7af3869981bda2a9c3f8a3af54b0',
  'lock-nucleof446': 'a5d49492e0ab26e6b1edda8f46c2d4418f75526ca86f6a93a02a483e90e02d66',
  'uart-nucleof446': 'e640d7cc34775090dd7d76331ce7c23313c1e7c36ba4c07845b10b95b4c5f88e',
  'blinky-bluepill': 'ff0c4122803f55f7d5c431f0c51d3a97893db6b1d12fe54a697eec11af11690d',
  'traffic-bluepill': '1cdb9306aad40af354b67c7ce2e4e9e78b280311e1daf0330fe7c492cc1f83cc',
  'stopwatch-bluepill': '183cd67b51b7d6863537d66ea813c8597880a343523ad2d5b3b99dd9dd08f46e',
  'clock-bluepill': 'b637f833df7ac6efd730b48ac47f3264b859d6a69e47e138d84f41265957b93a',
  'lock-bluepill': 'c2e553213a8889ec6bbd7e7dc3fd68e8e38ddf54e295a06be27e9d970479510b',
  'uart-bluepill': '11eeb904d7d5a18ea01fd57aea39deb2a14a57ae5baf3b578fdaa8616cb32bc8',
  'blinky-blackpill': 'ec1a46c295f8c22647a7743c17dd9853ba54d3bd8e6dd160326cdfa794394dfa',
  'traffic-blackpill': 'dd4ee7e28b4c7a1c7af69e697c60cabf76edaf78066e3aa5c07a8740e68c3561',
  'stopwatch-blackpill': '35bc24bb17e8c805bc616e53da91ffdc5c41b918235ca4269ba9f48d5a5571c2',
  'clock-blackpill': '3d80d3a47ea3db6e0f675498bc9a7f84c33b76335bb0a98a9b99f12f1c948bf8',
  'lock-blackpill': '98a90dee01ebde8425916c842203808047ee603dd42a07c0b84b8dd1e465c383',
  'uart-blackpill': 'd537e3e8e0dd390323c1c745e652f1f914bdfda390bc287730659b9cc733aa8d',
};

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-stm32-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const SYS = 'bench.circ.json', EX_SYS = 'bench/bench.circ.json';   // (a copy's bench at its root, #7426; the example's own in bench/)
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  return name;
}
// the board and its shield emulated to `ms`, the shield's controls [control, at ms, on] (BTN0..BTN3: pressed while on;
// SW0..SW3): the LEDs lit, the LCD's rows, its terminal; no warning nor error
async function emulate(name, k, ms, controls = []) {
  const s = await ok('try_it', { project: name, bench: SYS, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => ({ node: 'bench', control, on, at_ns: at * 1e6 })) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.bench;
  return [Object.entries(b.leds).filter(([, v]) => v === 'on').map(([x]) => x), b.lcds.LCD1.lines.map(l => l.trimEnd()), s.data.terminals[`${k}.usb`]];
}
// a button pressed at `at` (ms) and let go 100 ms later
const press = (b, at) => [[b, at], [b, at + 100, false]];

test('#6647 the STM32 examples: single device projects of the board with its shield (the System\'s two nodes), its C; as scripts/stm32-examples.mjs makes them; checked, no warning', async () => {
  assert.deepEqual(PROCESSOR_EXAMPLES.stm32, ['nucleo', 'nucleof446', 'bluepill', 'blackpill'].flatMap(b => NAMES.map(n => `${n}-${b}`)));
  for (const [file, text] of Object.entries(stm32Examples())) assert.equal(fs.readFileSync(path.join(ROOT, file), 'utf8'), text, file);
  for (const ex of PROCESSOR_EXAMPLES.stm32) {
    const k = ex.slice(ex.lastIndexOf('-') + 1), dir = path.join(ROOT, 'examples', ex);
    assert.equal(exampleBoardOf(ex), BOARDS[k].board, ex);
    const pj = JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [ex, true, BOARDS[k].board, ''], ex);
    const sys = readBenchModel(fs.readFileSync(path.join(dir, EX_SYS), 'utf8'), { path: SYS }).system;
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [[k, 'mcu', BOARDS[k].board, `${k}/build/${k}.hex`], ['bench', 'circuit', SYS, null]], ex);
    const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(dir, EX_SYS), 'utf8')));
    assert.deepEqual(m.parts.map(p => p.id), [BOARDS[k].id, ...[...Array(8).keys()].map(i => `LD${i}`), ...[0, 1, 2, 3].flatMap(i => [`BTN${i}`, `RB${i}`]), 'SW0', 'SW1', 'SW2', 'SW3', 'LCD1'], ex);
    // (its firmware: clang's build of its C, no warning)
    const n = ex.slice(0, ex.lastIndexOf('-'));
    assert.ok(!fs.existsSync(path.join(dir, k, `${k}.hex`)) && !fs.existsSync(path.join(dir, k, 'build')), `${ex}: no .hex shipped (#7787)`);
    assert.equal(crypto.createHash('sha256').update((await exampleHex(n, k, clangRun)).hex).digest('hex'), SHIPPED[ex], `${ex}: clang's build, the recorded .hex byte for byte`);
    const name = await made(ex);
    const c = await ok('check_drawing', { project: name, file: SYS });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n}_${k}: 1 device, 0 cables`, [], []], ex);
  }
  // (the shield's pins on each board)
  assert.deepEqual([BOARDS.nucleo.leds[0], BOARDS.nucleo.btns, BOARDS.bluepill.lcd], ['PC0', ['PB4', 'PB5', 'PB6', 'PB7'], ['PB0', 'PB1', 'PB5', 'PB6', 'PB7', 'PA8']]);
});

for (const k of ['nucleo', 'nucleof446', 'bluepill', 'blackpill']) {
  test(`#6647 blinky-${k}: the knight rider on LD0..LD7, a step every 400 ms, its steps and speed on the LCD; SW1 the binary counter; BTN1 faster`, async () => {
    const name = await made(`blinky-${k}`);
    assert.deepEqual(await emulate(name, k, 1300), [['LD3'], ['Knight rider', 'Steps 0003  sp 5'], '']);
    assert.deepEqual((await emulate(name, k, 1300, [['SW1', 700]]))[0], ['LD0', 'LD1']);
    assert.deepEqual((await emulate(name, k, 1300, [...press('BTN1', 700)]))[1], ['Knight rider', 'Steps 0004  sp 4']);
  });

  test(`#6647 traffic-${k} and stopwatch-${k}: the cars' green until BTN0, then yellow; the stopwatch started, a lap`, async () => {
    const t = await made(`traffic-${k}`);
    assert.deepEqual(await emulate(t, k, 1500, press('BTN0', 700)), [['LD1', 'LD5'], ['Cars: green', ''], '']);
    assert.deepEqual(await emulate(t, k, 5500, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow', ''], '']);
    // (started at 700 ms, a loop of 10 ms: 1.09 s by 1.8 s)
    const sw = await made(`stopwatch-${k}`);
    assert.deepEqual(await emulate(sw, k, 1800, [...press('BTN0', 700), ...press('BTN1', 1200)]), [['LD0'], ['Time    01.09', 'Laps 01  running'], '']);
  });

  test(`#6647 clock-${k} and lock-${k}: the seconds on LD0..LD5, LD7 each second's first half; BTN3 hours + 1; a wrong digit locks out 3 s (LD2)`, async () => {
    const c = await made(`clock-${k}`);
    assert.deepEqual(await emulate(c, k, 1300), [['LD0', 'LD7'], ['     00:00', '24-hour'], '']);
    assert.deepEqual((await emulate(c, k, 1300, press('BTN3', 700)))[1], ['     01:00', '24-hour']);
    const lock = await made(`lock-${k}`);
    assert.deepEqual(await emulate(lock, k, 1000, [['SW1', 650]]), [['LD5'], ['Code _ _ _ _', 'Digit 2'], '']);
    assert.deepEqual(await emulate(lock, k, 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _', 'Wait 3 s'], '']);
  });

  test(`#6647 uart-${k}: its stimulus types "Hi" on its USB serial terminal, echoed, LD0..LD7 its last character; BTN0 sends the message; no warning`, async () => {
    const name = await made(`uart-${k}`);
    const s = await ok('simulate', { project: name, top: SYS });
    assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { [`${k}.usb`]: 'HiHello from Silinx!\r\n' }]);
    // ('i', 0x69, its last: LD0, LD3, LD5, LD6)
    assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([x]) => x), ['LD0', 'LD3', 'LD5', 'LD6']);
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  });
}

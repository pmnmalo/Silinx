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
  'blinky-nucleo': '6b15e718b61014e1e1f675f970d29acac3a24e29953414298deaaf150c5c7c0c',
  'traffic-nucleo': '2c52ec8fa03d786af8912b7051b420664d26cd4de8279d72963010f412ff2121',
  'stopwatch-nucleo': '27d1cac05b4dd13f4abe0447691eea140a6794217997c41776ebf28949d75f1a',
  'clock-nucleo': 'e0ef34ba56642068bb0f010f647dfec0d05355150c7d4af68154ff1487346629',
  'lock-nucleo': 'b8a47d1f8c05b94ba177f7a1e3170d0f00a0a45bea2456ddcfb8b6480cac4448',
  'uart-nucleo': '78fabb0de1c7bb8f9c1412a1f12daa65688804c1b4132bd97adab06b35154dcc',
  'blinky-nucleof446': '7d706906110b15da70883b42972985a56a5bce7ba46626d8a75c03eecda06899',
  'traffic-nucleof446': 'fd5e7cc9314b935250e43b492e512bb6176f6cc9bcadd93145ba264314323d00',
  'stopwatch-nucleof446': '64193d2b59a766b02b70a3f2f6f7f12d6350b0d02702fab1b141f8a55bad0ae2',
  'clock-nucleof446': '12a1f0dd0a6d8e4b6df45af84fe4d71dee40675914e1c46b679c08b3b839693c',
  'lock-nucleof446': '87ca2bb2aceb1d7b1988dda7c0ead7637cf0c6e53b6d456b1c9a93f3e92a1e21',
  'uart-nucleof446': 'a8686f36de628954cfdcb864fb4499a1aba455c214e3ba5d7c32df982d47d091',
  'blinky-bluepill': '9569c0ee3a4cb919b8817768c5db51e019f6929ecfcd7b07e963e797c261f60b',
  'traffic-bluepill': '084415fe89bc7faf7f472014815e288e3815a9880c047a560005b9a570dd7c07',
  'stopwatch-bluepill': 'f749a9287e8ec3b9748756d612cdcf8ce6bf6457b119d4f5120206e95aa4e0e1',
  'clock-bluepill': 'fd9a2b9be10a0b64d75cf65c39d78ce2c4b37b1a915eeb5cb9ed4b7761b31163',
  'lock-bluepill': 'a774539957716d57eb7beef875f8113805d781d6776a44c186f146d1c2cdc5e2',
  'uart-bluepill': 'ddd312bed29ac1293139a18faa6ed1640d96e598f428c4bc6d55cbe170575b6d',
  'blinky-blackpill': '75b3ac39fb23ce2e3e292ce0633e3f13f454d159d8ea1ee61a0c67813a533e45',
  'traffic-blackpill': '48325ea79fcb4a3049d63e9e847db3b2e96c98347b739a3fd72905ccc8601de2',
  'stopwatch-blackpill': 'c4f33205798ae2811d22011319c164e9e61ef9d8dec187a6da4d9fbeb9cf1ec6',
  'clock-blackpill': '55931a3633bc22c4cf39f102c8bdcd0cb67c1626ae53af6ef768102eb375ca20',
  'lock-blackpill': '0c3ef06e3e6a4f507f7ae388959f040785c9cb51f814ec5db83757947da93382',
  'uart-blackpill': '4f9cc3542f5ea232c1b3d30aefb3c5786e9dd4a28ab452ab80cc6913e693ebe6',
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

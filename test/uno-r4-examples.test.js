// The Arduino Uno R4 examples' programs, the Minima's and the WiFi's (#10124; scripts/uno-r4-examples.mjs): each built by clang with no warning and run on
// the board's engine (core/bench-sim-ra4m1.js) with their shield, here a model of its own of the two 74HC595s and the LCD's
// HD44780 on D10 to D12: its LEDs, its LCD, its serial port and its messages, as the STM32 boards' examples show them
// (test/processor-examples-stm32.test.js); with no shield, the board's own LED.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unoR4Contract } from '../core/bench-sim-ra4m1.js';
import { ra4m1Program } from '../core/ra4m1-compile.js';
import { stm32ClangBuild } from '../core/stm32-clang.js';
import { clangRun } from './stm32-lib.mjs';
import { BOARDS, NAMES, exampleSources } from '../scripts/uno-r4-examples.mjs';

for (const K of Object.keys(BOARDS)) {
const B = BOARDS[K], [TX, RX] = K === 'unor4' ? ['D1', 'D0'] : ['P109', 'P110'];   // (the WiFi's its USB's)
const built = new Map();
async function firmware(n) {
  if (!built.has(n)) {
    const src = Object.fromEntries(Object.entries(exampleSources(n, K)).map(([f, t]) => [`${K}/${f}`, t]));
    const r = await stm32ClangBuild(ra4m1Program(Object.keys(src), { dir: K, name: K }), src, clangRun);
    assert.deepEqual([r.errors, r.warnings], [[], []], n);
    built.set(n, { name: `${K}/build/${K}.elf`, data: r.elf });
  }
  return built.get(n);
}

/** The shield's outputs after `changes` (the node's): { leds: the lit ones' names, lcd: its two rows }. */
function shield(changes) {
  const pin = { [B.ser[0]]: 0, [B.srclk[0]]: 0, [B.rclk[0]]: 0 };
  let shift = 0, out = 0, wide = true, high = null, at = 0;
  const ram = Array(128).fill(' ');
  const byte = (v, rs) => { if (rs) ram[at++ & 127] = String.fromCharCode(v); else if (v & 0x80) at = v & 127; else if (v === 1) { ram.fill(' '); at = 0; } };
  const nibble = (v, rs) => {
    if (wide) { if (!rs && v === 2) wide = false; return; }   // (the wake-up, then 4 bits)
    if (high === null) high = v; else { byte((high << 4) | v, rs); high = null; }
  };
  for (const { pin: p, value } of changes) {
    if (!(p in pin)) continue;
    const rise = value && !pin[p];
    pin[p] = value ? 1 : 0;
    if (rise && p === B.srclk[0]) shift = ((shift << 1) | pin[B.ser[0]]) & 0xffff;
    if (rise && p === B.rclk[0]) { if ((out & 2) && !(shift & 2)) nibble((shift >> 2) & 15, shift & 1); out = shift; }
  }
  return { leds: [...Array(8).keys()].filter((i) => (out >> (8 + i)) & 1).map((i) => `LD${i}`), lcd: [0, 64].map((a) => ram.slice(a, a + 16).join('').trimEnd()) };
}

const inputPin = { ...Object.fromEntries(B.btns.map((p, i) => [`BTN${i}`, p])), ...Object.fromEntries(B.sws.map((p, i) => [`SW${i}`, p])) };
/** The example `n` run `ms`, its controls [name, at ms, on]: [the LEDs lit, the LCD's rows], no message. */
async function run(n, ms, controls = [], more = []) {
  const node = unoR4Contract({ board: B.board, firmware: await firmware(n) });
  const events = [...Object.values(inputPin).map((pin) => ({ pin, t: 0, value: 0 })), ...controls.map(([c, at, on = true]) => ({ pin: inputPin[c], t: at * 1e9, value: on ? 1 : 0 })), ...more];
  const { outputs } = node.run(ms * 1e9, events.sort((a, b) => a.t - b.t));
  assert.deepEqual(node.messages(), [], n);
  const s = shield(outputs);
  return { shown: [s.leds, s.lcd], outputs };
}
const show = async (...a) => (await run(...a)).shown;
const press = (b, at) => [[b, at], [b, at + 100, false]];

test(`#10124 ${K}: blinky: the knight rider, a step every 400 ms, its steps and speed on the LCD; SW1 the binary counter; BTN1 faster; the board's own LED at each step`, async () => {
  const r = await run('blinky', 1300);
  assert.deepEqual(r.shown, [['LD3'], ['Knight rider', 'Steps 0003  sp 5']]);
  assert.ok(r.outputs.filter((o) => o.pin === 'D13').length >= 4, 'D13 blinks');
  assert.deepEqual((await show('blinky', 1300, [['SW1', 700]]))[0], ['LD0', 'LD1']);
  assert.deepEqual((await show('blinky', 1300, press('BTN1', 700)))[1], ['Knight rider', 'Steps 0004  sp 4']);
});

test(`#10124 ${K}: traffic and stopwatch: the cars' green until BTN0, then yellow; the stopwatch started, a lap`, async () => {
  assert.deepEqual(await show('traffic', 1500, press('BTN0', 700)), [['LD1', 'LD5'], ['Cars: green', '']]);
  assert.deepEqual(await show('traffic', 5500, press('BTN0', 700)), [['LD1', 'LD6'], ['Cars: yellow', '']]);
  assert.deepEqual(await show('stopwatch', 1800, [...press('BTN0', 700), ...press('BTN1', 1200)]), [['LD0'], ['Time    01.09', 'Laps 01  running']]);
});

test(`#10124 ${K}: clock and lock: the seconds on LD0..LD5, LD7 each second's first half; BTN3 hours + 1; a wrong digit locks out 3 s (LD2)`, async () => {
  assert.deepEqual(await show('clock', 1300), [['LD0', 'LD7'], ['     00:00', '24-hour']]);
  assert.deepEqual((await show('clock', 1300, press('BTN3', 700)))[1], ['     01:00', '24-hour']);
  assert.deepEqual(await show('lock', 1000, [['SW1', 650]]), [['LD5'], ['Code _ _ _ _', 'Digit 2']]);
  assert.deepEqual(await show('lock', 1500, [['SW0', 650], ...press('BTN0', 800)]), [['LD2', 'LD4'], ['Code 1 _ _ _', 'Wait 3 s']]);
});

test(`#10124 ${K}: uart: "Hi" on ${RX} echoed on ${TX} at 9600 baud, LD0..LD7 its last character; BTN0 sends the message`, async () => {
  const bit = 1e12 / 9600;
  const frames = [...'Hi'].flatMap((c, k) => [0, ...Array.from({ length: 8 }, (_, i) => (c.charCodeAt(0) >> i) & 1), 1].map((value, i) => ({ pin: RX, t: Math.round(100e9 + (k * 10 + i) * bit), value })));
  const r = await run('uart', 1200, press('BTN0', 800), [{ pin: RX, t: 0, value: 1 }, ...frames]);
  // ('i', 0x69: LD0, LD3, LD5, LD6)
  assert.deepEqual(r.shown, [['LD0', 'LD3', 'LD5', 'LD6'], ['Received 02', "Last 'i'"]]);
  const line = r.outputs.filter((o) => o.pin === TX), level = (t) => line.filter((o) => o.t <= t).at(-1)?.value ?? 1;
  let text = '';
  for (const o of line) {
    if (o.value !== 0 || o.t < (level.end ?? 0)) continue;
    text += String.fromCharCode([...Array(8).keys()].reduce((v, i) => v | (level(o.t + (i + 1.5) * bit) << i), 0));
    assert.equal(level(o.t + 9.5 * bit), 1, 'its stop bit');
    level.end = o.t + 9.5 * bit;
  }
  assert.equal(text, 'HiHello from Silinx!\r\n');
});

test(`#10124 ${K}: the six programs: the STM32 boards' main.c with ra4m1.h`, () => {
  assert.equal(NAMES.length, 6);
  for (const n of NAMES) {
    const c = exampleSources(n, K)['main.c'];
    assert.match(c, /#include "ra4m1\.h"/);
    assert.doesNotMatch(c, /stm32|STM32|Nucleo|Blue Pill/, n);
  }
});
}

// A Raspberry Pi Pico's run on the bench the same whatever the scheduler's windows (#9631, core/bench-sim-rp2040.js,
// core/bench-sim-rp2040-c.js): the engine alone, given the same input changes at the same times, run in windows of
// several widths; its pins' changes the same, to the cycle, in C, MicroPython and CircuitPython, with and without
// SysTick: a byte received on its UART (polled, or by a print on its console after it), a core asleep woken by a timer.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { loadRp2040, rp2040Contract } from '../core/bench-sim-rp2040.js';
import { rp2040CContract } from '../core/bench-sim-rp2040-c.js';
import { uartFrameBits, parseFrame } from '../core/bench-decode.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { clangRun } from './stm32-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
const MS = 1e9, US = 1e6;   // (ps)
before(async () => { await import('../server/rp2040-firmware.js'); });

// (1 µs: whole cycles; the others end within one, before an alarm too; 100 µs: the scheduler's widest)
const WIDTHS = [0.333 * US, 0.5 * US, 1 * US, 2.7183 * US, 100 * US];

/** A frame's changes on a line, [t, level] each, from t. */
const frame = (byte, t, baud) => uartFrameBits(byte, parseFrame('8N1')).map((v, i) => [t + i * 1e12 / baud, v]);

/** The outputs' changes on `pin` of `engine` from `from` to `to`, in windows of `width`, `inputs` ([t, pin, level]) given
 *  at their times (up to `from` in one same way, whatever the width). */
function edges(engine, { from, to, width, pin = 'GP25', inputs = [] }) {
  const out = [], left = [...inputs];
  for (let t = 0; t < from; t += 100 * US) out.push(...engine.advanceTo(Math.min(t + 100 * US, from)));
  for (let end = from; engine.now < to;) {
    if (end <= engine.now) end += width;
    const next = Math.min(end, to, left[0]?.[0] ?? Infinity);
    out.push(...engine.advanceTo(next));
    while (left.length && left[0][0] <= next) { const [, p, v] = left.shift(); engine.setPin(p, v); }
  }
  return out.filter(o => o.pin === pin && o.t >= from).map(o => [o.t / US, o.value]);
}

/** The changes at each width (a new engine each), the first's: the others' the same. */
function sameAtEveryWidth(make, o, least) {
  const runs = WIDTHS.map(width => edges(make(), { ...o, width }));
  assert.ok(runs[0].length >= least, `${runs[0].length} changes`);
  runs.forEach((r, i) => {
    assert.equal(r.length, runs[0].length, `${WIDTHS[i] / US} µs: its changes`);
    // (0.1 ns: a cycle is 8)
    r.forEach(([t, v], k) => assert.ok(v === runs[0][k][1] && Math.abs(t - runs[0][k][0]) < 0.0001, `${WIDTHS[i] / US} µs: change ${k} at ${t} µs, ${runs[0][k][0]} µs at ${WIDTHS[0] / US} µs`));
  });
}

const C = async (text) => {
  const r = await buildRp2040Node({ id: 'pico', kind: 'mcu', board: 'pico', lang: 'c' }, { part: 'rp2040', sources: ['pico/main.c'], hex: 'pico/build/pico.hex', led: 25 }, async () => text, clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  await loadRp2040([]);
  return () => rp2040CContract({ board: 'pico', program: { name: 'pico/build/pico.hex', data: r.hex } }).engine;
};
const SYSTICK = '  REG(0xE000E014) = 1236; REG(0xE000E018) = 0; REG(0xE000E010) = 7;\n';
const program = (loop, { systick = false, setup = '' } = {}) => `#include "pico.h"
#define REG(a) (*(volatile uint32_t *) (a))
volatile uint32_t ticks;
void SysTick_Handler(void) { ticks++; gpio_xor_mask(1u << 2); }
int main(void) {
  gpio_init(25); gpio_set_dir(25, GPIO_OUT);
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
${setup}${systick ? SYSTICK : ''}  for (;;) { ${loop} }
}
`;
// bytes at 115200 baud, their times off every width's grid
const bytes = (pin, from, n, baud = 115200, gap = 173.137 * US) => Array.from({ length: n }, (_, i) => frame(0x41 + i, from + i * gap, baud).map(([t, v]) => [t, pin, v])).flat();

for (const systick of [false, true]) {
  const what = systick ? 'with SysTick' : 'without SysTick';
  test(`#9631 a Pico's C program that waits for its UART's bytes, ${what}: its LED's changes the same in windows of any width`, { timeout: 180000 }, async () => {
    const make = await C(program('uart_getc(uart0); gpio_xor_mask(1u << 25);', { systick, setup: '  stdio_init_all();\n' }));
    sameAtEveryWidth(make, { from: 1 * MS, to: 4 * MS, inputs: [[1 * MS, 'GP1', 1], ...bytes('GP1', 1.0317 * MS, 12)] }, 12);
  });
}

test('#9631 a Pico\'s C program asleep, woken by SysTick (WFI): its changes the same in windows of any width', { timeout: 180000 }, async () => {
  const make = await C(program('__asm volatile ("wfi");', { systick: true }));
  sameAtEveryWidth(make, { from: 1 * MS, to: 4 * MS, pin: 'GP2' }, 200);
});

const TICK = `from machine import mem32
mem32[0xE000E014] = 1236
mem32[0xE000E018] = 0
mem32[0xE000E010] = 5
`;
const MPY = systick => `${systick ? TICK : ''}from machine import UART, Pin
import time
u = UART(0, 9600, tx=Pin(0), rx=Pin(1))
led = Pin(25, Pin.OUT)
while True:
    if u.any():
        print("got", u.read(1))
        led.toggle()
    time.sleep_ms(1)
`;
for (const systick of [false, true]) {
  test(`#9631 a Pico in MicroPython that prints each byte its UART gets, asleep between them, ${systick ? 'with SysTick' : 'without SysTick'}: its LED's changes the same in windows of any width`, { timeout: 300000 }, async () => {
    await loadRp2040();
    const make = () => rp2040Contract({ program: { name: 'pico/main.py', data: MPY(systick) } }).engine;
    sameAtEveryWidth(make, { from: 60 * MS, to: 90 * MS, inputs: [[60 * MS, 'GP1', 1], ...bytes('GP1', 61.0317 * MS, 6, 9600, 3.137 * MS)] }, 5);
  });
}

const CPY = `import time
import board, busio, digitalio
uart = busio.UART(board.GP0, board.GP1, baudrate=9600)
led = digitalio.DigitalInOut(board.LED)
led.direction = digitalio.Direction.OUTPUT
while True:
    data = uart.read(1)
    if data:
        print("got", data)
        led.value = not led.value
    time.sleep(0.001)
`;
test('#9631 a Pico in CircuitPython that prints each byte its UART gets, asleep between them: its LED\'s changes the same in windows of any width', { timeout: 600000 }, async () => {
  await loadRp2040(['circuitpython']);
  const make = () => rp2040Contract({ runtime: 'circuitpython', program: { name: 'pico/code.py', data: CPY } }).engine;
  sameAtEveryWidth(make, { from: 340 * MS, to: 370 * MS, inputs: [[340 * MS, 'GP1', 1], ...bytes('GP1', 341.0317 * MS, 6, 9600, 3.137 * MS)] }, 3);
});

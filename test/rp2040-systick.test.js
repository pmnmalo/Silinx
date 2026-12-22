// The RP2040's SysTick on the bench (#9600, core/rp2040-systick.js): its first tick a whole period after it is enabled,
// as every other one, in a C program and in MicroPython's engine; its reload changed, its current value written and it
// disabled and enabled while it runs, each count compared with silinx-cortexm's SysTick (a counter written apart, clock
// by clock) on a run of random writes too; clk_sys changed while it counts.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { RP2040 } from 'rp2040js';
import { systickOf } from '../core/rp2040-systick.js';
import { SysTick } from '../packages/silinx-cortexm/src/systick.js';
import { loadRp2040, rp2040Contract } from '../core/bench-sim-rp2040.js';
import { rp2040CContract } from '../core/bench-sim-rp2040-c.js';
import { buildRp2040Node } from '../core/rp2040-device-build.js';
import { clangRun } from './stm32-lib.mjs';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
const MS = 1e9;   // (ps)
before(async () => { await import('../server/rp2040-firmware.js'); });

const CSR = 0xe000e010, RVR = 0xe000e014, CVR = 0xe000e018, NS = 8;   // (a cycle at 125 MHz)
const ON = 7;   // (ENABLE, TICKINT, CLKSOURCE)

/** rp2040js's RP2040 with its SysTick; ticks(n): n cycles run one by one, the cycles its interrupt came at. */
function board() {
  const mcu = new RP2040();
  systickOf(mcu);
  let cycle = 0;
  const ticks = (n, ns = NS) => {
    const at = [];
    for (let k = 0; k < n; k++) { mcu.clock.tick(ns); cycle++; if (mcu.core.pendingSystick) { at.push(cycle); mcu.core.pendingSystick = false; } }
    return at;
  };
  const start = (reload, csr = ON) => { mcu.writeUint32(RVR, reload); mcu.writeUint32(CVR, 0); mcu.writeUint32(CSR, csr); cycle = 0; };
  return { mcu, ticks, start, w: (a, v) => mcu.writeUint32(a, v), r: a => mcu.readUint32(a) };
}

test('#9600 the first tick a whole period after it is enabled, then one a period; COUNTFLAG with it, cleared by its read', () => {
  const b = board();
  b.start(9);
  assert.equal(b.r(CSR), ON);
  assert.deepEqual(b.ticks(9), []);
  assert.deepEqual([b.r(CVR), b.r(CSR)], [1, ON]);
  assert.deepEqual(b.ticks(21), [10, 20, 30]);
  assert.deepEqual([b.r(CVR), b.r(CSR), b.r(CSR)], [0, ON | 1 << 16, ON]);
  // (no TICKINT: COUNTFLAG alone; a reload's 24 bits; a reload of 0: no tick)
  b.start(4, 5);
  assert.deepEqual([b.ticks(5), b.r(CSR)], [[], 5 | 1 << 16]);
  b.w(RVR, 0xff000003);
  assert.equal(b.r(RVR), 3);
  b.start(0);
  assert.deepEqual([b.ticks(50), b.r(CVR), b.r(CSR)], [[], 0, ON]);
});

test('#9600 while it runs: a new reload taken at the next load, 0 its stop; a current value written: a whole period again, no tick; disabled, its value kept', () => {
  const b = board();
  b.start(9);
  b.ticks(4);
  b.w(RVR, 4);
  assert.deepEqual(b.ticks(16), [10, 15, 20]);
  b.w(RVR, 0);
  assert.deepEqual(b.ticks(30), []);
  b.start(9);
  b.ticks(10);
  b.ticks(6);
  b.w(CVR, 0x1234);   // (any value: 0, COUNTFLAG cleared with it)
  assert.deepEqual([b.r(CVR), b.r(CSR)], [0, ON]);
  assert.deepEqual(b.ticks(20), [26, 36]);
  b.start(9);
  b.ticks(4);
  const v = b.r(CVR);
  b.w(CSR, 0);
  assert.deepEqual([v, b.ticks(25), b.r(CVR), b.r(CSR)], [6, [], 6, 0]);
  b.w(CSR, ON);
  assert.deepEqual(b.ticks(16), [35, 45]);
});

test('#9600 clk_sys changed while it counts: its count kept, its next clocks the new ones', () => {
  const b = board();
  b.start(99);
  b.ticks(40);
  b.mcu.ppb.systickTimer.frequency = 62.5e6;
  assert.equal(b.r(CVR), 60);
  assert.deepEqual(b.ticks(160, 2 * NS), [100, 200]);
});

test('#9600 a run of random writes and reads: its interrupts, its count and COUNTFLAG those of silinx-cortexm\'s SysTick, cycle by cycle', () => {
  let seed = 9600, pend = false;
  const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const b = board(), ref = new SysTick({ exceptions: { setPending: () => { pend = true; } } });
  let ticks = 0;
  for (let k = 0; k < 20000; k++) {
    const op = rnd(40);
    if (op === 0) { const v = rnd(20); b.w(RVR, v); ref.write(4, v); }
    else if (op === 1) { b.w(CVR, 7); ref.write(8, 7); }
    else if (op <= 4) { const v = 4 | rnd(4) | (rnd(3) ? 1 : 0); b.w(CSR, v); ref.write(0, v); }
    else if (op === 5) assert.equal(b.r(CSR), ref.read(0), `COUNTFLAG at ${k}`);
    pend = false;
    ref.tick(1);
    assert.equal(b.ticks(1).length === 1, pend, `its interrupt at ${k}`);
    assert.equal(b.r(CVR), ref.read(8), `its count at ${k}`);
    ticks += pend;
  }
  assert.ok(ticks > 200, `${ticks} ticks`);
});

const PROGRAM = wait => `#include "pico.h"
#define REG(a) (*(volatile uint32_t *) (a))
void SysTick_Handler(void) { gpio_xor_mask(1u << 2); }
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  gpio_init(3); gpio_set_dir(3, GPIO_OUT);
  REG(0xE000E014) = 124999;
  REG(0xE000E018) = 0;
  gpio_put(3, 1);
  REG(0xE000E010) = 7;
  for (;;) ${wait};
}
`;

for (const [what, wait] of [['awake', '__asm volatile ("nop")'], ['asleep (WFI)', '__asm volatile ("wfi")']]) {
  test(`#9600 a Pico's C program, its core ${what}: SysTick's first interrupt a millisecond after it is enabled, the next ones a millisecond apart; nothing said`, { timeout: 120000 }, async () => {
    const r = await buildRp2040Node({ id: 'pico', kind: 'mcu', board: 'pico', lang: 'c' }, { part: 'rp2040', sources: ['pico/main.c'], hex: 'pico/build/pico.hex', led: 25 }, async () => PROGRAM(wait), clangRun);
    assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
    await loadRp2040([]);
    const node = rp2040CContract({ board: 'pico', program: { name: 'pico/build/pico.hex', data: r.hex } }), out = node.engine.advanceTo(6 * MS);
    const start = out.find(o => o.pin === 'GP3' && o.value === 1).t;
    const at = out.filter(o => o.pin === 'GP2' && o.t > start).map(o => (o.t - start) / MS);
    assert.ok(at.length >= 4, at.join());
    at.forEach((t, i) => assert.ok(Math.abs(t - (i + 1)) < 0.001, `tick ${i + 1} at ${t} ms`));
    assert.deepEqual(node.engine.log, []);
  });
}

test('#9600 the same in MicroPython\'s engine: COUNTFLAG not set as SysTick is enabled, set a period later', { timeout: 120000 }, async () => {
  await loadRp2040();
  const text = `from machine import mem32
import time
mem32[0xE000E010] = 0
mem32[0xE000E014] = 12499999
mem32[0xE000E018] = 0
mem32[0xE000E010] = 5
t = time.ticks_us()
print("at once", mem32[0xE000E010] >> 16 & 1)
while not mem32[0xE000E010] >> 16 & 1:
    pass
print("after", round(time.ticks_diff(time.ticks_us(), t) / 1000), "ms")
`;
  const node = rp2040Contract({ program: { name: 'pico/main.py', data: text } });
  node.run(900 * MS);
  assert.equal(String.fromCharCode(...node.engine.received.map(x => x.byte)), 'at once 0\r\nafter 100 ms\r\n>>> ');
});

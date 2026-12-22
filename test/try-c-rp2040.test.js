// Try it a C function of a Raspberry Pi Pico (#9231, after #7081's STM32): the node's program built by clang (in Node, as the
// browser's worker builds it) with its own main renamed and a caller's, run on rp2040js to the function's entry and its
// return: its result as AAPCS returns it (r0; r1:r0 a double's), each against JavaScript's own arithmetic; the globals it
// changed by their C names, the pins it changed (gpio_put's); its cycles, against a loop's of known length and
// busy_wait_us's time; a function that sleeps until SysTick (WFI); one that does not return stopped at the limit; errors;
// the MCP's try_it with a Pico's .c. No warnings but the program's own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildRp2040Try, tryRp2040Function } from '../core/try-c-rp2040.js';
import { nodeRp2040 } from '../core/bench-plan.js';
import { clangRun } from './stm32-lib.mjs';
import { scratchEnv } from './server-helpers.js';
import { rewrite } from './mcp-rewrite-helper.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-pico-'); await import('../server/rp2040-firmware.js'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MAIN = `#include "pico.h"
volatile uint32_t total;
uint8_t hits;
volatile uint32_t ticks;
int add(int a, int b) { total += a; hits++; return a + b; }
int16_t neg(int16_t x) { return -x; }
float sq(float x) { return x * x; }
double third(double x) { return x / 3; }
unsigned mix(unsigned a, uint8_t b) { return (a << 4) ^ b; }
void led(int on) { gpio_init(25); gpio_set_dir(25, GPIO_OUT); gpio_put(25, on); }
void spin(unsigned n) { __asm volatile ("1: subs %0, #1\\n bne 1b" : "+l" (n) : : "cc"); }
void wait(uint32_t us) { sleep_us(us); }
void SysTick_Handler(void) { ticks++; }
int doze(int n) {
  *(volatile uint32_t *) 0xE000E014 = 12499;
  *(volatile uint32_t *) 0xE000E018 = 0;
  *(volatile uint32_t *) 0xE000E010 = 7;
  while (ticks < (uint32_t) n) __asm volatile ("wfi");
  return ticks;
}
void forever(void) { for (;;) hits++; }
int main(void) {
  for (;;) add(1, 2);
}
`;
const NAMES = 'add, neg, sq, third, mix, led, spin, wait, SysTick_Handler, doze, forever';
const NODE = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'c', firmware: 'pico/build/pico.hex' };

/** The function `fn` of MAIN (or of `text`) tried with `args`. */
async function tryIt(fn, args, { text = MAIN, node = NODE, maxCycles } = {}) {
  const prog = nodeRp2040(node, ['pico/main.c']);
  const build = o => buildRp2040Try(node, prog, async () => text, clangRun, o.harness);
  return tryRp2040Function({ build, board: node.board, files: { 'main.c': text }, file: 'main.c', fn, args, ...(maxCycles ? { maxCycles } : {}) });
}

test('#9231 results as AAPCS returns them, against JavaScript\'s arithmetic; the globals and the pins it changed', { timeout: 300000 }, async () => {
  const add = await tryIt('add', [3, -5]);
  assert.deepEqual([add.returned, add.result, add.globals, add.pins, add.warnings], [true, -2, [{ name: 'total', before: 0, after: 3 }, { name: 'hits', before: 0, after: 1 }], [], []]);
  assert.deepEqual(add.lines, [`add(3, -5) returned -2 after ${add.cycles} cycle(s).`, 'Globals changed: total 0 → 3, hits 0 → 1.', 'Pins changed: none.']);
  assert.ok(add.cycles > 0 && add.cycles < 40, String(add.cycles));
  assert.equal((await tryIt('neg', [-32768])).result, -32768);   // (its 16 bits wrapped, as C's)
  assert.equal((await tryIt('sq', [0.1])).result, Math.fround(Math.fround(0.1) * Math.fround(0.1)));
  assert.equal((await tryIt('third', [1])).result, 1 / 3);   // (a double: r1:r0)
  assert.equal((await tryIt('mix', [0xfffffff, 0x1ff])).result, ((0xfffffff << 4) ^ 0xff) >>> 0);   // (a uint8_t's 0x1FF cut to 0xFF)
  for (const board of ['pico', 'pico-w']) {
    const led = await tryIt('led', [1], { node: { ...NODE, board } });
    assert.deepEqual([led.result, led.globals, led.lines[0], led.warnings], [null, [], `led(1) returned after ${led.cycles} cycle(s).`, []]);
    // (0 before: a pad's pull-down is on from its reset)
    if (board === 'pico') assert.equal(led.lines[2], 'Pins changed: GP25 0 → 1.');
  }
});

test('#9231 its cycles: a loop of n turns n times its turn\'s, busy_wait_us its microseconds at 125 MHz, a sleep\'s (WFI) counted; stopped at the limit', { timeout: 300000 }, async () => {
  // (the Cortex-M0+'s: SUBS 1 cycle, BNE taken 2: 3 a turn)
  const [a, b] = [await tryIt('spin', [100]), await tryIt('spin', [1100])];
  assert.equal(b.cycles - a.cycles, 3000);
  const w = await tryIt('wait', [200]);
  assert.ok(w.returned && Math.abs(w.cycles - 200 * 125) < 250, String(w.cycles));
  const d = await tryIt('doze', [3]);
  assert.deepEqual([d.returned, d.result, d.globals], [true, 3, [{ name: 'ticks', before: 0, after: 3 }]]);
  assert.ok(Math.abs((await tryIt('doze', [5])).cycles - d.cycles - 2 * 12500) < 20, String(d.cycles));   // (two periods more)
  const f = await tryIt('forever', [], { maxCycles: 700000 });
  assert.equal(f.returned, false);
  assert.match(f.lines[0], /^forever\(\) did not return within 70000\d cycles: stopped\.$/);
});

test('#9231 errors: no such function, the arguments\' count, a program that does not build or never calls it, a board not a Pico', { timeout: 120000 }, async () => {
  assert.deepEqual(await tryIt('nope', []), { error: `no function 'nope' of scalar parameters in main.c (its functions: ${NAMES})` });
  assert.deepEqual(await tryIt('add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  const bad = await tryIt('add', [1, 2], { text: MAIN.replace('return a + b;', 'return a + c;') });
  assert.match(bad.error, /^its program does not build: ERROR: pico\/main\.c:5:\d+: use of undeclared identifier 'c'/);
  const stuck = await tryIt('add', [1, 2], { text: `${MAIN}void SystemInit(void) { for (;;) { } }\n`, maxCycles: 20000 });
  assert.deepEqual(stuck, { error: 'its program did not reach the function within 20000 cycles' });
  assert.deepEqual(await tryRp2040Function({ build: null, board: 'arduino-uno', files: {}, file: 'main.c', fn: 'add' }), { error: 'a Raspberry Pi Pico\'s C function is tried on a Pico\'s node (not arduino-uno)' });
});

test('#9231 the MCP: try_it with a Pico\'s .c; the compiler\'s warning after its lines; its assembly\'s routines not yet, said', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
  const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
  await ok('set_device_languages', { languages: { python: 'c' } });
  await ok('new_project', { name: 'pt', board: 'pico' });
  await rewrite(ok, { project: 'pt', path: 'pico/main.c', text: MAIN });
  const r = await ok('try_it', { project: 'pt', file: 'pico/main.c', routine: 'add', arguments: [200, 100] });
  assert.deepEqual(r.text.split('\n').filter(l => !/^\[End of untrusted/.test(l)), [`add(200, 100) returned 300 after ${r.data.cycles} cycle(s).`, 'Globals changed: total 0 → 200, hits 0 → 1.', 'Pins changed: none.']);
  assert.deepEqual([r.data.node, r.data.result, r.data.returned, r.data.warnings], ['pico', 300, true, []]);
  // (nothing built in the project: its firmware is its Build's)
  assert.deepEqual((await P.fileTree('pt')).filter(f => /build|silinx_try/.test(f)), []);
  const e = await call('try_it', { project: 'pt', file: 'pico/main.c', routine: 'add', arguments: [1] });
  assert.deepEqual([e.isError, e.text], [true, 'try_it: add takes 2 argument(s) (int a, int b), not 1']);
  await P.writeFile('pt', 'pico/main.c', `#warning check me\n${MAIN}`);
  const w = await ok('try_it', { project: 'pt', file: 'pico/main.c', routine: 'neg', arguments: [5] });
  assert.deepEqual([w.data.result, w.data.warnings, w.text.split('\n')[3]], [-5, ['WARNING: pico/main.c:1:2: check me [-W#warnings]'], 'WARNING: pico/main.c:1:2: check me [-W#warnings]']);
  await P.writeFile('pt', 'pico/twice.s', '.syntax unified\n.thumb\n.global twice\n.thumb_func\ntwice: lsls r0, r0, #1\n bx lr\n');
  const s = await call('try_it', { project: 'pt', file: 'pico/twice.s', routine: 'twice', registers: { r0: 5 } });
  assert.deepEqual([s.isError, s.text], [true, 'try_it: pico/twice.s: a Raspberry Pi Pico\'s function is tried in its C (a .c file), not its assembly\'s routines yet']);
});

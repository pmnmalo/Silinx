// Try it a C function of an STM32 (#7081, #6576 for the Cortex-M boards): the caller generated in place of main()
// (stm32Harness), the node's program built by clang (@silinx/clang-arm in Node, as the browser's worker builds it) with
// its own main renamed, run on silinx-cortexm to the function's entry and its return: its result as AAPCS returns it
// (an int's, an int16_t's, a float's in r0, a double's in r1:r0, each against JavaScript's own arithmetic), the globals
// it changed by their C names, the pins it changed (LD2's PA5), its cycles; a function that does not return stopped at
// the limit; errors: no such function, the arguments' count, a program that does not build, not an STM32's board; the
// node's Try it (core/device-try.js: its main.c); the MCP's try_it with an STM32's .c and with its node.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stm32Harness, buildStm32Try, tryStm32Function, stm32Globals, isStm32Board } from '../core/try-c-stm32.js';
import { cFunctions } from '../core/try-c.js';
import { nodeStm32 } from '../core/bench-plan.js';
import { nodeTry } from '../core/device-try.js';
import { clangRun } from './stm32-lib.mjs';
import { scratchEnv } from './server-helpers.js';

const MAIN = `#include "stm32.h"
volatile uint32_t total;
uint8_t hits;
int add(int a, int b) { total += a; hits++; return a + b; }
int16_t neg(int16_t x) { return -x; }
float sq(float x) { return x * x; }
double half(double x) { return x / 3; }
unsigned mix(unsigned a, uint8_t b) { return (a << 4) ^ b; }
void led(int on) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;
  GPIOA->ODR = on ? GPIO_ODR_OD5 : 0;
}
void forever(void) { for (;;) hits++; }
int main(void) {
  for (;;) add(1, 2);
}
`;
const NODE = { id: 'nucleo', kind: 'mcu', board: 'nucleo-f401re', firmware: 'nucleo/nucleo.hex' };

/** The function `fn` of MAIN (or of `text`) tried with `args`. */
async function tryIt(fn, args, { text = MAIN, maxCycles } = {}) {
  const prog = nodeStm32(NODE, ['nucleo/main.c']);
  const build = o => buildStm32Try(NODE, prog, async () => text, clangRun, o.harness);
  return tryStm32Function({ build, board: 'nucleo-f401re', files: { 'main.c': text }, file: 'main.c', fn, args, ...(maxCycles ? { maxCycles } : {}) });
}

test('#7081 the caller: the function called by main() with its arguments cast, its result kept', () => {
  const f = cFunctions(MAIN, 'main.c');
  assert.deepEqual(f.map(x => x.name), ['add', 'neg', 'sq', 'half', 'mix', 'led', 'forever']);
  assert.equal(stm32Harness(f.find(x => x.name === 'add'), [3, -5]), ['// Silinx\'s Try it (#7081): the function called by the start-up code\'s main(), the program\'s own not run',
    '#include <stdint.h>', '#include <stdbool.h>', 'int add(int a, int b);', 'int main(void) { volatile int __silinx_r = add((int)(3LL), (int)(-5LL)); (void) __silinx_r; for (;;) ; }', ''].join('\n'));
  assert.match(stm32Harness(f.find(x => x.name === 'half'), [2.5]), /half\(\(double\)\(2\.5\)\)/);
  assert.match(stm32Harness(f.find(x => x.name === 'led'), [1]), /int main\(void\) \{ led\(\(int\)\(1LL\)\); for/);
  assert.deepEqual([isStm32Board('nucleo-f401re'), isStm32Board('bluepill'), isStm32Board('arduino-uno')], [true, true, false]);
});

test('#7081 results as AAPCS returns them, against JavaScript\'s arithmetic; the globals and the pins it changed; its cycles', { timeout: 300000 }, async () => {
  const add = await tryIt('add', [3, -5]);
  assert.deepEqual([add.returned, add.result, add.globals, add.pins, add.warnings], [true, -2, [{ name: 'total', before: 0, after: 3 }, { name: 'hits', before: 0, after: 1 }], [], []]);
  assert.deepEqual(add.lines, [`add(3, -5) returned -2 after ${add.cycles} cycle(s).`, 'Globals changed: total 0 → 3, hits 0 → 1.', 'Pins changed: none.']);
  assert.ok(add.cycles > 0 && add.cycles < 40, String(add.cycles));
  assert.equal((await tryIt('neg', [7])).result, -7);
  assert.equal((await tryIt('neg', [-32768])).result, -32768);   // (its 16 bits wrapped, as C's)
  assert.equal((await tryIt('sq', [1.5])).result, Math.fround(1.5 * 1.5));
  assert.equal((await tryIt('sq', [0.1])).result, Math.fround(Math.fround(0.1) * Math.fround(0.1)));
  assert.equal((await tryIt('half', [1])).result, 1 / 3);   // (a double: r1:r0)
  assert.equal((await tryIt('mix', [0xfffffff, 0x1ff])).result, ((0xfffffff << 4) ^ 0xff) >>> 0);   // (a uint8_t's 0x1FF cut to 0xFF)
  const led = await tryIt('led', [1]);
  assert.deepEqual([led.result, led.pins, led.lines[0]], [null, [{ pin: 'PA5', before: null, after: 1 }], `led(1) returned after ${led.cycles} cycle(s).`]);
  assert.equal(led.lines[2], 'Pins changed: PA5 z → 1.');
  // (one that does not return: stopped at the limit)
  const f = await tryIt('forever', [], { maxCycles: 2000 });
  assert.equal(f.returned, false);
  assert.match(f.lines[0], /^forever\(\) did not return within \d+ cycles: stopped\.$/);
});

test('#7081 errors: no such function, the arguments\' count, a program that does not build, a board not an STM32\'s', { timeout: 120000 }, async () => {
  assert.deepEqual(await tryIt('nope', []), { error: 'no function \'nope\' of scalar parameters in main.c (its functions: add, neg, sq, half, mix, led, forever)' });
  assert.deepEqual(await tryIt('add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  const bad = await tryIt('add', [1, 2], { text: MAIN.replace('return a + b;', 'return a + c;') });
  assert.match(bad.error, /^its program does not build: ERROR: nucleo\/main\.c:4:\d+: use of undeclared identifier 'c'/);
  assert.deepEqual(await tryStm32Function({ build: null, board: 'arduino-uno', files: {}, file: 'main.c', fn: 'add' }), { error: 'an STM32\'s C function is tried on an STM32\'s node (not arduino-uno)' });
});

test('#7081 the globals: the ELF\'s objects of 1 to 4 bytes in the SRAM; the node\'s Try it its main.c', { timeout: 120000 }, async () => {
  const prog = nodeStm32(NODE, ['nucleo/main.c']);
  const { stm32Harness: h } = await import('../core/try-c-stm32.js');
  const r = await buildStm32Try(NODE, prog, async () => MAIN, clangRun, h(cFunctions(MAIN, 'main.c')[0], [1, 2]));
  assert.equal(r.ok, true, r.log);
  const g = stm32Globals(r.elf, 96 * 1024);
  assert.deepEqual(g.filter(x => ['total', 'hits'].includes(x.name)).map(x => [x.name, x.size, x.addr >= 0x20000000]), [['total', 4, true], ['hits', 1, true]]);
  // (another processor's RAM: its base given, #9232)
  assert.deepEqual(stm32Globals(r.elf, 96 * 1024, 0x20000000), g);
  assert.deepEqual(stm32Globals(r.elf, 96 * 1024, 0x3fc80000), []);
  assert.deepEqual(nodeTry(NODE, ['nucleo/led.c', 'nucleo/main.c', 'nucleo/nucleo.hex'], {}), { file: 'nucleo/main.c', how: 'program' });
  assert.deepEqual(nodeTry(NODE, ['nucleo/led.c', 'nucleo/nucleo.hex'], {}), { file: 'nucleo/led.c', how: 'program' });
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-stm32-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7081 the MCP: try_it with an STM32\'s .c, and with its node; built by clang here, no trust asked', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
  assert.equal((await call('new_project', { name: 'st', board: 'nucleo-f401re' })).isError, false);
  await P.writeFile('st', 'nucleo/main.c', MAIN);
  const r = await call('try_it', { project: 'st', file: 'nucleo/main.c', routine: 'add', arguments: [200, 100] });
  assert.equal(r.isError, false, r.text);
  assert.deepEqual(r.text.split('\n').filter(l => !/^\[End of untrusted/.test(l)), [`add(200, 100) returned 300 after ${r.data.cycles} cycle(s).`, 'Globals changed: total 0 → 200, hits 0 → 1.', 'Pins changed: none.']);
  assert.deepEqual([r.data.node, r.data.result, r.data.returned, r.data.warnings], ['nucleo', 300, true, []]);
  const n = await call('try_it', { project: 'st', file: 'nucleo/main.c', routine: 'led', arguments: [1] });
  assert.equal(n.isError, false, n.text);
  assert.equal(n.text.split('\n')[2], 'Pins changed: PA5 z → 1.');
  const e = await call('try_it', { project: 'st', file: 'nucleo/main.c', routine: 'add', arguments: [1] });
  assert.deepEqual([e.isError, e.text], [true, 'try_it: add takes 2 argument(s) (int a, int b), not 1']);
  // (a warning of the compiler's: said after the lines)
  await P.writeFile('st', 'nucleo/main.c', `#warning check me\n${MAIN}`);
  const w = await call('try_it', { project: 'st', file: 'nucleo/main.c', routine: 'neg', arguments: [5] });
  assert.equal(w.isError, false, w.text);
  assert.deepEqual(w.data.warnings, ['WARNING: nucleo/main.c:1:2: check me [-W#warnings]']);
  assert.equal(w.text.split('\n')[3], 'WARNING: nucleo/main.c:1:2: check me [-W#warnings]');
});

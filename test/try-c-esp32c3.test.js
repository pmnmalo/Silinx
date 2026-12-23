// Try it a C function of an ESP32-C3 (#9232, after #9231's Pico): its node's program built by clang for the RISC-V with its own
// main renamed and a caller's, run on silinx-riscv to the function's entry and its return: its result by the calling
// convention (a0; a1:a0 a double's), each against JavaScript's own arithmetic; the globals and the pins it changed; its
// cycles, against a loop's of known length and busy_wait_us's time; one that does not return stopped at the limit; errors; on
// the local server, a project's file; the MCP's refusals; the file its Try it opens. The compiler's folder in SILINX_CLANG_RISCV
// (test/esp32c3-riscv-lib.mjs): what builds is skipped without. No warnings but the program's own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildEsp32c3Try, tryEsp32c3Function } from '../core/try-c-esp32c3.js';
import { nodeEsp32c3 } from '../core/bench-plan.js';
import { nodeTry } from '../core/device-try.js';
import { processorNodeId } from '../core/processor-board.js';
import { clangRunner } from '../server/stm32-device-build.js';
import { RISCV } from './esp32c3-riscv-lib.mjs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-esp32c3-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MAIN = `#include "silinx.h"
volatile uint32_t total;
uint8_t hits;
int add(int a, int b) { total += a; hits++; return a + b; }
int16_t neg(int16_t x) { return -x; }
float sq(float x) { return x * x; }
double third(double x) { return x / 3; }
unsigned mix(unsigned a, uint8_t b) { return (a << 4) ^ b; }
void led(int on) { gpio_init(2); gpio_set_dir(2, GPIO_OUT); gpio_put(2, on); }
void spin(unsigned n) { __asm volatile ("1: addi %0, %0, -1\\n bnez %0, 1b" : "+r" (n)); }
void wait(uint32_t us) { busy_wait_us(us); }
void forever(void) { for (;;) hits++; }
int main(void) {
  for (;;) add(1, 2);
}
`;
const NAMES = 'add, neg, sq, third, mix, led, spin, wait, forever';
const ID = processorNodeId('esp32-c3-devkitm'), FILE = `${ID}/main.c`;
const NODE = { id: ID, kind: 'mcu', board: 'esp32-c3-devkitm', lang: 'c', firmware: `${ID}/build/${ID}.hex` };
const skip = RISCV ? false : 'SILINX_CLANG_RISCV: no RISC-V compiler';
const run = RISCV && clangRunner(() => {}, { module: RISCV });

/** The function `fn` of MAIN (or of `text`) tried with `args`. */
const tryIt = (fn, args, { text = MAIN, maxCycles } = {}) => tryEsp32c3Function({
  build: o => buildEsp32c3Try(NODE, nodeEsp32c3(NODE, [FILE]), async () => text, run, o.harness),
  board: NODE.board, files: { 'main.c': text }, file: 'main.c', fn, args, ...(maxCycles ? { maxCycles } : {}) });

test('#9232 results by the calling convention, against JavaScript\'s arithmetic; the globals and the pins it changed', { skip, timeout: 300000 }, async () => {
  const add = await tryIt('add', [3, -5]);
  assert.deepEqual([add.returned, add.result, add.pins, add.warnings], [true, -2, [], []]);
  assert.deepEqual(add.globals.map(g => [g.name, g.before, g.after]).sort(), [['hits', 0, 1], ['total', 0, 3]]);
  assert.equal(add.lines[0], `add(3, -5) returned -2 after ${add.cycles} cycle(s).`);
  assert.equal(add.lines[2], 'Pins changed: none.');
  assert.ok(add.cycles > 0 && add.cycles < 40, String(add.cycles));
  assert.equal((await tryIt('neg', [-32768])).result, -32768);   // (its 16 bits wrapped, as C's)
  assert.equal((await tryIt('sq', [0.1])).result, Math.fround(Math.fround(0.1) * Math.fround(0.1)));
  assert.equal((await tryIt('third', [1])).result, 1 / 3);   // (a double: a1:a0)
  assert.equal((await tryIt('mix', [0xfffffff, 0x1ff])).result, ((0xfffffff << 4) ^ 0xff) >>> 0);   // (a uint8_t's 0x1FF cut to 0xFF)
  const led = await tryIt('led', [1]);
  assert.deepEqual([led.result, led.globals, led.warnings, led.pins.map(p => [p.pin, p.after])], [null, [], [], [['GPIO2', 1]]]);
});

test('#9232 its cycles: a loop of n turns n times its turn\'s, busy_wait_us its microseconds at 160 MHz; stopped at the limit', { skip, timeout: 300000 }, async () => {
  // (the emulator's: ADDI 1 cycle, BNEZ taken 3: 4 a turn)
  const [a, b] = [await tryIt('spin', [100]), await tryIt('spin', [1100])];
  assert.equal(b.cycles - a.cycles, 4000);
  const w = await tryIt('wait', [200]);
  assert.ok(w.returned && Math.abs(w.cycles - 200 * 160) < 400, String(w.cycles));
  const f = await tryIt('forever', [], { maxCycles: 700000 });
  assert.equal(f.returned, false);
  assert.match(f.lines[0], /^forever\(\) did not return within 70000\d cycles: stopped\.$/);
});

test('#9232 errors: no such function, the arguments\' count, a board not an ESP32-C3; the file its Try it opens', async () => {
  assert.deepEqual(await tryIt('nope', []), { error: `no function 'nope' of scalar parameters in main.c (its functions: ${NAMES})` });
  assert.deepEqual(await tryIt('add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  assert.deepEqual(await tryEsp32c3Function({ build: null, board: 'esp32-devkitc', files: {}, file: 'main.c', fn: 'add' }), { error: 'an ESP32-C3\'s C function is tried on an ESP32-C3\'s node (not esp32-devkitc)' });
  assert.deepEqual(nodeTry(NODE, [`${ID}/a.c`, FILE, `${ID}/main.py`]), { file: FILE, how: 'program' });
  assert.deepEqual(nodeTry({ ...NODE, lang: 'micropython', firmware: null }, [FILE, `${ID}/main.py`]), { file: `${ID}/main.py`, how: 'program' });
});

test('#9232 a program that does not build or never calls it', { skip, timeout: 120000 }, async () => {
  const bad = await tryIt('add', [1, 2], { text: MAIN.replace('return a + b;', 'return a + c;') });
  assert.match(bad.error, new RegExp(`^its program does not build: ERROR: ${FILE}:4:\\d+: use of undeclared identifier 'c'`));
  const stuck = await tryIt('add', [1, 2], { text: `${MAIN}void SystemInit(void) { for (;;) { } }\n`, maxCycles: 20000 });
  assert.deepEqual(stuck, { error: 'its program did not reach the function within 20000 cycles' });
});

test('#9232 on the local server: a project\'s file tried, the compiler\'s warning kept, nothing built in the project; the MCP\'s refusals', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { tryEsp32c3 } = await import('../server/esp32c3-try.js');
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result; return [r.isError, r.content[0].text]; };
  const ok = async (name, args) => { const [bad, text] = await call(name, args); assert.equal(bad, false, text); };
  await ok('set_device_languages', { languages: { python: 'c' } });
  await ok('new_project', { name: 'ct', board: NODE.board });
  await P.writeFile('ct', FILE, `#warning check me\n${MAIN}`);
  await P.writeFile('ct', `${ID}/twice.s`, '.globl twice\ntwice: slli a0, a0, 1\n ret\n');
  assert.deepEqual(await call('try_it', { project: 'ct', file: FILE, routine: 'add', arguments: [1] }), [true, 'try_it: add takes 2 argument(s) (int a, int b), not 1']);
  assert.deepEqual(await call('try_it', { project: 'ct', file: `${ID}/twice.s`, routine: 'twice', registers: { a0: 5 } }), [true, `try_it: ${ID}/twice.s: an ESP32-C3's function is tried in its C (a .c file), not its assembly's routines yet`]);
  await assert.rejects(tryEsp32c3('ct', { file: 'other/main.c', fn: 'add', args: [] }), { message: 'other/main.c is in the folder of no ESP32-C3 in C of the project \'ct\'' });
  if (!RISCV) return;   // (what follows builds)
  const r = await tryEsp32c3('ct', { file: FILE, fn: 'add', args: [200, 100], run });
  assert.deepEqual([r.node, r.result, r.returned, r.warnings], [ID, 300, true, [`WARNING: ${FILE}:1:2: check me [-W#warnings]`]]);
  assert.deepEqual((await P.fileTree('ct')).filter(f => /build|silinx_try/.test(f)), []);
});

// Try it a C function of an MSP430 (#7082, part: its runner; the editor's and the MCP's with the LaunchPads' nodes, #6648's
// phase 4b): the caller generated in place of main() (msp430Harness: the watchdog stopped), the program built by TI's
// msp430-elf-gcc in WebAssembly (@silinx/msp430-gcc, the local server's copy) with its own main renamed, run on
// silinx-msp430 to the function's entry and its return, on each device: its result as msp430-gcc returns it (an int's in
// R12, a long's in R13:R12, a float's, a double's in R15..R12, each against JavaScript's arithmetic), the globals it
// changed by their C names, the pins it changed (P1.0, LED1's), its cycles, the compiler's warning; the FR2433's pins
// locked until the program clears LOCKLPM5, as on the chip; a function that does not return stopped at the limit;
// errors: no such function, the arguments' count, a program that does not build, not an MSP430.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { msp430Harness, buildMsp430Try, tryMsp430Function, msp430Globals } from '../core/try-c-msp430.js';
import { cFunctions } from '../core/try-c.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
const { serverMsp430Gcc } = await import('../server/msp430-gcc.js');

const C = `#warning check me
#include <msp430.h>
#include <stdint.h>
volatile unsigned total;
uint8_t hits;
int add(int a, int b) { total += a; hits++; return a + b; }
long sum(long a, long b) { return a + b; }
float sq(float x) { return x * x; }
double third(double x) { return x / 3; }
void led(int on) {
#ifdef LOCKLPM5
  PM5CTL0 &= ~LOCKLPM5;
#endif
  P1DIR |= BIT0;
  if (on) P1OUT |= BIT0; else P1OUT &= ~BIT0;
}
void lockedLed(void) { P1DIR |= BIT0; P1OUT |= BIT0; }
void forever(void) { for (;;) hits++; }
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  for (;;) add(1, 2);
}
`;
const WARN = 'WARNING: main.c:1:2: #warning check me [-Wcpp]';

async function tryIt(device, fn, args, { text = C, maxCycles } = {}) {
  const gcc = await serverMsp430Gcc({ log: () => {} });
  const build = o => buildMsp430Try(gcc, { files: { 'main.c': text }, device, harness: o.harness });
  return tryMsp430Function({ build, device, files: { 'main.c': text }, file: 'main.c', fn, args, ...(maxCycles ? { maxCycles } : {}) });
}

test('#7082 the caller: the watchdog stopped, the function called by main() with its arguments cast, its result kept', () => {
  const f = cFunctions(C, 'main.c');
  assert.deepEqual(f.map(x => x.name), ['add', 'sum', 'sq', 'third', 'led', 'lockedLed', 'forever']);
  assert.equal(msp430Harness(f[0], [3, -5]), ['// Silinx\'s Try it (#7082): the function called by the start-up code\'s main(), the program\'s own not run',
    '#undef main', '#include <msp430.h>', '#include <stdint.h>', '#include <stdbool.h>', 'int add(int a, int b);',
    'int main(void) { WDTCTL = WDTPW | WDTHOLD; volatile int __silinx_r = add((int)(3LL), (int)(-5LL)); (void) __silinx_r; for (;;) ; }', ''].join('\n'));
  assert.match(msp430Harness(f.find(x => x.name === 'third'), [2.5]), /third\(\(double\)\(2\.5\)\)/);
});

test('#7082 results as msp430-gcc returns them, against JavaScript\'s arithmetic; the globals and the pins it changed; its cycles; the warning', { timeout: 300000 }, async () => {
  for (const device of ['msp430g2553', 'msp430fr2433']) {
    const add = await tryIt(device, 'add', [3, -5]);
    assert.deepEqual([add.returned, add.result, add.globals, add.pins, add.warnings], [true, -2, [{ name: 'hits', before: 0, after: 1 }, { name: 'total', before: 0, after: 3 }], [], [WARN]], device);
    assert.deepEqual(add.lines, [`add(3, -5) returned -2 after ${add.cycles} cycle(s).`, 'Globals changed: hits 0 → 1, total 0 → 3.', 'Pins changed: none.']);
    assert.ok(add.cycles > 0 && add.cycles < 40, `${device} ${add.cycles}`);
    assert.equal((await tryIt(device, 'add', [32767, 1])).result, -32768, device);   // (an int's 16 bits wrapped, as C's)
    assert.equal((await tryIt(device, 'sum', [100000, -300001])).result, -200001, device);
    assert.equal((await tryIt(device, 'sq', [0.1])).result, Math.fround(Math.fround(0.1) * Math.fround(0.1)), device);
    assert.equal((await tryIt(device, 'third', [1])).result, 1 / 3, device);   // (a double: 64 bits, R15..R12)
    const led = await tryIt(device, 'led', [1]);
    assert.deepEqual([led.result, led.pins, led.lines[0], led.lines[2]], [null, [{ pin: 'P1.0', before: null, after: 1 }], `led(1) returned after ${led.cycles} cycle(s).`, 'Pins changed: P1.0 z → 1.'], device);
    const f = await tryIt(device, 'forever', [], { maxCycles: 2000 });
    assert.equal(f.returned, false);
    assert.match(f.lines[0], /^forever\(\) did not return within \d+ cycles: stopped\.$/);
  }
  // (the FR2433's pins locked after its power-on until the program clears LOCKLPM5, as on the chip: none changed)
  const locked = await tryIt('msp430fr2433', 'lockedLed', []);
  assert.deepEqual([locked.returned, locked.pins], [true, []]);
  assert.deepEqual((await tryIt('msp430g2553', 'lockedLed', [])).pins, [{ pin: 'P1.0', before: null, after: 1 }]);
});

test('#7082 errors: no such function, the arguments\' count, a program that does not build, not an MSP430', { timeout: 120000 }, async () => {
  assert.deepEqual(await tryIt('msp430g2553', 'nope', []), { error: 'no function \'nope\' of scalar parameters in main.c (its functions: add, sum, sq, third, led, lockedLed, forever)' });
  assert.deepEqual(await tryIt('msp430g2553', 'add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  const bad = await tryIt('msp430g2553', 'add', [1, 2], { text: C.replace('return a + b;', 'return a + c;') });
  assert.match(bad.error, /^its program does not build: main\.c:6:\d+: error: 'c' undeclared/);
  assert.deepEqual(await tryMsp430Function({ build: null, device: 'stm32f401re', files: {}, file: 'main.c', fn: 'add' }), { error: 'an MSP430\'s C function is tried on an MSP430 (not stm32f401re)' });
});

test('#7082 the globals: the ELF\'s objects of 1 to 4 bytes in the device\'s RAM', { timeout: 120000 }, async () => {
  const gcc = await serverMsp430Gcc({ log: () => {} });
  for (const [device, lo] of [['msp430g2553', 0x200], ['msp430fr2433', 0x2000]]) {
    const r = await buildMsp430Try(gcc, { files: { 'main.c': C }, device, harness: msp430Harness(cFunctions(C, 'main.c')[0], [1, 2]) });
    assert.equal(r.ok, true, r.log);
    assert.deepEqual(msp430Globals(r.elf, device).map(g => [g.name, g.size, g.addr >= lo]).sort(), [['hits', 1, true], ['total', 2, true]], device);
  }
});

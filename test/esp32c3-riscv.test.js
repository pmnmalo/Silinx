// An ESP32-C3's C programs as RISC-V code (#9232, phase 3; test/esp32c3-riscv-lib.mjs): compiled with no warning, started
// by Silinx's startup and run on the emulated chip. Only with a compiler's folder in SILINX_CLANG_RISCV (skipped without:
// Silinx has no RISC-V compiler yet), which has test/esp32c3-library.test.js's programs run as RISC-V code too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stm32Messages } from '../core/stm32-compile.js';
import { ESP32C3_PART } from '../core/esp32c3-compile.js';
import { RISCV, buildRiscv, runRiscv } from './esp32c3-riscv-lib.mjs';

const options = { skip: RISCV ? false : 'SILINX_CLANG_RISCV: no RISC-V compiler' };
const STOP = '__asm volatile("ebreak"); return 0;';
const text = (bytes) => String.fromCharCode(...bytes);

for (const O of ['-O0', '-Og', '-Os', '-O2', '-O3']) test(`#9232 tables, .data, .bss, 64 bits and soft float, printed: ${O}`, options, async () => {
  const c = await runRiscv(`#include <stdio.h>
#include "silinx.h"
static const char *const names[] = { "zero", "one", "two" };
static int counts[4] = { 1, 2, 3, 4 }; static uint8_t zeros[100]; double d = 2.5;
volatile int64_t big = -1234567890123ll; volatile int k = 2;
static int pick(int n) { switch (n) { case 0: return 5; case 1: return 9; case 2: return 77; case 3: return 1; case 4: return 12; default: return -1; } }
int main(void) {
  int s = 0;
  stdio_init_all();
  for (int i = 0; i < 4; i++) s += counts[i];
  for (int i = 0; i < 100; i++) s += zeros[i];
  printf("%s %d %d %lld %d %.2f\\n", names[k], s, pick(k), (long long) (big / 1000), (int) (d * k), d);
  uart_tx_wait_blocking(uart0); ${STOP} }`, { flags: [O] });
  assert.deepEqual([c.output, c.messages(), text(c.sent[0])], ['', [], 'two 10 77 -1234567890 5 2.50\r\n']);
});

test('#9232 a handler in C: the interrupt a program raises itself, by the matrix, on interrupt 5', options, async () => {
  const c = await runRiscv(`#include "silinx.h"
volatile uint32_t n;
__attribute__((interrupt)) void Interrupt5_Handler(void) { REG(0x600C0028) = 0; n++; }
int main(void) {
  REG(INTERRUPT_BASE + 200) = 5; REG(INTERRUPT_BASE + 0x128) = 1; REG(INTERRUPT_BASE + 0x104) = 0x20;
  __asm volatile("csrsi mstatus, 8");
  REG(0x600C0028) = 1;
  while (!n) { }
  ${STOP} }`);
  assert.deepEqual([c.output, c.messages(), c.global('n')], ['', [], 1]);
});

test('#9232 malloc: the SRAM .bss leaves, NULL past it, the stack\'s 64 KB never given', options, async () => {
  const c = await runRiscv(`#include <stdlib.h>
#include "silinx.h"
uint32_t at, last, count, none;
int main(void) {
  for (char *p; (p = malloc(10000)); count++) { if (!count) at = (uint32_t) (uintptr_t) p; last = (uint32_t) (uintptr_t) p + 9999; *(volatile char *) p = 1; }
  none = malloc(400000) == NULL;
  ${STOP} }`);
  assert.deepEqual([c.output, c.messages(), c.global('none')], ['', [], 1]);
  assert.ok(c.global('at') >= c.global('last') - 0x50000 && c.global('last') < 0x3fcd0000, c.global('last').toString(16));
  assert.ok(c.global('count') >= 28 && c.global('count') <= 32, `${c.global('count')}`);
});

test('#9232 a program too big, and one with an error: said', options, async () => {
  const errors = async (source) => { let e; try { await buildRiscv(source); } catch (x) { e = x; } return e.message; };
  const big = stm32Messages(await errors('char big[400000] = { 1 }; int main(void) { return big[5]; }'), () => null, ESP32C3_PART).errors;
  assert.ok(big.length && big.every((m) => /^ERROR: the program does not fit in the ESP32-C3's SRAM \(its code and data, the stack's 64 KB kept\): \d+ bytes too many$/.test(m)), big.join('\n'));
  assert.match(await errors('int main(void) { return x; }'), /main\.c:1:\d+: error: use of undeclared identifier 'x'/);
});

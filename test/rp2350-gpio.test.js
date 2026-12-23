// The RP2350 part's pins, UARTs and timers (#7038, phase 2; packages/silinx-cortexm/src/rp2350-io.js, rp2350-sio.js,
// rp2350-uart.js, rp2350-timer.js, rp2350.js's pins): bare-metal programs compiled by LLVM (@silinx/clang-arm) for the
// Cortex-M33, the clocks set up as the Pico SDK does (150 MHz, a 1 µs tick), checked on the part's pins and against the
// RP2350 datasheet: GP25 driven by SIO only once its pad's isolation is cleared, toggled every 500 µs by TIMER0's
// count; GP15 by the GPIO coprocessor (MCRR, MRC); an unmodelled function said; an input with its pull-up, IE off
// reading 0, the GPIO interrupt (IO_IRQ_BANK0) on its edges; UART0's frames at 115200 baud on GP0 (decoded here, as a
// receiver samples them), received from GP1's frames and from a terminal with the receive timeout's interrupt; TIMER0's
// alarm interrupt at its count, TIMER1 counting clk_sys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build, boot, RP2350_H, drive, decodeUart } from './rp2350-lib.mjs';

const US = 1e6;   // ps
const changes = (soc, pin) => { const out = []; soc.onChange((p, value, t) => { if (p === pin) out.push({ t, value }); }); return out; };
const words = (soc, sym, n) => Array.from({ length: n }, (_, i) => soc.bus.read(soc.sym(sym) + 4 * i, 4));

test('#7038 GP25 by SIO (driven once its pad\'s ISO is cleared, toggled every 500 µs of TIMER0), GP15 by the GPIO coprocessor; an unmodelled function said', async () => {
  const c = `${RP2350_H}
uint32_t seen[2];
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0);
  REG(IO + 8 * 25 + 4) = 5;              /* SIO; the pad still isolated */
  REG(SIO + 0x38) = 1u << 25;            /* GPIO_OE_SET */
  REG(SIO + 0x18) = 1u << 25;            /* GPIO_OUT_SET: not on the pin yet */
  wait_us(100);
  REG(PADS + 4 + 4 * 25) = 0x16;         /* ISO cleared */
  for (int i = 0; i < 6; i++) { wait_us(500); REG(SIO + 0x28) = 1u << 25; }
  REG(CPACR) |= 3;                       /* CP0 */
  pin_function(15, 5, 0x16);
  __asm volatile ("mcrr p0, #4, %0, %1, c4" :: "r"(15), "r"(1));
  for (int i = 0; i < 4; i++) { __asm volatile ("mcrr p0, #4, %0, %1, c0" :: "r"(15), "r"(i & 1 ? 0 : 1)); wait_us(250); }
  __asm volatile ("mrc p0, #0, %0, c0, c0, #0\\n mrc p0, #0, %1, c0, c4, #0" : "=r"(seen[0]), "=r"(seen[1]));
  pin_function(16, 6, 0x16);             /* PIO0: not modelled */
  return 0;
}`;
  const soc = boot(await build({ c }));
  const gp25 = changes(soc, 'GP25'), gp15 = changes(soc, 'GP15');
  soc.runTo(10e3 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(gp25.map((e) => e.value), [1, 0, 1, 0, 1, 0, 1]);
  const gaps = gp25.slice(1).map((e, i) => (e.t - gp25[i].t) / US);
  for (const g of gaps) assert.ok(Math.abs(g - 500) < 0.2, `500 µs: ${g}`);
  assert.deepEqual(gp15.map((e) => e.value), [0, 1, 0, 1, 0]);
  for (const g of gp15.slice(2).map((e, i) => (e.t - gp15[i + 1].t) / US)) assert.ok(Math.abs(g - 250) < 0.2, `250 µs: ${g}`);
  assert.deepEqual(words(soc, 'seen', 2), [1 << 25, (1 << 25) | (1 << 15)]);
  assert.equal(soc.pinLevel('GP25'), 1, 'its last toggle');
  assert.deepEqual(soc.cpu.log.map((m) => m.message), ['GP16\'s function PIO0 is not modelled yet: the pin is not driven by it']);
});

test('#7038 an input: its pull-up, IE off reading 0, GPIO_IN by SIO and by the coprocessor; the GPIO interrupt on its edges', async () => {
  const c = `${RP2350_H}
volatile uint32_t edges, rising, seen[2];
void irq21_h(void) {
  uint32_t s = REG(IO + 0x278 + 4);      /* PROC0_INTS1 */
  REG(IO + 0x230 + 4) = s;               /* INTR1: the edges cleared */
  edges++;
  if (s & (8u << 24)) rising++;
}
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0);
  REG(CPACR) |= 3;
  pin_function(14, 5, 0x4a);             /* IE, PUE, SCHMITT */
  pin_function(13, 5, 0x0a);             /* PUE, IE off */
  wait_us(10);
  seen[0] = REG(SIO + 4);
  REG(IO + 0x230 + 4) = 0xcu << 24;      /* INTR1: the edge of its pad's release cleared */
  REG(IO + 0x248 + 4) = 0xcu << 24;      /* PROC0_INTE1: GP14's edges */
  REG(NVIC_ISER0) = 1u << 21;
  while (edges < 4) __asm volatile ("wfi");
  uint32_t in;
  __asm volatile ("mrc p0, #0, %0, c0, c8, #0" : "=r"(in));
  seen[1] = in;
  return 0;
}`;
  const soc = boot(await build({ c }));
  drive(soc, 'GP14', [{ t: 100 * US, value: 0 }, { t: 200 * US, value: 1 }, { t: 300 * US, value: 0 }, { t: 400 * US, value: 1 }]);
  soc.runTo(1000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'seen', 2), [1 << 14, 1 << 14]);
  assert.deepEqual([soc.bus.read(soc.sym('edges'), 4), soc.bus.read(soc.sym('rising'), 4)], [4, 2]);
  assert.equal(soc.pinLevel('GP13'), 1, 'pulled up, its input off');
  assert.deepEqual(soc.cpu.log, []);
});

test('#7038 UART0 at 115200 baud: "Hi\\n" as frames on GP0; characters from GP1\'s frames and from a terminal, with the receive timeout\'s interrupt', async () => {
  const c = `${RP2350_H}
volatile uint32_t got[8], n;
void irq33_h(void) { while (!(REG(UART0 + 0x18) & 0x10)) got[n++ & 7] = REG(UART0); }
int main(void) {
  clocks_init();
  unreset(B_IO_BANK0 | B_PADS_BANK0 | B_TIMER0 | B_UART0);
  pin_function(0, 2, 0x16);
  pin_function(1, 2, 0x4a);
  REG(UART0 + 0x24) = 81;                /* 150 MHz / (16 x 81.375): 115207 baud */
  REG(UART0 + 0x28) = 24;
  REG(UART0 + 0x2c) = 0x70;              /* 8N1, the FIFOs */
  REG(UART0 + 0x30) = 0x301;             /* UARTEN, TXE, RXE */
  for (const char *s = "Hi\\n"; *s; s++) { while (REG(UART0 + 0x18) & 0x20) {} REG(UART0) = (uint8_t)*s; }
  REG(UART0 + 0x38) = (1u << 4) | (1u << 6);   /* RXIM, RTIM */
  REG(NVIC_ISER0 + 4) = 1u << 1;         /* IRQ 33 */
  while (n < 3) __asm volatile ("wfi");
  return 0;
}`;
  const soc = boot(await build({ c }));
  const gp0 = changes(soc, 'GP0'), sent = [];
  soc.uarts[0].onTransmit((byte, t) => sent.push({ byte, t }));
  const bit = 16 * (81 + 24 / 64) / 150e6 * 1e12;
  const frame = (byte, t0) => [{ t: t0, value: 0 }, ...Array.from({ length: 8 }, (_, k) => ({ t: t0 + (k + 1) * bit, value: (byte >>> k) & 1 })), { t: t0 + 9 * bit, value: 1 }];
  soc.runTo(1000 * US);
  drive(soc, 'GP1', [...frame(0x41, 1000 * US), ...frame(0x42, 1000 * US + 10 * bit)]);
  soc.uarts[0].receive(0x43);
  soc.runTo(3000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const decoded = decodeUart(gp0, bit);
  assert.deepEqual(decoded.map((d) => [d.byte, d.stop]), [[0x48, 1], [0x69, 1], [0x0a, 1]]);
  assert.deepEqual(sent.map((s) => s.byte), [0x48, 0x69, 0x0a]);
  for (let i = 1; i < 3; i++) assert.ok(Math.abs(decoded[i].t - decoded[i - 1].t - 10 * bit) < 1e4, 'back to back from the FIFO');
  assert.deepEqual(words(soc, 'got', 3), [0x41, 0x42, 0x43]);
  assert.deepEqual(soc.cpu.log, []);
});

test('#7038 TIMER0\'s alarm: its interrupt at its count, disarmed; TIMER1 counting clk_sys (SOURCE); TIMELR latching TIMEHR', async () => {
  const c = `${RP2350_H}
volatile uint32_t fired, at, seen[5];
void irq0_h(void) { REG(TIMER0 + 0x3c) = 1; at = REG(TIMER0 + 0x28); fired++; }
int main(void) {
  clocks_init();
  unreset(B_TIMER0 | B_TIMER1);
  REG(TIMER0 + 0x40) = 1;                /* INTE: ALARM0 */
  REG(NVIC_ISER0) = 1;
  uint32_t target = now_us() + 1000;
  REG(TIMER0 + 0x10) = target;
  seen[0] = REG(TIMER0 + 0x20);
  while (!fired) __asm volatile ("wfi");
  seen[1] = target;
  seen[2] = REG(TIMER0 + 0x20);
  REG(TIMER1 + 0x38) = 1;                /* SOURCE: clk_sys */
  uint32_t a = REG(TIMER1 + 0x28);
  wait_us(10);
  seen[3] = REG(TIMER1 + 0x28) - a;
  REG(TIMER0 + 4) = 0xfffffff0u; REG(TIMER0) = 7;   /* TIMELW, TIMEHW */
  (void)REG(TIMER0 + 0xc);
  seen[4] = REG(TIMER0 + 8);
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.runTo(3000 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  const seen = words(soc, 'seen', 5);
  assert.deepEqual([seen[0], seen[2], seen[4]], [1, 0, 7]);
  assert.equal(soc.bus.read(soc.sym('at'), 4), seen[1], 'the interrupt at the alarm\'s count');
  assert.ok(seen[3] > 9 * 150 && seen[3] <= 11 * 150, `10 µs (within a tick) of clk_sys: ${seen[3]}`);
  assert.deepEqual(soc.cpu.log, []);
});

test('#9829 regression: core 1 reset by the PSM (the SDK\'s multicore_reset_core1): its boot ROM\'s 0 in SIO\'s FIFO, once; nothing said', async () => {
  const c = `${RP2350_H}
uint32_t seen[5];
int main(void) {
  clocks_init();
  seen[0] = REG(SIO + 0x50) & 1;          /* FIFO_ST's VLD: nothing yet */
  REG(0x40018000 + 0x2004) = 1u << 24;    /* PSM's FRCE_OFF, its SET alias: PROC1 */
  while (!(REG(0x40018000 + 4) & (1u << 24))) ;
  seen[1] = REG(SIO + 0x50) & 1;
  REG(0x40018000 + 0x3004) = 1u << 24;    /* its CLR alias */
  while (!(REG(SIO + 0x50) & 1)) ;
  seen[2] = 1;
  seen[3] = REG(SIO + 0x58);              /* FIFO_RD */
  seen[4] = REG(SIO + 0x50) & 1;
  return 0;
}`;
  const soc = boot(await build({ c }));
  soc.runTo(10e3 * US);
  assert.equal(soc.cpu.halted?.pc, soc.sym('halt') & ~1);
  assert.deepEqual(words(soc, 'seen', 5), [0, 0, 1, 0, 0]);
  assert.deepEqual(soc.cpu.log.map((m) => m.message), []);
  // (the part's reboot, core 1 forced off or its word not read yet: the PSM's registers cleared, the FIFO empty)
  const PSM_OFF = 0x40018004, FIFO_ST = 0xd0000050;
  soc.bus.write(PSM_OFF, 4, 1 << 24);
  soc.reboot('watchdog', 2);
  assert.deepEqual([soc.bus.read(PSM_OFF, 4), soc.bus.read(FIFO_ST, 4)], [0, 2]);
  soc.bus.write(PSM_OFF, 4, 1 << 24);
  soc.bus.write(PSM_OFF, 4, 0);
  assert.equal(soc.bus.read(FIFO_ST, 4), 3);
  soc.reboot('rom');
  assert.equal(soc.bus.read(FIFO_ST, 4), 2);
});

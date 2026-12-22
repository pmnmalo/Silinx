// Test helper (not a test file): the ESP32-C3's tests' harness (#9232, phase 2; test/esp32c3-*.test.js): a program of
// test/riscv-asm.mjs in the chip's SRAM (packages/silinx-riscv/src/esp32c3.js), its registers by the manual's names.
import { Esp32c3, Esp32c3Node, IRAM } from '../packages/silinx-riscv/src/index.js';
import { assemble } from './riscv-asm.mjs';

export const US = 1e6, MS = 1e9;   // ps

/** The registers' addresses (Espressif's Technical Reference Manual, version 1.4), and DATA, a free part of the SRAM. */
export const REGS = {
  DATA: 0x3fc90000,
  GPIO_OUT: 0x60004004, GPIO_OUT_W1TS: 0x60004008, GPIO_OUT_W1TC: 0x6000400c, GPIO_ENABLE: 0x60004020, GPIO_ENABLE_W1TS: 0x60004024, GPIO_ENABLE_W1TC: 0x60004028,
  GPIO_IN: 0x6000403c, GPIO_STATUS: 0x60004044, GPIO_STATUS_W1TC: 0x6000404c, GPIO_PIN0: 0x60004074, GPIO_FUNC0_IN_SEL: 0x60004154, GPIO_FUNC0_OUT_SEL: 0x60004554,
  IO_MUX_GPIO0: 0x60009004,
  UART0: 0x60000000, UART1: 0x60010000,
  SYSTIMER: 0x60023000, SYSTEM: 0x600c0000, INTERRUPT: 0x600c2000, TIMG0: 0x6001f000, TIMG1: 0x60020000, RTC_CNTL: 0x60008000,
};

/** What a program does first: the watchdogs off (the RTC's, the super watchdog's by its automatic feed, MWDT0). */
export const NO_WATCHDOGS = `li t0, RTC_CNTL
  li t1, 0x50D83AA1
  sw t1, 0xa8(t0)
  sw zero, 0x90(t0)
  li t1, 0x8F1D312A
  sw t1, 0xb0(t0)
  lw t1, 0xac(t0)
  li t2, 0x80000000
  or t1, t1, t2
  sw t1, 0xac(t0)
  li t0, TIMG0
  sw zero, 0x48(t0)
`;

/** The CPU at 160 MHz. */
export const FAST = 'li t0, SYSTEM\n li t1, 0xd\n sw t1, 8(t0)\n li t1, 0x401\n sw t1, 0x58(t0)\n';

const defines = Object.fromEntries(Object.entries(REGS).map(([n, a]) => [n, `0x${a.toString(16)}`]));

/** The program `source` as an image, and its symbols. */
export function image(source) {
  const { bytes, symbols } = assemble(source, { base: IRAM, defines });
  return { entry: IRAM, segments: [{ address: IRAM, data: bytes }], symbols };
}

/** The chip with the program `source` loaded; an EBREAK stops it. sym(name) a symbol's address; word(address). */
export function chip(source) {
  const c = new Esp32c3(), im = image(source);
  c.cpu.debug = true;
  c.load(im);
  c.sym = (n) => im.symbols.get(n);
  c.word = (a) => c.bus.read(a, 4);
  c.changes = [];
  c.gpio.onChange((pin, value, t) => c.changes.push([pin, value, t]));
  c.messages = () => c.cpu.log.map((m) => m.message);
  return c;
}

/** The program run to its EBREAK (in `limit` ps at most); the chip. */
export function run(source, limit = 100 * MS) {
  const c = chip(source);
  c.runTo(limit);
  if (!c.cpu.halted) throw new Error(`no EBREAK in ${limit} ps: pc 0x${c.cpu.pc.toString(16)}, ${c.messages().join('; ')}`);
  return c;
}

/** The program as a node of a System. */
export const node = (source) => new Esp32c3Node({ image: image(source) });

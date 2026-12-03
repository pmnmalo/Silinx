// Test helper (not a test file): the RP2350 part's tests' harness (#7038, test/rp2350-*.test.js). Programs in C and
// assembly are compiled by @silinx/clang-arm (LLVM's clang and ld.lld in WebAssembly, independent of the emulator) for
// the Cortex-M33 (thumbv8m.main, the FPv5-SP's hard-float ABI), linked for the RP2350's flash (XIP at 0x10000000) and
// SRAM, with the vector table at the flash's start and the Pico SDK's smallest IMAGE_DEF block after it (an ARM Secure
// executable for the RP2350: the boot ROM's), made into a UF2 file as picotool makes one, and booted by the part.
import { commands } from '@silinx/clang-arm';
import { readElf } from '../packages/silinx-cortexm/src/image.js';
import { createRp2350 } from '../packages/silinx-cortexm/src/rp2350.js';
import { UF2_FAMILY } from '../packages/silinx-cortexm/src/uf2.js';

const LINK = `ENTRY(reset)
MEMORY { FLASH (rx) : ORIGIN = 0x10000000, LENGTH = 4M
  RAM (rwx) : ORIGIN = 0x20000000, LENGTH = 512K }
SECTIONS {
  .text : { KEEP(*(.vectors)) KEEP(*(.image_def)) *(.text*) *(.rodata*) } > FLASH
  .data : { __data = .; *(.data*) __edata = .; } > RAM AT > FLASH
  __data_lma = LOADADDR(.data);
  .bss (NOLOAD) : { __bss = .; *(.bss*) *(COMMON) __ebss = .; } > RAM
  __stack = 0x20082000;
}
`;

/** The start: the vector table (its 52 IRQs' handlers weak, a default that halts), the IMAGE_DEF block, a reset that
 *  copies .data, clears .bss and calls main, then halts at `halt` (BKPT #0). */
export const START = `
  .syntax unified
  .thumb
  .section .vectors, "a"
  .word __stack
  .word reset
  .word nmi_h, hard_h, 0, 0, 0, 0, 0, 0, 0, svc_h, 0, 0, pendsv_h, systick_h
${Array.from({ length: 52 }, (_, i) => `  .word irq${i}_h`).join('\n')}
${['nmi_h', 'hard_h', 'svc_h', 'pendsv_h', 'systick_h', ...Array.from({ length: 52 }, (_, i) => `irq${i}_h`)].map((h) => `  .weak ${h}\n  .thumb_set ${h}, unexpected`).join('\n')}
  .section .image_def, "a"
  .word 0xffffded3, 0x10210142, 0x000001ff, 0x00000000, 0xab123579
  .text
  .thumb_func
  .global reset
reset:
  ldr r0, =__data_lma
  ldr r1, =__data
  ldr r2, =__edata
1: cmp r1, r2
  bhs 2f
  ldr r3, [r0], #4
  str r3, [r1], #4
  b 1b
2: ldr r1, =__bss
  ldr r2, =__ebss
  movs r3, #0
3: cmp r1, r2
  bhs 4f
  str r3, [r1], #4
  b 3b
4: bl main
  .thumb_func
  .global halt
halt:
  bkpt #0
  .thumb_func
unexpected:
  mrs r0, ipsr
  bkpt #2
  .ltorg
`;

const cache = new Map();

/** The ELF of C `c` and assembly `asm` (START linked first). Cached. */
export async function build({ c = '', asm = '', cflags = ['-O2'] } = {}) {
  const key = JSON.stringify([c, asm, cflags]);
  if (cache.has(key)) return cache.get(key);
  const files = { 'link.ld': LINK, 'start.s': START, 'a.s': `.syntax unified\n.thumb\n${asm}\n`, 'b.c': c };
  let errors = '';
  const io = { stdout: () => {}, stderr: (b) => { if (b) errors += new TextDecoder().decode(b); } };
  const target = ['--target=thumbv8m.main-none-eabi', '-mcpu=cortex-m33', '-mfloat-abi=hard', '-mfpu=fpv5-sp-d16'];
  const objects = [];
  const cc = async (src, obj, extra = []) => {
    try { files[obj] = (await commands.clang([...target, ...extra, '-c', src, '-o', obj], files, io))[obj]; } catch { throw new Error(`clang ${src}: ${errors}`); }
    objects.push(obj);
  };
  await cc('start.s', 'start.o');
  if (asm) await cc('a.s', 'a.o');
  if (c) await cc('b.c', 'b.o', [...cflags, '-ffreestanding', '-fno-builtin', '-Wall', '-Werror', '-Wno-unused-function']);
  let elf;
  try { elf = (await commands['ld.lld'](['-T', 'link.ld', ...objects, '-o', 'a.elf'], files, io))['a.elf']; } catch { throw new Error(`ld.lld: ${errors}`); }
  cache.set(key, elf);
  return elf;
}

/** An image's segments as a UF2 file, as picotool writes one for the RP2350: 256-byte payloads of the family
 *  rp2350-arm-s, after a first block of the family `absolute` at 0x10ffff00 marked "RP2 ignore block" (the RP2350-E10
 *  erratum's). */
export function toUf2(segments, { family = UF2_FAMILY.rp2350ArmS, errata = true } = {}) {
  const pages = [];
  for (const s of segments) for (let o = 0; o < s.bytes.length; o += 256) pages.push({ address: s.address + o, bytes: s.bytes.subarray(o, o + 256) });
  const blocks = (errata ? [{ address: 0x10ffff00, bytes: new Uint8Array(256).fill(0xef), family: UF2_FAMILY.absolute, ignore: true }] : [])
    .concat(pages.map((p) => ({ ...p, family })));
  const out = new Uint8Array(512 * blocks.length);
  const view = new DataView(out.buffer);
  blocks.forEach((b, i) => {
    const o = 512 * i;
    const [n, count] = b.ignore ? [0, 2] : [i - (errata ? 1 : 0), pages.length];
    for (const [k, v] of [[0, 0x0a324655], [4, 0x9e5d5157], [8, b.ignore ? 0xa000 : 0x2000], [12, b.address], [16, b.bytes.length], [20, n], [24, count], [28, b.family], [508, 0x0ab16f30]]) view.setUint32(o + k, v, true);
    out.set(b.bytes, o + 32);
    if (b.ignore) view.setUint32(o + 32 + 256, 0x9957e304, true);
  });
  return out;
}

/** A booted RP2350 of the ELF (its UF2 loaded as the boot ROM's drive would), with sym(name). */
export function boot(elf, options = {}) {
  const image = readElf(elf);
  const soc = createRp2350(options);
  soc.loadUf2(toUf2(image.segments));
  soc.sym = (name) => {
    const s = image.symbols.get(name);
    if (!s) throw new Error(`no symbol ${name}`);
    return s.value;
  };
  return soc;
}

/** The test programs' C header: the registers (the Pico SDK's addresses, written here), the clocks set up as the SDK's
 *  runtime_init_clocks does (XOSC 12 MHz, PLL_SYS 1500 MHz / 5 / 2 = 150 MHz, clk_sys from it, clk_peri = clk_sys,
 *  every tick generator 1 µs), blocks out of reset, a pin given to SIO or a function, a wait on TIMER0. */
export const RP2350_H = `
#include <stdint.h>
#define REG(a) (*(volatile uint32_t *)(a))
#define XOR(a) REG((a) + 0x1000)
#define SET(a) REG((a) + 0x2000)
#define CLR(a) REG((a) + 0x3000)
#define RESETS 0x40020000u
#define CLOCKS 0x40010000u
#define XOSC 0x40048000u
#define PLL_SYS 0x40050000u
#define TICKS 0x40108000u
#define IO 0x40028000u
#define PADS 0x40038000u
#define SIO 0xd0000000u
#define TIMER0 0x400b0000u
#define TIMER1 0x400b8000u
#define UART0 0x40070000u
#define WATCHDOG 0x400d8000u
#define NVIC_ISER0 0xe000e100u
#define CPACR 0xe000ed88u
#define B_IO_BANK0 (1u << 6)
#define B_PADS_BANK0 (1u << 9)
#define B_PLL_SYS (1u << 14)
#define B_TIMER0 (1u << 23)
#define B_TIMER1 (1u << 24)
#define B_UART0 (1u << 26)
static inline void unreset(uint32_t bits) { CLR(RESETS) = bits; while ((REG(RESETS + 8) & bits) != bits) {} }
static inline void clocks_init(void) {
  REG(XOSC) = (0xfabu << 12) | 0xaa0;
  while (!(REG(XOSC + 4) & (1u << 31))) {}
  REG(CLOCKS + 0x30) = 2;                       /* clk_ref: XOSC */
  while (REG(CLOCKS + 0x38) != (1u << 2)) {}
  unreset(B_PLL_SYS);
  REG(PLL_SYS) = 1;                             /* REFDIV 1 */
  REG(PLL_SYS + 8) = 125;                       /* VCO 12 MHz x 125 */
  CLR(PLL_SYS + 4) = 0x21;                      /* PD, VCOPD off */
  while (!(REG(PLL_SYS) & (1u << 31))) {}
  REG(PLL_SYS + 0xc) = (5u << 16) | (2u << 12); /* 1500 / 5 / 2 */
  CLR(PLL_SYS + 4) = 0x08;                      /* POSTDIVPD off */
  REG(CLOCKS + 0x3c) = 1;                       /* clk_sys: the aux mux, PLL_SYS */
  while (REG(CLOCKS + 0x44) != 2u) {}
  REG(CLOCKS + 0x48) = 1u << 11;                /* clk_peri: clk_sys, enabled */
  for (int i = 0; i < 6; i++) { REG(TICKS + 12 * i + 4) = 12; REG(TICKS + 12 * i) = 1; }
}
static inline void pin_function(int n, uint32_t f, uint32_t pad) { REG(PADS + 4 + 4 * n) = pad; REG(IO + 8 * n + 4) = f; }
static inline uint32_t now_us(void) { return REG(TIMER0 + 0x28); }
static inline void wait_us(uint32_t us) { uint32_t t = now_us(); while (now_us() - t < us) {} }
`;

/** Drives `pin` of the part from outside with `events` ([{ t (ps), value }], in order), running it between them. */
export function drive(soc, pin, events) {
  for (const e of events) { soc.runTo(e.t); soc.setInput(pin, e.value); }
}

/** The bytes a UART line's changes carry (8N1 at `bitPs`): each frame sampled at its bits' middles, as a receiver
 *  does. */
export function decodeUart(changes, bitPs) {
  const level = (t) => { let v = 1; for (const c of changes) { if (c.t > t) break; v = c.value; } return v; };
  const bytes = [];
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i];
    if (c.value !== 0 || (bytes.length && c.t < bytes.at(-1).end)) continue;
    let b = 0;
    for (let k = 0; k < 8; k++) b |= level(c.t + (1.5 + k) * bitPs) << k;
    bytes.push({ byte: b, t: c.t, stop: level(c.t + 9.5 * bitPs), end: c.t + 9.6 * bitPs });
  }
  return bytes;
}

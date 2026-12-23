// Test helper (not a test file): a C program for the RA4M1 (#10124) built by @silinx/clang-arm with a start-up, a linker
// script and the registers' addresses of its own, and run on the emulator (packages/silinx-cortexm/src/ra4m1.js).
import { clangRun } from './stm32-lib.mjs';
import { createRa4m1, readElf } from '../packages/silinx-cortexm/src/index.js';

const HEAD = String.raw`
#include <stdint.h>
#define R32(a) (*(volatile uint32_t *)(a))
#define R16(a) (*(volatile uint16_t *)(a))
#define R8(a) (*(volatile uint8_t *)(a))
#define SCKDIVCR R32(0x4001E020)
#define SCKSCR R8(0x4001E026)
#define MEMWAIT R8(0x4001E031)
#define OPCCR R8(0x4001E0A0)
#define PRCR R16(0x4001E3FE)
#define MSTPCRB R32(0x40047000)
#define MSTPCRD R32(0x40047008)
#define PCNTR1(p) R32(0x40040000 + 0x20 * (p))
#define PCNTR2(p) R32(0x40040004 + 0x20 * (p))
#define PCNTR3(p) R32(0x40040008 + 0x20 * (p))
#define PFS(p, n) R32(0x40040800 + 0x40 * (p) + 4 * (n))
#define PWPR R8(0x40040D03)
#define IELSR(n) R32(0x40006300 + 4 * (n))
#define ISER R32(0xE000E100)
#define AGT(n, o) (0x40084000 + 0x100 * (n) + (o))
#define SCI2(o) R8(0x40070040 + (o))
static inline void clock48(void) { PRCR = 0xA503; OPCCR = 0; MEMWAIT = 1; SCKDIVCR = 0x10010100; SCKSCR = 0; PRCR = 0xA500; }
static inline void pfs(void) { PWPR = 0; PWPR = 0x40; }
`;
const START = String.raw`#include <stdint.h>
extern uint32_t _stack;
int main(void);
void irq0(void) __attribute__((weak, alias("spin")));
void irq1(void) __attribute__((weak, alias("spin")));
void spin(void) { for (;;) { } }
void reset(void) { main(); __asm__("bkpt"); for (;;) { } }
__attribute__((section(".vectors"), used)) const void *const vectors[] = { &_stack, reset, spin, spin, spin, spin, spin, 0, 0, 0, 0, spin, spin, 0, spin, spin, irq0, irq1 };
__attribute__((section(".option"), used)) const uint32_t ofs1 = 0xFFFFCEFF;   /* HOCO on, 48 MHz */
`;
const LD = `ENTRY(reset)
SECTIONS {
  .vectors 0 : { KEEP(*(.vectors)) }
  .option 0x404 : { KEEP(*(.option)) }
  .text 0x500 : { *(.text .text.*) *(.rodata .rodata.*) }
  .bss 0x20000000 (NOLOAD) : { *(.data .data.*) *(.bss .bss.*) }
  _stack = 0x20008000;
  /DISCARD/ : { *(.ARM.exidx*) }
}`;

/** The program's ELF read (image.js readElf). */
export async function buildRa(source) {
  let tree = { 'main.c': HEAD + source, 'start.c': START, 'ra.ld': LD };
  for (const [tool, args] of [
    ...['main', 'start'].map((f) => ['clang', ['--target=thumbv7em-none-eabi', '-mcpu=cortex-m4', '-O1', '-ffreestanding', '-fno-builtin', '-Wall', '-Wno-unused-function', '-c', `${f}.c`, '-o', `${f}.o`]]),
    ['ld.lld', ['-T', 'ra.ld', 'main.o', 'start.o', '-o', 'main.elf']],
  ]) {
    const r = await clangRun(tool, args, tree);
    if (!r.ok || r.output) throw new Error(`${tool}: ${r.output}`);
    tree = r.tree;
  }
  return readElf(tree['main.elf']);
}

/** The program loaded in an RA4M1, at its reset. */
export async function runRa(source, options) {
  const soc = createRa4m1(options);
  soc.load(await buildRa(source));
  return soc;
}

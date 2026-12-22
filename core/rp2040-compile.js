// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A C program of the Raspberry Pi Pico compiled (#9231, phase 2): what its build needs besides the compiler, as an STM32's
// (core/stm32-compile.js, whose clang build runs it: core/stm32-clang.js stm32ClangBuild, @silinx/clang-arm's Cortex-M0+
// multilib, thumb/v6-m/nofp, picolibc and compiler-rt): Silinx's files of the build (silinx/: rp2040.h, pico.h and pico.c,
// core/rp2040-header.js; the startup with boot2 and the vector table; system.c, the clocks; the linker script), the
// program's files, the ELF checked (its image in the flash, boot2 and its CRC first, the vector table after it, its size
// in the flash and the SRAM) and the image as a UF2 file (core/rp2040-uf2.js), as its board's RPI-RP2 drive takes it.
//
// The program as the Pico SDK's makes it: the flash at 0x10000000, boot2's 256 bytes first (core/rp2040-boot2.js), then
// the vector table (0x10000100), its handlers weak aliases of Default_Handler that a program's own replace by their CMSIS
// names (SysTick_Handler, TIMER_IRQ_0_IRQHandler…); Reset_Handler copies .data from the flash, zeroes .bss, calls
// SystemInit (clk_sys and clk_peri 125 MHz from the 12 MHz crystal, the timer's microsecond), then main. A startup.c or
// startup.s of the user's replaces Silinx's, a .ld its linker script. Isomorphic ES module, no DOM.
import { boot2Bytes, crc32Mpeg2 } from './rp2040-boot2.js';
import { RP2040_H, PICO_H, PICO_C } from './rp2040-header.js';
import { writeUf2, UF2_FAMILIES } from './rp2040-uf2.js';
import { readElf, readHex } from '../packages/silinx-cortexm/src/image.js';

/** The stack's room the linker keeps at the SRAM's top (the program's .data and .bss below it): 2 KB. */
const RP2040_STACK = 0x800;
const FLASH = 0x10000000, SRAM = 0x20000000, VECTORS = FLASH + 0x100;
/** The options of a C file and of an assembly file (clang's and gcc's): the core's, then as an STM32's. */
const RP2040_CFLAGS = ['-O2', '-g', '-Wall', '-ffreestanding', '-ffunction-sections', '-fdata-sections', '-Isilinx', '-Isrc'];

/** The chips: { id, name, core, target (clang's), cflags, libdir (clang-arm's multilib), hz (clk_sys as SystemInit sets
 *  it), flash (the board's: the Pico's 2 MB), sram (its 264 KB, the striped banks and SCRATCH_X/Y), irqs, family (its
 *  UF2's) }. */
export const RP2040_PARTS = {
  rp2040: {
    id: 'rp2040', name: 'RP2040', core: 'cortex-m0plus', target: 'thumbv6m-none-eabi', cflags: ['-mcpu=cortex-m0plus', '-mthumb', '-mfloat-abi=soft'],
    libdir: '/usr/arm-none-eabi/lib/thumb/v6-m/nofp', hz: 125000000, flash: 2 * 1024 * 1024, sram: 264 * 1024, family: UF2_FAMILIES.rp2040,
    irqs: ['TIMER_IRQ_0', 'TIMER_IRQ_1', 'TIMER_IRQ_2', 'TIMER_IRQ_3', 'PWM_IRQ_WRAP', 'USBCTRL_IRQ', 'XIP_IRQ', 'PIO0_IRQ_0', 'PIO0_IRQ_1',
      'PIO1_IRQ_0', 'PIO1_IRQ_1', 'DMA_IRQ_0', 'DMA_IRQ_1', 'IO_IRQ_BANK0', 'IO_IRQ_QSPI', 'SIO_IRQ_PROC0', 'SIO_IRQ_PROC1', 'CLOCKS_IRQ',
      'SPI0_IRQ', 'SPI1_IRQ', 'UART0_IRQ', 'UART1_IRQ', 'ADC_IRQ_FIFO', 'I2C0_IRQ', 'I2C1_IRQ', 'RTC_IRQ'],
  },
};
/** A chip by its id, or null. */
const rp2040Part = (id) => RP2040_PARTS[String(id || '').toLowerCase()] ?? null;

const CORE_HANDLERS = ['Reset', 'NMI', 'HardFault', null, null, null, null, null, null, null, 'SVC', null, null, 'PendSV', 'SysTick'];
const hex = (n) => `0x${n.toString(16).toUpperCase().padStart(8, '0')}`;

/** Silinx's startup code of `part` (C): boot2's 256 bytes, the vector table, the handlers, Reset_Handler. */
export function rp2040Startup(part = 'rp2040') {
  const p = rp2040Part(part);
  const handlers = [...CORE_HANDLERS.map((h) => (h ? `${h}_Handler` : null)), ...p.irqs.map((n) => `${n}_IRQHandler`)];
  const weak = handlers.filter((h) => h && h !== 'Reset_Handler');
  const b2 = [...boot2Bytes()].map((b) => `0x${b.toString(16).padStart(2, '0')}`);
  return [
    `/* Silinx's startup code of the ${p.name} (#9231): boot2, the vector table, its handlers, the reset. A startup.c or`,
    ' * startup.s of the program\'s replaces it (and gives boot2 too, in its section .boot2). */',
    '#include <stdint.h>',
    '',
    'extern uint32_t _sidata, _sdata, _edata, _sbss, _ebss, _estack;',
    'extern int main(void);',
    'extern void SystemInit(void);',
    '',
    '/* boot2 (Silinx\'s, core/rp2040-boot2.js): the flash read in place by its 03h command, then the program\'s vector',
    ' * table; its last 4 bytes its CRC-32, which the bootrom checks */',
    '__attribute__((section(".boot2"), used))',
    'const uint8_t boot2[256] = {',
    ...Array.from({ length: 16 }, (_, i) => `  ${b2.slice(i * 16, i * 16 + 16).join(', ')},`),
    '};',
    '',
    '/* an interrupt with no handler of its own: a loop (the debugger finds it here) */',
    'void Default_Handler(void) { for (;;) { } }',
    '',
    ...weak.map((h) => `void ${h}(void) __attribute__((weak, alias("Default_Handler")));`),
    '',
    '/* the reset: .data copied from the flash, .bss zeroed, SystemInit, main; main\'s return a loop */',
    'void Reset_Handler(void) {',
    '  uint32_t *src = &_sidata, *dst = &_sdata;',
    '  while (dst < &_edata) *dst++ = *src++;',
    '  for (dst = &_sbss; dst < &_ebss; ) *dst++ = 0;',
    '  SystemInit();',
    '  main();',
    '  for (;;) { }',
    '}',
    '',
    `/* the vector table: the stack's top, then the 15 exceptions' and the ${p.irqs.length} interrupts' handlers (0: reserved) */`,
    '__attribute__((section(".isr_vector"), used))',
    'void (* const g_pfnVectors[])(void) = {',
    '  (void (*)(void)) &_estack,',
    ...handlers.map((h) => `  ${h ?? '0'},`),
    '};',
    '',
  ].join('\n');
}

/** Silinx's system.c of `part`: SystemCoreClock, a weak SystemInit that sets the clocks as the Pico SDK's runtime does
 *  (the crystal, PLL_SYS at 1500 MHz / 6 / 2: clk_sys and clk_peri 125 MHz, clk_ref the crystal's 12 MHz) and starts
 *  the timer's microsecond (the watchdog's tick, 12 cycles of clk_ref), the GPIOs' blocks out of reset. */
function rp2040System(part) {
  const p = rp2040Part(part);
  return [
    `/* Silinx's system.c of the ${p.name} (#9231): clk_sys and clk_peri ${p.hz / 1e6} MHz, the timer counting microseconds, the`,
    ' * GPIOs ready. A program\'s own SystemInit replaces it. */',
    '#include "rp2040.h"',
    '',
    `uint32_t SystemCoreClock = ${p.hz}UL;`,
    '',
    'static void unreset(uint32_t blocks) {',
    '  REG_CLR(RESETS_BASE) = blocks;',
    '  while ((RESETS_RESET_DONE & blocks) != blocks) { }',
    '}',
    '',
    '__attribute__((weak)) void SystemInit(void) {',
    '  /* the crystal, 12 MHz, its start-up about 1 ms */',
    '  XOSC_CTRL = XOSC_CTRL_FREQ_RANGE_1_15MHZ;',
    '  XOSC_STARTUP = 47;',
    '  REG_SET(XOSC_BASE) = XOSC_CTRL_ENABLE;',
    '  while (!(XOSC_STATUS & XOSC_STATUS_STABLE)) { }',
    '  /* clk_sys and clk_ref off their auxiliary sources while PLL_SYS is set up */',
    '  REG_CLR(CLOCKS_BASE + 0x3c) = 1u;',
    '  while (CLOCKS_CLK_SYS_SELECTED != 1u) { }',
    '  REG_CLR(CLOCKS_BASE + 0x30) = 3u;',
    '  while (CLOCKS_CLK_REF_SELECTED != 1u) { }',
    '  /* PLL_SYS: 12 MHz * 125 = 1500 MHz, / 6 / 2 = 125 MHz */',
    '  REG_SET(RESETS_BASE) = RESETS_PLL_SYS;',
    '  unreset(RESETS_PLL_SYS);',
    '  PLL_SYS_CS = 1u;',
    '  PLL_SYS_FBDIV_INT = 125u;',
    '  REG_CLR(PLL_SYS_BASE + 0x4) = PLL_PWR_PD | PLL_PWR_VCOPD;',
    '  while (!(PLL_SYS_CS & PLL_CS_LOCK)) { }',
    '  PLL_SYS_PRIM = (6u << 16) | (2u << 12);',
    '  REG_CLR(PLL_SYS_BASE + 0x4) = PLL_PWR_POSTDIVPD;',
    '  /* clk_ref: the crystal; clk_sys: PLL_SYS; clk_peri: clk_sys */',
    '  CLOCKS_CLK_REF_CTRL = CLOCKS_CLK_REF_SRC_XOSC;',
    '  while (CLOCKS_CLK_REF_SELECTED != (1u << CLOCKS_CLK_REF_SRC_XOSC)) { }',
    '  CLOCKS_CLK_SYS_CTRL = 0u;',
    '  CLOCKS_CLK_SYS_CTRL = 1u;',
    '  while (CLOCKS_CLK_SYS_SELECTED != 2u) { }',
    '  CLOCKS_CLK_PERI_CTRL = CLOCKS_CLK_PERI_ENABLE;',
    '  /* the timer\'s microsecond: 12 cycles of clk_ref */',
    '  WATCHDOG_TICK = WATCHDOG_TICK_ENABLE | 12u;',
    '  unreset(RESETS_IO_BANK0 | RESETS_PADS_BANK0 | RESETS_TIMER);',
    '}',
    '',
  ].join('\n');
}

/** Silinx's linker script of `part`: boot2 first in the flash (256 bytes, checked), the vector table after it, .text and
 *  .rodata, .data loaded from the flash into the SRAM, .bss, and RP2040_STACK bytes kept for the stack at the SRAM's top. */
export function rp2040LinkerScript(part = 'rp2040') {
  const p = rp2040Part(part);
  return [
    `/* Silinx's linker script of the ${p.name} (#9231): ${p.flash / 1024} KB of flash (boot2, then the program), ${p.sram / 1024} KB of SRAM. */`,
    'ENTRY(Reset_Handler)',
    'MEMORY',
    '{',
    `  FLASH (rx) : ORIGIN = ${hex(FLASH)}, LENGTH = ${p.flash / 1024}K`,
    `  RAM (rwx)  : ORIGIN = ${hex(SRAM)}, LENGTH = ${p.sram / 1024}K`,
    '}',
    '_estack = ORIGIN(RAM) + LENGTH(RAM);',
    'SECTIONS',
    '{',
    '  .boot2 : { KEEP(*(.boot2)) } > FLASH',
    '  ASSERT(SIZEOF(.boot2) == 256, "boot2 is not 256 bytes")',
    '  .isr_vector : { KEEP(*(.isr_vector)) } > FLASH',
    '  .text : { *(.text .text.*) *(.rodata .rodata.*) . = ALIGN(4); } > FLASH',
    '  /DISCARD/ : { *(.ARM.exidx*) *(.ARM.extab*) }',
    '  _sidata = LOADADDR(.data);',
    '  .data : { . = ALIGN(4); _sdata = .; *(.data .data.*) . = ALIGN(4); _edata = .; } > RAM AT > FLASH',
    '  .bss (NOLOAD) : { . = ALIGN(4); _sbss = .; *(.bss .bss.*) *(COMMON) . = ALIGN(4); _ebss = .; } > RAM',
    '  end = _ebss;',
    `  ._stack (NOLOAD) : { . = ALIGN(8); . = . + ${hex(RP2040_STACK)}; } > RAM`,
    '}',
    '',
  ].join('\n');
}

/** Silinx's files of a build of `part`: silinx/ path -> text (rp2040.h, pico.h, pico.c, system.c, the startup unless
 *  the program has its own, the linker script unless the program has its own). `led`: the board's LED's GPIO
 *  (PICO_DEFAULT_LED_PIN), or none (the Pico W's is the wireless chip's). */
export function rp2040SilinxFiles(part = 'rp2040', { startup = false, script = false, led = 25 } = {}) {
  return {
    'rp2040.h': RP2040_H,
    'pico.h': led == null ? PICO_H : PICO_H.replace('#ifdef SILINX_PICO_LED', `#define SILINX_PICO_LED ${led}\n#ifdef SILINX_PICO_LED`),
    'pico.c': PICO_C,
    'system.c': rp2040System(part),
    ...(startup ? {} : { 'startup.c': rp2040Startup(part) }),
    ...(script ? {} : { 'rp2040.ld': rp2040LinkerScript(part) }),
  };
}

// a program's sources: C, headers, assembly (.s, and .S preprocessed), a linker script
const SOURCE = /\.(c|h|s|S|ld)$/;
const UNIT = /\.(c|s|S)$/;
const STARTUP = /^startup(_\w+)?\.(c|s|S)$/i;

/**
 * The program of `files` (the paths of its folder: `dir`, its node's in the project) for `part`, as stm32Program's, with
 * what stm32ClangBuild needs of another part: { part, id, dir, sources, units, startup, script, elf, silinxFiles,
 * silinxUnits, ld, libdir } or { error }. `led`: rp2040SilinxFiles's.
 */
export function rp2040Program(part, files, { dir = '', name = 'program', led = 25 } = {}) {
  const p = rp2040Part(part);
  if (!p) return { error: `${part || '(no part)'}: not a Raspberry Pi chip of Silinx's C programs (the RP2040)` };
  const under = dir ? `${dir.replace(/\/$/, '')}/` : '';
  const sources = files.filter((f) => f.startsWith(under) && SOURCE.test(f)).sort();
  const units = sources.filter((f) => UNIT.test(f));
  if (!units.some((f) => /\.c$/.test(f))) return { error: `${name}: no C in ${dir || 'the program'} (its main.c)` };
  const scripts = sources.filter((f) => /\.ld$/.test(f));
  if (scripts.length > 1) return { error: `${name}: two linker scripts (${scripts.join(', ')}): one, or none for Silinx's` };
  const startup = units.find((f) => STARTUP.test(f.split('/').pop())) || null;
  const silinxFiles = rp2040SilinxFiles(p.id, { startup: !!startup, script: !!scripts[0], led });
  return {
    part: p, id: p.id, dir: under.replace(/\/$/, ''), sources, units, startup, script: scripts[0] || null, elf: `out/${name}.elf`,
    silinxFiles, silinxUnits: [...(startup ? [] : ['silinx/startup.c']), 'silinx/system.c', 'silinx/pico.c'], ld: 'silinx/rp2040.ld', libdir: p.libdir,
  };
}

// why the image `segments` is not a program of the part `p` its bootrom would run, or null: all of it in the flash, boot2 at
// its start with its CRC, the vector table after it
function imageFault(segments, p) {
  if (!segments.length) return 'nothing to load';
  const end = FLASH + p.flash;
  const out = segments.find((s) => s.address < FLASH || s.address + s.bytes.length > end);
  if (out) return `a segment at ${hex(out.address)}–${hex(out.address + out.bytes.length - 1)}, outside the ${p.name}'s flash ${hex(FLASH)}–${hex(end - 1)} (its linker script)`;
  const first = segments.find((s) => s.address === FLASH);
  if (!first || first.bytes.length < 0x108) return `no boot2 at the flash's start ${hex(FLASH)} and vector table at ${hex(VECTORS)} (its linker script)`;
  const crc = new DataView(first.bytes.buffer, first.bytes.byteOffset).getUint32(252, true);
  if (crc32Mpeg2(first.bytes.subarray(0, 252)) !== crc) return `its boot2's CRC-32 is wrong (${hex(crc)}): the bootrom would not run it`;
  return null;
}

/** The .uf2 of a program's firmware `file` (its Build's .hex, its `text`), as the board's RPI-RP2 drive takes it, checked as
 *  its ELF is: { uf2 (its bytes), blocks } or { error }. */
export function rp2040HexUf2(file, text, part = 'rp2040') {
  const p = rp2040Part(part);
  let image;
  try { image = readHex(text); } catch (e) { return { error: `its firmware ${file}: ${e.message}` }; }
  const fault = imageFault(image.segments, p);
  if (fault) return { error: `its firmware ${file}: ${fault}` };
  const uf2 = writeUf2(image.segments, p.family);
  return { uf2, blocks: uf2.length / 512 };
}

/**
 * The program's ELF (`bytes`) checked for `part`: { entry, segments (the flash's image), symbols, flash (its bytes in the
 * flash), sram (the SRAM its .data and .bss take), uf2 (the image as a UF2 file) } or { error }: an ARM ELF whose image is
 * in the flash, boot2 at its start with its CRC, the vector table at 0x10000100.
 */
export function rp2040Elf(bytes, part = 'rp2040') {
  const p = rp2040Part(part);
  let e;
  try { e = readElf(bytes); } catch (err) { return { error: `its ELF: ${err.message}` }; }
  const fault = imageFault(e.segments, p);
  if (fault) return { error: `its ELF: ${fault}` };
  const flash = Math.max(...e.segments.map((s) => s.address + s.bytes.length)) - FLASH;
  const ebss = e.symbols.get('_ebss')?.value;
  return { entry: e.entry, segments: e.segments, symbols: e.symbols, flash, sram: ebss ? ebss - SRAM : null, uf2: writeUf2(e.segments, p.family) };
}

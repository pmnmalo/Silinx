// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A C program of the ESP32-C3 (#9232, phase 3): Silinx's files of its build (silinx/), as the Raspberry Pi Pico's
// (core/rp2040-compile.js): esp32c3.h, silinx.h (pico.h the same) and silinx.c (core/esp32c3-header.js), the startup, system.c (the clock),
// the linker script; the program of a node's folder for clang's build (core/stm32-clang.js stm32ClangBuild, by
// @silinx/clang-riscv: core/esp32c3-device-build.js); and its ELF checked and made the image the chip's ROM loads
// (core/esp32c3-image.js), again from its firmware's .hex when it is programmed.
//
// The program is all in the SRAM, no flash mapped: the ROM reads the image at the flash's start, puts its segments in the
// SRAM and jumps to its entry, no second-stage bootloader (none of ESP-IDF's code). The SRAM has two addresses, the
// instructions' (0x40380000, words only) and the data's (0x3FC80000), 0x700000 apart: the code is at the SRAM's start by
// the first, the data after it by the second. The ROM itself uses some of the SRAM's end while it
// loads (the manual does not say how much): the program's segments stay out of the last 64 KB, which its stack takes once
// it runs, the ROM's functions not used.
//
// The startup turns the watchdogs off first: the ROM leaves on the RTC's, timer group 0's and the super watchdog, that
// would reset the chip in about a second. Isomorphic ES module, no DOM.
import { ESP32C3_H, SILINX_H, SILINX_C, PICO_H } from './esp32c3-header.js';
import { writeEspImage } from './esp32c3-image.js';
import { readElf, readHex } from '../packages/silinx-cortexm/src/image.js';

const EM_RISCV = 243;
const IRAM = 0x40380000, DRAM = 0x3fc80000, SRAM = 0x60000;
/** The SRAM a program's code and data may take: 320 KB, the last 64 KB the stack's (and the ROM's while it loads). */
const ROOM = 0x50000;
const hex = (n) => `0x${n.toString(16).toUpperCase().padStart(8, '0')}`;

/** The chip: { id, name, target (clang's), cflags (the core's, before an STM32's options; every line of the C a statement of
 *  its line table's, as the Pico's), libdir (clang-riscv's libraries), hz (the CPU's clock as SystemInit sets it), sram (the SRAM a program's code and data may take),
 *  regions (its linker script's, by the names a message gives them: core/stm32-compile.js stm32Messages) }. */
export const ESP32C3_PART = {
  id: 'esp32c3', name: 'ESP32-C3', target: 'riscv32-unknown-none-elf', cflags: ['-march=rv32imc_zicsr_zifencei', '-mabi=ilp32', '-gno-key-instructions'],
  libdir: '/usr/riscv32-unknown-none-elf/lib', hz: 160000000, sram: ROOM,
  regions: { IRAM: 'the ESP32-C3\'s SRAM (its code)', DRAM: `the ESP32-C3's SRAM (its code and data, the stack's ${(SRAM - ROOM) / 1024} KB kept)` },
};

/** Silinx's startup code (assembly): the watchdogs off, the stack, .bss zeroed, SystemInit, main; the trap vectors. */
export const esp32c3Startup = () => [
  '# Silinx\'s startup code of the ESP32-C3 (#9232): the watchdogs, the stack, .bss, the trap vectors. A startup.s or',
  '# startup.c of the program\'s replaces it (its entry _start). Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx\'s own).',
  '  .option norelax',
  '  .section .text.start, "ax", @progbits',
  '  .globl _start',
  '  .type _start, @function',
  '_start:',
  '  csrwi mstatus, 0',
  '  la sp, _estack',
  '  # the watchdogs that the chip\'s boot leaves on, first: the RTC\'s, the super watchdog (its automatic feed), timer group 0\'s',
  '  li t0, 0x60008000',
  '  li t1, 0x50D83AA1',
  '  sw t1, 0xA8(t0)',
  '  sw zero, 0x90(t0)',
  '  sw zero, 0xA8(t0)',
  '  li t1, 0x8F1D312A',
  '  sw t1, 0xB0(t0)',
  '  lw t1, 0xAC(t0)',
  '  li t2, 0x80000000',
  '  or t1, t1, t2',
  '  sw t1, 0xAC(t0)',
  '  sw zero, 0xB0(t0)',
  '  li t0, 0x6001F000',
  '  li t1, 0x50D83AA1',
  '  sw t1, 0x64(t0)',
  '  sw zero, 0x48(t0)',
  '  sw zero, 0x64(t0)',
  '  la gp, __global_pointer$',
  '  la t0, _vectors',
  '  csrw mtvec, t0',
  '  # .bss zeroed (.data is where the chip\'s boot put it)',
  '  la t0, _sbss',
  '  la t1, _ebss',
  '  j 2f',
  '1:',
  '  sw zero, 0(t0)',
  '  addi t0, t0, 4',
  '2:',
  '  bltu t0, t1, 1b',
  '  jal SystemInit',
  '  jal main',
  '  # main\'s return: a loop',
  '3:',
  '  j 3b',
  '  .size _start, . - _start',
  '',
  '# an exception or an interrupt with no handler of its own: a loop (the debugger finds it here)',
  '  .globl Default_Handler',
  '  .type Default_Handler, @function',
  'Default_Handler:',
  '  j Default_Handler',
  '  .size Default_Handler, . - Default_Handler',
  '',
  '# the trap vectors: the exceptions\', then the 31 interrupts\' (the interrupt matrix gives a peripheral\'s its number), one',
  '# 4-byte jump each. A program\'s own handler replaces one by its name, an __attribute__((interrupt)) function.',
  '# (Default_Handler\'s other names have no size: a debugger names it by its own)',
  '  .option norvc',
  '  .section .text.vectors, "ax", @progbits',
  '  .align 8',
  '  .globl _vectors',
  '_vectors:',
  ...VECTORS.map((h) => `  j ${h}`),
  ...VECTORS.flatMap((h) => [`  .weak ${h}`, `  .set ${h}, Default_Handler`, `  .size ${h}, 0`]),
  '',
].join('\n');
const VECTORS = ['Exception_Handler', ...Array.from({ length: 31 }, (_, i) => `Interrupt${i + 1}_Handler`)];

/** Silinx's system.c: SystemCoreClock, a weak SystemInit that takes the CPU from the crystal to the PLL's 160 MHz. */
const SYSTEM_C = `/* Silinx's system.c of the ESP32-C3 (#9232): the CPU at ${ESP32C3_PART.hz / 1e6} MHz, the APB at 80 MHz, from the PLL, which a
 * reset does not power down (its calibration, ESP-IDF's, is not done here). A program's own SystemInit replaces it. */
#include "esp32c3.h"

uint32_t SystemCoreClock = ${ESP32C3_PART.hz}u;

__attribute__((weak)) void SystemInit(void) {
  SYSTEM_CPU_PER_CONF = (SYSTEM_CPU_PER_CONF & ~3u) | SYSTEM_PLL_FREQ_480MHZ | SYSTEM_CPUPERIOD_SEL_160MHZ;
  SYSTEM_SYSCLK_CONF = (SYSTEM_SYSCLK_CONF & ~SYSTEM_SOC_CLK_SEL_MASK) | SYSTEM_SOC_CLK_SEL_PLL;
}
`;

/** Silinx's linker script: the code at the SRAM's start, the data after it by the data's addresses, then .bss; the SRAM's
 *  last 64 KB the stack's. */
export const esp32c3LinkerScript = () => [
  `/* Silinx's linker script of the ESP32-C3 (#9232): the program in the SRAM, seen at ${hex(IRAM)} (the code) and at`,
  ` * ${hex(DRAM)} (the data, after the code's room). */`,
  'ENTRY(_start)',
  'MEMORY',
  '{',
  `  IRAM (rx) : ORIGIN = ${hex(IRAM)}, LENGTH = ${hex(ROOM)}`,
  `  DRAM (rw) : ORIGIN = ${hex(DRAM)}, LENGTH = ${hex(ROOM)}`,
  '}',
  // (the segments named: the linker would load the ELF's own headers below the data, in the code's room)
  'PHDRS { code PT_LOAD FLAGS(5); data PT_LOAD FLAGS(6); }',
  `_estack = ${hex(DRAM + SRAM)};`,
  'SECTIONS',
  '{',
  '  .text : { KEEP(*(.text.start)) . = ALIGN(256); KEEP(*(.text.vectors)) *(.text .text.*) . = ALIGN(16); } > IRAM :code',
  '  .data ORIGIN(DRAM) + SIZEOF(.text) :',
  '  {',
  '    _sdata = .;',
  '    *(.rodata .rodata.* .srodata .srodata.*)',
  '    . = ALIGN(8);',
  '    *(.data .data.*)',
  '    . = ALIGN(8);',
  '    __global_pointer$ = . + 0x800;',
  '    *(.sdata .sdata.*)',
  '    . = ALIGN(8);',
  '    _edata = .;',
  '  } > DRAM :data',
  '  .bss (NOLOAD) : { _sbss = .; *(.sbss .sbss.*) *(.bss .bss.*) *(COMMON) . = ALIGN(8); _ebss = .; } > DRAM :data',
  '  end = _ebss;',
  // (malloc's room, by the names picolibc has for it: what .bss leaves, the stack's 64 KB kept)
  '  __heap_start = ALIGN(_ebss, 16);',
  `  __heap_end = ${hex(DRAM + ROOM)};`,
  '  /DISCARD/ : { *(.eh_frame .eh_frame.*) }',
  '}',
  '',
].join('\n');

/** Silinx's files of a build: silinx/ path -> text (the startup and the linker script unless the program has its own). */
export const esp32c3SilinxFiles = ({ startup = false, script = false } = {}) => ({
  'esp32c3.h': ESP32C3_H,
  'silinx.h': SILINX_H,
  'pico.h': PICO_H,
  'silinx.c': SILINX_C,
  'system.c': SYSTEM_C,
  ...(startup ? {} : { 'startup.s': esp32c3Startup() }),
  ...(script ? {} : { 'esp32c3.ld': esp32c3LinkerScript() }),
});

// a program's sources: C, headers, assembly (.s, and .S preprocessed), a linker script
const SOURCE = /\.(c|h|s|S|ld)$/;
const UNIT = /\.(c|s|S)$/;
const STARTUP = /^startup(_\w+)?\.(c|s|S)$/i;

/**
 * The program of `files` (the paths of its folder: `dir`, its node's in the project), as rp2040Program's
 * (core/rp2040-compile.js): { part, id, dir, sources, units, startup, script, elf, silinxFiles, silinxUnits, ld, libdir }
 * or { error }.
 */
export function esp32c3Program(files, { dir = '', name = 'program' } = {}) {
  const under = dir ? `${dir.replace(/\/$/, '')}/` : '';
  const sources = files.filter((f) => f.startsWith(under) && SOURCE.test(f)).sort();
  const units = sources.filter((f) => UNIT.test(f));
  if (!units.some((f) => /\.c$/.test(f))) return { error: `${name}: no C in ${dir || 'the program'} (its main.c)` };
  const scripts = sources.filter((f) => /\.ld$/.test(f));
  if (scripts.length > 1) return { error: `${name}: two linker scripts (${scripts.join(', ')}): one, or none for Silinx's` };
  const startup = units.find((f) => STARTUP.test(f.split('/').pop())) || null;
  return {
    part: ESP32C3_PART, id: ESP32C3_PART.id, dir: under.replace(/\/$/, ''), sources, units, startup, script: scripts[0] || null, elf: `out/${name}.elf`,
    silinxFiles: esp32c3SilinxFiles({ startup: !!startup, script: !!scripts[0] }),
    silinxUnits: [...(startup ? [] : ['silinx/startup.s']), 'silinx/system.c', 'silinx/silinx.c'], ld: 'silinx/esp32c3.ld', libdir: ESP32C3_PART.libdir,
  };
}

/** The SRAM's offset of an address, by either of its two, or -1. */
const offsetOf = (a) => (a >= IRAM && a < IRAM + SRAM ? a - IRAM : a >= DRAM && a < DRAM + SRAM ? a - DRAM : -1);

// why `segments` and `entry` are not a program the chip's ROM would load, or null
function imageFault(segments, entry) {
  if (!segments.length) return 'nothing to load';
  const taken = [];
  for (const s of segments) {
    const at = offsetOf(s.address), end = at + s.bytes.length, last = hex(s.address + s.bytes.length - 1);
    if (at < 0 || end > ROOM) return `a segment at ${hex(s.address)}–${last}, outside the SRAM a program is loaded in, ${hex(IRAM)}–${hex(IRAM + ROOM - 1)} and ${hex(DRAM)}–${hex(DRAM + ROOM - 1)} (its linker script)`;
    const other = taken.find((t) => at < t.end && t.at < end);
    if (other) return `the segments at ${hex(other.address)} and ${hex(s.address)} are the same part of the SRAM (its linker script)`;
    taken.push({ at, end, address: s.address });
  }
  if (!segments.some((s) => entry >= s.address && entry < s.address + s.bytes.length && entry >= IRAM)) return `its entry ${hex(entry)} is not in its code (its linker script)`;
  return null;
}

/**
 * The program's ELF (`bytes`) checked: { entry, segments, symbols, sram (the SRAM its code, .data and .bss take), image
 * (the file for the flash's start: core/esp32c3-image.js) } or { error }: a RISC-V ELF whose image is in the SRAM.
 */
export function esp32c3Elf(bytes) {
  let e;
  try { e = readElf(bytes, { machine: EM_RISCV }); } catch (err) { return { error: `its ELF: ${err.message}` }; }
  const fault = imageFault(e.segments, e.entry);
  if (fault) return { error: `its ELF: ${fault}` };
  const ebss = e.symbols.get('_ebss')?.value;
  return { entry: e.entry, segments: e.segments, symbols: e.symbols, sram: ebss ? ebss - DRAM : null, image: writeEspImage(e.segments, e.entry) };
}

/** A program's firmware `file` (its Build's .hex, its `text`), checked as its ELF is: { entry, segments ([{ address,
 *  bytes }], in the SRAM) } or { error }. */
export function esp32c3HexProgram(file, text) {
  let hexed;
  try { hexed = readHex(text); } catch (e) { return { error: `its firmware ${file}: ${e.message}` }; }
  const fault = hexed.entry == null ? 'no entry point' : imageFault(hexed.segments, hexed.entry);
  return fault ? { error: `its firmware ${file}: ${fault}` } : { entry: hexed.entry, segments: hexed.segments };
}

/** The image for the flash's start of the firmware `file` (esp32c3HexProgram's): { image (its bytes) } or { error }. */
export function esp32c3HexImage(file, text) {
  const p = esp32c3HexProgram(file, text);
  return p.error ? p : { image: writeEspImage(p.segments, p.entry) };
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32 program compiled (#6647, phase 2): what a build needs besides the compiler, the same for the local server's
// arm-none-eabi-gcc (server/stm32-compile.js) and the browser's clang (core/stm32-clang.js): Silinx's files of the build
// (silinx/: the part's register header, stm32.h, cortex_m.h, the startup code with its vector table, system.c, the
// linker script), the compiler's options, gcc's command, the compiler's messages by the project's file and line (the
// flash or the SRAM overflowed said as such), and the ELF checked (its image in the flash, its vector table first, its
// size in the flash and the SRAM).
//
// The program as the STM32's own startup files make it (ST's startup_*.s, CMSIS's names): the vector table first in
// the flash (0x08000000, aliased at 0 when it boots from the flash), its handlers weak aliases of Default_Handler (a
// loop) that a program's own replace by their names (SysTick_Handler, TIM2_IRQHandler…); Reset_Handler copies .data
// from the flash, zeroes .bss, calls SystemInit, then main. A startup.c or startup.s of the user's replaces Silinx's, a
// .ld its linker script. Isomorphic ES module, no DOM.
import { CORTEX_M_H } from './stm32-header-core.js';
import { STM32F1_H } from './stm32-header-f1.js';
import { stm32F4Header } from './stm32-header-f4.js';
import { stm32Part } from './stm32-parts.js';
import { readElf } from '../packages/silinx-cortexm/src/image.js';
import { FLASH_BASE, SRAM_BASE } from '../packages/silinx-cortexm/src/mcu.js';
import { xc16Messages } from './xc16-compile.js';

/** The stack's room the linker keeps at the SRAM's top (the program's .data and .bss below it): 1 KB. */
export const STACK = 0x400;
/** The options of a C file and of an assembly file: the part's core (soft floating point: no FPU set up), -O2, the
 *  warnings, freestanding C, the build's silinx/ and src/ as include folders. */
export const STM32_CFLAGS = ['-O2', '-g', '-Wall', '-ffreestanding', '-ffunction-sections', '-fdata-sections', '-Isilinx', '-Isrc'];
const LDFLAGS = ['-nostartfiles', '--specs=nano.specs', '--specs=nosys.specs', '-Wl,--gc-sections'];
// a program's sources: C, headers, assembly (.s, and .S preprocessed), a linker script
const SOURCE = /\.(c|h|s|S|ld)$/;
const UNIT = /\.(c|s|S)$/;
const STARTUP = /^startup(_\w+)?\.(c|s|S)$/i;
const CORE_HANDLERS = ['Reset', 'NMI', 'HardFault', 'MemManage', 'BusFault', 'UsageFault', null, null, null, null, 'SVC', 'DebugMon', null, 'PendSV', 'SysTick'];

/** A part by its id, or the part itself: another family's (the RA4M1's, #10124: core/ra4m1-compile.js), its program's place
 *  in the flash its own (`origin`). */
const partOf = (part) => (part && typeof part === 'object' ? part : stm32Part(part));
const originOf = (p) => p.origin ?? FLASH_BASE;

/** Silinx's startup code of `part` (C, the same for gcc and clang): the vector table, the handlers, Reset_Handler. */
export function stm32Startup(part) {
  const p = partOf(part);
  const handlers = [...CORE_HANDLERS.map((h) => (h ? `${h}_Handler` : null)), ...p.irqs.map((n) => (n ? `${n}_IRQHandler` : null))];
  const weak = handlers.filter((h) => h && h !== 'Reset_Handler');
  return [
    `/* Silinx's startup code of the ${p.name} (#${p.issue ?? 6647}): the vector table, its handlers, the reset. A startup.c or startup.s of`,
    ' * the program\'s replaces it. */',
    '#include <stdint.h>',
    '',
    'extern uint32_t _sidata, _sdata, _edata, _sbss, _ebss, _estack;',
    'extern int main(void);',
    'extern void SystemInit(void);',
    '',
    '/* an interrupt with no handler of its own: a loop (the debugger finds it here) */',
    'void Default_Handler(void) { for (;;) { } }',
    '',
    ...weak.map((h) => `void ${h}(void) __attribute__((weak, alias("Default_Handler")));`),
    '',
    ...(p.vtor ? ['extern void (* const g_pfnVectors[])(void);', ''] : []),
    '/* the reset: .data copied from the flash, .bss zeroed, SystemInit, main; main\'s return a loop */',
    'void Reset_Handler(void) {',
    ...(p.vtor ? ['  *(volatile uint32_t *) 0xE000ED08UL = (uint32_t) g_pfnVectors;   /* VTOR: this program\'s vector table */'] : []),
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

/** Silinx's system.c of `part`: SystemCoreClock (the reset's clock, the internal oscillator's), a weak SystemInit that
 *  leaves the clock as it is. */
function stm32System(part) {
  const p = partOf(part);
  return [
    `/* Silinx's system.c of the ${p.name} (#6647): the core's clock at the reset, ${p.hz / 1e6} MHz (its internal oscillator). */`,
    '#include <stdint.h>',
    '',
    `uint32_t SystemCoreClock = ${p.hz}UL;`,
    '',
    '/* before main: nothing (the clock stays the internal oscillator\'s); a program\'s own SystemInit replaces it */',
    '__attribute__((weak)) void SystemInit(void) { }',
    '',
  ].join('\n');
}

const hex = (n) => `0x${n.toString(16).toUpperCase().padStart(8, '0')}`;

/** Silinx's linker script of `part`: the vector table first in the flash, .text and .rodata, .data loaded from the
 *  flash into the SRAM, .bss, and STACK bytes kept for the stack at the SRAM's top. */
export function stm32LinkerScript(part) {
  const p = partOf(part);
  return [
    `/* Silinx's linker script of the ${p.name} (#${p.issue ?? 6647}): ${p.flash / 1024} KB of flash${p.origin ? ' after the bootloader' : ''}, ${p.sram / 1024} KB of SRAM. */`,
    'ENTRY(Reset_Handler)',
    'MEMORY',
    '{',
    `  FLASH (rx) : ORIGIN = ${hex(originOf(p))}, LENGTH = ${p.flash / 1024}K`,
    `  RAM (rwx)  : ORIGIN = ${hex(SRAM_BASE)}, LENGTH = ${p.sram / 1024}K`,
    '}',
    '_estack = ORIGIN(RAM) + LENGTH(RAM);',
    'SECTIONS',
    '{',
    '  .isr_vector : { KEEP(*(.isr_vector)) } > FLASH',
    '  .text : { *(.text .text.*) *(.rodata .rodata.*) . = ALIGN(4); } > FLASH',
    '  /DISCARD/ : { *(.ARM.exidx*) *(.ARM.extab*) }',
    '  _sidata = LOADADDR(.data);',
    '  .data : { . = ALIGN(4); _sdata = .; *(.data .data.*) . = ALIGN(4); _edata = .; } > RAM AT > FLASH',
    '  .bss (NOLOAD) : { . = ALIGN(4); _sbss = .; *(.bss .bss.*) *(COMMON) . = ALIGN(4); _ebss = .; } > RAM',
    '  end = _ebss;',
    `  ._stack (NOLOAD) : { . = ALIGN(8); . = . + ${hex(STACK)}; } > RAM`,
    '}',
    '',
  ].join('\n');
}

/** Silinx's files of a build of `part`: silinx/ path -> text (its headers, stm32.h the part's, the startup unless the
 *  program has its own, system.c, the linker script unless the program has its own). */
export function stm32SilinxFiles(part, { startup = false, script = false } = {}) {
  const p = partOf(part);
  const family = p.family === 'f1' ? ['stm32f1.h', STM32F1_H] : ['stm32f4.h', stm32F4Header(String(part).toLowerCase())];
  return {
    'cortex_m.h': CORTEX_M_H,
    [family[0]]: family[1],
    'stm32.h': `/* Silinx: the ${p.name}'s header (#6647) */\n#include "${family[0]}"\n`,
    'system.c': stm32System(part),
    ...(startup ? {} : { 'startup.c': stm32Startup(part) }),
    ...(script ? {} : { 'stm32.ld': stm32LinkerScript(part) }),
  };
}

/**
 * The program of `files` (the paths of its folder: `dir`, its node's in the project) for `part`: { part, dir, sources
 * (its C, headers, assembly, linker script), units (those compiled), startup (the user's, or null: Silinx's), script
 * (the user's linker script, or null), elf (its ELF in the build folder) } or { error }.
 */
export function stm32Program(part, files, { dir = '', name = 'program' } = {}) {
  const p = partOf(part);
  if (!p) return { error: `${part || '(no part)'}: not an STM32 part of Silinx's (the STM32F103C8, the STM32F401RE, the STM32F411CE, the STM32F446RE)` };
  const under = dir ? `${dir.replace(/\/$/, '')}/` : '';
  const sources = files.filter((f) => f.startsWith(under) && SOURCE.test(f)).sort();
  const units = sources.filter((f) => UNIT.test(f));
  if (!units.some((f) => /\.c$/.test(f))) return { error: `${name}: no C in ${dir || 'the program'} (its main.c)` };
  const scripts = sources.filter((f) => /\.ld$/.test(f));
  if (scripts.length > 1) return { error: `${name}: two linker scripts (${scripts.join(', ')}): one, or none for Silinx's` };
  const startup = units.find((f) => STARTUP.test(f.split('/').pop())) || null;
  return { part: p, id: p.id ?? String(part).toLowerCase(), dir: under.replace(/\/$/, ''), sources, units, startup, script: scripts[0] || null, elf: `out/${name}.elf` };
}

/** A source's path in the build folder: src/ and its path under the program's folder. */
export const stm32Src = (prog, f) => `src/${prog.dir ? f.slice(prog.dir.length + 1) : f}`;

/** The build's units, Silinx's first (its startup unless the program has one, system.c), then the program's. */
export const stm32Units = (prog) => [...(prog.startup ? [] : ['silinx/startup.c']), 'silinx/system.c', ...prog.units.map((f) => stm32Src(prog, f))];

/** The build's linker script. */
export const stm32Script = (prog) => (prog.script ? stm32Src(prog, prog.script) : 'silinx/stm32.ld');

/** arm-none-eabi-gcc's command that makes the program's ELF in its build folder: [cmd, args]. `gcc` its path. */
export function stm32GccCommand({ gcc, prog }) {
  return [gcc, [...prog.part.cflags, ...STM32_CFLAGS, ...LDFLAGS, '-T', stm32Script(prog), ...stm32Units(prog),
    '-o', prog.elf, `-Wl,-Map=${prog.elf.replace(/\.elf$/, '.map')}`]];
}

/** A source's path the compiler says (`p`: src/… or silinx/…, relative to its build folder or under `root`, the build
 *  folder) as the project's: the program's folder's; Silinx's own as "Silinx's …"; else null. */
export function stm32FileOf(p, root, prog) {
  let f = String(p).replace(/\\/g, '/');
  const d = String(root || '').replace(/\\/g, '/').replace(/\/$/, '');
  if (d && f.startsWith(`${d}/`)) f = f.slice(d.length + 1);
  f = f.replace(/^\.?\//, '');
  if (f.startsWith('src/')) return `${prog.dir ? `${prog.dir}/` : ''}${f.slice(4)}`;
  return f.startsWith('silinx/') ? `Silinx's ${f.slice(7)}` : null;
}

// GNU ld's `region `FLASH' overflowed by N bytes`, ld.lld's `section '.text' will not fit in region 'FLASH': overflowed by N bytes`
const OVERFLOW = [/region [`']?(\w+)'? overflowed by (\d+) bytes/, /will not fit in region '(\w+)': overflowed by (\d+) bytes/];

/** The compiler's output (`text`) as the console's lines, gcc's and the linker's (clang's: core/stm32-clang.js),
 *  by the project's file (`fileOf`); the flash or the SRAM overflowed said once, as such, and a region of the part's own
 *  linker script by the name its `regions` gives it ({ region: name }, #9232). { errors, warnings }. */
export function stm32Messages(text, fileOf = () => null, part = null) {
  const lines = String(text).split(/\r?\n/), rest = [], over = new Map(), own = (part && part.regions) || {};
  for (const l of lines) {
    const m = OVERFLOW.map((re) => re.exec(l)).find((x) => x && (x[1] === 'FLASH' || x[1] === 'RAM' || own[x[1]]));
    if (m) { if (!over.has(m[1])) over.set(m[1], m[2]); } else rest.push(l);
  }
  const g = xc16Messages(rest.join('\n'), fileOf);
  // (a part's id, or the part itself: another family's, the Raspberry Pi Pico's, #9231)
  const p = partOf(part);
  for (const [region, n] of over) {
    if (own[region]) { g.errors.push(`ERROR: the program does not fit in ${own[region]}: ${n} bytes too many`); continue; }
    g.errors.push(region === 'FLASH'
      ? `ERROR: the program does not fit in the ${p ? `${p.name}'s ${p.flash / 1024} KB of ` : ''}flash: ${n} bytes too many`
      : `ERROR: the program's data does not fit in the ${p ? `${p.name}'s ${p.sram / 1024} KB of ` : ''}SRAM (the stack's ${STACK / 1024} KB kept): ${n} bytes too many`);
  }
  return g;
}

/**
 * The program's ELF (`bytes`) checked for `part`: { entry, segments ([{ address, bytes }], the flash's image), symbols,
 * flash (its bytes in the flash), sram (the SRAM its .data and .bss take) } or { error }: an ARM ELF whose image is in
 * the flash, its vector table at the flash's start.
 */
export function stm32Elf(bytes, part) {
  const p = partOf(part);
  let e;
  try { e = readElf(bytes); } catch (err) { return { error: `its ELF: ${err.message}` }; }
  if (!e.segments.length) return { error: 'its ELF: nothing to load' };
  const base = originOf(p), end = base + p.flash;
  const out = e.segments.find((s) => s.address < base || s.address + s.bytes.length > end);
  if (out) return { error: `its ELF: a segment at ${hex(out.address)}–${hex(out.address + out.bytes.length - 1)}, outside the ${p.name}'s flash ${hex(base)}–${hex(end - 1)} (its linker script)` };
  if (!e.segments.some((s) => s.address === base)) return { error: `its ELF: nothing at ${p.origin ? 'the program\'s' : 'the flash\'s'} start ${hex(base)}, where the vector table is read at the reset` };
  const flash = Math.max(...e.segments.map((s) => s.address + s.bytes.length)) - base;
  const ebss = e.symbols.get('_ebss')?.value;
  return { entry: e.entry, segments: e.segments, symbols: e.symbols, flash, sram: ebss ? ebss - SRAM_BASE : null };
}

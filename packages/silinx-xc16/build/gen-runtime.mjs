// @silinx/xc16 (#7812, #5491): Silinx's own C runtime for the PIC24FJ1024GB610 (no Microchip file): its header (the
// SFRs, from #5931's symbol file) and <xc.h>, its linker script (the memory map, reset, the vector table, the
// configuration words, the SFRs' addresses) and its crt0 (the stack, its limit, the C data's initial values, main).
// Generated from silinx-pic24's gb610-names.js and device.js, the emulator's own register map (data sheet DS30010074).
//   usage: node gen-runtime.mjs <silinx repo> <out folder>
import { mkdirSync, writeFileSync } from 'node:fs';
const [repo, out] = process.argv.slice(2);
mkdirSync(`${out}/include`, { recursive: true });
const names = await import(`${repo}/packages/silinx-pic24/src/gb610-names.js`);
const dev = await import(`${repo}/packages/silinx-pic24/src/device.js`);
// (#7815) the registers' bit fields, the ports' pins as the emulator implements them (its registers' masks)
const { deviceFields, struct } = await import('./fields.mjs');
const bits = await deviceFields(repo);
const hex = (n, w = 4) => '0x' + n.toString(16).toUpperCase().padStart(w, '0');
// (the program's start: 0x200, the runtime's own as its oracle's hashes were recorded with it, not the assembler's
// LINK.CODE_BASE, XC16's .gld's 0x100 since #7895)
const CODE_BASE = 0x000200;
const regs = Object.entries(names.REGISTERS).filter(([k]) => !/^WREG\d/.test(k)).sort((a, b) => a[1] - b[1]);

// the header: each register an SFR the linker places (_NAME = its address), as XC16's headers declare them
writeFileSync(`${out}/include/p24FJ1024GB610.h`, [
  '/* Silinx\'s PIC24FJ1024GB610 header (@silinx/xc16, #7812): its special function registers, from the data sheet (DS30010074),',
  '   as silinx-pic24\'s assembler names them (#5931). The linker script places each one (_NAME = its address). */',
  '#ifndef SILINX_P24FJ1024GB610_H', '#define SILINX_P24FJ1024GB610_H',
  ...regs.map(([k]) => `extern volatile unsigned int ${k} __attribute__((__sfr__));`),
  '/* the bits\' numbers (TON, T1IF…): (1u << _T1IF_BIT) */',
  ...Object.entries(names.BITS).filter(([k]) => /^[A-Z][A-Z0-9]*$/.test(k)).map(([k, v]) => `#define ${k}_BIT ${v}`),
  '/* (#7815) the registers\' bit fields, XC16\'s names (LATAbits.LATA0, T1CONbits.TCKPS), at their registers\' addresses */',
  ...regs.filter(([k]) => bits[k]).flatMap(([k]) => struct(k, bits[k])),
  '#define Nop() __builtin_nop()', '#define ClrWdt() __asm__ volatile ("clrwdt")', '#endif', ''].join('\n'));
// <xc.h>: the device's header (the one device the package builds for)
writeFileSync(`${out}/include/xc.h`, ['/* Silinx\'s <xc.h> (@silinx/xc16, #7812): the device\'s own header */', '#include "p24FJ1024GB610.h"', ''].join('\n'));

// the linker script
const cw = Object.entries(dev.CONFIG_WORDS);
const vec = Object.entries(names.VECTORS).sort((a, b) => a[1] - b[1]);
const ivt = [];
for (let a = 0x04; a < dev.irqVector(dev.IRQS); a += 2) {
  const v = vec.find(([, x]) => x === a);
  ivt.push(v ? `        LONG(DEFINED(${v[0]}) ? ABSOLUTE(${v[0]}) : ABSOLUTE(__DefaultInterrupt));`
    : '        LONG(ABSOLUTE(__DefaultInterrupt));');
}
writeFileSync(`${out}/p24FJ1024GB610.gld`, [
  '/* Silinx\'s linker script for the PIC24FJ1024GB610 (@silinx/xc16, #7812): its memory (DS30010074, table 4-1), the reset',
  '   instruction, the interrupt vector table (an undefined handler is __DefaultInterrupt, crt0\'s), the configuration',
  '   words, the SFRs\' addresses. The pic30 linker places .text, .data, .bss, the stack and the heap itself. */',
  'OUTPUT_ARCH("24FJ1024GB610")', 'CRT0_STARTUP(silinx-crt0.o)', 'CRT1_STARTUP(silinx-crt0.o)', 'CRT_STARTMODE(crt_start_mode_normal)', '',
  'MEMORY', '{',
  `  data  (a!xr) : ORIGIN = ${hex(dev.RAM_START)}, LENGTH = ${dev.RAM_END - dev.RAM_START + 1}`,
  `  reset        : ORIGIN = 0x0, LENGTH = 0x4`,
  `  ivt          : ORIGIN = 0x4, LENGTH = ${hex(dev.irqVector(dev.IRQS) - 4)}`,
  `  program (xr) : ORIGIN = ${hex(CODE_BASE, 6)}, LENGTH = ${hex(dev.CONFIG_WORDS.FSEC - CODE_BASE, 6)}`,
  ...cw.map(([k, a]) => `  __${k} : ORIGIN = ${hex(a, 6)}, LENGTH = 0x2`), '}', '',
  `__CODE_BASE = ${hex(CODE_BASE, 6)};`, `__DATA_BASE = ${hex(dev.RAM_START)};`, '__SFR_BASE = 0;',
  ...cw.map(([k, a]) => `__${k} = ${hex(a, 6)};`), '',
  'SECTIONS', '{',
  '  .reset 0x0 :', '  {', '        SHORT(ABSOLUTE(__reset));', '        SHORT(0x04);',
  '        SHORT((ABSOLUTE(__reset) >> 16) & 0x7F);', '        SHORT(0);', '  } >reset', '',
  '  .ivt 0x4 :', '  {', ...ivt, '  } >ivt', '',
  '  .text :', '  {', '        *(.init);', '        *(.user_init);', '        *(.handle);', '        *(.libc) *(.libm) *(.libdsp);', '        *(.lib*);', '  } >program', '',
  ...cw.map(([k]) => `  __${k} : { KEEP(*(__${k}.sec)) } >__${k}`), '',
  '  .comment 0 : { *(.comment) }', '  .debug_info 0 : { *(.debug_info) }', '  .debug_abbrev 0 : { *(.debug_abbrev) }',
  '  .debug_line 0 : { *(.debug_line) }', '  .debug_frame 0 : { *(.debug_frame) }', '  .debug_str 0 : { *(.debug_str) }',
  '  .debug_loc 0 : { *(.debug_loc) }', '  .debug_aranges 0 : { *(.debug_aranges) }', '  .debug_ranges 0 : { *(.debug_ranges) }',
  '}', '',
  ...[['WREG', 0]].flatMap(() => Array.from({ length: 16 }, (_, i) => [` WREG${i} = ${hex(2 * i)};`, `_WREG${i} = ${hex(2 * i)};`]).flat()),
  ...regs.flatMap(([k, a]) => [` ${k} = ${hex(a)};`, `_${k} = ${hex(a)};`]),
  ...regs.filter(([k]) => bits[k]).map(([k, a]) => `_${k}bits = ${hex(a)};`), ''].join('\n'));

// crt0: the stack (from the linker's .stack: __SP_init, __SPLIM_init), the C data's initial values (the pic30
// linker's .dinit records, bfd/elf32-pic30.c: three program words, the destination, the length in bytes and the format
// (0 zeros, 1 two bytes a word, 2 three bytes a word, 3 a call: a priority(N) function, its address's low word the
// destination and its high one the length (#7810); its EDS page from bit 7, DSWPAG's, #11034), a destination 0 the end),
// the constants' page in the data space's upper half (C's const data, .const in the program memory, read through the PSV
// window from 0x8000: DSRPAG its page, the linker's __const_psvpage), main, and a default handler that resets
writeFileSync(`${out}/silinx-crt0.s`, [
  '; Silinx\'s crt0 for the PIC24 (@silinx/xc16, #7812): the stack and its limit, the constants\' page (.const, read through',
  '; the PSV window), the C data\'s initial values (the pic30 linker\'s .dinit records) and main; an interrupt with no',
  '; handler resets.',
  '    .section .init, code', '    .global __reset', '    .global __resetPRI',
  '__reset:', '__resetPRI:',
  '    mov #__SP_init, w15', '    mov #__SPLIM_init, w0', '    mov w0, _SPLIM', '    nop',
  '    mov #__const_psvpage, w0', '    mov w0, _DSRPAG',
  '    mov #__dinit_tbloffset, w0', '    mov #__dinit_tblpage, w1', '    mov w1, _TBLPAG',
  // (#5938: a program with no C data to initialise has no .dinit, the linker's __dinit_tbloffset and __dinit_tblpage 0:
  // no records to read, not those at the program memory's start, the reset's GOTO)
  '    ior w0, w1, w2            ; no .dinit: no C data to initialise', '    bra z, 1f',
  '    rcall __data_init', '1:  call _main', '    reset                     ; main returned',
  '__data_init:                  ; w0 the records (TBLPAG their page)',
  '1:  tblrdl [w0], w2           ; the destination', '    add w0, #2, w0', '    cp0 w2', '    bra z, 9f',
  '    tblrdl [w0], w3           ; the length (bytes)', '    add w0, #2, w0',
  '    tblrdl [w0], w4           ; the format', '    add w0, #2, w0',
  // (#11034: a destination above 0x7FFF is written through its EDS page; DSWPAG is 0 after a reset, whose window traps)
  '    lsr w4, #7, w5            ; its EDS page (0 below 0x8000, where no page is used)', '    mov w5, _DSWPAG', '    and #0x7f, w4',
  '    bra z, 2f', '    cp w4, #1', '    bra z, 4f', '    cp w4, #2', '    bra z, 6f', '    cp w4, #3', '    bra nz, 1b',
  '    push w0                   ; a call (a priority(N) function): w3:w2 its address', '    push _TBLPAG',
  '    rcall 8f', '    pop _TBLPAG', '    pop w0', '    bra 1b',
  '8:  push w2                   ; (its address pushed as a call\'s, low word first: return goes there)', '    push w3', '    return',
  '2:  cp0 w3                    ; zeros', '    bra z, 1b', '    clr.b [w2++]', '    dec w3, w3', '    bra 2b',
  '4:  cp0 w3                    ; two bytes a program word', '    bra z, 1b',
  '    tblrdl.b [w0++], [w2++]', '    dec w3, w3', '    bra z, 5f', '    tblrdl.b [w0--], [w2++]', '    dec w3, w3',
  '5:  bclr w0, #0', '    add w0, #2, w0', '    bra 4b',
  '6:  cp0 w3                    ; three bytes a program word', '    bra z, 1b',
  '    tblrdl.b [w0++], [w2++]', '    dec w3, w3', '    bra z, 7f', '    tblrdl.b [w0--], [w2++]', '    dec w3, w3', '    bra z, 7f',
  '    tblrdh.b [w0], [w2++]', '    dec w3, w3',
  '7:  bclr w0, #0', '    add w0, #2, w0', '    bra 6b',
  '9:  return',
  '    .text', '    .global __DefaultInterrupt', '    .weak __DefaultInterrupt',
  '__DefaultInterrupt:', '    reset', ''].join('\n'));
console.log('wrote', regs.length, 'registers,', vec.length, 'vectors,', cw.length, 'configuration words');

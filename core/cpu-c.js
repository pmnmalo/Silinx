// Silinx - a processor's C and C++ (#6127, #6128, #6129): which processor a project's C or C++ source is for (a PIC24's
// XC16 C, an Arduino's C, C++ and sketch, a Zynq PS program's C), and its Check Syntax, the editor's live diagnostics and
// the MCP server's check_syntax of a file. Such a source is never Silinx HLS's (core/c-check.js, an FPGA's C, whose rules
// and headers are a circuit's): its compiler (Compile Firmware, Compile PS Program) builds it, and its check here is its
// syntax as that compiler reads it: its comments, strings and characters, its brackets, its preprocessor's directives
// and the headers it includes (the processor's own, the C library's, the project's), with no rule of HLS's.
// Isomorphic ES module: no DOM and no Node APIs.
import { logicalLines, scan } from './c-lex.js';
import { inCpuNode } from './drawing-code.js';
import { projectBenchModel } from './project-bench-model.js';
import { nodeMcuBoard } from './bench-doc.js';
import { deviceKind } from './source-types.js';
import { nodeOfPath } from './bench-layout.js';

// the C library's headers (XC16's, avr-libc's, newlib's)
const C_LIB = ['assert.h', 'ctype.h', 'errno.h', 'float.h', 'inttypes.h', 'iso646.h', 'limits.h', 'locale.h', 'math.h', 'setjmp.h',
  'signal.h', 'stdarg.h', 'stdbool.h', 'stddef.h', 'stdint.h', 'stdio.h', 'stdlib.h', 'string.h', 'time.h'];

/** Each processor's C: its name (Check Syntax's "Analyzing XC16 C file"), its compiler, the process that builds it, its own headers (names, or
 *  patterns: a PIC24's device header, avr-libc's avr/ and util/), the C library's it has (`lib`; none: C_LIB). */
const CPU_C = {
  pic24: { name: 'XC16 C', compiler: 'XC16', build: 'Build', headers: ['xc.h', 'libpic30.h', /^p24\w+\.h$/i] },
  // (a PIC16's, #10325: Silinx's own compiler, the C library's headers it has)
  pic16: { name: 'PIC16 C', compiler: 'Silinx\'s PIC16 C compiler', build: 'Build', lib: ['stdbool.h', 'stddef.h', 'stdint.h', 'stdio.h', 'string.h'], headers: ['xc.h'] },
  // (a dsPIC33's and a PIC32's, #5506: built outside Silinx)
  dspic33: { name: 'XC16 C', compiler: 'XC16', build: 'MPLAB X', headers: ['xc.h', 'libpic30.h', 'dsp.h', /^p33\w+\.h$/i] },
  pic32: { name: 'XC32 C', compiler: 'XC32', build: 'MPLAB X', headers: ['xc.h', 'cp0defs.h', 'sys/attribs.h', 'sys/kmem.h', /^p32\w+\.h$/i] },
  avr: { name: 'Arduino C/C++', compiler: 'avr-gcc', build: 'Build',
    headers: ['Arduino.h', 'HardwareSerial.h', 'Print.h', 'Stream.h', 'WString.h', 'pins_arduino.h', 'Wire.h', 'SPI.h', 'EEPROM.h', 'SoftwareSerial.h',
      /^avr\/\w+\.h$/, /^util\/\w+\.h$/] },
  ps: { name: 'Zynq PS C', compiler: 'arm-none-eabi-gcc', build: 'Compile PS Program', headers: ['arm_acle.h'] },
  // (an STM32 board's, #6647: Silinx's headers of its build, core/stm32-compile.js stm32SilinxFiles)
  stm32: { name: 'STM32 C', compiler: 'arm-none-eabi-gcc', build: 'Build', headers: ['stm32.h', 'cortex_m.h', 'stm32f1.h', 'stm32f4.h'] },
  // (an Arduino Uno R4's, #10124: Silinx's headers of its build, core/ra4m1-compile.js ra4m1SilinxFiles)
  ra4m1: { name: 'Arduino Uno R4 C', compiler: 'clang', build: 'Build', headers: ['ra4m1.h', 'cortex_m.h'] },
  // (an MSP430 LaunchPad's, #6648: TI's headers of @silinx/msp430-gcc's support files, its intrinsics')
  msp430: { name: 'MSP430 C', compiler: 'msp430-elf-gcc', build: 'Build', headers: ['msp430.h', 'in430.h', 'iomacros.h', 'intrinsics.h', /^msp430\w+\.h$/i] },
  // (a Raspberry Pi Pico's, #9231: Silinx's headers of its build, core/rp2040-compile.js rp2040SilinxFiles)
  rp2040: { name: 'Raspberry Pi Pico C', compiler: 'clang', build: 'Build', headers: ['pico.h', 'rp2040.h'] },
  // (an ESP32-C3's, #9232: Silinx's headers of its build, core/esp32c3-compile.js's)
  esp32c3: { name: 'ESP32-C3 C', compiler: 'clang', build: 'Build', headers: ['silinx.h', 'pico.h', 'esp32c3.h'] },
};
/** A processor's C (CPU_C's; one with none of its own, an Arduino's). */
export const cpuC = (cpu) => CPU_C[cpu] ?? CPU_C.avr;
/** The files a processor's C editor and check take: C, C++, their headers, an Arduino's sketch. */
export const isCpuSource = (path) => /\.(c|cc|cpp|cxx|h|hh|hpp|ino)$/i.test(String(path ?? ''));

/**
 * Which processor a project's sources are for: a predicate, path -> 'pic24', 'pic16', 'avr', 'rp2040', 'esp32', 'esp32c3', 'stm32', 'ra4m1', 'msp430' (a System's or a
 * processor board's node), 'ps' (a Zynq board's PS program, its ps/ folder), or null (an FPGA's: Silinx HLS's).
 * `files` the project's paths, `texts` its System document's text.
 */
export function cpuOfSources(pj, o = {}) {
  const of = nodeOfSources(pj, o);
  return (path) => { const n = of(path); return n === 'ps' ? 'ps' : n ? deviceKind(n) ?? null : null; };
}
/** The device a project's sources are for (#10121: an AVR's registers are its chip's): a predicate, path -> its board's
 *  `mcu` ('ATmega2560'), or null; its arguments cpuOfSources's. */
export function mcuOfSources(pj, o = {}) {
  const of = nodeOfSources(pj, o);
  return (path) => { const n = of(path); return n && n !== 'ps' ? nodeMcuBoard(n)?.mcu ?? null : null; };
}
// the node a source is for: a predicate, path -> the bench's node, 'ps' (a Zynq board's PS program), or null
function nodeOfSources(pj, { files = [], texts = {} } = {}) {
  const inCpu = inCpuNode(pj, { files, texts });
  const { model, implicit } = projectBenchModel(pj, { files, texts });
  const nodes = implicit || !model ? [] : model.nodes;
  return (path) => {
    const c = inCpu(path);
    if (c === 'ps') return 'ps';
    if (!c) return null;
    const id = nodeOfPath(path, nodes.map((n) => n.id));
    return nodes.find((n) => n.id === id) ?? null;
  };
}

const known = (cpu, name) => [...(CPU_C[cpu].lib ?? C_LIB), ...CPU_C[cpu].headers].some((h) => (typeof h === 'string' ? h === name : h.test(name)));
const dirOf = (p) => (String(p).includes('/') ? String(p).replace(/\/[^/]*$/, '/') : '');
// a project's path from a quoted header's name, its source's folder's (a/../b: b)
function resolved(from, name) {
  const out = [];
  for (const part of `${dirOf(from)}${name}`.split('/')) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); }
  return out.join('/');
}
const DIRECTIVES = new Set(['include', 'define', 'undef', 'if', 'ifdef', 'ifndef', 'elif', 'else', 'endif', 'pragma', 'error', 'warning', 'line', 'include_next']);
const CLOSE = { ')': '(', ']': '[', '}': '{' };

/**
 * The Check Syntax of a processor's C or C++ source (`cpu`: cpuOfSources's kind; `files`: the project's paths, for its
 * quoted headers): { diagnostics: [{ file, line, col, message, severity }] }, Check Syntax's and the editor's.
 */
export function checkCpuC(source, file, cpu, { files = [] } = {}) {
  const c = cpuC(cpu);
  const diagnostics = [];
  const report = (line, col, message, severity = 'error') => diagnostics.push({ file, line, col, message, severity });
  const bad = [];
  const lines = logicalLines(source, bad);
  for (const b of bad) report(b.line, b.col, b.message);
  const conds = [], open = [], have = new Set(files.map((f) => String(f).toLowerCase()));
  for (const { text, line, pos } of lines) {
    const at = (col) => pos[col - 1] ?? { line, col };
    const errs = [];
    const toks = scan(text, line, errs);
    for (const e of errs) { const p = at(e.col); report(p.line, p.col, e.message); }
    if (toks[0]?.t === 'op' && toks[0].v === '#') {
      const p = at(toks[0].col), dir = toks[1]?.t === 'id' ? toks[1].v : null;
      if (!toks[1]) continue;   // (a # alone: the null directive)
      if (!DIRECTIVES.has(dir)) { report(p.line, p.col, `#${toks[1].v} is not a preprocessor directive`); continue; }
      if (dir === 'if' || dir === 'ifdef' || dir === 'ifndef') conds.push(p.line);
      else if (dir === 'elif' || dir === 'else') { if (!conds.length) report(p.line, p.col, `#${dir} with no #if`); }
      else if (dir === 'endif') { if (!conds.pop()) report(p.line, p.col, '#endif with no #if'); }
      else if (dir === 'include' || dir === 'include_next') includeOf(text.slice(toks[1].col - 1 + dir.length).trim(), p);
      continue;
    }
    for (const t of toks) {
      if (t.t !== 'op') continue;
      if (t.v === '(' || t.v === '[' || t.v === '{') open.push({ v: t.v, ...at(t.col) });
      else if (CLOSE[t.v]) {
        const p = at(t.col), o = open.pop();
        if (!o) report(p.line, p.col, `'${t.v}' closes no '${CLOSE[t.v]}'`);
        else if (o.v !== CLOSE[t.v]) report(p.line, p.col, `'${t.v}' closes the '${o.v}' of line ${o.line}`);
      }
    }
  }
  for (const o of open) report(o.line, o.col, `the '${o.v}' is not closed`);
  for (const l of conds) report(l, 1, 'the #if has no #endif');
  return { diagnostics: diagnostics.sort((a, b) => a.line - b.line || a.col - b.col) };

  function includeOf(rest, p) {
    const m = /^(<([^>]+)>|"([^"]+)")/.exec(rest);
    if (!m) { report(p.line, p.col, '#include names a header: #include <stdint.h> or #include "file.h"'); return; }
    const name = m[2] ?? m[3];
    if (m[3] != null && have.has(resolved(file, name).toLowerCase())) return;
    if (known(cpu, name)) return;
    if (m[3] != null) { report(p.line, p.col, `the header '${name}' is not in the project`); return; }
    report(p.line, p.col, `the header '${name}' is not one of ${c.compiler}'s that Silinx knows: ${c.build} says whether ${c.compiler} has it`, 'warning');
  }
}

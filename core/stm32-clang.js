// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32 program compiled in the browser edition (#6647, phase 2): by clang and ld.lld in WebAssembly
// (@silinx/clang-arm, the Zynq PS's, #5904), as the local server's arm-none-eabi-gcc compiles it (core/stm32-compile.js:
// the same sources in src/, Silinx's files in silinx/, the same options for the part's core), clang compiling each file
// for Thumb (thumbv7m for the Cortex-M3, thumbv7em for the M4) and ld.lld linking them to out/<name>.elf. clang-arm's
// sysroot is built for the ARM state only, so the browser's build links no C library: Silinx's silinx/runtime.c gives
// what compiled C calls by itself (memcpy, memmove, memset, memcmp, strlen, their __aeabi_ forms, the 64-bit divisions);
// floating point and the C library's functions (printf…) need the local server's gcc, said by the link's error. The
// compiler's and the linker's messages are the console's lines, by the project's file and line, as gcc's. Isomorphic
// ES module, no DOM: the steps, their file tree, their messages; a runner runs each step (`run`: @silinx/clang-arm's
// commands, in a page's worker or in Node).
import { STM32_CFLAGS, stm32FileOf, stm32Messages, stm32Script, stm32SilinxFiles, stm32Src, stm32Units } from './stm32-compile.js';

/** Silinx's runtime of the browser's build (C, freestanding): the memory functions and their __aeabi_ forms, the
 *  64-bit divisions (__aeabi_uldivmod, __aeabi_ldivmod: their quotient in r0:r1, their remainder in r2:r3). Weak: a
 *  program's own replace them. */
const STM32_RUNTIME = String.raw`/* Silinx's runtime of an STM32 program built by clang in the browser (#6647): what C calls by itself, with no C
 * library to link. Copyright 2026 Pedro Maló, AGPL-3.0-only (Silinx's own). */
#include <stddef.h>
#include <stdint.h>
#define WEAK __attribute__((weak))

WEAK void *memcpy(void *d, const void *s, size_t n) { unsigned char *a = d; const unsigned char *b = s; while (n--) *a++ = *b++; return d; }
WEAK void *memmove(void *d, const void *s, size_t n) {
  unsigned char *a = d; const unsigned char *b = s;
  if (a < b) while (n--) *a++ = *b++;
  else { a += n; b += n; while (n--) *--a = *--b; }
  return d;
}
WEAK void *memset(void *d, int c, size_t n) { unsigned char *a = d; while (n--) *a++ = (unsigned char) c; return d; }
WEAK int memcmp(const void *x, const void *y, size_t n) {
  const unsigned char *a = x, *b = y;
  for (; n; n--, a++, b++) if (*a != *b) return *a - *b;
  return 0;
}
WEAK size_t strlen(const char *s) { const char *e = s; while (*e) e++; return (size_t) (e - s); }

WEAK void __aeabi_memcpy(void *d, const void *s, size_t n) { memcpy(d, s, n); }
WEAK void __aeabi_memcpy4(void *d, const void *s, size_t n) { memcpy(d, s, n); }
WEAK void __aeabi_memcpy8(void *d, const void *s, size_t n) { memcpy(d, s, n); }
WEAK void __aeabi_memmove(void *d, const void *s, size_t n) { memmove(d, s, n); }
WEAK void __aeabi_memmove4(void *d, const void *s, size_t n) { memmove(d, s, n); }
WEAK void __aeabi_memmove8(void *d, const void *s, size_t n) { memmove(d, s, n); }
WEAK void __aeabi_memset(void *d, size_t n, int c) { memset(d, c, n); }
WEAK void __aeabi_memset4(void *d, size_t n, int c) { memset(d, c, n); }
WEAK void __aeabi_memset8(void *d, size_t n, int c) { memset(d, c, n); }
WEAK void __aeabi_memclr(void *d, size_t n) { memset(d, 0, n); }
WEAK void __aeabi_memclr4(void *d, size_t n) { memset(d, 0, n); }
WEAK void __aeabi_memclr8(void *d, size_t n) { memset(d, 0, n); }

/* the 64-bit unsigned division by shifts and subtractions (0 by 0: 0, its remainder n) */
uint64_t __silinx_udivmoddi4(uint64_t n, uint64_t d, uint64_t *rem) {
  uint64_t q = 0, r = 0;
  if (d == 0) { *rem = n; return 0; }
  for (int i = 63; i >= 0; i--) {
    r = (r << 1) | ((n >> i) & 1);
    if (r >= d) { r -= d; q |= (uint64_t) 1 << i; }
  }
  *rem = r;
  return q;
}
/* the signed one: the quotient truncated toward 0, the remainder of n's sign */
int64_t __silinx_divmoddi4(int64_t n, int64_t d, int64_t *rem) {
  uint64_t un = n < 0 ? -(uint64_t) n : (uint64_t) n, ud = d < 0 ? -(uint64_t) d : (uint64_t) d, ur;
  uint64_t uq = __silinx_udivmoddi4(un, ud, &ur);
  *rem = n < 0 ? -(int64_t) ur : (int64_t) ur;
  return (n < 0) != (d < 0) ? -(int64_t) uq : (int64_t) uq;
}
/* AEABI's: n in r0:r1, d in r2:r3; the quotient back in r0:r1, the remainder in r2:r3 */
__asm__(
  "  .syntax unified\n  .thumb\n  .text\n"
  "  .weak __aeabi_uldivmod\n  .thumb_func\n  .type __aeabi_uldivmod, %function\n"
  "__aeabi_uldivmod:\n  push {r4, lr}\n  sub sp, sp, #16\n  add r4, sp, #8\n  str r4, [sp]\n"
  "  bl __silinx_udivmoddi4\n  ldrd r2, r3, [sp, #8]\n  add sp, sp, #16\n  pop {r4, pc}\n"
  "  .weak __aeabi_ldivmod\n  .thumb_func\n  .type __aeabi_ldivmod, %function\n"
  "__aeabi_ldivmod:\n  push {r4, lr}\n  sub sp, sp, #16\n  add r4, sp, #8\n  str r4, [sp]\n"
  "  bl __silinx_divmoddi4\n  ldrd r2, r3, [sp, #8]\n  add sp, sp, #16\n  pop {r4, pc}\n");
`;

/** An object file's path in the build folder: out/obj/, its unit's path flattened. */
const objOf = (unit) => `out/obj/${unit.replace(/\//g, '_')}.o`;

/** The build's units for clang: stm32Units's and Silinx's runtime. */
const clangUnits = (prog) => [...stm32Units(prog), 'silinx/runtime.c'];

/**
 * The steps that make the program's ELF in its build folder (as stm32GccCommand's one gcc command does): clang compiles
 * each unit to its object, then ld.lld links them with the linker script, no library: [{ tool: 'clang' | 'ld.lld', args }].
 */
export function stm32ClangSteps(prog) {
  const units = clangUnits(prog);
  return [
    ...units.map((u) => ({ tool: 'clang', args: [`--target=${prog.part.target}`, ...prog.part.cflags, ...STM32_CFLAGS, '-fno-builtin', '-c', u, '-o', objOf(u)] })),
    { tool: 'ld.lld', args: ['-T', stm32Script(prog), '--gc-sections', ...units.map(objOf), '-o', prog.elf, `-Map=${prog.elf.replace(/\.elf$/, '.map')}`] },
  ];
}

/** The build folder's file tree for clang ({ name: text | { … } }): the program's sources (`texts`: their project paths
 *  to their text) in src/, Silinx's files and runtime in silinx/, out/ with its objects' folder. */
function stm32ClangTree(prog, texts) {
  const tree = { src: {}, silinx: { ...stm32SilinxFiles(prog.id, { startup: !!prog.startup, script: !!prog.script }), 'runtime.c': STM32_RUNTIME }, out: { obj: {} } };
  for (const f of prog.sources) {
    const parts = stm32Src(prog, f).slice(4).split('/');
    let d = tree.src;
    for (const p of parts.slice(0, -1)) d = d[p] ??= {};
    d[parts.at(-1)] = texts[f] ?? '';
  }
  return tree;
}

const LLD = /^ld\.lld: (error|warning): (.*)$/;
const REF = /^>>> referenced by .*\((.+?):(\d+)\)$/;
const FLOAT = /^undefined symbol: __aeabi_(?:[fd]\w+|u?i2[fd]|u?l2[fd])$/;

/** clang's and ld.lld's output (`text`) as the console's lines, as stm32Messages says gcc's: { errors, warnings }; an
 *  undefined symbol by the file and line that refers to it, a floating-point helper's said as such. */
function stm32ClangMessages(text, fileOf = () => null, part = null) {
  const lines = String(text).split(/\r?\n/), rest = [], lld = [];
  let float = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const d = /^clang: (?:fatal )?error: (.*)$/.exec(line);
    if (d) { lld.push(`ERROR: ${d[1]}`); continue; }
    const m = LLD.exec(line);
    if (!m) { if (!/^>>> /.test(line)) rest.push(line); continue; }
    if (/will not fit in region/.test(m[2])) { rest.push(m[2]); continue; }
    if (FLOAT.test(m[2])) { float = true; continue; }
    const r = REF.exec(String(lines[i + 1] || '').trimEnd()) || REF.exec(String(lines[i + 2] || '').trimEnd());
    const at = r ? `${fileOf(r[1]) || r[1].split(/[\\/]/).pop()}:${r[2]}: ` : '';
    lld.push(`${m[1] === 'error' ? 'ERROR' : 'WARNING'}: ${at}${m[2].replace(/^undefined symbol: (.+)$/, 'undefined reference to `$1\'')}`);
  }
  if (float) lld.push('ERROR: the program uses floating point, which the browser\'s build cannot link yet (no C library for Thumb in it): compile it with the local server\'s arm-none-eabi-gcc');
  const g = stm32Messages(rest.join('\n'), fileOf, part);
  const seen = new Set();
  const once = (a) => a.filter((l) => !seen.has(l) && seen.add(l));
  return { errors: once([...g.errors, ...lld.filter((l) => l.startsWith('ERROR'))]), warnings: once([...g.warnings, ...lld.filter((l) => l.startsWith('WARNING'))]) };
}

/**
 * The program built by clang: `run(tool, args, tree)` runs one step on the build's file tree and returns { tree,
 * output, ok } (the tree with its new files; @silinx/clang-arm's commands do in a test or a worker). { elf (its bytes,
 * or null), errors, warnings }.
 */
export async function stm32ClangBuild(prog, texts, run) {
  let tree = stm32ClangTree(prog, texts);
  const out = [];
  for (const step of stm32ClangSteps(prog)) {
    const r = await run(step.tool, step.args, tree);
    out.push(r.output || '');
    tree = r.tree ?? tree;
    if (!r.ok) {
      const m = stm32ClangMessages(out.join('\n'), (p) => stm32FileOf(p, '', prog), prog.id);
      if (!m.errors.length) m.errors.push(`ERROR: ${step.tool} failed: ${String(r.output || 'no message').trim().split('\n').slice(-2).join(' ').slice(0, 300)}`);
      return { elf: null, ...m };
    }
  }
  const m = stm32ClangMessages(out.join('\n'), (p) => stm32FileOf(p, '', prog), prog.id);
  let elf = tree;
  for (const p of prog.elf.split('/')) elf = elf?.[p];
  return { elf: elf instanceof Uint8Array ? elf : null, ...m };
}

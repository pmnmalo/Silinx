// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An STM32 program compiled in the browser edition (#6647, phase 2): by clang and ld.lld in WebAssembly
// (@silinx/clang-arm, the Zynq PS's, #5904), as the local server's arm-none-eabi-gcc compiles it (core/stm32-compile.js:
// the same sources in src/, Silinx's files in silinx/, the same options for the part's core), clang compiling each file
// for Thumb (thumbv7m for the Cortex-M3, thumbv7em for the M4) and ld.lld linking them to out/<name>.elf with the C
// library of the part's core, clang-arm's Thumb multilibs (#7037: picolibc's libc and libm, compiler-rt's builtins, as
// gcc's newlib-nano and libgcc): floating point, <math.h>, snprintf, the 64-bit divisions. The
// compiler's and the linker's messages are the console's lines, by the project's file and line, as gcc's. Isomorphic
// ES module, no DOM: the steps, their file tree, their messages; a runner runs each step (`run`: @silinx/clang-arm's
// commands, in a page's worker or in Node).
import { STM32_CFLAGS, stm32FileOf, stm32Messages, stm32Script, stm32SilinxFiles, stm32Src, stm32Units } from './stm32-compile.js';

/** Silinx's stdio of the browser's build (C): picolibc's printf writes to the program's `stdout`, and with none to
 *  write to it writes nothing, as gcc's newlib-nano with nosys's _write does; weak, a program's own replace them. */
export const STM32_STDIO = String.raw`/* Silinx's stdio of an STM32 program built by clang in the browser (#7037): picolibc's streams, writing nothing
 * (as gcc's build with nosys's _write). A program's own stdin, stdout and stderr replace them. Copyright 2026 Pedro Maló,
 * AGPL-3.0-only (Silinx's own). */
#include <stdio.h>

static int silinx_put(char c, FILE *f) { (void) f; return (unsigned char) c; }
static int silinx_get(FILE *f) { (void) f; return EOF; }
static FILE silinx_stdio = FDEV_SETUP_STREAM(silinx_put, silinx_get, NULL, _FDEV_SETUP_RW);
__attribute__((weak)) FILE *const stdin = &silinx_stdio;
__attribute__((weak)) FILE *const stdout = &silinx_stdio;
__attribute__((weak)) FILE *const stderr = &silinx_stdio;
`;

/** An object file's path in the build folder: out/obj/, its unit's path flattened. */
const objOf = (unit) => `out/obj/${unit.replace(/\//g, '_')}.o`;

/** The build's units for clang: stm32Units's and Silinx's stdio; another part's program (the Raspberry Pi Pico's, #9231:
 *  core/rp2040-compile.js) gives its own Silinx units (`silinxUnits`), its files (`silinxFiles`), its linker script
 *  (`ld`), its multilib's folder (`libdir`) and the linker's own options (`ldflags`). */
const clangUnits = (prog) => (prog.silinxUnits ? [...prog.silinxUnits, ...prog.units.map((f) => stm32Src(prog, f))] : [...stm32Units(prog), 'silinx/stdio.c']);
const clangScript = (prog) => (prog.ld && !prog.script ? prog.ld : stm32Script(prog));

/** The sysroot's libraries in the tools' file system: picolibc's and compiler-rt's builtins, each core's multilib
 *  (@silinx/clang-arm's /usr/arm-none-eabi/lib/<folder>, #7037): the Cortex-M3's ARMv7-M, the M4's ARMv7E-M, soft float. */
const STM32_LIBDIRS = { 'thumbv7m-none-eabi': '/usr/arm-none-eabi/lib/thumb/v7-m/nofp', 'thumbv7em-none-eabi': '/usr/arm-none-eabi/lib/thumb/v7e-m/nofp' };

/**
 * The steps that make the program's ELF in its build folder (as stm32GccCommand's one gcc command does): clang compiles
 * each unit to its object, then ld.lld links them with the linker script, picolibc and compiler-rt's builtins of the part's core: [{ tool: 'clang' | 'ld.lld', args }].
 */
export function stm32ClangSteps(prog) {
  const units = clangUnits(prog);
  return [
    ...units.map((u) => ({ tool: 'clang', args: [`--target=${prog.part.target}`, ...prog.part.cflags, ...STM32_CFLAGS, '-fno-builtin', '-c', u, '-o', objOf(u)] })),
    { tool: 'ld.lld', args: ['-T', clangScript(prog), ...(prog.ldflags ?? []), '--gc-sections', ...units.map(objOf), `-L${prog.libdir ?? STM32_LIBDIRS[prog.part.target]}`,
      '--start-group', '-lc', '-lm', '-lclang_rt.builtins', '--end-group', '-o', prog.elf, `-Map=${prog.elf.replace(/\.elf$/, '.map')}`] },
  ];
}

/** The build folder's file tree for clang ({ name: text | { … } }): the program's sources (`texts`: their project paths
 *  to their text) in src/, Silinx's files and stdio in silinx/, out/ with its objects' folder. */
function stm32ClangTree(prog, texts) {
  const silinx = prog.silinxFiles ?? { ...stm32SilinxFiles(prog.id, { startup: !!prog.startup, script: !!prog.script }), 'stdio.c': STM32_STDIO };
  const tree = { src: {}, silinx: { ...silinx }, out: { obj: {} } };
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

/** clang's and ld.lld's output (`text`) as the console's lines, as stm32Messages says gcc's: { errors, warnings }; an
 *  undefined symbol by the file and line that refers to it. */
function stm32ClangMessages(text, fileOf = () => null, part = null) {
  const lines = String(text).split(/\r?\n/), rest = [], lld = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const d = /^clang: (?:fatal )?error: (.*)$/.exec(line);
    if (d) { lld.push(`ERROR: ${d[1]}`); continue; }
    const m = LLD.exec(line);
    if (!m) { if (!/^>>> /.test(line)) rest.push(line); continue; }
    if (/will not fit in region/.test(m[2])) { rest.push(m[2]); continue; }
    const r = REF.exec(String(lines[i + 1] || '').trimEnd()) || REF.exec(String(lines[i + 2] || '').trimEnd());
    const at = r ? `${fileOf(r[1]) || r[1].split(/[\\/]/).pop()}:${r[2]}: ` : '';
    lld.push(`${m[1] === 'error' ? 'ERROR' : 'WARNING'}: ${at}${m[2].replace(/^undefined symbol: (.+)$/, 'undefined reference to `$1\'')}`);
  }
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
      const m = stm32ClangMessages(out.join('\n'), (p) => stm32FileOf(p, '', prog), prog.part);
      if (!m.errors.length) m.errors.push(`ERROR: ${step.tool} failed: ${String(r.output || 'no message').trim().split('\n').slice(-2).join(' ').slice(0, 300)}`);
      return { elf: null, ...m };
    }
  }
  const m = stm32ClangMessages(out.join('\n'), (p) => stm32FileOf(p, '', prog), prog.part);
  let elf = tree;
  for (const p of prog.elf.split('/')) elf = elf?.[p];
  return { elf: elf instanceof Uint8Array ? elf : null, ...m };
}

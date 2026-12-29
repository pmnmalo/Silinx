// @silinx/mips-gcc (#11103): picolibc, the C library, built for the PIC32MX360F512L by native.sh's GCC (the oracle's, whose
// code is the package's): its libc (ctype, string, stdlib, search, errno, tinystdio; libos's fallback: sbrk on the linker
// script's heap, raise, signal…) and libm (math, common) from its source as it is, by the source lists of its CMakeLists.txt
// files, with Silinx's configuration and port (build/picolibc/: picolibc.h, the standard streams on a UART, _exit) and
// picolibc's own setjmp for MIPS. Its memcpy and its kin are the C ones: MIPS's in assembly are for a processor with a cache.
// Writes libc.a and libm.a in dist/sysroot/picolibc/lib/ and the headers in dist/sysroot/picolibc/include/. No meson: its
// options are picolibc.h's.
//   usage: node picolibc.mjs <dist folder> <picolibc's source folder> <the native toolchain's bin folder>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { TARGET, CODE } from '../src/flags.js';

const PORT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'picolibc');
const [dist, pl, bin] = process.argv.slice(2).map((p) => path.resolve(p));
if (!bin) { console.error('usage: picolibc.mjs <dist> <picolibc source> <native bin>'); process.exit(2); }

// a folder's sources, its CMakeLists.txt's picolibc_sources() lists, the branches of Silinx's options
const OPTIONS = { ENABLE_MALLOC: true, __IO_FLOAT_EXACT: true, POSIX_CONSOLE: false };
function sources(dir) {
  const stack = [true], list = [];
  for (const l of fs.readFileSync(path.join(pl, dir, 'CMakeLists.txt'), 'utf8').split('\n').map((x) => x.trim())) {
    let m;
    if ((m = /^if\((?:DEFINED )?(\w+)\)/.exec(l))) stack.push(stack.at(-1) && !!OPTIONS[m[1]]);
    else if (/^else\(\)/.test(l)) stack.push(!stack.pop() && stack.at(-1));
    else if (/^endif\(\)/.test(l)) stack.pop();
    else if (/^[\w.-]+\.c$/.test(l) && stack.at(-1)) list.push(path.join(pl, dir, l));
  }
  if (!list.length) throw new Error(`${dir}: no source in its CMakeLists.txt`);
  return [...new Set(list)];     // (libm/common's list has frexpl.c twice)
}
const LIBS = {
  'libc.a': [...['libc/ctype', 'libc/string', 'libc/stdlib', 'libc/search', 'libc/errno', 'libc/stdio', 'libos/fallback'].flatMap(sources),
    path.join(pl, 'libc/machine/mips/setjmp.S'), ...['uart.c', 'stdin.c', 'stdout.c', 'stderr.c', 'exit.c'].map((f) => path.join(PORT, f))],
  'libm.a': ['libm/math', 'libm/common'].flatMap(sources),
};

// the headers: picolibc's libc/include/ as it is, and picolibc.h
const inc = path.join(dist, 'sysroot/picolibc/include'), lib = path.join(dist, 'sysroot/picolibc/lib');
fs.cpSync(path.join(pl, 'libc/include'), inc, { recursive: true, filter: (f) => !/(CMakeLists\.txt|meson\.build)$/.test(f) });
fs.copyFileSync(path.join(PORT, 'picolibc.h'), path.join(inc, 'picolibc.h'));
fs.mkdirSync(lib, { recursive: true });

const run = promisify(execFile), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-picolibc-'));
const flags = [...TARGET, ...CODE, '-Os', '-w', '-std=gnu18', '-nostdinc', ...['pic32', 'picolibc', 'gcc'].flatMap((d) => ['-isystem', path.join(dist, 'sysroot', d, 'include')]),
  ...['libc/locale', 'libm/common', 'libc/stdio'].map((d) => `-I${path.join(pl, d)}`), '-D_LIBC', '-include', path.join(inc, 'picolibc.h')];
for (const [name, srcs] of Object.entries(LIBS)) {
  const dir = path.join(tmp, name), objs = [];
  fs.mkdirSync(dir);
  // (a libc's function is no builtin of the compiler's: a loop or a call of its own body made into a call of itself)
  const own = name === 'libc.a' ? ['-fno-builtin'] : [], queue = [...srcs], bad = [];
  await Promise.all(Array.from({ length: os.availableParallelism() }, async () => {
    for (let s; (s = queue.shift());) {
      const obj = `${path.relative(s.startsWith(pl) ? pl : PORT, s).replace(/[/\\]/g, '_').replace(/\.[cS]$/, '')}.o`;
      objs.push(obj);
      await run(path.join(bin, 'mipsel-elf-gcc'), [...flags, ...own, `-I${path.dirname(s)}`, '-c', s, '-o', path.join(dir, obj)]).catch((e) => bad.push(`${s}:\n${e.stderr || e}`));
    }
  }));
  if (bad.length) { console.error(`${name}: ${bad.length} sources refused\n${bad.slice(0, 10).join('\n').slice(0, 8000)}`); process.exit(1); }
  if (new Set(objs).size !== objs.length) throw new Error(`${name}: two objects of one name`);
  execFileSync(path.join(bin, 'mipsel-elf-ar'), ['rcsD', path.join(lib, name), ...objs.sort()], { cwd: dir });
  console.log(`${name}: ${objs.length} objects, ${fs.statSync(path.join(lib, name)).size} bytes`);
}
fs.rmSync(tmp, { recursive: true, force: true });

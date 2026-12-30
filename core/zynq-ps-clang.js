// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq board's PS program compiled in the browser edition (#5904): by clang and lld in WebAssembly, the ARM back end
// only (@silinx/clang-arm, pmnmalo/clang-arm: LLVM 23.1, its sysroot compiler-rt's builtins and picolibc), as the local
// server's arm-none-eabi-gcc compiles it (core/zynq-ps-compile.js): the same sources in src/, Silinx's startup code and
// linker script in silinx/ (when the user has none), the same options for the Cortex-A9 (the ARM state, no floating-point
// unit, freestanding C, -O2), clang compiling each file and ld.lld linking them to out/<id>.elf, the ELF checked by psElf. The
// compiler's and the linker's messages are the console's lines, by the project's file and line, as gcc's. Isomorphic ES
// module, no DOM: the command, its file tree, its messages; the browser's worker runs it (web/js/zynq-ps-browser.js).
import { PS_CFLAGS, psLinkerScript, psMessages, psStartup } from './zynq-ps-compile.js';

/** The LLVM and the picolibc @silinx/clang-arm is built of (pmnmalo/clang-arm's build.sh: LLVM's own source at this
 *  tag with YoWASP's WASI patch ported to it). */
export const CLANG_LLVM = 'llvmorg-23.1.8';
const CLANG_PICOLIBC = '1.8.12';
// (followed by the monthly Pins workflow, scripts/check-pins.mjs, #5649: the package is built in a repository of its own)
const UPDATE = 'pmnmalo/clang-arm\'s build.sh (LLVM_REF: LLVM\'s source at the new tag, patches/llvm-wasi.patch ported to it; PICOLIBC_TAG and its commit), '
  + 'a v* tag there (its CI publishes @silinx/clang-arm), then its version in package.json and these constants';
export const PINNED = [
  { kind: 'tag', name: 'LLVM (@silinx/clang-arm\'s clang and lld, a Zynq\'s PS programs in the browser)', repo: 'llvm/llvm-project', tag: CLANG_LLVM, update: UPDATE },
  { kind: 'tag', name: 'picolibc (@silinx/clang-arm\'s C library)', repo: 'picolibc/picolibc', tag: CLANG_PICOLIBC, update: UPDATE },
];

/** clang's target, the Cortex-A9's: ARMv7-A, bare metal, the EABI. */
export const CLANG_TARGET = 'armv7a-none-eabi';
/** The sysroot's libraries in the tools' file system (the package's /usr/arm-none-eabi/lib): picolibc and compiler-rt's
 *  builtins (newlib's nosys stubs and libgcc in gcc's link). */
export const CLANG_LIBDIR = '/usr/arm-none-eabi/lib';

/** An object file's path in the build folder: out/obj/, its unit's path flattened and its suffix kept (src/lib/uart.c:
 *  out/obj/src_lib_uart.c.o), so that main.c's and main.S's are two. */
const objOf = (unit) => `out/obj/${unit.replace(/\//g, '_')}.o`;

/**
 * The steps that make the program's ELF in its build folder (as psCommand's one gcc command does): clang compiles each
 * unit (src/…, and Silinx's silinx/startup.S when the user has none) to its object, then ld.lld links them with Silinx's
 * ps.ld or the user's, picolibc and compiler-rt's builtins, its map beside the ELF: [{ tool: 'clang' | 'ld.lld', args }].
 * (Two tools, not clang's driver linking: under WASI the driver finds no ld.lld program to run, @silinx/clang-arm's
 * runClang runs its subcommands, and they write their objects in /tmp.)
 */
// (-gno-key-instructions: each line a statement of the line table's, its breakpoints', as a Pico's; the code the same)
export function psClangSteps({ prog, units }) {
  const script = prog.script ? `src/${prog.script.slice(prog.dir.length + 1)}` : 'silinx/ps.ld';
  const all = [...(prog.startup ? [] : ['silinx/startup.S']), ...units];
  return [
    ...all.map((u) => ({ tool: 'clang', args: [`--target=${CLANG_TARGET}`, ...PS_CFLAGS, '-gno-key-instructions', '-c', u, '-o', objOf(u)] })),
    { tool: 'ld.lld', args: ['-T', script, ...all.map(objOf), `-L${CLANG_LIBDIR}`, '--start-group', '-lc', '-lclang_rt.builtins', '--end-group',
      '-o', prog.elf, `-Map=${prog.elf.replace(/\.elf$/, '.map')}`] },
  ];
}

/**
 * The build folder's file tree for clang (@yowasp/runtime's: { name: text | bytes | { … } }): the program's sources
 * (`texts`: their project paths to their text) in src/, Silinx's startup code and linker script in silinx/, out/ with its
 * objects' folder, obj/, empty.
 */
export function psClangTree(prog, texts) {
  const tree = { src: {}, silinx: { 'startup.S': psStartup(prog.memory, prog.irq), 'ps.ld': psLinkerScript(prog.memory) }, out: { obj: {} } };
  for (const f of prog.sources) {
    const parts = f.slice(prog.dir.length + 1).split('/');
    let d = tree.src;
    for (const p of parts.slice(0, -1)) d = d[p] ??= {};
    d[parts.at(-1)] = texts[f] ?? '';
  }
  return tree;
}

// clang's driver's errors (`clang: error: …`, no file) and ld.lld's lines: `ld.lld: error: …`, `ld.lld: warning: …`, an undefined symbol's `>>> referenced by main.c:5 (src/main.c:5)`
const LLD = /^ld\.lld: (error|warning): (.*)$/;
const REF = /^>>> referenced by .*\((.+?):(\d+)\)$/;
// its region overflowed: `section '.text' will not fit in region 'OCM': overflowed by 120 bytes`, said as GNU ld says it
const LLD_OVERFLOW = /will not fit in region '(?:OCM|DDR)': overflowed by (\d+) bytes/;

/** clang's and ld.lld's output (`text`) as the console's lines, as psMessages says gcc's: { errors, warnings }; an
 *  undefined symbol by the file and line that refers to it, its memory `mem` overflowed said once, as such. */
export function psClangMessages(text, fileOf = () => null, mem = undefined) {
  const lines = String(text).split(/\r?\n/), rest = [], lld = [];
  let overflow = null;
  for (let i = 0; i < lines.length; i++) {
    const d = /^clang: (?:fatal )?error: (.*)$/.exec(lines[i].trimEnd());
    if (d) { lld.push(`ERROR: ${d[1]}`); continue; }
    const m = LLD.exec(lines[i].trimEnd());
    if (!m) { if (!REF.test(lines[i].trimEnd()) && !/^>>> /.test(lines[i])) rest.push(lines[i]); continue; }
    const o = LLD_OVERFLOW.exec(m[2]);
    if (o) { overflow ??= o[1]; continue; }
    const r = REF.exec(String(lines[i + 1] || '').trimEnd()) || REF.exec(String(lines[i + 2] || '').trimEnd());
    const at = r ? `${fileOf(r[1]) || r[1].split(/[\\/]/).pop()}:${r[2]}: ` : '';
    lld.push(`${m[1] === 'error' ? 'ERROR' : 'WARNING'}: ${at}${m[2].replace(/^undefined symbol: (.+)$/, 'undefined reference to `$1\'')}`);
  }
  const g = psMessages([...rest, ...(overflow ? [`region \`OCM' overflowed by ${overflow} bytes`] : [])].join('\n'), fileOf, mem);
  const seen = new Set();
  const once = (a) => a.filter((l) => !seen.has(l) && seen.add(l));
  return { errors: once([...g.errors, ...lld.filter((l) => l.startsWith('ERROR'))]), warnings: once([...g.warnings, ...lld.filter((l) => l.startsWith('WARNING'))]) };
}

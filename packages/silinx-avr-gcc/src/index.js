// @silinx/avr-gcc (#5934): an Arduino Uno's, Nano's, Pro Mini's, Mega 2560's or Leonardo's, or a Pro Micro's sketch built to its .hex in the browser or in Node, by Arduino's own
// avr-gcc 7.3.0 and binutils compiled to WebAssembly (the package's dist/tools/), with Arduino's sysroot (dist/sysroot/) and
// its AVR core, Wire and SPI precompiled (dist/arduino/). Isomorphic, no dependency: the caller gives the package's files
// (`read(path)`: a dist/ file's bytes, as Silinx's loader keeps them), each tool runs in a WebAssembly instance of its own
// on a file system in memory.
//
//   const gcc = await createAvrGcc({ read: (p) => fs.promises.readFile(new URL(`../dist/${p}`, import.meta.url)) });
//   const r = await gcc.buildSketch({ files: { 'blink.ino': 'void setup() {}\nvoid loop() {}\n' } });
//   r.ok, r.hex, r.size, r.messages, r.log
import { buildCore } from './core-build.js';
import { archivesOf, chipOf, fcpuOf, CORE_FCPU, compileSteps, linkSteps, BOARDS, ARDUINO_CORE } from './flags.js';
import { sketchCpp } from './sketch.js';
import { createTools } from './tools.js';
import { dataSize, hexSize } from './sizes.js';

export { BOARDS, CHIPS, ARDUINO_CORE, archivesOf, compileSteps, linkSteps } from './flags.js';
export { sketchCpp, inoFunctions } from './sketch.js';

const TOOLS = ['cc1', 'cc1plus', 'as', 'ld', 'ar', 'objcopy'];
// a tool's files: the compilers read the headers, the linker the libraries
const NEEDS = { cc1: /^(sysroot\/(gcc\/include|gcc\/include-fixed|avr\/include)|arduino\/(core|variants|libraries)\/)/, ld: /^(sysroot\/(avr\/lib|gcc\/lib|ldscripts)|arduino\/lib\/)/ };
NEEDS.cc1plus = NEEDS.cc1;
const SOURCE = /\.(c|cpp|cc|cxx|S)$/;

/** The linker's files of `files` ([path, bytes]) a link reads: those of the folders its arguments name (a chip's
 *  libraries, not the others': 6 MB each). */
function linked(files, args) {
  const dir = (p) => p.slice(0, p.lastIndexOf('/')), dirs = new Set(args.map((a) => (a.startsWith('-L') ? a.slice(2) : dir(a))));
  return files.filter(([p]) => dirs.has(dir(p)));
}

/**
 * The toolchain: { buildSketch, compile, run } over the package's files. read(path) gives a dist/ file's bytes (a
 * Promise or not); require: Node's (createRequire), so that the tools' module runs there; scriptFunction(params, body): what
 * makes the tools' functions of their modules' text (a page's: through its Trusted Types policy; new Function's by
 * default).
 */
export async function createAvrGcc({ read, require, scriptFunction }) {
  const { run, manifest } = await createTools({
    name: '@silinx/avr-gcc', read, require, scriptFunction, needs: NEEDS,
    filesFor: (tool, files, args) => (tool === 'ld' ? linked(files, args) : files),
  });

  /** A source (`src`, in `work`) compiled to its object `obj`: { ok, log, work }. */
  async function compile(src, obj, work, options = {}) {
    let log = '', files = work;
    for (const step of compileSteps(src, obj, options)) {
      const r = await run(step.tool, step.args, files);
      log += r.log ? `${r.log}\n` : '';
      files = r.work;
      if (r.code !== 0) return { ok: false, log, work: files };
    }
    return { ok: true, log, work: files };
  }

  // (a source of the package's core: src/tools.js, shared by three packages, keeps its own reader to itself)
  const bytes = async (p) => { const b = await read(p); if (!b) throw new Error(`@silinx/avr-gcc: no ${p} in the package`); return b instanceof Uint8Array ? b : new Uint8Array(b); };
  // (each clock's archives, built once: a Promise by the board's chip, variant, define and clock)
  const cores = {};
  /** The archives a link of `board` takes: { archives (their paths), files (those of them that go in /w, built here) }. */
  async function coreOf(board, fcpu = fcpuOf(board)) {
    if (fcpu === CORE_FCPU) return { archives: archivesOf(board), files: {} };
    const { chip, variant, define } = BOARDS[board], key = [chip, variant, define, fcpu].join(' ');
    cores[key] ??= buildCore({ compile, run, files: manifest.files, bytes }, { board, fcpu });
    cores[key].catch(() => { delete cores[key]; });
    const files = await cores[key];
    return { archives: Object.keys(files), files };
  }

  /**
   * A sketch built: files (its folder's: name → text; .ino joined, .c / .cpp / .S compiled, .h included), main (its main
   * .ino: the first else), board (one of BOARDS); debug: its sources compiled with -g, as the Arduino AVR
   * core's recipes do (#6618: its ELF's line table and symbols, a debugger's; its .hex the same). { ok, hex, elf (its
   * bytes), size (the flash's bytes), data (the RAM's static bytes), log (the tools' messages, the sketch's files and
   * lines; then arduino-cli's two lines of its sizes, and its "Sketch too big" or "Not enough memory" past the board's),
   * cpp (the .ino made C++) }.
   */
  async function buildSketch({ files, main = null, board = 'arduino-uno', fcpu = fcpuOf(board), debug = true }) {
    if (!BOARDS[board]) throw new Error(`@silinx/avr-gcc: no board '${board}' (${Object.keys(BOARDS).join(', ')})`);
    // (this driver with an earlier version's files, which have the ATmega328P's alone)
    const archives = archivesOf(board);
    if (!archives.every((a) => manifest.files.includes(a.slice(1)))) throw new Error(`@silinx/avr-gcc: this version of the package has no ${chipOf(board).name} (the board '${board}')`);
    const names = Object.keys(files).sort();
    const inos = names.filter((n) => /\.ino$/.test(n));
    const first = main && inos.includes(main) ? main : inos[0];
    const enc = (t) => (typeof t === 'string' ? new TextEncoder().encode(t) : t);
    let work = Object.fromEntries(names.map((n) => [n, enc(files[n])]));
    let cpp = null;
    const sources = names.filter((n) => SOURCE.test(n));
    if (first) {
      cpp = sketchCpp([first, ...inos.filter((n) => n !== first)].map((n) => ({ name: n, text: new TextDecoder().decode(work[n]) })));
      work[cpp.name] = enc(cpp.cpp);
      sources.unshift(cpp.name);
    }
    if (!sources.length) return { ok: false, hex: null, size: 0, log: 'no .ino, C or C++ file to build', cpp: null };
    let log = '';
    const objs = [];
    for (const src of sources) {
      const obj = `${src.replace(/[^\w.-]/g, '_')}.o`;
      const r = await compile(src, obj, work, { board, fcpu, extra: debug ? ['-g'] : [] });
      log += r.log; work = r.work;
      if (!r.ok) return { ok: false, hex: null, size: 0, log, cpp: cpp?.cpp ?? null };
      objs.push(obj);
    }
    // the core's and the libraries' archives (an archive's member linked only when the sketch uses it)
    // (the sketch's objects in their names' order, as arduino-cli links them: counter.cpp.o before multi.ino.cpp.o)
    objs.sort();
    const lib = await coreOf(board, fcpu);
    work = { ...work, ...lib.files };
    for (const step of linkSteps(objs, lib.archives, { board })) {
      const r = await run(step.tool, step.args, work);
      log += r.log ? `${r.log}\n` : '';
      work = r.work;
      if (r.code !== 0) return { ok: false, hex: null, size: 0, log, cpp: cpp?.cpp ?? null };
    }
    const hex = new TextDecoder().decode(work['sketch.hex']);
    // (the sizes arduino-cli checks after the link, its words: the flash's upload, the RAM's static data)
    const size = hexSize(hex), data = dataSize(work['sketch.elf']), b = BOARDS[board];
    log += `Sketch uses ${size} bytes (${Math.round((100 * size) / b.flash)}%) of program storage space. Maximum is ${b.flash} bytes.\n`
      + `Global variables use ${data} bytes (${Math.round((100 * data) / b.ram)}%) of dynamic memory, leaving ${b.ram - data} bytes for local variables. Maximum is ${b.ram} bytes.\n`;
    if (size > b.flash) return { ok: false, hex: null, size, log: `${log}Sketch too big: ${size} bytes, the most ${board} takes is ${b.flash}\n`, cpp: cpp?.cpp ?? null };
    if (data > b.ram) return { ok: false, hex: null, size, log: `${log}Not enough memory: ${data} bytes of static data, ${board} has ${b.ram}\n`, cpp: cpp?.cpp ?? null };
    return { ok: true, hex, elf: work['sketch.elf'], size, data, log, cpp: cpp?.cpp ?? null };
  }
  return { buildSketch, compile, run, coreOf, manifest, core: ARDUINO_CORE, tools: TOOLS };
}

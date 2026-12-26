// @silinx/xc16 (#7812): a PIC24 board's C program (the Explorer 16/32's PIC24FJ1024GB610, or its dsPIC33EP512MU810, #11044) built to its .hex in the browser
// or in Node, by Microchip's XC16 v2.10 compiler and binutils built from their GPL source to WebAssembly (the package's
// dist/tools/), with Silinx's own runtime (its crt0, linker script and device header: dist/sysroot/silinx/; gcc's
// freestanding headers: dist/sysroot/include/). Isomorphic, no dependency: the caller gives the package's files
// (`read(path)`: a dist/ file's bytes), each tool runs in a WebAssembly instance of its own on a file system in memory.
//
//   const xc16 = await createXc16({ read: (p) => fs.promises.readFile(new URL(`../dist/${p}`, import.meta.url)) });
//   const r = await xc16.build({ files: { 'main.c': '#include <xc.h>\nint main(void) { TRISA = 0; LATA = 0x55; for (;;); }\n' } });
//   r.ok, r.hex, r.elf, r.map, r.words, r.data, r.log
import { compileSteps, linkSteps, DEVICES } from './flags.js';
import { createTools } from './tools.js';

export { DEVICES, LEVELS, HEAP, compileSteps, linkSteps } from './flags.js';

const TOOLS = ['cc1', 'as', 'ld', 'ar', 'bin2hex'];
// a tool's files: each reads the devices' database; the compiler the headers, the linker Silinx's runtime
const NEEDS = {
  cc1: /^(xc16\/bin\/|sysroot\/include\/|sysroot\/picolibc\/include\/|sysroot\/silinx\/include\/)/,
  as: /^xc16\/bin\//,
  ld: /^(xc16\/bin\/|sysroot\/silinx\/[^/]+\.gld$|sysroot\/silinx\/lib\/)/,
  ar: /^xc16\/bin\//,
  bin2hex: /^xc16\/bin\//,
};
const SOURCE = /\.(c|S|s)$/;
/** A file that ld needs for the device of its -p<device>: any but another device's library. */
function ofDevice(file, args) {
  const d = DEVICES[args.find((a) => a.startsWith('-p'))?.slice(2)], [, folder] = /^\/sysroot\/silinx\/(lib(?:\/.*)?)\/[^/]+$/.exec(file) ?? [];
  return !d || !folder || folder === d.lib;
}

/**
 * The toolchain: { build, compile, run } over the package's files. read(path) gives a dist/ file's bytes (a Promise or
 * not); require: Node's (createRequire), so that the tools' module runs there; scriptFunction(params, body): what
 * makes the tools' functions of their modules' text (a page's: through its Trusted Types policy; new Function's by
 * default); files: the dist/ files' list (else its
 * manifest.json's).
 */
export async function createXc16({ read, require, files, scriptFunction }) {
  const { run, manifest } = await createTools({
    name: '@silinx/xc16', read, require, scriptFunction, files, needs: NEEDS,
    // (as XC16's: "xc16-ld: …", cc1's "cc1: …")
    programName: (tool) => (tool === 'cc1' ? 'cc1' : `xc16-${tool}`),
    // (the linker given its own device's libraries, not the others')
    filesFor: (tool, list, args) => (tool === 'ld' ? list.filter(([p]) => ofDevice(p, args)) : list),
  });

  /** Steps run one after another on `work`, stopping at a failed one: { ok, log, work }. */
  async function steps(list, work) {
    let log = '', files = work;
    for (const step of list) {
      const r = await run(step.tool, step.args, files);
      log += r.log ? `${r.log}\n` : '';
      files = r.work;
      if (r.code !== 0) return { ok: false, log, work: files };
    }
    return { ok: true, log, work: files };
  }

  /** A source (`src`, in `work`) compiled to its object `obj`: { ok, log, work }. */
  const compile = (src, obj, work, options = {}) => steps(compileSteps(src, obj, options), work);

  /**
   * A program built: files (its folder's: name → text or bytes; .c compiled, .S preprocessed and assembled, .s assembled,
   * .h included), device ('24FJ1024GB610', '33EP512MU810'); debug: -g (its ELF's line table and symbols, a debugger's); optimize ('-O1',
   * the free edition's levels); extra: more compiler flags (-Dname, -Wall). { ok, hex, elf (its bytes), map (the linker's
   * map), words (the program memory's instruction words), data (the RAM's static bytes), log (the tools' messages, the
   * program's files and lines; then a line of its sizes) }.
   */
  async function build({ files, device = '24FJ1024GB610', debug = true, optimize = '-O1', extra = [] }) {
    const d = DEVICES[device];
    if (!d) throw new Error(`@silinx/xc16: no device '${device}' (${Object.keys(DEVICES).join(', ')})`);
    const names = Object.keys(files).sort();
    const enc = (t) => (typeof t === 'string' ? new TextEncoder().encode(t) : t);
    let work = Object.fromEntries(names.map((n) => [n, enc(files[n])]));
    const sources = names.filter((n) => SOURCE.test(n));
    const fail = (log) => ({ ok: false, hex: null, words: 0, data: 0, log });
    if (!sources.length) return fail('no C or assembly file to build');
    let log = '';
    const objs = [];
    for (const src of sources) {
      const obj = `${src.replace(/[^\w.-]/g, '_')}.o`;
      const r = await compile(src, obj, work, { device, debug, optimize, extra });
      log += r.log; work = r.work;
      if (!r.ok) return fail(log);
      objs.push(obj);
    }
    const r = await steps(linkSteps(objs, { device }), work);
    log += r.log; work = r.work;
    if (!r.ok || !work['program.hex']) return fail(log);
    const hex = new TextDecoder().decode(work['program.hex']), map = new TextDecoder().decode(work['program.map']);
    const words = programWords(map), data = dataSize(map);
    log += `Program: ${words} instruction words of ${device}'s ${d.words} (${Math.round((100 * words) / d.words)}%), static data ${data} bytes of its ${d.ram} of RAM (${Math.round((100 * data) / d.ram)}%)\n`;
    return { ok: true, hex, elf: work['program.elf'], map, words, data, log };
  }
  return { build, compile, run, manifest, devices: Object.keys(DEVICES), tools: TOOLS };
}

/** The program memory's instruction words the linker map counts ("program" memory: its bytes, three a word). */
function programWords(map) {
  const m = /Total "program" memory used \(bytes\):\s*0x[0-9a-f]+\s*\((\d+)\)/i.exec(map);
  return m ? Math.ceil(Number(m[1]) / 3) : 0;
}

/** The RAM the program's static data takes: the linker map's "data" memory's sections (.data, .bss, .ndata, .nbss…),
 *  the heap not counted (nor the stack, which the map lists apart). */
function dataSize(map) {
  const block = /"data" Memory[\s\S]*?Total "data" memory used/.exec(map)?.[0] ?? '';
  let n = 0;
  for (const [, name, dec] of block.matchAll(/^(\.\S+)\s+0x[0-9a-f]+\s+\d+\s+0x[0-9a-f]+\s+\((\d+)\)/gim)) if (name !== '.heap') n += Number(dec);
  return n;
}

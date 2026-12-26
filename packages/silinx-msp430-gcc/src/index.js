// @silinx/msp430-gcc (#6648): a TI LaunchPad's C program (the MSP430G2553's, the MSP430FR2433's) built to its .hex in the
// browser or in Node, by TI's own msp430-elf-gcc 9.3.1.11 and binutils 2.34 compiled to WebAssembly (the package's
// dist/tools/), with TI's sysroot (newlib, libgcc) and support files (msp430.h, the devices' headers and linker scripts:
// dist/sysroot/). Isomorphic, no dependency: the caller gives the package's files (`read(path)`: a dist/ file's bytes),
// each tool runs in a WebAssembly instance of its own on a file system in memory.
//
//   const gcc = await createMsp430Gcc({ read: (p) => fs.promises.readFile(new URL(`../dist/${p}`, import.meta.url)) });
//   const r = await gcc.build({ files: { 'main.c': '#include <msp430.h>\nint main(void) { WDTCTL = WDTPW | WDTHOLD; for (;;); }\n' } });
//   r.ok, r.hex, r.elf, r.size, r.data, r.log
import { compileSteps, linkSteps, DEVICES } from './flags.js';
import { createTools } from './tools.js';
import { dataSize, hexSize } from './sizes.js';

export { DEVICES, compileSteps, linkSteps } from './flags.js';

const TOOLS = ['cc1', 'as', 'ld', 'ar', 'objcopy'];
// a tool's files: the compiler reads the headers (and devices.csv), the assembler TI's headers, the linker the libraries
// and the linker scripts
const NEEDS = {
  cc1: /^sysroot\/(gcc\/include|gcc\/include-fixed|msp430-elf\/include|ti)\//,
  ld: /^sysroot\/(gcc\/lib|msp430-elf\/lib|ti)\//,
};
const SOURCE = /\.(c|S|s)$/;

/**
 * The toolchain: { build, compile, run } over the package's files. read(path) gives a dist/ file's bytes (a Promise or
 * not); require: Node's (createRequire), so that the tools' module runs there; scriptFunction(params, body): what
 * makes the tools' functions of their modules' text (a page's: through its Trusted Types policy; new Function's by
 * default).
 */
export async function createMsp430Gcc({ read, require, scriptFunction }) {
  const { run, manifest } = await createTools({
    name: '@silinx/msp430-gcc', read, require, scriptFunction, needs: NEEDS,
    // (as TI's: "msp430-elf-ld: …", cc1's "cc1: …")
    programName: (tool) => (tool === 'cc1' ? 'cc1' : `msp430-elf-${tool}`),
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

  /**
   * A program built: files (its folder's: name → text or bytes; .c compiled, .S preprocessed and assembled, .s assembled,
   * .h included), device ('msp430g2553', 'msp430fr2433'); debug: -g (its ELF's line table and symbols, a debugger's; as
   * TI's LINK_SPEC, no --gc-sections then); optimize ('-Os'); extra: more compiler flags (-Dname). { ok, hex, elf (its
   * bytes), size (the main memory's bytes, the vectors' included), data (the RAM's static bytes), log (the tools'
   * messages, the program's files and lines; then a line of its sizes) }.
   */
  async function build({ files, device = 'msp430g2553', debug = true, optimize = '-Os', extra = [] }) {
    const d = DEVICES[device];
    if (!d) throw new Error(`@silinx/msp430-gcc: no device '${device}' (${Object.keys(DEVICES).join(', ')})`);
    const names = Object.keys(files).sort();
    const enc = (t) => (typeof t === 'string' ? new TextEncoder().encode(t) : t);
    let work = Object.fromEntries(names.map((n) => [n, enc(files[n])]));
    const sources = names.filter((n) => SOURCE.test(n));
    if (!sources.length) return { ok: false, hex: null, size: 0, data: 0, log: 'no C or assembly file to build' };
    let log = '';
    const objs = [];
    for (const src of sources) {
      const obj = `${src.replace(/[^\w.-]/g, '_')}.o`;
      const r = await compile(src, obj, work, { device, debug, optimize, extra });
      log += r.log; work = r.work;
      if (!r.ok) return { ok: false, hex: null, size: 0, data: 0, log };
      objs.push(obj);
    }
    for (const step of linkSteps(objs, { device, debug })) {
      const r = await run(step.tool, step.args, work);
      log += r.log ? `${r.log}\n` : '';
      work = r.work;
      if (r.code !== 0) return { ok: false, hex: null, size: 0, data: 0, log };
    }
    const hex = new TextDecoder().decode(work['program.hex']);
    const size = hexSize(hex), data = dataSize(work['program.elf']);
    log += `Program: ${size} bytes of ${device}'s ${d.flash} (${Math.round((100 * size) / d.flash)}%), static data ${data} bytes of its ${d.ram} of RAM (${Math.round((100 * data) / d.ram)}%)\n`;
    return { ok: true, hex, elf: work['program.elf'], size, data, log };
  }
  return { build, compile, run, manifest, devices: Object.keys(DEVICES), tools: TOOLS };
}

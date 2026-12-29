// @silinx/mips-gcc (#11103): a C program of the PIC32MX360F512L (the Explorer 16/32's) built to its .hex in the browser or in
// Node, by GCC 16.2.0 and GNU binutils 2.45 compiled to WebAssembly (the package's dist/tools/), with Silinx's own headers,
// linker script and start-up code for the chip, picolibc and libgcc (dist/sysroot/). Isomorphic, no dependency: the caller
// gives the package's files (`read(path)`: a dist/ file's bytes), each tool runs in a WebAssembly instance of its own on a
// file system in memory.
//
//   const gcc = await createMipsGcc({ read: (p) => fs.promises.readFile(new URL(`../dist/${p}`, import.meta.url)) });
//   const r = await gcc.build({ files: { 'main.c': '#include <xc.h>\nint main(void) { TRISACLR = 1; for (;;) LATAINV = 1; }\n' } });
//   r.ok, r.hex, r.elf, r.size, r.data, r.config, r.log
import { compileSteps, linkSteps, preprocessSteps, DEVICES } from './flags.js';
import { configPragmas, configWords, configOptions, withoutConfig } from './config.js';
import { handlers, bytesIn } from './elf.js';
import { createTools } from './tools.js';
import { dataSize } from './sizes.js';

export { DEVICES, compileSteps, linkSteps } from './flags.js';
export { CONFIG, configPragmas, configWords } from './config.js';
export { symbols } from './elf.js';

const TOOLS = ['cc1', 'as', 'ld', 'ar', 'objcopy'];
// a tool's files: the compiler reads the headers, the linker the libraries, the start-up code and the linker script
const NEEDS = { cc1: /^sysroot\/\w+\/include\//, ld: /^sysroot\/(\w+\/lib\/|pic32\/[^/]+\.(ld|o)$)/ };
const SOURCE = /\.(c|S|s)$/, TEXT = /\.(c|h|S|inc)$/, CONFIG_LINE = /^[ \t]*#[ \t]*pragma[ \t]+config\b/m;

/**
 * The toolchain: { build, compile, run } over the package's files. read(path) gives a dist/ file's bytes (a Promise or
 * not); require: Node's (createRequire), so that the tools' module runs there; scriptFunction(params, body): what
 * makes the tools' functions of their modules' text (a page's: through its Trusted Types policy; new Function's by
 * default).
 */
export async function createMipsGcc({ read, require, scriptFunction }) {
  const { run, manifest } = await createTools({
    name: '@silinx/mips-gcc', read, require, scriptFunction, needs: NEEDS, programName: (tool) => (tool === 'cc1' ? 'cc1' : `mipsel-elf-${tool}`),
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

  /** The configuration words the C sources' #pragma config lines set, their headers' too: { words, log (its errors) }. */
  async function configuration(sources, work, extra) {
    const found = [];
    for (const src of sources) {
      // (a source that does not preprocess has its errors from its compile)
      const [step] = preprocessSteps(src, '.config.i', { extra }), r = await run(step.tool, step.args, work);
      if (r.code === 0) found.push(...configPragmas(new TextDecoder().decode(r.work['.config.i']), src));
    }
    return configWords(found);
  }

  /**
   * A program built: files (its folder's: name → text or bytes; .c compiled, .S preprocessed and assembled, .s assembled,
   * .h included), device ('pic32mx360f512l'); debug: -g (its ELF's line table and symbols, a debugger's); optimize ('-Os');
   * extra: more compiler flags (-Wall, -Dname). { ok, hex, elf (its bytes), size (the program flash's bytes), data (the
   * RAM's static bytes), config (the configuration words: { DEVCFG0… }), log (the tools' messages, the program's files and
   * lines; then a line of its sizes) }.
   */
  async function build({ files, device = 'pic32mx360f512l', debug = true, optimize = '-Os', extra = [] }) {
    const d = DEVICES[device];
    if (!d) throw new Error(`@silinx/mips-gcc: no device '${device}' (${Object.keys(DEVICES).join(', ')})`);
    const names = Object.keys(files).sort(), sources = names.filter((n) => SOURCE.test(n));
    const failed = (log) => ({ ok: false, hex: null, size: 0, data: 0, config: null, log });
    if (!sources.length) return failed('no C or assembly file to build');
    const text = (t) => (typeof t === 'string' ? t : new TextDecoder().decode(t)), enc = (t) => (typeof t === 'string' ? new TextEncoder().encode(t) : t);
    let work = Object.fromEntries(names.map((n) => [n, enc(files[n])])), log = '';
    // the configuration words, read by the build itself, then their lines blank: GCC has no such pragma
    const withConfig = names.filter((n) => TEXT.test(n) && CONFIG_LINE.test(text(files[n])));
    const config = withConfig.length ? await configuration(sources.filter((n) => n.endsWith('.c')), work, extra) : configWords([]);
    for (const n of withConfig) work[n] = enc(withoutConfig(text(files[n])));
    const objs = [], handled = new Map();
    let ok = !config.log;
    if (config.log) log += `${config.log}\n`;
    for (const src of sources) {
      const obj = `${src.replace(/[^\w.-]/g, '_')}.o`;
      const r = await compile(src, obj, work, { debug, optimize, extra });
      log += r.log; work = r.work;
      if (!r.ok) return failed(log);
      objs.push(obj);
      // (the linker would take two handlers of a vector, and only the first would ever run)
      for (const { vector, name } of handlers(work[obj])) {
        const before = handled.get(vector);
        if (before) { ok = false; log += `${src}: error: vector ${vector} has two interrupt handlers (__ISR): ${before.name} (${before.src}) and ${name}\n`; } else handled.set(vector, { name, src });
      }
    }
    if (!ok) return failed(log);
    for (const step of linkSteps(objs, { device, config: configOptions(config.words) })) {
      const r = await run(step.tool, step.args, work);
      // (the linker names a source by its whole path, the build's folder's)
      log += r.log ? `${r.log.replace(/^\/w\//gm, '')}\n` : '';
      work = r.work;
      if (r.code !== 0) return failed(log);
    }
    const hex = new TextDecoder().decode(work['program.hex']), elf = work['program.elf'];
    const size = bytesIn(hex, d.flashAt, d.flash), data = dataSize(elf);
    log += `Program: ${size} bytes of ${device}'s ${d.flash} (${Math.round((100 * size) / d.flash)}%), static data ${data} bytes of its ${d.ram} of RAM (${Math.round((100 * data) / d.ram)}%)\n`;
    return { ok: true, hex, elf, size, data, config: config.words, log };
  }
  return { build, compile, run, manifest, devices: Object.keys(DEVICES), tools: TOOLS };
}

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

export { DEVICES, compileSteps, linkSteps } from './flags.js';

const TOOLS = ['cc1', 'as', 'ld', 'ar', 'objcopy'];
// a tool's files: the compiler reads the headers (and devices.csv), the assembler TI's headers, the linker the libraries
// and the linker scripts
const NEEDS = {
  cc1: /^sysroot\/(gcc\/include|gcc\/include-fixed|msp430-elf\/include|ti)\//,
  ld: /^sysroot\/(gcc\/lib|msp430-elf\/lib|ti)\//,
};
const SOURCE = /\.(c|S|s)$/;

/** A tool's factory from its module's text (a classic Emscripten module, createTool): a function of its text, as Silinx's
 *  pages run the YoWASP bundles (no Blob script under its Content-Security-Policy); in Node, its require given. The
 *  function made by `scriptFunction(params, body)`: new Function's, or a page's, through its Trusted Types policy. */
function factoryOf(text, require, scriptFunction = (params, body) => new Function(...params, body)) {
  return scriptFunction(['require', '__filename', '__dirname'], `${text.replace(/^#!.*/, '')}\n;return createTool;`)(require, '/tool.js', '/');
}

/**
 * The toolchain: { build, compile, run } over the package's files. read(path) gives a dist/ file's bytes (a Promise or
 * not); require: Node's (createRequire), so that the tools' module runs there; scriptFunction(params, body): what
 * makes the tools' functions of their modules' text (a page's: through its Trusted Types policy; new Function's by
 * default).
 */
export async function createMsp430Gcc({ read, require, scriptFunction }) {
  // (a module name of a variable: a page's bundler leaves Node's module out)
  const nodeModule = 'node:module';
  if (!require && globalThis.process?.versions?.node) require = (await import(nodeModule)).createRequire(import.meta.url);
  const bytes = async (p) => { const b = await read(p); if (!b) throw new Error(`@silinx/msp430-gcc: no ${p} in the package`); return b instanceof Uint8Array ? b : new Uint8Array(b); };
  const manifest = JSON.parse(new TextDecoder().decode(await bytes('manifest.json')));
  const tools = {};
  async function tool(name) {
    if (!tools[name]) {
      const [js, wasm] = await Promise.all([bytes(`tools/${name}.js`), bytes(`tools/${name}.wasm`)]);
      tools[name] = { factory: factoryOf(new TextDecoder().decode(js), require, scriptFunction), module: await WebAssembly.compile(wasm), files: null };
    }
    const t = tools[name];
    if (!t.files) t.files = NEEDS[name] ? await Promise.all(manifest.files.filter((f) => NEEDS[name].test(f)).map(async (f) => [`/${f}`, await bytes(f)])) : [];
    return t;
  }

  /** One tool run in /w with `work` (path → bytes or text): { code, log, work (its files after the run) }. */
  async function run(name, args, work) {
    // (in Node, Emscripten's runtime sets process.exitCode to a tool's non-zero exit: kept as it was, #7372)
    const proc = globalThis.process, exitCode = proc?.exitCode;
    try { return await runTool(name, args, work); } finally { if (proc) proc.exitCode = exitCode; }
  }
  async function runTool(name, args, work) {
    const t = await tool(name), log = [];
    const m = await t.factory({
      // (the tool's name in its messages, as TI's: "msp430-elf-ld: …", cc1's "cc1: …")
      thisProgram: name === 'cc1' ? 'cc1' : `msp430-elf-${name}`,
      print: (s) => log.push(s), printErr: (s) => { if (!/^warning: unsupported syscall/.test(s)) log.push(s); },
      instantiateWasm: (imports, done) => { WebAssembly.instantiate(t.module, imports).then((i) => done(i)); return {}; },
    });
    for (const [p, b] of t.files) { m.FS.mkdirTree(p.slice(0, p.lastIndexOf('/'))); m.FS.writeFile(p, b); }
    m.FS.mkdirTree('/w');
    for (const [p, b] of Object.entries(work)) { if (p.includes('/')) m.FS.mkdirTree(`/w/${p.slice(0, p.lastIndexOf('/'))}`); m.FS.writeFile(`/w/${p}`, b); }
    m.FS.chdir('/w');
    let code;
    try { code = m.callMain([...args]); } catch (e) { code = typeof e?.status === 'number' ? e.status : (log.push(String(e?.message || e)), 1); }
    const out = {};
    const walk = (d, rel) => { for (const e of m.FS.readdir(d)) { if (e === '.' || e === '..') continue; const p = `${d}/${e}`, r = rel ? `${rel}/${e}` : e; if (m.FS.isDir(m.FS.stat(p).mode)) walk(p, r); else out[r] = m.FS.readFile(p); } };
    walk('/w', '');
    return { code, log: log.join('\n'), work: out };
  }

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

/** The RAM an ELF's sections take (.data, .bss, .noinit; msp430-elf-size's data and bss). */
function dataSize(elf) {
  const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), sh = v.getUint32(32, true), n = v.getUint16(48, true), str = v.getUint16(50, true);
  const at = (i) => sh + i * 40, names = v.getUint32(at(str) + 16, true);
  let total = 0;
  for (let i = 0; i < n; i++) {
    let name = '', o = names + v.getUint32(at(i), true);
    while (elf[o]) name += String.fromCharCode(elf[o++]);
    if (['.data', '.bss', '.noinit'].includes(name)) total += v.getUint32(at(i) + 20, true);
  }
  return total;
}

/** The bytes an Intel HEX's data records hold. */
function hexSize(hex) {
  let n = 0;
  for (const l of String(hex).split(/\r?\n/)) if (/^:[0-9A-Fa-f]{10}/.test(l) && l.slice(7, 9) === '00') n += parseInt(l.slice(1, 3), 16);
  return n;
}

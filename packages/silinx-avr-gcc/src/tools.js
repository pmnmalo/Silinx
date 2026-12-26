// The running of the package's tools: each a WebAssembly instance of its own on a file system in memory, over the package's
// files. The same file, byte for byte, in @silinx/avr-gcc, @silinx/msp430-gcc and @silinx/xc16, which are published apart and
// depend on nothing (test/gcc-packages-shared.test.js, #11032): change it in all three.

/** A tool's factory from its module's text (a classic Emscripten module, createTool): a function of its text, as Silinx's
 *  pages run the YoWASP bundles (no Blob script under its Content-Security-Policy); in Node, its require given. The
 *  function made by `scriptFunction(params, body)`: new Function's, or a page's, through its Trusted Types policy. */
function factoryOf(text, require, scriptFunction = (params, body) => new Function(...params, body)) {
  // (its #! line, Node's, is no JavaScript of a function's body)
  return scriptFunction(['require', '__filename', '__dirname'], `${text.replace(/^#!.*/, '')}\n;return createTool;`)(require, '/tool.js', '/');
}

/**
 * The package `name`'s tools: { run, manifest }. read(path) gives a dist/ file's bytes (a Promise or not); require: Node's
 * (createRequire), so that the tools' module runs there; scriptFunction: factoryOf's; files: the dist/ files' list (else its
 * manifest.json's); needs: { tool: the files it reads, a RegExp }; programName(tool): the tool's name in its messages (none:
 * Emscripten's); filesFor(tool, files, args): those of its files ([path, bytes]) a run is given (all by default).
 */
export async function createTools({ name: pkg, read, require, scriptFunction, files = null, needs, programName = null, filesFor = (tool, list) => list }) {
  // (a module name of a variable: a page's bundler leaves Node's module out)
  const nodeModule = 'node:module';
  if (!require && globalThis.process?.versions?.node) require = (await import(nodeModule)).createRequire(import.meta.url);
  const bytes = async (p) => { const b = await read(p); if (!b) throw new Error(`${pkg}: no ${p} in the package`); return b instanceof Uint8Array ? b : new Uint8Array(b); };
  const manifest = files ? { files } : JSON.parse(new TextDecoder().decode(await bytes('manifest.json')));
  const tools = {};
  async function tool(name) {
    if (!tools[name]) {
      const [js, wasm] = await Promise.all([bytes(`tools/${name}.js`), bytes(`tools/${name}.wasm`)]);
      tools[name] = { factory: factoryOf(new TextDecoder().decode(js), require, scriptFunction), module: await WebAssembly.compile(wasm), files: null };
    }
    const t = tools[name];
    if (!t.files) t.files = needs[name] ? await Promise.all(manifest.files.filter((f) => needs[name].test(f)).map(async (f) => [`/${f}`, await bytes(f)])) : [];
    return t;
  }

  /** One tool run in /w with `work` (path → bytes or text): { code, log, work (its files after the run) }. */
  async function run(name, args, work) {
    // (in Node, Emscripten's runtime sets process.exitCode to a tool's non-zero exit: kept as it was, #7372, #7383)
    const proc = globalThis.process, exitCode = proc?.exitCode;
    try { return await runTool(name, args, work); } finally { if (proc) proc.exitCode = exitCode; }
  }
  async function runTool(name, args, work) {
    const t = await tool(name), log = [];
    const m = await t.factory({
      ...(programName ? { thisProgram: programName(name) } : {}),
      // (Emscripten's word on the syscalls it has not, prlimit64: not the tool's)
      print: (s) => log.push(s), printErr: (s) => { if (!/^warning: unsupported syscall/.test(s)) log.push(s); },
      instantiateWasm: (imports, done) => { WebAssembly.instantiate(t.module, imports).then((i) => done(i)); return {}; },
    });
    for (const [p, b] of filesFor(name, t.files, args)) { m.FS.mkdirTree(p.slice(0, p.lastIndexOf('/'))); m.FS.writeFile(p, b); }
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
  return { run, manifest };
}

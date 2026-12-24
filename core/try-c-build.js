// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Try it a C function's program built (#6592, #6541's phase 3b): an Arduino's sketch built as its Build builds it (Silinx's
// avr-gcc, @silinx/avr-gcc: its .ino made one C++ file, its C and C++ compiled, linked with the Arduino core), its own
// setup() and loop() renamed in its objects (objcopy: not run) and a caller of the function in their place
// (core/try-c.js harnessText). The ELF kept (its symbols: the function's address, the globals'). Run where the toolchain
// is: the browser edition's avr-gcc worker (web/js/avr-gcc-worker.js), the local server (server/avr-gcc.js). Isomorphic.
import { sketchCpp, linkSteps } from '../packages/silinx-avr-gcc/src/index.js';

const SOURCE = /\.(c|cpp|cc|cxx|S)$/;
const HARNESS = '__silinx_try.cpp';

/** The sketch `files` (name → text; `main` its main .ino) and the caller `harness` (its text) built by `gcc`
 *  (createAvrGcc's: compile, run) for `board`: { ok, elf (its bytes), log } or { ok: false, log }. */
export async function buildTryProgram(gcc, { files, main = null, board = 'arduino-uno', harness }) {
  const names = Object.keys(files).sort(), enc = t => (typeof t === 'string' ? new TextEncoder().encode(t) : t);
  let work = Object.fromEntries(names.map(n => [n, enc(files[n])]));
  const inos = names.filter(n => /\.ino$/.test(n)), first = main && inos.includes(main) ? main : inos[0];
  const sources = names.filter(n => SOURCE.test(n));
  if (first) {
    const cpp = sketchCpp([first, ...inos.filter(n => n !== first)].map(n => ({ name: n, text: new TextDecoder().decode(work[n]) })));
    work[cpp.name] = enc(cpp.cpp);
    sources.unshift(cpp.name);
  }
  let log = '';
  const objs = [];
  for (const src of sources) {
    const obj = `${src.replace(/[^\w.-]/g, '_')}.o`;
    const r = await gcc.compile(src, obj, work, { board });
    log += r.log; work = r.work;
    if (!r.ok) return { ok: false, log };
    // (the sketch's own setup() and loop() renamed: the caller's are the program's)
    const o = await gcc.run('objcopy', ['--redefine-sym', 'setup=__silinx_user_setup', '--redefine-sym', 'loop=__silinx_user_loop', obj], work);
    work = o.work;
    if (o.code !== 0) return { ok: false, log: `${log}${o.log}` };
    objs.push(obj);
  }
  work[HARNESS] = enc(harness);
  const h = await gcc.compile(HARNESS, 'zz_silinx_try.o', work, { board });
  log += h.log; work = h.work;
  if (!h.ok) return { ok: false, log };
  objs.sort();
  objs.push('zz_silinx_try.o');
  const lib = await gcc.coreOf(board);
  work = { ...work, ...lib.files };
  for (const step of linkSteps(objs, lib.archives, { board }).slice(0, 1)) {
    const r = await gcc.run(step.tool, step.args, work);
    log += r.log ? `${r.log}\n` : '';
    work = r.work;
    if (r.code !== 0) return { ok: false, log };
  }
  return { ok: true, elf: work['sketch.elf'], log };
}

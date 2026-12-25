// Silinx - the C to HDL compiler of Silinx HLS loaded on first use (#5093, #10589): core/c-hdl.js and what only it needs, some 45
// modules, out of the start-up, as the circuits' generator is (core/circuit-hdl-lazy.js). viewHdl (core/view-hdl.js) makes a C
// source's HDL in a synchronous call: each path that leads to one awaits loadCHdl() first, at its own asynchronous entry; a
// call before that gives the source's error, `notLoaded`, never an empty HDL without one. What is itself loaded late, or runs
// in Node (the server, a script, a test), imports core/c-hdl-ready.js instead: loaded with it. Isomorphic.
import { circuitHdlLoaded, loadCircuitHdl } from './circuit-hdl-lazy.js';
import { circuitsMade } from './circuit.js';

// (the compiler held by the page, not by this module: a bundle may hold two copies of it, as core/unisim-lazy.js says)
const KEY = Symbol.for('silinx.cHdl'), FAILED = Symbol.for('silinx.cHdlFailed');

/** The compiler given (core/c-hdl-ready.js). */
export function provideCHdl(cToHdl) {
  globalThis[KEY] = cToHdl;
  delete globalThis[FAILED];
}

/** Load the compiler (once). Never rejects: a load that fails (no network, or a page left open while a new build was
 *  published) keeps its cause, said by the C sources that need it, and is tried again by the next call. */
export async function loadCHdl() {
  if (globalThis[KEY]) return;
  try { await import('./c-hdl-ready.js'); } catch (e) { globalThis[FAILED] = `the C to HDL compiler could not be loaded (${e.message}): check the connection and reload the page`; }
}

/** Must the HDL of the file `paths` (a path, or a list of them) wait for it: a C source among them, and it is not loaded? */
export const needsCHdl = (paths) => !globalThis[KEY] && [paths].flat().some((p) => /\.(c|cpp|cc|cxx)$/i.test(String(p)));

/** core/c-hdl.js's cToHdl, or null while it is not loaded; why: cHdlError(). */
export const cHdlCompiler = () => globalThis[KEY] ?? null;
export const cHdlError = () => globalThis[FAILED] ?? 'the C to HDL compiler is not loaded yet: await loadCHdl() before viewHdl';

/** What the HDL of the project `pj`'s sources `texts` ({ path: text }: its drawings, its C) needs, loaded: the page's
 *  compilation awaits it, with the texts it compiles (web/js/app.js circuitsReady). */
export async function hdlReady(pj, texts) {
  await Promise.all([needsCHdl(Object.keys(texts || {})) && loadCHdl(), !circuitHdlLoaded() && circuitsMade(pj, texts).length && loadCircuitHdl()]);
}

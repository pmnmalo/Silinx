// Silinx - the circuits' HDL generator loaded on first use (#9987): core/circuit-hdl.js and what only it needs out of the
// start-up (#5093). viewHdl and drawingInLanguage (core/view-hdl.js) make a circuit's HDL in a synchronous call: each path
// that leads to one (core/design-link.js viewProblem, linkModules and tryDrawing, web/js/app.js compileProject…) awaits
// loadCircuitHdl() first, at its own asynchronous entry; a call before that says so, and never gives an empty HDL without
// an error. test/circuit-hdl-lazy.test.js keeps the list of those paths. The VHDL to Verilog translator a circuit's Verilog
// needs (core/translate-lazy.js, #10009) is loaded with it. Isomorphic (the server's callers await it too).
import { loadTranslator, translatorError, translatorLoaded } from './translate-lazy.js';

// (the generator held by the page, not by this module: a bundle may hold two copies of it, as core/unisim-lazy.js says)
const KEY = Symbol.for('silinx.circuitHdl'), FAILED = Symbol.for('silinx.circuitHdlFailed');

/** Load the generator (once) and the translator. Never rejects: a load that fails (no network, or a page left open while a
 *  new build was published) keeps its cause, said by the circuits that need it, and is tried again by the next call. */
export async function loadCircuitHdl() {
  const translator = loadTranslator();
  if (!globalThis[KEY]) {
    try {
      globalThis[KEY] = await import('./circuit-hdl.js');
      delete globalThis[FAILED];
    } catch (e) { globalThis[FAILED] = `the circuits' HDL generator could not be loaded (${e.message}): check the connection and reload the page`; }
  }
  await translator;
}

/** Are both loaded? */
export const circuitHdlLoaded = () => !!globalThis[KEY] && translatorLoaded();

/** Why the last load failed, the generator's or the translator's, or null. */
export const circuitHdlError = () => globalThis[FAILED] ?? translatorError();

/** Must the HDL of the file `paths` (a path, or a list of them) wait for them: a circuit among them, and they are not
 *  loaded? `if (needsCircuitHdl(paths)) await loadCircuitHdl();`: no tick is waited once they are. A project's own bench is
 *  a circuit file too, in every project: the page asks of core/circuit.js circuitsMade's alone. */
export const needsCircuitHdl = (paths) => !circuitHdlLoaded() && [paths].flat().some((p) => /\.circ\.json$/i.test(String(p)));

/** core/circuit-hdl.js's generateCircuit, once loadCircuitHdl() is done; an error with `notLoaded` when it is not loaded,
 *  or could not be (its cause said): no fault of the circuit's. */
export function generateCircuit(...args) {
  const g = globalThis[KEY];
  if (!g) throw Object.assign(new Error(globalThis[FAILED] ?? 'the circuits\' HDL generator is not loaded yet: await loadCircuitHdl() before generateCircuit'), { notLoaded: true });
  return g.generateCircuit(...args);
}

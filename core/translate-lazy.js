// Silinx - the VHDL to Verilog translator loaded on first use (#10009): core/translate-to-verilog.js out of the start-up
// (#5093). A circuit's Verilog holds the library's chips, each written once in VHDL (core/circuit-hdl-core.js), which
// translates them as the circuit's HDL is made, a synchronous call: each path that leads to it (core/view-hdl.js viewHdl
// and drawingInLanguage, core/circuit-hdl.js generateCircuit, core/design-link.js viewProblem, linkModules and tryDrawing…)
// awaits loadTranslator() first, at its own asynchronous entry; a call before that says so. test/translate-lazy.test.js
// keeps the list of those paths. What translates a source itself (core/translate.js) is loaded with the translator.
// Isomorphic (the server's callers await it too).

// (the translator held by the page, not by this module: a bundle may hold two copies of it, as core/unisim-lazy.js says)
const KEY = Symbol.for('silinx.translator'), FAILED = Symbol.for('silinx.translatorFailed');

/** Load the translator (once): core/translate-to-verilog.js's module. Never rejects: a load that fails (no network, or a
 *  page left open while a new build was published) gives null, its cause kept, and is tried again by the next call. Only a
 *  circuit that needs it says so then (moduleToVerilog): a project of circuits in VHDL does not. */
export async function loadTranslator() {
  if (globalThis[KEY]) return globalThis[KEY];
  try {
    globalThis[KEY] = await import('./translate-to-verilog.js');
    delete globalThis[FAILED];
  } catch (e) { globalThis[FAILED] = `the VHDL to Verilog translator could not be loaded (${e.message}): check the connection and reload the page`; }
  return globalThis[KEY] ?? null;
}

/** Why the last load failed, or null. */
export const translatorError = () => globalThis[FAILED] ?? null;

/** Is it loaded? */
export const translatorLoaded = () => !!globalThis[KEY];

/** Must the HDL of the file `paths` (a path, or a list of them) wait for it: a circuit among them, and it is not loaded?
 *  `if (needsTranslator(paths)) await loadTranslator();`: never at the page's start; at a project's opening (its
 *  bench is a circuit file too, which may hold the library's chips); no tick is waited once it is loaded. */
export const needsTranslator = (paths) => !translatorLoaded() && [paths].flat().some((p) => /\.circ\.json$/i.test(String(p)));

/** core/translate-to-verilog.js's moduleToVerilog, once loadTranslator() is done; an error with `notLoaded` when it is not
 *  loaded, or could not be (its cause said): no fault of the circuit's. */
export function moduleToVerilog(...args) {
  const t = globalThis[KEY];
  if (!t) throw Object.assign(new Error(globalThis[FAILED] ?? 'the VHDL to Verilog translator is not loaded yet: await loadTranslator() before moduleToVerilog'), { notLoaded: true });
  return t.moduleToVerilog(...args);
}

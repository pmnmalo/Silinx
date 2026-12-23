// Silinx - the VHDL to Verilog translator loaded on first use (#10009): core/translate-to-verilog.js out of the start-up
// (#5093). A circuit's Verilog holds the library's chips, each written once in VHDL (core/circuit-hdl-core.js), which
// translates them as the circuit's HDL is made, a synchronous call: each path that leads to it (core/view-hdl.js viewHdl
// and drawingInLanguage, core/circuit-hdl.js generateCircuit, core/design-link.js viewProblem, linkModules and tryDrawing…)
// awaits loadTranslator() first, at its own asynchronous entry; a call before that says so. test/translate-lazy.test.js
// keeps the list of those paths. What translates a source itself (core/translate.js) is loaded with the translator.
// Isomorphic (the server's callers await it too).

// (the translator held by the page, not by this module: a bundle may hold two copies of it, as core/unisim-lazy.js says)
const KEY = Symbol.for('silinx.translator');

/** Load the translator (once): core/translate-to-verilog.js's module. */
export const loadTranslator = async () => (globalThis[KEY] ??= await import('./translate-to-verilog.js'));

/** Is it loaded? */
export const translatorLoaded = () => !!globalThis[KEY];

/** Must the HDL of the file `paths` (a path, or a list of them) wait for it: a circuit among them, and it is not loaded?
 *  `if (needsTranslator(paths)) await loadTranslator();`: a project with no circuit never loads it, and no tick is waited
 *  once it is loaded. */
export const needsTranslator = (paths) => !translatorLoaded() && [paths].flat().some((p) => /\.circ\.json$/i.test(String(p)));

/** core/translate-to-verilog.js's moduleToVerilog, once loadTranslator() is done. */
export function moduleToVerilog(...args) {
  const t = globalThis[KEY];
  if (!t) throw new Error('the VHDL to Verilog translator is not loaded yet: await loadTranslator() before moduleToVerilog');
  return t.moduleToVerilog(...args);
}

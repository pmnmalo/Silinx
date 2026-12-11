// Silinx - the primitives' simulation libraries loaded on first use (#7107): core/unisim.js (UNISIM's, SIMPRIM's, the Gowin's,
// the Lattice's and the GateMate's models, some 200 KiB) out of the start-up (#5093). What the page loads at start-up imports
// primitiveSources from here, and each path that leads to it awaits loadPrimitives() first (Check Syntax, simulation, the
// viewers, the labs' checks…); a call before that says so. What only needs the UNISIM primitives' names: core/unisim-names.js.
// Isomorphic (the server's callers await it too).

import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

// (the libraries held by the page, not by this module: a bundle may hold two copies of it, reached by two paths, '/core/…'
// and './…' through a symbolic link (the standalone build's root), or run its body after loadPrimitives(), esbuild's lazy init)
const KEY = Symbol.for('silinx.primitives');

/** Load the primitives' libraries (once): core/unisim.js's module. */
export async function loadPrimitives() {
  // (SystemVerilog's interfaces' flattening with them, #8034: what compiles awaits this, packages/silinx-hdl's
  // verilog/sv-interfaces-lazy.js)
  await loadInterfaces();
  return (globalThis[KEY] ??= await import('./unisim.js'));
}

/** Are the libraries loaded? (a path that must not wait a tick when they are: `primitivesLoaded() || await loadPrimitives()`) */
export const primitivesLoaded = () => !!globalThis[KEY];

/** core/unisim.js's primitiveSources, once loadPrimitives() is done: the libraries a design's sources need. */
export function primitiveSources(sources) {
  const lib = globalThis[KEY];
  if (!lib) throw new Error('the primitives\' libraries are not loaded yet: await loadPrimitives() before primitiveSources');
  return lib.primitiveSources(sources);
}

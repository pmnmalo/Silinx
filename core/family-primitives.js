// Silinx - the primitives of the FPGA families that are not Xilinx's, by name (#11069): the Design pane's rows (an instance of
// SB_PLL40_CORE is the iCE40's, not a module missing from the project, as BUFG's is a Xilinx one's, core/unisim-names.js).
// The names are the simulation models' own (packages/silinx-hdl: each library's *_CELLS), no second list: a primitive that
// Silinx's checks do not know stays missing, as Check Syntax says of it. Each family's models are loaded on first use.
// Isomorphic module.

const machxo = () => import('../packages/silinx-hdl/src/machxo-prims.js').then((m) => m.MACHXO_CELLS);
const nexus = () => import('../packages/silinx-hdl/src/nexus-prims.js').then((m) => m.NEXUS_CELLS);
const intel = () => import('../packages/silinx-hdl/src/intel-prims.js').then((m) => m.INTEL_CELLS);
const CELLS = {
  ice40: () => import('../packages/silinx-hdl/src/ice40-prims.js').then((m) => m.ICE40_CELLS),
  ecp5: () => import('../packages/silinx-hdl/src/ecp5-prims.js').then((m) => m.ECP5_CELLS),
  gowin: () => import('../packages/silinx-hdl/src/gowin-prims.js').then((m) => m.GOWIN_CELLS),
  gatemate: () => import('../packages/silinx-hdl/src/gatemate-prims.js').then((m) => m.GATEMATE_CELLS),
  machxo2: machxo, machxo3: machxo, crosslinknx: nexus, certusnx: nexus, cyclone5: intel,
};

const loaded = new Map();   // family -> Map(upper case name -> the name as its maker writes it)

/** Is there a family of `families` whose primitives are still to be loaded? */
export const primitivesToLoad = (families) => families.some((f) => CELLS[f] && !loaded.has(f));

/** Load the primitives' names of `families` (those of Xilinx's, or of none, need no loading). */
export async function loadFamilyPrimitives(families) {
  await Promise.all(families.filter((f) => CELLS[f] && !loaded.has(f)).map(async (f) => loaded.set(f, new Map([...await CELLS[f]()].map((n) => [n.toUpperCase(), n])))));
}

/** The name, as its maker writes it (SB_PLL40_CORE, rPLL), of the primitive `name` (any case, as VHDL's names are) of one of
 *  `families`, once loaded; null: none of theirs. */
export function familyPrimitive(name, families) {
  for (const f of families) { const n = loaded.get(f)?.get(String(name ?? '').toUpperCase()); if (n) return n; }
  return null;
}

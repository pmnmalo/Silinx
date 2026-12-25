// Silinx - which Lattice primitives' library a compilation needs (#2299), for unisim.js primitiveSources: the iCE40's
// (ice40-prims.js) or the ECP5's (ecp5-prims.js) for a design that instantiates one of its cells (a Verilog instance: Yosys's
// synth_ice40 / synth_ecp5 netlist, or a user's) or uses its VHDL library (`library sb_ice40_components_syn;`, `library
// ecp5u;`), and the GateMate's (gatemate-prims.js, #2431: Cologne Chip's) and Intel's (intel-prims.js, #9219: the Cyclone V's
// altera_pll, `library altera_lnsim;`) the same way, and the Lattice Nexus's (nexus-prims.js, #9212: the CrossLink-NX's and the
// Certus-NX's, `library lifcl;`, `library lfd2nx;`). The ECP5's LUT4, LUT2, INV and GSR are UNISIM's or Gowin's names too: one of them is the ECP5's by its pins (Z,
// GSR's GSR). The Nexus shares more names, with the ECP5 (whose models of the flip-flops, I/O cells and constants are the same
// ones) and with UNISIM and Gowin: a LUT4 is the Nexus's by its INIT, a "0x…" string, a multiplier by its Z, an OSCA by its pins;
// a design with one of its cells has its library alone, not the ECP5's.
import { ICE40_SOURCE, ICE40_CELLS, usesIce40 } from './ice40-prims.js';
import { ECP5_SOURCE, ECP5_CELLS, usesEcp5 } from './ecp5-prims.js';
import { NEXUS_SOURCE, NEXUS_CELLS, usesNexus } from './nexus-prims.js';
import { GATEMATE_SOURCE, GATEMATE_CELLS, usesGatemate } from './gatemate-prims.js';
import { MACHXO_SOURCE, MACHXO_CELLS, usesMachxo } from './machxo-prims.js';
import { INTEL_SOURCE, INTEL_CELLS, usesIntel } from './intel-prims.js';

const isVerilog = (s) => (s.lang ? s.lang === 'verilog' : /\.(v|vh|sv)$/i.test(String(s.path || '')));
const strip = (t) => String(t || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '');
// an instance: its module's name (an instance's name may be escaped, as Yosys writes it: \dec.q2_DFF_Q)
const INSTANCE = /(?:^|[;\s)])([A-Za-z][A-Za-z0-9_]*)(?![\w$])\s*(?:#\s*\(|(?:[A-Za-z_][\w$]*|\\\S+)\s*(?:\[[^\]]*\]\s*)?\()/g;

const ECP5_SHARED = new Set(['LUT4', 'LUT2', 'INV', 'GSR']);
// an instance of one of them with a pin of the ECP5's
const ECP5_PINS = /(?:^|[;\s)])(LUT4|LUT2|INV|GSR)\s*(?:#\s*\([^;]*?\)\s*)?(?:[A-Za-z_][\w$]*|\\\S+)\s*(?:\[[^\]]*\]\s*)?\([^;]*?\.(?:Z|GSR)\s*\(/g;

// the Nexus's names that are UNISIM's or Gowin's too, those that are the ECP5's, and an instance of one that is the Nexus's
const NEXUS_SHARED = new Set(['LUT4', 'INV', 'MULT9X9', 'MULT18X18', 'MULT36X36', 'OSCA']);
const NEXUS_PINS = /(?:^|[;\s)])(?:(LUT4)\s*#\s*\(\s*\.INIT\s*\(\s*"0x|(MULT9X9|MULT18X18|MULT36X36)\s*(?:#\s*\([^;]*?\)\s*)?(?:[A-Za-z_][\w$]*|\\\S+)\s*\([^;]*?\.Z\s*\(|(OSCA)\s*(?:#\s*\([^;]*?\)\s*)?(?:[A-Za-z_][\w$]*|\\\S+)\s*\([^;]*?\.(?:HFOUTEN|HFCLKOUT|LFCLKOUT)\s*\()/g;

// the libraries: their source, cells (none of another library's names), and VHDL library test; pins: the instances of the
// names they share
const LIBS = [{ source: ICE40_SOURCE, cells: ICE40_CELLS, vhdl: usesIce40 },
  { source: ECP5_SOURCE, cells: new Set([...ECP5_CELLS].filter((n) => !ECP5_SHARED.has(n))), vhdl: usesEcp5, pins: ECP5_PINS },
  { source: NEXUS_SOURCE, cells: new Set([...NEXUS_CELLS].filter((n) => !NEXUS_SHARED.has(n) && !ECP5_CELLS.has(n))), vhdl: usesNexus, pins: NEXUS_PINS },
  // (the GateMate's, #2431: Cologne Chip's, not Lattice's, picked the same way; its names all CC_…, no other library's)
  { source: GATEMATE_SOURCE, cells: GATEMATE_CELLS, vhdl: usesGatemate },
  // (the MachXO2's and MachXO3's PLL, #10609)
  { source: MACHXO_SOURCE, cells: MACHXO_CELLS, vhdl: usesMachxo },
  // (Intel's, #9219: its names lower case, no other library's)
  { source: INTEL_SOURCE, cells: INTEL_CELLS, vhdl: usesIntel }];

/** True if a Verilog source instantiates one of a library's cells not one of `defined` (upper case). */
function vlogUses(text, lib, defined) {
  const t = strip(text);
  for (const m of t.matchAll(INSTANCE)) if (lib.cells.has(m[1]) && !defined.has(m[1].toUpperCase())) return true;
  if (lib.pins) for (const m of t.matchAll(lib.pins)) if (!defined.has(m.slice(1).find(Boolean))) return true;
  return false;
}

/** The names a Lattice library `sources` need (latticeSources' result) shares with UNISIM's and Gowin's: theirs no more. */
export const latticeShared = (libs) => (libs.includes(NEXUS_SOURCE) ? NEXUS_SHARED : libs.includes(ECP5_SOURCE) ? ECP5_SHARED : new Set());

/** The Lattice libraries' sources `sources` need (none twice, none already among them). */
export function latticeSources(sources) {
  const list = sources || [];
  const defined = new Set();
  for (const s of list) {
    const t = isVerilog(s) ? strip(s.text) : String(s.text || '');
    for (const m of t.matchAll(isVerilog(s) ? /\b(?:module|macromodule|primitive)\s+([A-Za-z_]\w*)/g : /\bentity\s+([A-Za-z_]\w*)\s+is\b/gi)) defined.add(m[1].toUpperCase());
  }
  const have = new Set(list.map((s) => s.path));
  const libs = LIBS.filter((l) => !have.has(l.source.path) && list.some((s) => (isVerilog(s) ? vlogUses(s.text, l, defined) : l.vhdl(s.text))))
    .map((l) => l.source);
  // (the Nexus's library has the ECP5's names it shares; one already among the sources too)
  return have.has(NEXUS_SOURCE.path) || libs.includes(NEXUS_SOURCE) ? libs.filter((s) => s !== ECP5_SOURCE) : libs;
}

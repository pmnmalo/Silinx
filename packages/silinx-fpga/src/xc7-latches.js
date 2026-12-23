// Silinx toolchain - the latches of a 7-series design (#9964): nextpnr's xilinx places none (it stops on "no BELs remaining to
// implement cell type 'LDCE'"), so Place & Route refuses the design before it, naming each latch's signal and its place in the
// sources.

import { cellSources } from './fpga/timing-paths.js';

const LATCH = /^LD[CP]E(_1)?$/, SAID = 5;

/** What the user can do about a latch. */
export const LATCH_HINT = 'A latch is made of a signal that a combinational block does not assign on every path: give it a value on every path, or make it a register on a clock.';

/** The latches of Yosys's netlist (its text), one for each signal: [{ signal (null: no name), file, line (null: not known) }]. top: the
 *  design's; the netlist's own may be another (the logic analyzer's wrapper). synTextOf(top): that top's <top>_syn.v. */
export function xc7Latches(text, synTextOf, top) {
  if (!/"LD[CP]E(_1)?"/.test(text || '')) return [];
  const netlist = JSON.parse(text), modules = netlist.modules || {};
  const own = Object.keys(modules).find(m => Number(modules[m].attributes?.top)) ?? top;
  const sourcesOf = cellSources(netlist, synTextOf(own) || '', own), found = new Map();
  for (const [name, c] of Object.entries(modules[own]?.cells || {})) {
    if (!LATCH.test(c.type)) continue;
    const cell = name.replace(/:/g, '_');   // (cellSources's names, the XDL's)
    const signal = sourcesOf.signals(cell)[0] ?? null, at = sourcesOf(cell)[0];
    found.set(signal ?? name, { signal, file: at?.file ?? null, line: at?.line ?? null });
  }
  return [...found.values()];
}

/** The error of a design with those latches; null with none. */
export function latchError(latches) {
  if (!latches.length) return null;
  const said = latches.slice(0, SAID).map(l => `${l.signal == null ? 'a signal with no name' : `<${l.signal}>`}${l.file ? ` (${l.file}:${l.line})` : ''}`), more = latches.length - said.length;
  return `the Silinx toolchain cannot place a latch on the 7-series yet: the design has ${latches.length === 1 ? 'a latch' : 'latches'} for ${said.join(', ')}${more ? ` and ${more} more` : ''}`;
}

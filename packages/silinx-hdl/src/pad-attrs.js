// A pad's settings given in the source (#10901): the attributes LOC, IOSTANDARD, DRIVE, SLEW, PULLUP, PULLDOWN and KEEPER of a port of the
// top, or of an I/O buffer the design places, in Verilog ((* DRIVE = "8" *)) and in VHDL (attribute drive of x : label is "8";).
// They go to the netlist under names of their own (pad_drive), which no other tool reads as its own setting; the toolchain gives
// them to the pad (packages/silinx-fpga/src/pad-settings.js). Isomorphic.

/** The attributes kept. */
export const PAD_ATTRS = ['loc', 'iostandard', 'drive', 'slew', 'pullup', 'pulldown', 'keeper'];
/** The I/O buffers whose attributes are kept. */
export const PAD_CELL = /^(IBUFG?|OBUFT?|IOBUF)$/;

/** `attrs` ({ name: value }) as a pad's settings, { drive: '8' }, added to `had`; `had` itself (or null) when it has none. */
export function padAttrs(attrs, had = null) {
  let out = had;
  for (const [name, value] of Object.entries(attrs ?? {})) {
    const k = name.toLowerCase();
    if (!PAD_ATTRS.includes(k) || value == null || value === '') continue;
    out = { ...out, [k]: String(value).trim().toUpperCase() };
  }
  return out;
}

/** The pulls of a port's bits that the design instantiates (pull-cells.js: ['PULLUP', 'NONE'], the leftmost bit's first), as the synthesis's Verilog
 *  writes them. */
export const padPullText = (pulls) => (pulls ? `(* pad_pull = "${pulls.join(',')}" *) ` : '');

/** Such settings as the synthesis's Verilog writes them before the port or the instance: (* pad_drive = "8" *) . */
export const padAttrText = (pad) => Object.entries(pad ?? {}).map(([k, v]) => `(* pad_${k} = "${v.replace(/[^\w.,<> -]/g, '')}" *) `).join('');

/** The names of the I/O buffers among the instances ({ cell, name }) that the design places, as the synthesis's Verilog writes them before the
 *  module: one that Yosys takes out, with nothing to do, may be named in the UCF. */
export function padCellsText(instances) {
  const names = instances.filter(i => PAD_CELL.test(i.cell)).map(i => i.name.replace(/["\\\s]/g, ''));
  return names.length ? `(* pad_cells = "${names.join(' ')}" *)\n` : '';
}

/** The labels of the VHDL blocks and if-generates of the design, their paths in the top (prefix: its own), as the synthesis's Verilog writes them
 *  before the module: ISE's name of a signal in one has no label, and a constraints file has it so (#11603). */
export function labelsText({ blocks = [], conditions = [] }, prefix) {
  const paths = [...blocks, ...conditions].filter(p => p.startsWith(prefix)).map(p => p.slice(prefix.length)).filter(p => !/["\\\s]/.test(p));
  return paths.length ? `(* scope_labels = "${paths.join(' ')}" *)\n` : '';
}

/** A pad's settings on a port of a module inside the design, which is no pad: said. */
export function unusedPads(top, warn) {
  for (const c of top.children ?? []) {
    if (String(c.file ?? '').startsWith('<silinx>/')) continue;
    for (const p of c.ports) if (p.pad) warn(`port ${p.name} of ${c.module}: its ${Object.keys(p.pad).map(k => k.toUpperCase()).join(', ')} is not used: only the ports of the top are pads`, p);
    unusedPads(c, warn);
  }
}

// Silinx toolchain - the cascades of a 7-series design's shift registers (#10354): nextpnr's xilinx does not connect an SRLC32E's
// Q31 (it stops on "No wire found for port Q31"), by which Yosys joins the cells of a register of more than 32 stages. In the
// netlist nextpnr is given, stage 31 is read from a cell's Q at the address 31, the same bit: the cell's own Q when nothing reads
// it, else that of a second SRLC32E, of the same data, clock, enable and initial value (a cell more).

const STAGE_31 = ['1', '1', '1', '1', '1'];

/** Yosys's netlist (its text) with no SRLC32E's Q31 read: { text, added: the SRLC32Es added }; the text unchanged when none is. */
export function xc7Srl31(text) {
  if (!/"SRLC32E"/.test(text)) return { text, added: 0 };
  const j = JSON.parse(text);
  let changed = false, added = 0;
  for (const m of Object.values(j.modules)) {
    const cells = Object.entries(m.cells || {}), read = new Set();
    for (const p of Object.values(m.ports || {})) if (p.direction !== 'input') p.bits.forEach(b => read.add(b));
    for (const [, c] of cells) for (const [p, bits] of Object.entries(c.connections || {})) if (c.port_directions?.[p] !== 'output') bits.forEach(b => read.add(b));
    for (const [name, c] of cells) {
      const q31 = c.type === 'SRLC32E' ? c.connections.Q31?.[0] : undefined;
      if (q31 === undefined || !read.has(q31)) continue;
      changed = true;
      const at31 = { ...c.connections, A: STAGE_31, Q: [q31], Q31: [] };
      if (!read.has(c.connections.Q?.[0])) { c.connections = at31; continue; }
      let second = `${name}$q31`;
      while (m.cells[second]) second += '_';
      // (a place asked for is the first cell's)
      const { BEL, LOC, ...attributes } = c.attributes || {};
      m.cells[second] = { ...c, attributes, connections: at31 };
      c.connections = { ...c.connections, Q31: [] };
      added++;
    }
  }
  return changed ? { text: JSON.stringify(j), added } : { text, added };
}

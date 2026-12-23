// Silinx toolchain - the Gowin's dual-port block RAMs with both ports' output registers on, as nextpnr-himbaechel-gowin takes them
// (#9864). In words under 16 bits its packer replaces a RAM's output register by flip-flops of the fabric on the GW1N-9C and the
// GW2A-18C (bsram_fix_outreg, pack_bsram.cc) and names them from the RAM and the bit alone: with both ports registered, port B's
// have port A's names and it stops ("user port 'D' missing on cell 'ram_cache_dff$'"). nextpnr corrected it in 6458893 (2026-11-26),
// after the package Silinx pins. Here port B's register is taken out of the RAM first, as the same flip-flops nextpnr makes, in the
// netlist given to nextpnr alone; port A's is nextpnr's. When the package is updated to one with 6458893, this module goes:
// test/gowin-dual-port-registers.test.js fails then, for whoever updates it to see.

const FAMILIES = new Set(['GW1N-9C', 'GW2A-18C']);   // (nextpnr's families whose packer replaces the register)
const num = (v, none) => (v === undefined ? none : typeof v === 'number' ? v : parseInt(v, 2));
const driven = bits => bits?.length === 1 && bits[0] !== '0' && bits[0] !== 'x' && bits[0] !== 'z';

// a RAM whose two registers nextpnr would replace: both on, both words under 16 bits, their enables not 0
const both = c => /^(DPB|DPX9B)$/.test(c.type) && [0, 1].every(i => num(c.parameters?.[`READ_MODE${i}`], 0) === 1 && num(c.parameters?.[`BIT_WIDTH_${i}`], 16) < 16)
  && ['CEA', 'OCEA', 'CEB', 'OCEB'].every(p => driven(c.connections?.[p]));

/** Yosys's JSON netlist of a Gowin design as nextpnr of `family` takes it: port B's output register of such a RAM made of flip-flops
 *  (DFFRE; DFFCE with an asynchronous reset). The same text when it has none. */
export function gowinDualPortRegisters(netlistText, family) {
  if (!FAMILIES.has(family) || !/"DP(B|X9B)"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) {
    const rams = Object.entries(m.cells || {}).filter(([, c]) => both(c));
    if (!rams.length) continue;
    changed = true;
    // the nets' numbers, and those something reads (a data bit no one reads needs no flip-flop)
    const read = new Set();
    let next = 0;
    const seen = (bits, reads) => { for (const b of bits) if (typeof b === 'number') { next = Math.max(next, b + 1); if (reads) read.add(b); } };
    for (const p of Object.values(m.ports || {})) seen(p.bits, p.direction !== 'input');
    for (const c of Object.values(m.cells)) for (const [pin, bits] of Object.entries(c.connections || {})) seen(bits, c.port_directions?.[pin] !== 'output');
    for (const n of Object.values(m.netnames || {})) seen(n.bits, false);
    for (const [name, c] of rams) {
      const k = c.connections, async = /^ASYNC/.test(c.parameters.RESET_MODE ?? ''), reset = async ? 'CLEAR' : 'RESET', enable = k.OCEB;
      c.parameters.READ_MODE1 = '0';
      k.OCEB = [...k.CEB];   // (a RAM with no register keeps its word while CE is 0 only with OCE as CE)
      k.DOB = k.DOB.map((q, i) => {
        if (!read.has(q)) return q;
        const d = next++;
        m.cells[`${name}_DOB_dff$${i}`] = { hide_name: 0, type: async ? 'DFFCE' : 'DFFRE', parameters: {}, attributes: c.attributes?.src ? { src: c.attributes.src } : {},
          port_directions: { CLK: 'input', D: 'input', CE: 'input', [reset]: 'input', Q: 'output' },
          connections: { CLK: [...k.CLKB], D: [d], CE: [...enable], [reset]: [...(k.RESETB?.length ? k.RESETB : ['0'])], Q: [q] } };
        return d;
      });
    }
  }
  return changed ? JSON.stringify(j) : netlistText;
}

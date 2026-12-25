// Silinx toolchain - the Gowin's block RAMs' unused address bits, as nextpnr-himbaechel-gowin is to be given them (#10551). A port of
// 16 or 18 bits has no use for AD2 and AD3, a port of 32 or 36 for AD4; Yosys ties them to 0, and by nextpnr's authors' tests some
// RAMs of real chips (a Tang Primer 20K's, not the same ones on two boards) then give wrong data, and none does with them at 1.
// nextpnr corrected it in 188bf1c (YosysHQ/nextpnr #1962, 2026-11-30), after the package Silinx pins. Here, in the netlist given to
// nextpnr, the same bits at 1, on every family, where the design has them at 0:
//   - AD2, AD3 of a single port and of each of a dual port's, and ADA2, ADA3 of an SDPB's write port, of 16 or 18 bits;
//   - ADA4 of an SDPB's write port of 32 or 36 bits;
//   - a RAM of 32 or 36 bits that the packer divides into two of 16 or 18, the single port on the GW1NS-4 and the SDPB on the GW5A,
//     whose halves' bits it ties to 0 itself: divided here first, as it does (divide_sp, divide_sdp), the halves' bits then at 1.
// When the package is updated to one with 188bf1c, this module goes: test/gowin-unused-address.test.js fails then.
import { num, netsOf } from './gowin-dual-port.js';
import { decode } from './gowin-read-enable.js';

// each kind's ports with bits to tie: their address and their width's parameter
const TIED = { SP: [['AD', 'BIT_WIDTH']], SDP: [['ADA', 'BIT_WIDTH_0']], DP: [['ADA', 'BIT_WIDTH_0'], ['ADB', 'BIT_WIDTH_1']] };
const KIND = { SP: 'SP', SPX9: 'SP', SDPB: 'SDP', SDPX9B: 'SDP', DPB: 'DP', DPX9B: 'DP' };
// the families whose packer divides a kind's 32 and 36 bits (no HAS_SP32, NEED_SDP_FIX in Apicula's flags)
const DIVIDED = { SP: ['GW1NS-4'], SDP: ['GW5A-25A'] };

const widthOf = (c, param) => num(c.parameters?.[param], (KIND[c.type] === 'DP' ? 16 : 32) * (/9/.test(c.type) ? 9 : 8) / 8);
const wide = w => w === 32 || w === 36;
const unused = (kind, w) => (w === 16 || w === 18 ? [2, 3] : wide(w) && kind === 'SDP' ? [4] : []);

// whether the packer divides the RAM: an SDPB only with both its ports as wide
const divides = (c, family) => DIVIDED[KIND[c.type]]?.includes(family) && TIED[KIND[c.type]].every(([, p]) => wide(widthOf(c, p)))
  && (KIND[c.type] === 'SP' || widthOf(c, 'BIT_WIDTH_0') === widthOf(c, 'BIT_WIDTH_1'));

// the RAM `name` of 32 or 36 bits as two of half its width: the first with the word's low half (AD4 0), `<name>_AUX` its high half (AD4 1)
function divide(m, name, nets) {
  const c = m.cells[name], sp = KIND[c.type] === 'SP', params = sp ? ['BIT_WIDTH'] : ['BIT_WIDTH_0', 'BIT_WIDTH_1'], half = widthOf(c, params[0]) / 2;
  if (sp) decode(m, name, nets);
  const k = c.connections, write = sp ? 'AD' : 'ADA';
  for (const p of params) c.parameters[p] = half.toString(2).padStart(32, '0');
  const of = high => ({ ...k, [write]: [k[write][high * 2], k[write][high * 2 + 1], '0', '0', String(high), ...k[write].slice(5)],
    ...(!sp && { ADB: ['0', '0', '0', '0', String(high), ...k.ADB.slice(5)] }), DI: k.DI.slice(high * half, (high + 1) * half), DO: k.DO.slice(high * half, (high + 1) * half) });
  m.cells[`${name}_AUX`] = { ...c, parameters: { ...c.parameters }, connections: of(1) };
  c.connections = of(0);
}

/** Yosys's JSON netlist of a Gowin design as nextpnr of `family` is to be given it: the block RAMs' unused address bits at 1. The same text
 *  when it has none at 0. */
export function gowinUnusedAddresses(netlistText, family) {
  if (!/"(SP|SPX9|SDPB|SDPX9B|DPB|DPX9B)"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) {
    if (!m.cells) continue;
    const nets = netsOf(m);
    for (const name of Object.keys(m.cells)) if (divides(m.cells[name], family)) { divide(m, name, nets); changed = true; }
    for (const c of Object.values(m.cells)) {
      const kind = KIND[c.type];
      for (const [ad, param] of TIED[kind] || []) {
        const zero = unused(kind, widthOf(c, param)).filter(i => nets.fixed(c.connections?.[ad]?.[i]) === '0');
        if (!zero.length) continue;
        c.connections[ad] = c.connections[ad].map((b, i) => (zero.includes(i) ? '1' : b));
        changed = true;
      }
    }
  }
  return changed ? JSON.stringify(j) : netlistText;
}

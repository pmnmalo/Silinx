// Silinx toolchain - the block RAMs of the GW5A written in 32 or 36 bits and read in fewer (SDPB, SDPX9B), as nextpnr-himbaechel-gowin
// takes them (#10630). That chip's packer divides a RAM of 32 or 36 bits into two of half the width, only when it is read in the same
// width; it stops at the others ("The fix for SDP when ports A and B have different bit widths has not yet been implemented"). Here they
// are divided first, in the netlist given to nextpnr: two RAMs with the same contents and addresses, the first written with the word's low
// half (ADA4 0), `<name>_AUX` with its high half (ADA4 1), both read in the width asked; the address's bit 4, kept in a flip-flop while the
// word is (two, with the RAM's output register on), chooses between their words.
import { num, netsOf } from './gowin-dual-port.js';

const FAMILIES = new Set(['GW5A-25A']);   // (NEED_SDP_FIX in Apicula's flags)
const width = (c, p) => num(c.parameters?.[p], c.type === 'SDPB' ? 32 : 36);
const mixed = c => /^SDP(B|X9B)$/.test(c.type) && width(c, 'BIT_WIDTH_0') >= 32 && width(c, 'BIT_WIDTH_1') < 32;
// read port selected by constants: a RAM selected by nets keeps its word while it is not, which the address's flip-flop would not follow
const constant = (c, nets) => (c.connections.BLKSELB || []).every(b => typeof nets.fixed(b) !== 'number');

function divide(m, name, nets) {
  const c = m.cells[name], k = c.connections, half = width(c, 'BIT_WIDTH_0') / 2, src = c.attributes?.src ? { src: c.attributes.src } : {};
  const put = (id, type, parameters, connections, out) => {
    m.cells[`${name}_${id}`] = { hide_name: 0, type, parameters, attributes: src,
      port_directions: Object.fromEntries(Object.keys(connections).map(p => [p, p === out ? 'output' : 'input'])), connections };
  };
  let sel = k.ADB[4];
  for (const ce of num(c.parameters.READ_MODE, 0) ? ['CEB', 'OCE'] : ['CEB']) {
    const q = nets.next();
    put(`half_${ce}`, 'DFFE', {}, { CLK: [...k.CLKB], D: [sel], CE: [...k[ce]], Q: [q] }, 'Q');
    sel = q;
  }
  // (a bit no one reads needs no choice: a net of its own in each half)
  const words = [0, 1].map(() => k.DO.map(() => nets.next()));
  k.DO.forEach((b, i) => {
    if (i < width(c, 'BIT_WIDTH_1') && nets.read.has(b)) put(`half_lut$${i}`, 'LUT3', { INIT: '11001010' }, { I0: [words[0][i]], I1: [words[1][i]], I2: [sel], F: [b] }, 'F');
  });
  const of = high => ({ ...k, ADA: [k.ADA[high * 2], k.ADA[high * 2 + 1], '0', '0', String(high), ...k.ADA.slice(5)],
    ADB: k.ADB.map((b, i) => (i === 4 ? String(high) : b)), DI: k.DI.slice(high * half, (high + 1) * half), DO: words[high] });
  c.parameters.BIT_WIDTH_0 = half.toString(2).padStart(32, '0');
  m.cells[`${name}_AUX`] = { ...c, parameters: { ...c.parameters }, connections: of(1) };
  c.connections = of(0);
}

/** Yosys's JSON netlist of a Gowin design as nextpnr of `family` takes it: such RAMs divided. The same text when it has none. One whose
 *  read port is selected by nets (BLKSELB) is an error that names it, the flow's `StepError`. */
export function gowinMixedWidths(netlistText, family, StepError) {
  if (!FAMILIES.has(family) || !/"SDP(B|X9B)"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) {
    const rams = Object.entries(m.cells || {}).filter(([, c]) => mixed(c));
    if (!rams.length) continue;
    const nets = netsOf(m);
    for (const [name, c] of rams) {
      const [w, r] = ['BIT_WIDTH_0', 'BIT_WIDTH_1'].map(p => width(c, p));
      if (!constant(c, nets)) throw new StepError(`the memory '${name}' is written in ${w} bits and read in ${r} with signals on its BLKSELB: this device's block RAMs do not do it`, [],
        `Read it in ${w} bits and choose the part of the word in the logic, or give its BLKSELB constants.`);
      divide(m, name, nets);
    }
    changed = true;
  }
  return changed ? JSON.stringify(j) : netlistText;
}

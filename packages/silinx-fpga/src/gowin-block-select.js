// Silinx toolchain - the Gowin's single-port block RAMs selected by nets (SP, SPX9 with a BLKSEL that is not constant), as
// nextpnr-himbaechel-gowin is to be given them (#10658). On every family but the GW5A its packer selects such a RAM for good and decodes
// BLKSEL into its CE with a LUT (bsram_fix_blksel, pack_bsram.cc); with one or two nets it leaves the LUT's I1 or I2 open, but its
// contents give 1 only with them at 0. What an open input reads is not a 0: by nextpnr's authors (YosysHQ/nextpnr #1173), another
// LUT's output. Here, in the netlist given to nextpnr, the same LUT with those inputs at 0, which nextpnr takes out of its contents as any
// LUT's constants; it then has nothing to decode. nextpnr has the fault still (its master, 2026-12-25); when the package is updated to one
// without it, this module goes: test/gowin-block-select.test.js fails then.
import { num, driven, netsOf } from './gowin-dual-port.js';

// the families whose packer does not decode BLKSEL (no NEED_BLKSEL_FIX in Apicula's flags)
const NOT_DECODED = new Set(['GW5A-25A']);
// a single port's BLKSEL bits that are not constant; none when its CE is 0 or open, as nextpnr
const selected = (c, nets) => (/^SP(X9)?$/.test(c.type) && driven(c.connections?.CE?.map(nets.fixed)) ? (c.connections.BLKSEL || []).flatMap((b, i) => (typeof nets.fixed(b) === 'number' ? [i] : [])) : []);

// the CE of the single port `name` of the module `m`: a LUT of CE and the bits of BLKSEL that nets drive, each then the constant that selects it
function decode(m, name, nets) {
  const c = m.cells[name], k = c.connections, sel = num(c.parameters.BLK_SEL, 0), ce = nets.next();
  const pins = { I0: ['0'], I1: ['0'], I2: ['0'], I3: [...k.CE], F: [ce] }, blksel = [...k.BLKSEL];
  let value = 0;
  selected(c, nets).forEach((b, i) => {
    const on = (sel >> b) & 1;
    pins[`I${i}`] = [blksel[b]];
    blksel[b] = String(on);
    value |= on << i;
  });
  k.BLKSEL = blksel;
  k.CE = [ce];
  m.cells[`${name}_blksel_lut`] = { hide_name: 0, type: 'LUT4', parameters: { INIT: (1 << (8 + value)).toString(2).padStart(16, '0') },
    attributes: c.attributes?.src ? { src: c.attributes.src } : {}, port_directions: { I0: 'input', I1: 'input', I2: 'input', I3: 'input', F: 'output' }, connections: pins };
}

/** Yosys's JSON netlist of a Gowin design as nextpnr of `family` is to be given it: the single ports selected by nets decoded. The same
 *  text when it has none. */
export function gowinBlockSelects(netlistText, family) {
  if (NOT_DECODED.has(family) || !/"SP(X9)?"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) {
    if (!m.cells) continue;
    const nets = netsOf(m), rams = Object.entries(m.cells).filter(([, c]) => selected(c, nets).length);
    for (const [name] of rams) decode(m, name, nets);
    changed ||= rams.length > 0;
  }
  return changed ? JSON.stringify(j) : netlistText;
}

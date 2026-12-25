// Silinx toolchain - the Gowin's block RAMs read with an enable, in words under 16 bits, as nextpnr-himbaechel-gowin is to be given
// them (#10551). On the GW1N-9C and the GW2A-18C a RAM with no output register (READ_MODE 0) keeps its word while CE is 0 only if
// OCE follows CE, by nextpnr's authors' tests on real chips; Yosys ties OCE to 1. nextpnr corrected it in b4faf93 (YosysHQ/nextpnr
// #1950, 2026-11-26), after the package Silinx pins, whose packer joins them for the dual-port RAMs alone. Here, in the netlist
// given to nextpnr, what its corrected packer makes of the others:
//   - a single port (SP, SPX9), a read port (SDPB, SDPX9B) or a ROM (pROM, pROMX9) with no register: OCE joined to CE;
//   - a single port whose BLKSEL is not constant: its decoder, which gives CE, made first (bsram_fix_blksel's LUT), OCE as that CE;
//   - a read port or a ROM with its register on, which the pinned packer leaves in the RAM: the register, which those chips' RAMs do not
//     do right, made of flip-flops as a single port's (2dd00aa, 2026-11-17, for the read port; b4faf93 for the ROM).
// When the package is updated to one with b4faf93, this module goes: test/gowin-read-enable.test.js fails then.
import { OUTREG_FAMILIES, num, driven, netsOf, registerOut } from './gowin-dual-port.js';

// the port each kind is read by: its pins, its mode's and its width's parameters
const PORT = { do: 'DO', clk: 'CLK', ce: 'CE', oce: 'OCE', rst: 'RESET', rm: 'READ_MODE', w: 'BIT_WIDTH' };
const PORT_B = { ...PORT, clk: 'CLKB', ce: 'CEB', rst: 'RESETB', w: 'BIT_WIDTH_1' };
const READ = { SP: PORT, SPX9: PORT, pROM: PORT, pROMX9: PORT, SDPB: PORT_B, SDPX9B: PORT_B };

// a single port's BLKSEL bits that are not constant
const selected = (c, nets) => (/^SP/.test(c.type) ? (c.connections.BLKSEL || []).flatMap((b, i) => (typeof nets.fixed(b) === 'number' ? [i] : [])) : []);
const enabled = (bits, nets) => driven(bits?.map(nets.fixed));
// a RAM to change: a word under 16 bits, its enables not 0; a single port's register is the packer's to take out
function toChange(c, nets) {
  const p = READ[c.type], k = c.connections || {};
  if (!p || num(c.parameters?.[p.w], 32) >= 16 || !enabled(k[p.ce], nets) || !enabled(k[p.oce], nets)) return false;
  if (num(c.parameters[p.rm], 0)) return !/^SP/.test(c.type);
  return nets.fixed(k[p.oce][0]) !== nets.fixed(k[p.ce][0]) || selected(c, nets).length > 0;
}

/** The CE of the single port `name` of the module `m`, when nets select it: a LUT of CE and those bits, each then the constant that
 *  selects it. */
export function decode(m, name, nets) {
  if (!selected(m.cells[name], nets).length) return;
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

/** Yosys's JSON netlist of a Gowin design as nextpnr of `family` is to be given it: the narrow block RAMs' OCE as their CE. The same
 *  text when it has none to change. */
export function gowinReadEnables(netlistText, family) {
  if (!OUTREG_FAMILIES.has(family) || !/"(SP|SPX9|SDPB|SDPX9B|pROM|pROMX9)"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) {
    if (!m.cells) continue;
    const nets = netsOf(m), rams = Object.entries(m.cells).filter(([, c]) => toChange(c, nets));
    if (rams.length) changed = true;
    for (const [name, c] of rams) {
      const p = READ[c.type], k = c.connections;
      if (num(c.parameters[p.rm], 0)) { registerOut(m, name, nets, p); continue; }
      decode(m, name, nets);
      k[p.oce] = [...k[p.ce]];
    }
  }
  return changed ? JSON.stringify(j) : netlistText;
}

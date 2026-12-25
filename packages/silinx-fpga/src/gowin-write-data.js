// Silinx toolchain - the write data of the Gowin's block RAMs written in 16 or 32 bits and read in fewer than 16 (SDPB), as
// nextpnr-himbaechel-gowin is to be given it (#10597). A block RAM's 36 data pins are bytes of 9, and a port of 16 or 32 bits passes over
// the ninth of each: its bit 8 is on pin 9. nextpnr's packer does so (bsram_rename_ports, pack_bsram.cc), but in pack_SDPB it numbers the
// write port's pins by the read port's width: with a narrow read none is passed over, and bits 8 and up are on the wrong pins, with no
// message. Here, in the netlist given to nextpnr, those bits are moved to where the packer's numbers are the right pins. nextpnr has the
// fault still (188bf1c, 2026-11-30); when the package is updated to one without it, this module goes: test/gowin-write-data.test.js fails then.
import { num } from './gowin-dual-port.js';

const wide = w => w === 16 || w === 32;
const misplaced = c => c.type === 'SDPB' && c.connections?.DI && wide(num(c.parameters?.BIT_WIDTH_0, 32)) && !wide(num(c.parameters?.BIT_WIDTH_1, 32));

/** Yosys's JSON netlist of a Gowin design as nextpnr is to be given it: such an SDPB's DI with the ninth bit of each byte open. The same
 *  text when it has none. */
export function gowinWriteData(netlistText) {
  if (!/"SDPB"/.test(netlistText)) return netlistText;
  const j = JSON.parse(netlistText);
  let changed = false;
  for (const m of Object.values(j.modules || {})) for (const c of Object.values(m.cells || {})) {
    if (!misplaced(c)) continue;
    c.connections.DI = c.connections.DI.flatMap((b, i) => (i && i % 8 === 0 ? ['x', b] : [b]));
    changed = true;
  }
  return changed ? JSON.stringify(j) : netlistText;
}

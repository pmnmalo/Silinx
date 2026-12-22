// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A C program of the Raspberry Pi Pico as a UF2 file (#9231): what its board's RPI-RP2 drive takes in BOOTSEL (Microsoft's
// USB Flashing Format; read by packages/silinx-cortexm/src/uf2.js readUf2). As the Pico SDK's elf2uf2 and picotool write
// it: the image's flash in 256-byte pages (a page's bytes the image has not: zeros; a page it has not, before its last one
// in a 4 KB sector it writes: zeros too, the RP2040's bootrom losing part of a sector not written whole), each page a 512-byte block of its
// own (its magic numbers, the flag "family ID present", its address, 256 bytes, its number and the blocks' count, the
// family: the RP2040's 0xE48BFF56, the RP2350's Arm Secure 0xE48BFF59), in the order of their addresses.
// Isomorphic ES module, no DOM.
import { UF2_FAMILY } from '../packages/silinx-cortexm/src/uf2.js';

const MAGIC0 = 0x0a324655, MAGIC1 = 0x9e5d5157, MAGIC_END = 0x0ab16f30, FAMILY_PRESENT = 0x2000, PAGE = 256, SECTOR = 4096;
/** The families of the Pico's chips (#9231): the RP2040's, the RP2350's Arm code's. */
export const UF2_FAMILIES = { rp2040: UF2_FAMILY.rp2040, rp2350: UF2_FAMILY.rp2350ArmS };

/** The pages of an image's `segments` ([{ address, bytes }]): Map of a page's address to its 256 bytes, the sectors it
 *  writes with no page missing before its last one (elf2uf2's). */
function pagesOf(segments) {
  const pages = new Map();
  for (const s of segments) {
    for (let i = 0; i < s.bytes.length; ) {
      const a = s.address + i, base = a - (a % PAGE), at = a - base, n = Math.min(PAGE - at, s.bytes.length - i);
      if (!pages.has(base)) pages.set(base, new Uint8Array(PAGE));
      pages.get(base).set(s.bytes.subarray(i, i + n), at);
      i += n;
    }
  }
  const last = Math.max(...pages.keys());
  for (const sector of new Set([...pages.keys()].map((a) => a - (a % SECTOR)))) {
    for (let a = sector; a < Math.min(sector + SECTOR, last); a += PAGE) if (!pages.has(a)) pages.set(a, new Uint8Array(PAGE));
  }
  return new Map([...pages].sort((x, y) => x[0] - y[0]));
}

/** The UF2 file of an image's `segments` ([{ address, bytes }], its flash's) for `family` (UF2_FAMILIES'): its bytes. */
export function writeUf2(segments, family = UF2_FAMILIES.rp2040) {
  const pages = pagesOf(segments), out = new Uint8Array(pages.size * 512), view = new DataView(out.buffer);
  let n = 0;
  for (const [address, bytes] of pages) {
    const o = n * 512, w = (at, v) => view.setUint32(o + at, v, true);
    w(0, MAGIC0); w(4, MAGIC1); w(8, FAMILY_PRESENT); w(12, address); w(16, PAGE); w(20, n); w(24, pages.size); w(28, family);
    out.set(bytes, o + 32);
    w(508, MAGIC_END);
    n++;
  }
  return out;
}

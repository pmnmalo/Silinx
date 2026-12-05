// silinx-msp430 - a program's bytes from its ELF (#6648, phase 4b: msp430-elf-gcc's, @silinx/msp430-gcc's build), as
// msp430-elf-objcopy writes them to an Intel HEX: each allocated section with contents (SHF_ALLOC, not SHT_NOBITS) at its
// load address, its segment's (PT_LOAD) physical address plus its place in the segment (a variable's initial values in the
// flash or FRAM, where the C runtime copies them from; the segment's ELF headers not loaded); [[address, byte], …], as
// parseHex's.

const SHF_ALLOC = 2, SHT_NOBITS = 8, PT_LOAD = 1;

/** The ELF's loaded bytes; throws when it is not a 32-bit little-endian MSP430 ELF. */
export function parseElf(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 52 || b[0] !== 0x7f || b[1] !== 0x45 || b[2] !== 0x4c || b[3] !== 0x46) throw new Error('not an ELF file');
  if (b[4] !== 1 || b[5] !== 1 || dv.getUint16(18, true) !== 105) throw new Error('not an MSP430 ELF (32-bit, little-endian, EM_MSP430)');
  const u32 = (o) => dv.getUint32(o, true), u16 = (o) => dv.getUint16(o, true);
  const segments = [];
  for (let i = 0, ph = u32(28); i < u16(44); i++, ph += u16(42)) {
    if (u32(ph) === PT_LOAD) segments.push({ offset: u32(ph + 4), paddr: u32(ph + 12), filesz: u32(ph + 16) });
  }
  const out = [];
  for (let i = 0, sh = u32(32); i < u16(48); i++, sh += u16(46)) {
    const type = u32(sh + 4), flags = u32(sh + 8), offset = u32(sh + 16), size = u32(sh + 20);
    if (!(flags & SHF_ALLOC) || type === SHT_NOBITS || !size) continue;
    const seg = segments.find((s) => offset >= s.offset && offset + size <= s.offset + s.filesz);
    if (!seg) continue;
    const lma = seg.paddr + (offset - seg.offset);
    for (let k = 0; k < size; k++) out.push([lma + k, b[offset + k]]);
  }
  return out;
}

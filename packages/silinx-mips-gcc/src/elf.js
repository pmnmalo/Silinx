// @silinx/mips-gcc (#11103): what the build reads of an ELF file (32 bits, little endian) and of a .hex: its symbols, the
// interrupts' handlers an object has, the program flash's bytes.

/** An ELF's symbols: [{ name, value, size, type (2: a function), section (its name, '' with none) }]. */
export function symbols(elf) {
  const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), sh = v.getUint32(32, true), n = v.getUint16(48, true), strs = v.getUint16(50, true);
  const field = (i, o) => v.getUint32(sh + 40 * i + o, true);
  const text = (o) => { let s = ''; while (elf[o]) s += String.fromCharCode(elf[o++]); return s; };
  const out = [];
  for (let i = 0; i < n; i++) {
    if (field(i, 4) !== 2) continue;              // (SHT_SYMTAB)
    const at = field(i, 16), end = at + field(i, 20), names = field(field(i, 24), 16);
    for (let o = at; o < end; o += 16) {
      const section = v.getUint16(o + 14, true);
      out.push({ name: text(names + v.getUint32(o, true)), value: v.getUint32(o + 4, true), size: v.getUint32(o + 8, true), type: elf[o + 12] & 15,
        section: section > 0 && section < n ? text(field(strs, 16) + field(section, 0)) : '' });
    }
  }
  return out;
}

/** An object's interrupt handlers (__ISR): [{ vector, name }]. */
export const handlers = (obj) => symbols(obj).filter((s) => s.type === 2 && /^\.isr\.\d+$/.test(s.section)).map((s) => ({ vector: Number(s.section.slice(5)), name: s.name }));

/** The bytes a .hex has from `at` on, `size` of them at most: the program flash's (its boot flash and configuration words left out). */
export function bytesIn(hex, at, size) {
  let n = 0, high = 0;
  for (const l of hex.split(/\r?\n/)) {
    const type = l.slice(7, 9), len = parseInt(l.slice(1, 3), 16);
    if (type === '04') high = parseInt(l.slice(9, 13), 16) * 65536;
    else if (type === '00') { const a = high + parseInt(l.slice(3, 7), 16); if (a >= at && a < at + size) n += len; }
  }
  return n;
}

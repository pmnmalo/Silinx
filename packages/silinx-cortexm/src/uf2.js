// silinx-cortexm - a UF2 file (#7038; Microsoft's USB Flashing Format, as the Raspberry Pi parts' boot ROMs take it):
// 512-byte blocks, each with its magic numbers, flags, target address, payload (up to 476 bytes) and, with the flag
// 0x2000, a family ID (the RP2040's 0xe48bff56, the RP2350's: absolute 0xe48bff57, data 0xe48bff58, ARM Secure
// 0xe48bff59, RISC-V 0xe48bff5a, ARM Non-secure 0xe48bff5b). Its payloads as an image's segments (image.js's shape:
// { address, bytes }), contiguous ones merged; a block "not main flash" (flag 0x1) is left out, as one of a family
// not asked for, and picotool's first block of an RP2350 file for the RP2350-E10 erratum (family absolute, at
// 0x10ffff00, 256 bytes of 0xef; the later picotools mark it with the extension "RP2 ignore block").
//
//   const { segments, families } = readUf2(bytes, { families: [UF2_FAMILY.rp2350ArmS] });

export const UF2_FAMILY = {
  rp2040: 0xe48bff56, absolute: 0xe48bff57, data: 0xe48bff58,
  rp2350ArmS: 0xe48bff59, rp2350RiscV: 0xe48bff5a, rp2350ArmNs: 0xe48bff5b,
};

const MAGIC0 = 0x0a324655, MAGIC1 = 0x9e5d5157, MAGIC_END = 0x0ab16f30;
const NOT_MAIN_FLASH = 0x1, FAMILY_PRESENT = 0x2000, EXTENSIONS = 0x8000, RP2_IGNORE_BLOCK = 0x9957e304;

/** The blocks a UF2 file lacks, by its blocks' own numbers and totals (`blocks`: [{ number, total }]): its message, or
 *  null when it is whole. Each total's numbers, 0 to total - 1, are there as many times as one another: one program's
 *  blocks, in any order; several programs' of the same total one after the other (each family counted on its own); a
 *  total of 0 says nothing. picotool's RP2350-E10 block (0 of 2, alone) is not to be given. */
export function uf2Missing(blocks) {
  const totals = new Map();
  for (const { number, total } of blocks) {
    if (!total) continue;
    if (!totals.has(total)) totals.set(total, new Map());
    const seen = totals.get(total);
    seen.set(number, (seen.get(number) ?? 0) + 1);
  }
  for (const [total, seen] of totals) {
    const copies = Math.max(...new Set(seen.values()));
    // (a block numbered past the total is none of its own)
    const found = [...seen].reduce((n, [k, c]) => n + (k < total ? c : 0), 0);
    if (found === total * copies) continue;
    let first = 0;
    while ((seen.get(first) ?? 0) >= copies) first++;
    return `a UF2 file with ${total * copies - found} of its ${total * copies} blocks missing (the first, block ${first}): the file is cut short or damaged`;
  }
  return null;
}

/** A UF2 file's blocks: { segments: [{ address, bytes }], families: Set of the family IDs it has, blocks: their
 *  count, ignored: the blocks marked to be ignored }; families: the ones to take (null: all). Throws on a file that
 *  is not UF2, and on one with blocks missing (uf2Missing). */
export function readUf2(bytes, { families = null } = {}) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (bytes.length < 512 || bytes.length % 512) throw new Error(`not a UF2 file (${bytes.length} bytes, not 512-byte blocks)`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = new Set(), parts = [], numbers = [];
  let ignored = 0;
  for (let b = 0; b < bytes.length; b += 512) {
    const u32 = (o) => view.getUint32(b + o, true);
    if (u32(0) !== MAGIC0 || u32(4) !== MAGIC1 || u32(508) !== MAGIC_END) throw new Error(`not a UF2 file (block ${b / 512}'s magic numbers)`);
    const flags = u32(8), address = u32(12), size = u32(16);
    if (size > 476) throw new Error(`a UF2 block of ${size} bytes (block ${b / 512})`);
    const family = flags & FAMILY_PRESENT ? u32(28) : null;
    if (family !== null) found.add(family);
    if ((flags & EXTENSIONS) && size <= 472 && u32(32 + ((size + 3) & ~3)) === RP2_IGNORE_BLOCK) { ignored++; continue; }
    if (family === UF2_FAMILY.absolute && address === 0x10ffff00 && size === 256 && bytes.subarray(b + 32, b + 288).every((x) => x === 0xef)) { ignored++; continue; }
    numbers.push({ number: u32(20), total: u32(24) });
    if (flags & NOT_MAIN_FLASH) continue;
    if (families && !families.includes(family)) continue;
    parts.push({ address, bytes: bytes.subarray(b + 32, b + 32 + size) });
  }
  const missing = uf2Missing(numbers);
  if (missing) throw new Error(missing);
  parts.sort((x, y) => x.address - y.address);
  const segments = [];
  for (const p of parts) {
    const last = segments[segments.length - 1];
    if (last && last.address + last.length === p.address) { last.chunks.push(p.bytes); last.length += p.bytes.length; }
    else segments.push({ address: p.address, length: p.bytes.length, chunks: [p.bytes] });
  }
  return {
    segments: segments.map((s) => {
      const out = new Uint8Array(s.length);
      let o = 0;
      for (const c of s.chunks) { out.set(c, o); o += c.length; }
      return { address: s.address, bytes: out };
    }),
    families: found,
    blocks: bytes.length / 512,
    ignored,
  };
}

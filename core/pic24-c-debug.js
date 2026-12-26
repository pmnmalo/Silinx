// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of a PIC24's C program (#7069, as #6618's for an Arduino sketch): its Build's ELF (XC16's, with
// -g, kept in build/nodes/<id>/firmware.elf.b64: core/c-debug.js debugElfPath), read when a Simulate run is made, if it
// is the firmware the node runs (its .text's words the .hex's). XC16's ELF (elf32-pic30, its machine EM_DSPIC30F) keeps
// a program word in 4 bytes (its 24 bits and a phantom byte) at its PC address, and its debug sections with a zero after
// each byte (unpadded here); its DWARF 2 line table gives the C lines their instructions' PCs; its symbols, a C name
// with a leading _, its routines (its functions) and its data (its globals in the data memory: the waves' variables,
// the memory's labels). Isomorphic module, no DOM.
import { elfSections, elfSection, elfSymbols, dwarfLines } from './elf-dwarf.js';

// the data memory's addresses (silinx-pic24's RAM_START and RAM_END: not imported, this module loaded where no PIC24 runs)
const RAM = [0x0800, 0x8800];
const EM_DSPIC30F = 118;

/** Whether the bytes are XC16's ELF (32-bit, little-endian, its machine EM_DSPIC30F). */
export const isPic30Elf = (b) => b instanceof Uint8Array && b.length >= 52 && b[0] === 0x7f && b[1] === 0x45 && b[2] === 0x4c && b[3] === 0x46 && b[4] === 1 && b[5] === 1 && (b[18] | (b[19] << 8)) === EM_DSPIC30F;

/** Whether XC16's section `s` is a variable's: written to (its ELF flag), so in the data memory, whatever it is named (one
 *  placed by address() has a made-up name) and not a constant's, seen from 0x8000, among the RAM's addresses. */
export const isDataSection = (s) => ((s?.flags ?? 0) & 1) !== 0;   // (SHF_WRITE)

// a C name as its source says it (XC16's symbol: _count -> count)
const cName = s => s.replace(/^_/, '');

/**
 * The debugging of the C program whose ELF is `elf` (its bytes), its firmware's program memory `program` (its words by
 * their PC / 2, silinx-pic24's parseHex), `names` mapping a source's name as XC16 had it (src/main.c) to its project's
 * path (pic/main.c): { lines: [{ file, line, addr (its PC) }], routines: [{ name, addr }], data: [{ name, addr (its data
 * memory's byte), size }] }, or null (not XC16's ELF, not the firmware's, no line of the project's).
 */
export function pic24CDebug(elf, program, names) {
  if (!isPic30Elf(elf) || !program) return null;
  // (its code the firmware's: each .text's words at their PC)
  for (const s of elfSections(elf).filter(x => x.name === '.text')) {
    for (let o = 0; o + 3 < s.size; o += 4) {
      const w = elf[s.offset + o] | (elf[s.offset + o + 1] << 8) | (elf[s.offset + o + 2] << 16);
      if (w !== (program[(s.addr >> 1) + (o >> 2)] ?? 0xffffff)) return null;
    }
  }
  const padded = elfSection(elf, '.debug_line');
  if (!padded) return null;
  const lines = [], seen = new Set();
  // (a sequence the linker left out, its function never called: its addresses from 0, skipped)
  let skip = false, first = true;
  for (const r of dwarfLines(elf, padded.filter((_, i) => !(i & 1)))) {
    if (first) { skip = r.addr === 0; first = false; }
    if (r.end) { first = true; continue; }
    const file = names[r.file];
    if (skip || !r.stmt || !file) continue;
    const key = `${file}:${r.line}:${r.addr}`;
    if (!seen.has(key)) { seen.add(key); lines.push({ file, line: r.line, addr: r.addr }); }
  }
  if (!lines.length) return null;
  const syms = elfSymbols(elf), secs = elfSections(elf);
  const routines = syms.filter(s => s.type === 2 && s.size > 0).map(s => ({ name: cName(s.name), addr: s.value }));
  // (a constant's section is not written to; a symbol of no section, its section's number none of the ELF's, by its address)
  const data = syms.filter(s => s.type === 1 && s.size > 0 && (!secs[s.section] || isDataSection(secs[s.section])) && s.value >= RAM[0] && s.value < RAM[1] && !s.name.startsWith('__'))
    .map(s => ({ name: cName(s.name), addr: s.value, size: s.size })).sort((a, b) => a.addr - b.addr);
  return { lines, routines, data };
}

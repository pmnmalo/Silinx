// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a debugger knows of an Arduino sketch (#6618, #6541's phase 4b): its Build's ELF (Silinx's avr-gcc with -g, kept
// in build/nodes/<id>/firmware.elf.b64, in base64: debugElfPath, elfText; a project's files are texts) read when a Simulate run is made, if it is the firmware the node runs
// (its flash's bytes the .hex's). Its DWARF line table (core/elf-dwarf.js) gives its sketch's lines their instructions'
// addresses (the CPU's PC, a word's: a byte's halved): a breakpoint's, a step's stop; its symbols its routines (its
// functions, the Arduino core's too, by their names) and its data (its globals in the RAM: the memory's labels, a wave's
// variables). Isomorphic module.
import { elfSection, elfSymbols, dwarfLines, demangled } from './elf-dwarf.js';

/** Where a node's Build keeps its sketch's ELF (#6618), in base64 (elfText). */
export const debugElfPath = id => `build/nodes/${id}/firmware.elf.b64`;

/** An ELF's bytes as the text its file keeps (base64, 76 characters a line). */
export function elfText(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `${btoa(s).replace(/.{76}/g, '$&\n')}\n`;
}

/** The ELF's bytes from its file's text (elfText's), or null. */
export function elfFromText(text) {
  try { return Uint8Array.from(atob(String(text).replace(/\s+/g, '')), c => c.charCodeAt(0)); } catch { return null; }
}

// the RAM's addresses in an AVR's ELF (its data space at 0x800000)
const RAM = 0x800000;

/**
 * The debugging of the sketch whose ELF is `elf` (its bytes), its firmware's flash `program` (its words, the .hex's):
 * `names` maps a source's name as the compiler had it (m.ino, lib/x.c) to its project's path (uno/m.ino). { lines:
 * [{ file, line, addr }] (its sketch's, each line's statements), routines: [{ name, addr }], data: [{ name, addr, size }] },
 * or null (not the firmware's ELF, no line table).
 */
export function sketchDebug(elf, program, names) {
  const text = elfSection(elf, '.text');
  if (!text || !program) return null;
  // (its code the firmware's: its .text's words, the flash's first ones)
  for (let i = 0; i + 1 < text.length; i += 2) if (((text[i] | (text[i + 1] << 8)) >>> 0) !== (program[i >> 1] ?? 0xffff)) return null;
  const rows = dwarfLines(elf), lines = [], seen = new Set();
  // (a sequence the linker left out, its function never called: its addresses from 0, skipped)
  let skip = false, first = true;
  for (const r of rows) {
    if (first) { skip = r.addr === 0; first = false; }
    if (r.end) { first = true; continue; }
    const file = names[r.file];
    if (skip || !r.stmt || !file) continue;
    const key = `${file}:${r.line}:${r.addr}`;
    if (!seen.has(key)) { seen.add(key); lines.push({ file, line: r.line, addr: r.addr >> 1 }); }
  }
  if (!lines.length) return null;
  const syms = elfSymbols(elf);
  const routines = syms.filter(s => s.type === 2 && s.size > 0).map(s => ({ name: demangled(s.name), addr: s.value >> 1 }));
  const data = syms.filter(s => s.type === 1 && s.size > 0 && s.value >= RAM + 0x100 && !s.name.startsWith('__')).map(s => ({ name: demangled(s.name), addr: s.value - RAM, size: s.size })).sort((a, b) => a.addr - b.addr);
  return { lines, routines, data };
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's PIC32 node built by GNU GCC in WebAssembly (#11103; @silinx/mips-gcc, the version core/mips-gcc-pin.js pins), in
// the browser and on the local server alike: its folder's C and headers (core/bench-plan.js nodePic32) given to the
// package's build for its device; its messages the console's lines by the project's file and line (core/avr-compile.js
// compilerMessages, gcc's as avr-gcc's); its Intel HEX (the node's firmware); its memory report.
//
//   const r = await buildPic32Node(gcc, node, prog, read);   // { ok, hex, elf, size, lines, errors, warnings, memory } or { ok: false, …, error }
//
// Isomorphic ES module, no DOM.
import { relInNode } from './bench-layout.js';
import { compilerMessages } from './avr-compile.js';
import { MIPS_GCC_NAME } from './mips-gcc-pin.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { mcuBoard } from './bench-doc.js';

// the linker's line of a name no file defines, by its file and line, as the compiler's errors are
const unresolved = (l) => l.replace(/^(\S+:\d+):\(\S+\): (?=undefined reference to|multiple definition of)/, '$1: error: ');

/**
 * The node's program (nodePic32's: its device, its sources, its .hex) built by `gcc` (the package's createMipsGcc), its
 * files read by `read(path)` (the project's text): { ok, hex, elf (its bytes, its debugger's), size (the program flash's bytes), lines (the console's:
 * what it does, its ERROR and WARNING lines, the firmware made, its memory), errors, warnings (their counts), error (why
 * it failed), memory (its memory report, core/mcu-memory.js) }.
 */
export async function buildPic32Node(gcc, node, prog, read) {
  const files = {}, b = mcuBoard(node.board);
  for (const f of prog.sources) files[relInNode(f, node.id)] = await read(f);
  const r = await gcc.build({ files, device: prog.device, debug: true });
  const { errors, warnings } = compilerMessages(r.log.split('\n').map(unresolved).join('\n'), (p) => (p in files ? `${node.id}/${p}` : null));
  const units = prog.sources.filter((f) => /\.c$/i.test(f)).length;
  const lines = [`${node.id}: its program (${units} C file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by ${MIPS_GCC_NAME}.`, ...errors, ...warnings];
  if (!r.ok) {
    // (the linker's own lines, "mipsel-elf-ld: …", when no file's line says why: a memory overflowed)
    const said = errors.length ? [] : r.log.split('\n').filter((l) => /^mipsel-elf-\w+: /.test(l)).map((l) => `ERROR: ${l}`).slice(0, 5);
    if (!errors.length && !said.length) said.push(`ERROR: ${node.id}: the build failed: ${r.log.trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    lines.push(...said);
    const n = errors.length || said.length;
    return { ok: false, hex: null, size: 0, lines, errors: n, warnings: warnings.length, error: `${node.id}: its program did not build (${n} error(s), ${warnings.length} warning(s))` };
  }
  lines.push(`${node.id}: its firmware ${prog.hex}, ${r.size} bytes of the flash.`);
  const memory = firmwareMemory(node, { flash: r.size, ram: r.data });
  lines.push(...memoryLines(memory));
  return { ok: true, hex: r.hex, elf: r.elf, size: r.size, lines, errors: 0, warnings: warnings.length + memory.warnings.length, memory };
}

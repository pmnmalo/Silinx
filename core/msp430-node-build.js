// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's MSP430 node built by TI's msp430-elf-gcc in WebAssembly (#6648, phase 4b; @silinx/msp430-gcc, the version
// core/msp430-gcc-pin.js pins), in the browser and on the local server alike: its folder's C, headers and assembly
// (core/system-plan.js nodeMsp430) given to the package's build for the board's device (-mmcu), with -g (its debugger's
// lines); its messages the console's lines by the project's file and line (core/avr-compile.js compilerMessages, gcc's
// as avr-gcc's); its ELF (kept for its debugger) and Intel HEX (the node's firmware); its memory report.
//
//   const r = await buildMsp430Node(gcc, node, prog, read);   // { ok, hex, elf, size, lines, errors, warnings, memory } or { ok: false, …, error }
//
// Isomorphic ES module, no DOM.
import { relInNode } from './system-layout.js';
import { compilerMessages } from './avr-compile.js';
import { MSP430_GCC_NAME } from './msp430-gcc-pin.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { mcuBoard } from './system-doc.js';

/**
 * The node's program (nodeMsp430's: its device, its sources, its .hex) built by `gcc` (the package's createMsp430Gcc), its
 * files read by `read(path)` (the project's text): { ok, hex, elf (its bytes), size (the flash's bytes), lines (the
 * console's: what it does, its ERROR and WARNING lines, the firmware made, its memory), errors, warnings (their counts),
 * error (why it failed), memory (its memory report, core/mcu-memory.js) }.
 */
export async function buildMsp430Node(gcc, node, prog, read) {
  const files = {};
  for (const f of prog.sources) files[relInNode(f, node.id)] = await read(f);
  const b = mcuBoard(node.board);
  const r = await gcc.build({ files, device: prog.device, debug: true });
  // (a file the compiler names by its path in the build: the project's <id>/<path>; TI's headers as they are)
  const fileOf = (p) => (p in files ? `${node.id}/${p}` : null);
  const { errors, warnings } = compilerMessages(r.log, fileOf);
  const units = prog.sources.filter((f) => /\.(c|s|S)$/.test(f)).length;
  const lines = [`System node ${node.id}: its program (${units} C and assembly file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by ${MSP430_GCC_NAME}.`, ...errors, ...warnings];
  if (!r.ok) {
    // (the linker's own lines, "msp430-elf-ld: …", when no file's line says why: the RAM overflowed)
    if (!errors.length) lines.push(...(r.log.split('\n').filter((l) => /^msp430-elf-\w+: /.test(l)).map((l) => `ERROR: ${l}`).slice(0, 5)));
    if (lines.length === 1 + warnings.length) lines.push(`ERROR: ${node.id}: the build failed: ${r.log.trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    const n = Math.max(1, errors.length);
    return { ok: false, hex: null, elf: null, size: r.size, lines, errors: n, warnings: warnings.length, error: `${node.id}: its program did not build (${n} error(s), ${warnings.length} warning(s))` };
  }
  lines.push(`System node ${node.id}: its firmware ${prog.hex}, ${r.size} bytes of the ${b.chip === 'msp430fr2433' ? 'FRAM' : 'flash'}.`);
  const memory = firmwareMemory(node, { flash: r.size, ram: r.data ?? null });
  lines.push(...memoryLines(memory));
  return { ok: true, hex: r.hex, elf: r.elf ?? null, size: r.size, lines, errors: 0, warnings: warnings.length + memory.warnings.length, memory };
}

// Silinx - an Arduino node's sketch built by Arduino's avr-gcc in WebAssembly (#5934, @silinx/avr-gcc: core/avr-gcc-pin.js),
// in the browser and on the local server alike, with no arduino-cli: its folder's .ino, C, C++ and headers given to the
// package's buildSketch (the .ino made one C++ file, compiled and linked with the Arduino core as arduino-cli does, no LTO),
// its messages the console's lines by the project's file and line (core/avr-compile.js compilerMessages, as arduino-cli's).
import { relInNode } from './system-layout.js';
import { compilerMessages } from './avr-compile.js';
import { AVR_GCC_NAME } from './avr-gcc-pin.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';

/**
 * The node's sketch (nodeSketch's: its main .ino, its sources, its .hex) built by `gcc` (the package's createAvrGcc), its
 * files read by `read(path)` (the project's text): { ok, hex, elf (its bytes, #6618), size (the flash's bytes), lines (the console's: what it does,
 * its ERROR and WARNING lines, the firmware made, its memory), errors, warnings (their counts), error (why it failed),
 * memory (its memory report, core/mcu-memory.js) }.
 */
export async function buildNodeSketch(gcc, node, sketch, read) {
  const files = {};
  for (const f of sketch.sources) files[relInNode(f, node.id)] = await read(f);
  for (const u of sketch.extra ?? []) files[u.file] = u.text;   // (the drawn modules it lists from outside its folder, #7193: core/listed-code.js)
  const r = await gcc.buildSketch({ files, main: relInNode(sketch.main, node.id), board: node.board });
  // (a file the compiler names by its path in the sketch: the project's <id>/<path>; the core's headers as they are)
  const fileOf = (p) => (p in files ? `${node.id}/${p}` : null);
  const { errors, warnings } = compilerMessages(r.log, fileOf);
  const lines = [`System node ${node.id}: its sketch ${sketch.main} (${sketch.sources.length} file(s) of ${node.id}/) for ${node.board}, by ${AVR_GCC_NAME}.`, ...errors, ...warnings];
  if (!r.ok) {
    if (!errors.length) lines.push(`ERROR: ${node.id}: the build failed: ${r.log.trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    return { ok: false, hex: null, size: r.size, lines, errors: errors.length || 1, warnings: warnings.length, error: `${node.id}: its sketch did not compile (${errors.length || 1} error(s), ${warnings.length} warning(s))` };
  }
  lines.push(`System node ${node.id}: its firmware ${sketch.hex}, ${r.size} bytes of the flash.`);
  // (its memory report: the flash and the static data avr-gcc's link says, #6542)
  const memory = firmwareMemory(node, { flash: r.size, ram: r.data ?? null });
  lines.push(...memoryLines(memory));
  // (its ELF, its debugger's: its lines and symbols, kept in build/, #6618)
  return { ok: true, hex: r.hex, elf: r.elf ?? null, size: r.size, lines, errors: 0, warnings: warnings.length + memory.warnings.length, memory };
}

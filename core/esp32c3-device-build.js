// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ESP32-C3's C program built (#9232, phase 4), as a Raspberry Pi Pico's (core/rp2040-device-build.js): its folder's C
// and assembly (core/bench-plan.js nodeEsp32c3) compiled and linked by clang and lld in WebAssembly (@silinx/clang-riscv:
// core/esp32c3-compile.js, core/stm32-clang.js), in the browser's flow worker and on the local server alike; the ELF
// checked in the chip's SRAM, its image as Intel HEX (the node's firmware, a text file of the project; what its flash
// takes made from it when it is programmed, esp32c3HexImage), its memory report.
//
//   const r = await buildEsp32c3Node(node, prog, read, run);   // { ok, lines, hex, elf, memory } or { ok: false, lines, error }
//
// Isomorphic ES module, no DOM.
import { mcuBoard } from './bench-doc.js';
import { esp32c3Program, esp32c3Elf } from './esp32c3-compile.js';
import { stm32ClangBuild } from './stm32-clang.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';

/**
 * The node `node`'s program `prog` (nodeEsp32c3's) built: `read(path)` a source's text, `run(tool, args, tree)` clang's or
 * ld.lld's step (stm32ClangBuild's runner); `where` the console's. { ok, lines (the console's), hex (the firmware's text),
 * elf (bytes), memory, warnings } or { ok: false, lines, error }.
 */
export async function buildEsp32c3Node(node, prog, read, run, { where = 'in this browser' } = {}) {
  const b = mcuBoard(node.board), lines = [];
  const build = esp32c3Program(prog.sources, { dir: node.id, name: node.id });
  if (build.error) return { ok: false, lines, error: build.error };
  lines.push(`${node.id}: its program (${build.units.length} C and assembly file(s) of ${node.id}/) for the ${build.part.name} (${b.name}), by clang and lld ${where}.`);
  const texts = Object.fromEntries(await Promise.all(prog.sources.map(async f => [f, await read(f)])));
  const r = await stm32ClangBuild(build, texts, run);
  lines.push(...r.errors, ...r.warnings);
  const failed = n => ({ ok: false, lines, error: `its program did not build (${n} error(s), ${r.warnings.length} warning(s))` });
  if (!r.elf || r.errors.length) return failed(r.errors.length || 1);
  const image = esp32c3Elf(r.elf);
  if (image.error) { lines.push(`ERROR: ${image.error}`); return failed(1); }
  lines.push(`${node.id}: its firmware ${prog.hex}, ${image.image.length} byte(s) of flash, loaded into the SRAM.`);
  const memory = firmwareMemory(node, { flash: null, ram: image.sram });
  lines.push(...memoryLines(memory));
  return { ok: true, lines, hex: writeHex(image.segments, image.entry), elf: r.elf, memory, warnings: r.warnings.length + memory.warnings.length };
}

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
import { esp32c3Program, esp32c3Elf } from './esp32c3-compile.js';
import { buildClangNode } from './clang-device-build.js';

/**
 * The node `node`'s program `prog` (nodeEsp32c3's) built: `read(path)` a source's text, `run(tool, args, tree)` clang's or
 * ld.lld's step (stm32ClangBuild's runner); `where` the console's. { ok, lines (the console's), hex (the firmware's text),
 * elf (bytes), memory, warnings } or { ok: false, lines, error }.
 */
export const buildEsp32c3Node = (node, prog, read, run, opts = {}) => buildClangNode(node, prog, read, run, { ...opts,
  program: esp32c3Program, check: esp32c3Elf, chip: (build) => build.part.name, size: (image) => `${image.image.length} byte(s) of flash, loaded into the SRAM`, flash: () => null });

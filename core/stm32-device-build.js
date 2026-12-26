// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System's STM32 node built by clang (#6647, phase 5): the browser edition's Build (web/js/bench-firmware-ui.js, its
// clang-arm in the flow's worker), as the local server's by arm-none-eabi-gcc (server/stm32-device-build.js): its folder's
// C and assembly (core/bench-plan.js nodeStm32) compiled and linked by core/stm32-clang.js, the ELF checked in the part's
// flash (core/stm32-compile.js stm32Elf), its image as Intel HEX (the node's firmware, a text file of the project), its
// memory report. The browser's build links picolibc and compiler-rt, as gcc's links newlib-nano and libgcc (#7037).
//
//   const r = await buildStm32Node(node, prog, read, run);   // { ok, lines, hex, elf, memory } or { ok: false, lines, error }
//
// Isomorphic ES module, no DOM.
import { stm32Program, stm32Elf } from './stm32-compile.js';
import { buildClangNode } from './clang-device-build.js';

/**
 * The node `node`'s program `prog` (nodeStm32's) built: `read(path)` a source's text, `run(tool, args, tree)` clang's or
 * ld.lld's step (stm32ClangBuild's runner); `where` the console's (#7787: the local server's, in WebAssembly). { ok, lines (the console's), hex (the firmware's text), elf (bytes), memory }
 * or { ok: false, lines, error }.
 */
export const buildStm32Node = (node, prog, read, run, opts = {}) =>
  buildClangNode(node, prog, read, run, { ...opts, program: (sources, names) => stm32Program(prog.part, sources, names), check: (elf) => stm32Elf(elf, prog.part) });

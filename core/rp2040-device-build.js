// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's C program built (#9231, phase 2), as an STM32's (core/stm32-device-build.js): its folder's C and
// assembly (core/bench-plan.js nodeRp2040) compiled and linked by clang and lld in WebAssembly (@silinx/clang-arm, its
// Cortex-M0+ multilib: core/rp2040-compile.js, core/stm32-clang.js), in the browser's flow worker and on the local server
// alike; the ELF checked in the RP2040's flash (boot2 and its CRC first), its image as Intel HEX (the node's firmware, a
// text file of the project; its UF2 made from it when it is programmed), its memory report.
//
//   const r = await buildRp2040Node(node, prog, read, run);   // { ok, lines, hex, elf, uf2, memory } or { ok: false, lines, error }
//
// Isomorphic ES module, no DOM.
import { rp2040Program, rp2040Elf } from './rp2040-compile.js';
import { buildClangNode } from './clang-device-build.js';

/**
 * The node `node`'s program `prog` (nodeRp2040's) built: `read(path)` a source's text, `run(tool, args, tree)` clang's or
 * ld.lld's step (stm32ClangBuild's runner); `where` the console's. { ok, lines (the console's), hex (the firmware's text),
 * elf (bytes), uf2 (bytes), memory } or { ok: false, lines, error }.
 */
export const buildRp2040Node = (node, prog, read, run, opts = {}) => buildClangNode(node, prog, read, run, { ...opts,
  program: (sources, names) => rp2040Program(prog.part, sources, { ...names, led: prog.led }), check: (elf) => rp2040Elf(elf, prog.part), more: (image) => ({ uf2: image.uf2 }) });

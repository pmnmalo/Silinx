// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An Arduino Uno R4's C program built (#10124), as an STM32's by clang (core/stm32-device-build.js), in the browser's flow
// worker and on the local server alike: its folder's C and assembly (core/bench-plan.js nodeRa4m1) compiled and linked for
// its RA4M1 (core/ra4m1-compile.js), started after the board's bootloader; its image as Intel HEX, its memory report.
//
//   const r = await buildRa4m1Node(node, prog, read, run);   // { ok, lines, hex, elf, memory } or { ok: false, lines, error }
//
// Isomorphic ES module, no DOM.
import { ra4m1Elf, ra4m1Program } from './ra4m1-compile.js';
import { buildClangNode } from './clang-device-build.js';

/** The node `node`'s program `prog` (nodeRa4m1's) built, as buildStm32Node's. */
export const buildRa4m1Node = (node, prog, read, run, opts = {}) => buildClangNode(node, prog, read, run, { ...opts, program: ra4m1Program, check: ra4m1Elf });

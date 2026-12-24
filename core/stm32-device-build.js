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
import { mcuBoard } from './bench-doc.js';
import { stm32Program, stm32Elf } from './stm32-compile.js';
import { stm32ClangBuild } from './stm32-clang.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';

/**
 * The node `node`'s program `prog` (nodeStm32's) built: `read(path)` a source's text, `run(tool, args, tree)` clang's or
 * ld.lld's step (stm32ClangBuild's runner); `where` the console's (#7787: the local server's, in WebAssembly). { ok, lines (the console's), hex (the firmware's text), elf (bytes), memory }
 * or { ok: false, lines, error }.
 */
export const buildStm32Node = (node, prog, read, run, opts = {}) =>
  buildArmNode(node, prog, read, run, { ...opts, program: (sources, names) => stm32Program(prog.part, sources, names), check: (elf) => stm32Elf(elf, prog.part) });

/** As buildStm32Node, of another part's (#10124, an Arduino Uno R4's): `program(sources, { dir, name })` its build
 *  (stm32Program's), `check(elf)` its ELF's image (stm32Elf's). */
export async function buildArmNode(node, prog, read, run, { where = 'in this browser', program, check }) {
  const b = mcuBoard(node.board), lines = [];
  const build = program(prog.sources, { dir: node.id, name: node.id });
  if (build.error) return { ok: false, lines, error: build.error };
  lines.push(`${node.id}: its program (${build.units.length} C and assembly file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by clang and lld ${where}.`);
  const texts = Object.fromEntries(await Promise.all(prog.sources.map(async f => [f, await read(f)])));
  const r = await stm32ClangBuild(build, texts, run);
  lines.push(...r.errors, ...r.warnings);
  const failed = n => ({ ok: false, lines, error: `its program did not build (${n} error(s), ${r.warnings.length} warning(s))` });
  if (!r.elf || r.errors.length) return failed(r.errors.length || 1);
  const image = check(r.elf);
  if (image.error) { lines.push(`ERROR: ${image.error}`); return failed(1); }
  lines.push(`${node.id}: its firmware ${prog.hex}, ${image.flash} byte(s) of flash.`);
  const memory = firmwareMemory(node, { flash: image.flash, ram: image.sram });
  lines.push(...memoryLines(memory));
  return { ok: true, lines, hex: writeHex(image.segments, image.entry), elf: r.elf, memory, warnings: r.warnings.length + memory.warnings.length };
}

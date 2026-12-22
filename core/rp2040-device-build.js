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
import { mcuBoard } from './bench-doc.js';
import { rp2040Program, rp2040Elf } from './rp2040-compile.js';
import { stm32ClangBuild } from './stm32-clang.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';

/**
 * The node `node`'s program `prog` (nodeRp2040's) built: `read(path)` a source's text, `run(tool, args, tree)` clang's or
 * ld.lld's step (stm32ClangBuild's runner); `where` the console's. { ok, lines (the console's), hex (the firmware's text),
 * elf (bytes), uf2 (bytes), memory } or { ok: false, lines, error }.
 */
export async function buildRp2040Node(node, prog, read, run, { where = 'in this browser' } = {}) {
  const b = mcuBoard(node.board), lines = [];
  const build = rp2040Program(prog.part, prog.sources, { dir: node.id, name: node.id, led: prog.led });
  if (build.error) return { ok: false, lines, error: build.error };
  lines.push(`${node.id}: its program (${build.units.length} C and assembly file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by clang and lld ${where}.`);
  const texts = Object.fromEntries(await Promise.all(prog.sources.map(async f => [f, await read(f)])));
  const r = await stm32ClangBuild(build, texts, run);
  lines.push(...r.errors, ...r.warnings);
  const failed = n => ({ ok: false, lines, error: `its program did not build (${n} error(s), ${r.warnings.length} warning(s))` });
  if (!r.elf || r.errors.length) return failed(r.errors.length || 1);
  const image = rp2040Elf(r.elf, prog.part);
  if (image.error) { lines.push(`ERROR: ${image.error}`); return failed(1); }
  lines.push(`${node.id}: its firmware ${prog.hex}, ${image.flash} byte(s) of flash.`);
  const memory = firmwareMemory(node, { flash: image.flash, ram: image.sram });
  lines.push(...memoryLines(memory));
  return { ok: true, lines, hex: writeHex(image.segments, image.entry), elf: r.elf, uf2: image.uf2, memory, warnings: r.warnings.length + memory.warnings.length };
}

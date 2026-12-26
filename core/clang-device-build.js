// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A board's C program built by clang and lld in WebAssembly, the part its processors share (#11032): an STM32's
// (core/stm32-device-build.js), an Arduino Uno R4's (core/ra4m1-device-build.js), a Raspberry Pi Pico's
// (core/rp2040-device-build.js), an ESP32-C3's (core/esp32c3-device-build.js), in the browser's flow worker and on the local
// server alike. Its folder's C and assembly compiled and linked (core/stm32-clang.js), the ELF checked in the part's memory, its
// image as Intel HEX (the node's firmware, a text file of the project), its memory report.
//
// Isomorphic ES module, no DOM.
import { mcuBoard } from './bench-doc.js';
import { stm32ClangBuild } from './stm32-clang.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { writeHex } from '../packages/silinx-cortexm/src/image.js';

/**
 * The node `node`'s program `prog` built: `read(path)` a source's text, `run(tool, args, tree)` clang's or ld.lld's step
 * (stm32ClangBuild's runner); `where` the console's (#7787: the local server's, in WebAssembly). The part's own: `program(sources,
 * { dir, name })` its build, `check(elf)` its ELF's image, `chip(build, board)` its chip's name, `size(image)` what the console says it
 * takes, `flash(image)` its memory report's flash (null: none), `more(image)` what its result holds besides. { ok, lines (the
 * console's), hex (the firmware's text), elf (bytes), memory, warnings } or { ok: false, lines, error }.
 */
export async function buildClangNode(node, prog, read, run, { where = 'in this browser', program, check, chip = (build, b) => b.mcu,
  size = (image) => `${image.flash} byte(s) of flash`, flash = (image) => image.flash, more = () => ({}) }) {
  const b = mcuBoard(node.board), lines = [];
  const build = program(prog.sources, { dir: node.id, name: node.id });
  if (build.error) return { ok: false, lines, error: build.error };
  lines.push(`${node.id}: its program (${build.units.length} C and assembly file(s) of ${node.id}/) for the ${chip(build, b)} (${b.name}), by clang and lld ${where}.`);
  const texts = Object.fromEntries(await Promise.all(prog.sources.map(async f => [f, await read(f)])));
  const r = await stm32ClangBuild(build, texts, run);
  lines.push(...r.errors, ...r.warnings);
  const failed = n => ({ ok: false, lines, error: `its program did not build (${n} error(s), ${r.warnings.length} warning(s))` });
  if (!r.elf || r.errors.length) return failed(r.errors.length || 1);
  const image = check(r.elf);
  if (image.error) { lines.push(`ERROR: ${image.error}`); return failed(1); }
  lines.push(`${node.id}: its firmware ${prog.hex}, ${size(image)}.`);
  const memory = firmwareMemory(node, { flash: flash(image), ram: image.sram });
  lines.push(...memoryLines(memory));
  return { ok: true, lines, hex: writeHex(image.segments, image.entry), elf: r.elf, ...more(image), memory, warnings: r.warnings.length + memory.warnings.length };
}

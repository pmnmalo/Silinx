// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's PIC32 node built by GNU GCC in WebAssembly (#11103; @silinx/mips-gcc, the version core/mips-gcc-pin.js pins), in
// the browser and on the local server alike: its folder's C, headers and assembly (core/bench-plan.js nodePic32) given to the
// package's build for its device; its messages the console's lines by the project's file and line (core/avr-compile.js
// compilerMessages, gcc's as avr-gcc's); its Intel HEX (the node's firmware); its memory report.
//
//   const r = await buildPic32Node(gcc, node, prog, read);   // { ok, hex, size, lines, errors, warnings, memory } or { ok: false, …, error }
//
// Isomorphic ES module, no DOM.
import { relInNode } from './bench-layout.js';
import { compilerMessages } from './avr-compile.js';
import { MIPS_GCC_NAME } from './mips-gcc-pin.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';
import { mcuBoard } from './bench-doc.js';

/** The tools' log with every message as the compiler's are, `file:line: error: …`: the assembler's (`Error:`, `Warning:`, #12186), the
 *  linker's of a name no file defines. */
export const gnuLog = (log) => String(log ?? '').split('\n').map((l) => l.replace(/^(\S+:\d+): (?:Fatal )?(Error|Warning): /, (_, at, k) => `${at}: ${k.toLowerCase()}: `).replace(/^(\S+:\d+):\(\S+\): (?=undefined reference to|multiple definition of)/, '$1: error: ')).join('\n');

// the files of `files` that `from` includes by "…", at any depth, itself with them (beside the file that includes, else the node's)
function included(files, from, seen = new Set()) {
  if (seen.has(from)) return seen;
  seen.add(from);
  for (const [, name] of files[from].matchAll(/^[ \t]*[#.][ \t]*include[ \t]+"([^"]+)"/gm)) {
    const at = new URL(name, `f:///${from}`).pathname.slice(1), f = [at, name].find((x) => x in files);
    if (f) included(files, f, seen);
  }
  return seen;
}

/** The warnings of the node `id`'s settings that no C file makes (#12186): the package reads #pragma config in the C alone, so one in
 *  an assembly file, or in a header that only assembly includes, would be lost in silence. `files` its sources (name -> text). */
export function lostSettings(files, id) {
  const under = (re) => new Set(Object.keys(files).filter((f) => re.test(f)).flatMap((f) => [...included(files, f)]));
  const made = under(/\.c$/);
  return [...under(/\.s$/i)].filter((f) => !made.has(f)).flatMap((f) => files[f].replace(/\/\*[^]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).split('\n').flatMap((l, i) => (/^\s*#\s*pragma\s+config\b/.test(l)
    ? [`WARNING: ${id}/${f}:${i + 1}: #pragma config is read in a C file (.c), not in assembly${/\.s$/i.test(f) ? '' : ', the only one that includes this header'}: this setting is not made`] : [])));
}

/**
 * The node's program (nodePic32's: its device, its sources, its .hex) built by `gcc` (the package's createMipsGcc), its
 * files read by `read(path)` (the project's text): { ok, hex, size (the program flash's bytes), lines (the console's:
 * what it does, its ERROR and WARNING lines, the firmware made, its memory), errors, warnings (their counts), error (why
 * it failed), memory (its memory report, core/mcu-memory.js) }.
 */
export async function buildPic32Node(gcc, node, prog, read) {
  const files = {}, b = mcuBoard(node.board);
  for (const f of prog.sources) files[relInNode(f, node.id)] = await read(f);
  const r = await gcc.build({ files, device: prog.device, debug: true });
  const { errors, warnings } = compilerMessages(gnuLog(r.log), (p) => (p in files ? `${node.id}/${p}` : null));
  warnings.unshift(...lostSettings(files, node.id));
  const units = prog.sources.filter((f) => /\.(c|s)$/i.test(f)).length;
  const lines = [`${node.id}: its program (${units} C and assembly file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by ${MIPS_GCC_NAME}.`, ...errors, ...warnings];
  if (!r.ok) {
    // (the linker's own lines, "mipsel-elf-ld: …", when no file's line says why: a memory overflowed)
    const said = errors.length ? [] : r.log.split('\n').filter((l) => /^mipsel-elf-\w+: /.test(l)).map((l) => `ERROR: ${l}`).slice(0, 5);
    if (!errors.length && !said.length) said.push(`ERROR: ${node.id}: the build failed: ${r.log.trim().split('\n').slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    lines.push(...said);
    const n = errors.length || said.length;
    return { ok: false, hex: null, size: 0, lines, errors: n, warnings: warnings.length, error: `${node.id}: its program did not build (${n} error(s), ${warnings.length} warning(s))` };
  }
  lines.push(`${node.id}: its firmware ${prog.hex}, ${r.size} bytes of the flash.`);
  const memory = firmwareMemory(node, { flash: r.size, ram: r.data });
  lines.push(...memoryLines(memory));
  return { ok: true, hex: r.hex, size: r.size, lines, errors: 0, warnings: warnings.length + memory.warnings.length, memory };
}

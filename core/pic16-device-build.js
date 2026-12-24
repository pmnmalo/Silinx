// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's PIC16 node built by Silinx's own C compiler for the mid-range PICs (#10325; silinx-pic24/pic16-cc, MIT, JavaScript:
// nothing downloaded, nothing native run), in the browser and on the local server alike: its folder's C and headers
// (core/bench-plan.js nodePic16) compiled for its device (its board's, or its node's `mcu`, #10068); the compiler's messages the console's lines by the
// project's file and line; its Intel HEX (the node's firmware); its memory report.
//
//   const r = await buildPic16Node(node, prog, read);   // { ok, hex, lines, errors, warnings, memory } or { ok: false, …, error }
//
// Isomorphic ES module, no DOM.
import { compile } from '../packages/silinx-pic24/src/pic16/cc/index.js';
import { relInNode } from './bench-layout.js';
import { nodeMcuBoard } from './bench-doc.js';
import { firmwareMemory, memoryLines } from './mcu-memory.js';

/** What the console calls the compiler. */
const PIC16_CC_NAME = 'Silinx\'s PIC16 C compiler';

/**
 * The node's program (nodePic16's: its chip, its sources, its .hex) compiled, its files read by `read(path)` (the project's
 * text): { ok, hex (its text), size (its program words), lines (the console's: what it does, its ERROR and WARNING lines,
 * the firmware made, its memory), errors, warnings (their counts), error (why it failed), memory (its memory report) }.
 */
export async function buildPic16Node(node, prog, read) {
  const files = {}, b = nodeMcuBoard(node);
  for (const f of prog.sources) files[relInNode(f, node.id)] = await read(f);
  const r = compile({ files, chip: prog.chip });
  // (a message with no line is the whole program's: no main, a memory full)
  const said = (kind, { file, line, text }) => `${kind}: ${file ? `${node.id}/${file}${line ? `:${line}` : ''}` : node.id}: ${text}`;
  const units = prog.sources.filter((f) => /\.c$/i.test(f)).length;
  const lines = [`${node.id}: its program (${units} C file(s) of ${node.id}/) for the ${b.mcu} (${b.name}), by ${PIC16_CC_NAME}.`,
    ...r.errors.map((e) => said('ERROR', e)), ...r.warnings.map((w) => said('WARNING', w))];
  const errors = r.errors.length, warnings = r.warnings.length;
  if (!r.ok) return { ok: false, hex: null, size: 0, lines, errors, warnings, error: `${node.id}: its program did not build (${errors} error(s), ${warnings} warning(s))` };
  lines.push(`${node.id}: its firmware ${prog.hex}, ${r.words} program word(s).`);
  const memory = firmwareMemory(node, { flash: r.words, ram: r.ram, locals: true });
  lines.push(...memoryLines(memory));
  return { ok: true, hex: r.hex, size: r.words, lines, errors: 0, warnings: warnings + memory.warnings.length, memory };
}

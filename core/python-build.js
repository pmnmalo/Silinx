// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Implement's Build of a Python node (#6542, #6541's phase 1): a MicroPython or CircuitPython program is not compiled (the
// board's firmware runs it as it is), so its Build checks each .py of what goes on the board by MicroPython's own compiler
// (core/py-check.js, as Check Syntax) and reports what its files take of the firmware's file system
// (core/mcu-memory.js pythonMemory); its program and files are written on the board by Program. In the browser and on the
// local server alike. Isomorphic module, no DOM.
import { mcuBoard } from './bench-doc.js';
import { missingProgram, relInNode } from './bench-layout.js';
import { isNodeFile } from './micropython-files.js';
import { memoryLines, pythonMemory } from './mcu-memory.js';
import { listedCode } from './listed-code.js';

/** Whether the node `n` runs a Python program (a processor board's whose firmware is MicroPython: a Pico's, an ESP32's;
 *  CircuitPython's; #6051: by its board's languages, no architecture named). */
// (a board that takes C too, the Pico, #9231: its node's language C, no Python's)
export const isPythonNode = (n) => {
  const b = mcuBoard(n?.board);
  if (!b || (n.lang === 'c' && b.langs?.includes('c'))) return false;
  return n.runtime === 'circuitpython' || !!b.langs?.includes('micropython');   // (never a board that does not run it, whatever its node's language says, #9619)
};

/** The .py of the node `id`'s folder (the project's `files`), its programs. */
export const pythonSources = (files, id) => files.filter(f => /\.py$/i.test(f) && relInNode(f, id) != null);

/** The files of the node `node` (the project's `files`) that go on its board: its program (its firmware) and its folder's
 *  other .py and data files (CircuitPython's drive's, MicroPython's file system's: core/bench-run.js's), sorted. */
export function pythonNodeFiles(node, files) {
  const mine = node.runtime === 'circuitpython' ? p => /\.(py|toml|txt|json|csv)$/i.test(p) && !/^build\//i.test(p) : isNodeFile;
  const own = files.filter(f => relInNode(f, node.id) != null && mine(relInNode(f, node.id)));
  return [...new Set([...(node.firmware && /\.py$/i.test(node.firmware) ? [node.firmware] : []), ...own])].sort();
}

const bytesOf = t => new TextEncoder().encode(String(t ?? '')).length;

/**
 * The Python node `node`'s Build: its files (the project's `files`, read by `read(path)`; the drawings it lists made, for
 * `preferred` the project's Preferred Language, #7388) checked by `check(text, file)`
 * (core/py-check.js checkPython: its diagnostics, or null when MicroPython is not here), and measured. { ok, lines (the
 * console's: what it does, its ERROR and WARNING lines, its memory), errors, warnings (their counts), memory, error }.
 */
export async function buildPythonNode(node, files, read, check, preferred = null) {
  const b = mcuBoard(node.board), mine = pythonNodeFiles(node, files);
  const runtime = node.runtime === 'circuitpython' ? 'CircuitPython' : 'MicroPython';
  if (!mine.some(f => /\.py$/i.test(f))) return { ok: false, lines: [`ERROR: ${node.id}: no .py in its folder ${node.id}/ yet`], errors: 1, warnings: 0, error: `${node.id}: no .py in its folder ${node.id}/ yet` };
  const missing = missingProgram(node, pythonSources(files, node.id));   // (the one set as its top, #11753)
  if (missing) return { ok: false, lines: [`ERROR: ${missing}`], errors: 1, warnings: 0, error: missing };
  const lines = [`${node.id}: its ${runtime} program (${mine.length} file(s) of ${node.id}/) for the ${b.name}, checked by MicroPython's compiler (a Python program is not compiled: the board runs it as it is).`];
  // (the drawn modules it lists from outside its folder, #7193, #7388: their MicroPython made for its pins, on its board
  // beside its files, checked and measured as theirs)
  const listed = await listedCode(node, files, read, preferred);
  lines.push(...listed.lines);
  if (listed.errors.length) return { ok: false, lines: [...lines, ...listed.errors], errors: listed.errors.length, warnings: 0, error: `${node.id}: a module it lists is not made (${listed.errors.length} error(s))` };
  const made = Object.fromEntries(listed.units.map(u => [u.file, u.text]));
  const errors = [], warnings = [], sizes = [];
  for (const f of [...mine, ...Object.keys(made)]) {
    const text = f in made ? made[f] : await read(f);
    sizes.push({ path: f, bytes: bytesOf(text) });
    if (!/\.py$/i.test(f)) continue;
    const d = await check(text, f);
    if (d == null) { warnings.push(`WARNING: ${node.id}: MicroPython's compiler is not here: ${f} was not checked`); continue; }
    for (const x of d) (x.severity === 'error' ? errors : warnings).push(`${x.severity === 'error' ? 'ERROR' : 'WARNING'}: ${x.file}:${x.line}:${x.col}: ${x.message}`);
  }
  lines.push(...errors, ...warnings);
  if (errors.length) return { ok: false, lines, errors: errors.length, warnings: warnings.length, error: `${node.id}: its program has ${errors.length} error(s)` };
  const memory = pythonMemory(node, sizes);
  lines.push(...memoryLines(memory));
  return { ok: true, lines, errors: 0, warnings: warnings.length + memory.warnings.length, memory };
}

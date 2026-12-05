// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A micro:bit node's Build (#6646's phase 4), after its Python build's check (core/python-build.js): its .hex for its USB
// drive, MicroPython's firmware (core/microbit-firmware.js) with its program written into its file system as main.py and
// its folder's other files at their names (core/microbit-hex.js). The micro:bit's file system has no folders: a file in one
// is refused. The .hex is `<id>/build/<id>.hex` (its folder's build/: none of its files on the board), its Program's image
// (copied to the MICROBIT drive). In the browser and on the local server alike. Isomorphic module, no DOM.
import { mcuBoard } from './system-doc.js';
import { relInNode } from './system-layout.js';
import { pythonNodeFiles } from './python-build.js';
import { listedCode } from './listed-code.js';
import { microbitHex } from './microbit-hex.js';
import { MICROBIT_FIRMWARE } from './microbit-firmware.js';
import { microbitHexPath } from './system-plan.js';

/** Whether the node `n` is a micro:bit's (its board's MicroPython port the micro:bit's; #6051: no architecture named). */
export const isMicrobitNode = n => mcuBoard(n?.board)?.port === 'microbit';
export { microbitHexPath };

/** The files the node's .hex holds ([{ path (the project's), name (its file system's) }]): its program as main.py, its
 *  folder's other files at their names; { error } for a file in a folder, or another main.py beside a program of
 *  another name. */
export function microbitFiles(node, files) {
  const out = [];
  for (const f of pythonNodeFiles(node, files)) {
    const rel = relInNode(f, node.id), name = f === node.firmware ? 'main.py' : rel;
    if (rel.includes('/')) return { error: `${f}: in a folder: the micro:bit's file system has none (put it in ${node.id}/ itself)` };
    if (out.some(x => x.name === name)) return { error: `${node.id}: its program ${node.firmware} is its main.py, and ${f} is one too: rename one` };
    out.push({ path: f, name });
  }
  return { files: out };
}

/**
 * The micro:bit node `node`'s .hex (the project's `files`, read by `read(path)`; `firmware()`: MicroPython's .hex, its
 * text): { ok, lines (the console's), path, hex, error }.
 */
export async function buildMicrobitHex(node, files, read, firmware) {
  const path = microbitHexPath(node), m = microbitFiles(node, files);
  if (m.error) return { ok: false, lines: [`ERROR: ${m.error}`], error: m.error };
  // (the drawn modules it lists from outside its folder, #7388: their MicroPython in its file system beside its files;
  // their lines its Build's, buildPythonNode's)
  const listed = await listedCode(node, files, read);
  if (listed.errors.length) return { ok: false, lines: listed.errors, error: `${node.id}: a module it lists is not made (${listed.errors.length} error(s))` };
  const clash = listed.units.find(u => m.files.some(f => f.name === u.file));
  if (clash) return { ok: false, lines: [`ERROR: ${node.id}: its module ${clash.from} is ${clash.file} in its file system, and its folder has one too: rename one`], error: `${node.id}: two ${clash.file}` };
  for (const u of listed.units) m.files.push({ path: u.from, name: u.file, text: u.text });
  let text;
  try { text = await firmware(); } catch (e) { return { ok: false, lines: [`ERROR: ${node.id}: ${e.message}`], error: `${node.id}: its .hex needs MicroPython's firmware: ${e.message}` }; }
  try {
    const r = microbitHex(text, await Promise.all(m.files.map(async f => ({ name: f.name, data: f.text ?? await read(f.path) }))));
    return { ok: true, path, hex: r.hex, lines: [`System node ${node.id}: its .hex for the micro:bit's USB drive, ${path}: ${MICROBIT_FIRMWARE.what} and ${m.files.map(f => (f.name === f.path.split('/').pop() ? f.name : `${f.path.split('/').pop()} as ${f.name}`)).join(', ')} in its file system (${r.used} of ${r.size} bytes).`] };
  } catch (e) { return { ok: false, lines: [`ERROR: ${node.id}: ${e.message}`], error: `${node.id}: ${e.message}` }; }
}

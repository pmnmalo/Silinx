// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The code of the drawn modules a microcontroller node lists (#7193's step 3, the maintainer's decision, 2026-12-06): a
// module used by several devices, each listing it on its bench part (`modules`, #7197), its drawing in the project's Library
// (lib/, #7428), outside every device's folder. A microcontroller's build makes each listed drawing's code for its own pins (its node's
// interfaces, its board: core/drawing-code.js drawingC, nodeCodeOpts) in its build folder, beside its own sources; nothing
// is written beside the drawing, as the code differs per device. Isomorphic module (browser + Node).
import { drawingC, nodeCodeOpts, isCpuLang, pyBoardOf } from './drawing-code.js';
import { mcuBoard } from './system-doc.js';
import { baseLang } from './system-layout.js';
import { VIEW_RE } from './view-hdl.js';
import { isPythonNode } from './python-build.js';
import { inLibrary } from './system-layout.js';

// a drawing's module by its file's name (traffic.fsm.json: traffic), as a module's drawing is named
const moduleOf = (path) => String(path).split('/').pop().replace(VIEW_RE, '');

/** The drawings of the Library modules the node `node` lists (its `modules`; the Library's alone, lib/, #7428), among
 *  `files` (the project's paths): { drawings: [paths], missing: [the names of no Library drawing] }. */
export function listedDrawings(node, files = []) {
  const drawings = [], missing = [];
  for (const name of node?.modules ?? []) {
    const f = files.find((p) => VIEW_RE.test(p) && inLibrary(p) && moduleOf(p).toLowerCase() === String(name).toLowerCase());
    if (f) { if (!drawings.includes(f)) drawings.push(f); } else missing.push(name);
  }
  return { drawings, missing };
}

/**
 * The code of the drawings the microcontroller node `node` lists, made for its pins in its base language (`preferred`: the
 * project's Preferred Language, baseLang's; a MicroPython board's in MicroPython, #7388): { units: [{ file (its name in the build: <module>.c, .cpp or .py), text,
 * from (the drawing) }], lines (what its build says), errors (each a line) }. `files` the project's paths, `read(path)`
 * a file's text. None for a node that is not a CPU's, or lists nothing.
 */
export async function listedCode(node, files, read, preferred = null) {
  // (a MicroPython board's in MicroPython, #7388: its program's language, whatever the project's)
  const lang = isPythonNode(node) ? 'micropython' : baseLang(node, preferred);
  if (!isCpuLang(lang) || !node?.modules?.length) return { units: [], lines: [], errors: [] };
  const { drawings, missing } = listedDrawings(node, files);
  const units = [], lines = [], errors = [];
  for (const m of missing) lines.push(`WARNING: System node ${node.id}: its module ${m} (its Modules) is no drawing of the Library (lib/)`);
  // (CircuitPython's: a drawing's code for it not made yet, #7388)
  if (node.runtime === 'circuitpython') return { units, lines, errors: drawings.map((p) => `ERROR: System node ${node.id}: ${p}: a drawing's code for CircuitPython is not made yet: only MicroPython's is`) };
  // (a MicroPython board whose pins the generator does not know, a micro:bit's: not made, not the ESP32's code on its pins)
  if (lang === 'micropython' && !pyBoardOf(node.board)) return { units, lines, errors: drawings.map((p) => `ERROR: System node ${node.id}: ${p}: a drawing's MicroPython for the ${mcuBoard(node.board)?.name ?? node.board} is not made yet: only an ESP32's and a Pico's are`) };
  for (const p of drawings) {
    const r = drawingC(p, await read(p), { lang, ...nodeCodeOpts(node) });
    if (r.errors.length) { errors.push(...r.errors.map((e) => `ERROR: System node ${node.id}: ${e}`)); continue; }
    units.push({ file: r.target.split('/').pop(), text: r.text, from: p });
    lines.push(...r.warnings.map((w) => `WARNING: ${w}`));
  }
  if (units.length) lines.unshift(`System node ${node.id}: its Library modules, made for its pins: ${units.map((u) => `${u.file} (${u.from})`).join(', ')}`);
  return { units, lines, errors };
}

/**
 * A node's program with the code of the modules it lists (listedCode's `units`) beside its own sources, as files of its
 * folder (<id>/<module>.c; an STM32's and an MSP430's build, #7842, as the PIC24's writes them in its build's src/): { sources
 * (its own, then theirs), read(path) (theirs from memory, the others by `read`) }.
 */
export function withListed(id, sources, read, units = []) {
  const extra = new Map(units.map((u) => [`${id}/${u.file}`, u.text]));
  return { sources: [...sources.filter((f) => !extra.has(f)), ...extra.keys()], read: (f) => (extra.has(f) ? extra.get(f) : read(f)) };
}

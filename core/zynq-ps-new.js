// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// New Source's PS Program (Zynq) for a device of the bench, alone or beside others (#11686): the board it is for, why it
// cannot be made, and its making beside others, where the device's PS program is a setting of its part of the bench (a
// lone one's is the project's `ps`, core/zynq-ps.js withBoardPs). The first one made is its device's program, a later one
// a file only; one set already is never changed; a program imported the same. The interface's Add Source and the MCP's
// new_source and import_source. Isomorphic.
import { BENCH_PATH } from './bench-doc.js';
import { pathProject, severalNodes } from './bench-devices.js';
import { normalizeCircuit } from './circuit.js';
import { setNodeProps } from './bench-node.js';
import { allOrNothing } from './take-back.js';
import { boardPsRefusal, psOfBoard, psProgramError, withBoardPs, zynqBoardsSaid } from './zynq-ps.js';

/** The device beside others the PS program `path` of the project `pj` is for, its name; null: a lone one's (`at`: the
 *  project's { files, texts }, as core/bench-devices.js pathProject's). */
export const psDevice = (pj, path, at) => pathProject(pj, path, at).node;

/** Whether making the PS program `path` writes the bench: its device is beside others and has none yet. */
export const psOnBench = (pj, path, at) => { const id = psDevice(pj, path, at); return id != null && !severalNodes(pj, at).find((n) => n.id === id).ps; };

/** Whether the device of the project `pj` whose folder `path` is in has a processing system (New Source's list). */
export const hasPs = (pj, path, at) => !!psOfBoard(pathProject(pj, path, at).project.board);

/** Why New Source makes no PS program `path` in the project `pj`, or null: its device with no PS, a path out of its ps/. */
export function newPsRefusal(pj, path, at) {
  const { project, node } = pathProject(pj, path, at);
  if (node == null) return boardPsRefusal(project, path);
  return psOfBoard(project.board) ? psProgramError(path, node) : `${node} has no PS: a Zynq board's (${zynqBoardsSaid()})`;
}

// the bench's text with `path` the PS program of its device `node`, or null: it has one already
async function benchWith(W, name, node, path) {
  const m = normalizeCircuit(JSON.parse(await W.readFile(name, BENCH_PATH))), part = m.parts.find((p) => String(p.label || p.id) === node);
  if (!part) throw new Error(`no device '${node}' on the bench`);
  if (part.ps) return null;
  const r = setNodeProps(m, part.id, { ps: path });
  if (r.error) throw new Error(r.error);
  return JSON.stringify(r.model, null, 2);
}

/** The PS program `path` (its text `text`) written in the project `name` of the store `P` for its bench's device `node`, and set
 *  as its PS program when it has none, both or neither: { set }, whether it was. */
export const newPsProgram = (P, name, node, path, text) => allOrNothing(P, name, async (W) => {
  const bench = await benchWith(W, name, node, path);
  await W.writeFile(name, path, text);
  if (bench) await W.writeFile(name, BENCH_PATH, bench);
  return { set: !!bench };
});

/** The files `written` just imported into a PS's ps/ (Import Files, import_source's `ps`): the first .c the PS program of its
 *  device when it has none, alone or beside others. `pj`, `at`: as pathProject's. */
export async function importedPs(P, name, written, pj, at) {
  const path = written.find((p) => /\.c$/i.test(p));
  if (!path) return;
  const node = psDevice(pj, path, at);
  if (node == null) { if (!pj.ps) await P.updateProject(name, (p) => withBoardPs(p, path)); return; }
  const bench = await benchWith(P, name, node, path);
  if (bench) await P.writeFile(name, BENCH_PATH, bench);
}

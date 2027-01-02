// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// New Source's PS Program (Zynq) for a device of the bench, alone or beside others (#11686): the board it is for, why it
// cannot be made, and its making: the device's PS program is a setting of its part of the bench. The first one made is its
// device's program, a later one a file only; one set already is never changed; a program imported the same. The
// interface's Add Source and the MCP's new_source and import_source. Isomorphic.
import { BENCH_PATH } from './bench-doc.js';
import { pathProject, severalNodes } from './bench-devices.js';
import { normalizeCircuit } from './circuit.js';
import { setNodeProps } from './bench-node.js';
import { settingsPart } from './device-settings.js';
import { allOrNothing } from './take-back.js';
import { boardPsRefusal, psOfBoard, psProgramError, withBoardPs, zynqBoardsSaid } from './zynq-ps.js';

/** The device beside others the PS program `path` of the project `pj` is for, its name; null: a lone one's (`at`: the
 *  project's { files, texts }, as core/bench-devices.js pathProject's). */
export const psDevice = (pj, path, at) => pathProject(pj, path, at).node;

/** Whether making the PS program `path` writes the bench: its device has none yet. */
export function psOnBench(pj, path, at) {
  const id = psDevice(pj, path, at);
  return id == null ? !pj.ps && hasPs(pj, path, at) : !severalNodes(pj, at).find((n) => n.id === id).ps;
}

/** Whether the device of the project `pj` whose folder `path` is in has a processing system (New Source's list). */
export const hasPs = (pj, path, at) => !!psOfBoard(pathProject(pj, path, at).project.board);

/** Why New Source makes no PS program `path` in the project `pj`, or null: its device with no PS, a path out of its ps/. */
export function newPsRefusal(pj, path, at) {
  const { project, node } = pathProject(pj, path, at);
  if (node == null) return boardPsRefusal(project, path);
  return psOfBoard(project.board) ? psProgramError(path, node) : `${node} has no PS: a Zynq board's (${zynqBoardsSaid()})`;
}

// the PS program `path` set as that of the bench's device `node` (null: a lone one's) in the store `W`, when it has none, on its part or in the project:
// whether it was. On its part of the bench, a lone one's too: a project saved without its `ps` keeps its part's, so an
// Undo would not take it off (core/device-settings.js). One with no part, or its ps/ at the project's
// root (a project of before its devices' folders): the project's.
async function setPs(W, name, node, path) {
  const m = normalizeCircuit(JSON.parse(await W.readFile(name, BENCH_PATH).catch((e) => { if (node == null) return '{}'; throw e; })));
  const part = node == null ? settingsPart(m) : m.parts.find((p) => String(p.label || p.id) === node);
  if (!part && node != null) throw new Error(`no device '${node}' on the bench`);
  // (a lone one's may be in its silinx.json still: a project of before format 5, imported or edited by hand)
  if (part?.ps || (node == null && (await W.readProject(name)).ps)) return false;
  if (node == null && (!part || psProgramError(path, String(part.label || part.id)))) { await W.updateProject(name, (p) => withBoardPs(p, path)); return true; }
  const r = setNodeProps(m, part.id, { ps: path });
  if (r.error) throw new Error(r.error);
  await W.writeFile(name, BENCH_PATH, JSON.stringify(r.model, null, 2));
  return true;
}

/** The PS program `path` (its text `text`) written in the project `name` of the store `P` for its bench's device `node` (psDevice's;
 *  null: a lone one's), and set as its PS program when it has none, both or neither: { set }, whether it was. */
export const newPsProgram = (P, name, node, path, text) => allOrNothing(P, name, async (W) => {
  await W.writeFile(name, path, text);
  return { set: await setPs(W, name, node, path) };
});

/** The files `written` just imported into a PS's ps/ (Import Files, import_source's `ps`): the first .c the PS program of its
 *  device when it has none, alone or beside others. `pj`, `at`: as pathProject's. */
export async function importedPs(P, name, written, pj, at) {
  const path = written.find((p) => /\.c$/i.test(p));
  if (path) await setPs(P, name, psDevice(pj, path, at), path);
}

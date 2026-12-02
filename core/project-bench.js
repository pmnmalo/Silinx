// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Every project's bench (#6834; Pedro: every mode has a top bench, a circuit standing for the bench where things are
// assembled, tested and experimented with, as in reality): `bench/bench.circ.json`. A Circuit project's is its top, a
// breadboard and its supply as a new circuit's, where the rest is developed (no Design device); a Board project's on an
// FPGA board holds the board's part; a System project's and a processor board's Board project's are theirs already
// (#6477, #6788). A project with none gets it when it opens (server/bench-migrate.js, the browser's store), one made new
// too (it opens). Isomorphic module (browser + Node).
import { BENCH_PATH, mcuBoard } from './system-doc.js';
import { isSystemProject } from './project-kind.js';
import { modeOf } from './project-mode.js';
import { newCircuit, normalizeCircuit } from './circuit.js';
import { BOARD_PARTS } from './circuit-boards.js';
import { partDef, chipType } from './circuit-parts.js';
import { hdlLanguageOf } from './preferred-language.js';
import { resolveBoard } from './devices.js';

/** The bench's part of the FPGA board `board` (a Board project's, its device `device` giving its variant: the Basys2's 100
 *  or 250), its id F1 and its label the board's node's, fpga; null for a board with no bench part. */
export function fpgaBoardPart(board, device = null) {
  const def = BOARD_PARTS.find((d) => d.board === board);
  if (!board || !def) return null;
  let variant = null;
  try { variant = resolveBoard(board, { part: device?.part })?.variant?.id ?? null; } catch { /* none */ }
  return { id: 'F1', type: def.type, x: 0, y: 0, label: 'fpga', ...(variant != null ? { variant: String(variant) } : {}) };
}

/** The bench's part of an FPGA project's device: its board's (fpgaBoardPart), else, a device with no board (or a board
 *  with no bench part), its own chip drawn by its package (#6840: chip:<part>-<package>, U1, labelled fpga); null for a
 *  package not known. */
export function fpgaBenchPart(board, device = null) {
  const b = fpgaBoardPart(board, device);
  if (b || !device?.part || !device?.package) return b;
  const type = chipType(device.part, device.package);
  return partDef(type) ? { id: 'U1', type, x: 0, y: 0, label: 'fpga' } : null;
}

/** Whether the project `pj` (its silinx.json) has a bench of this kind (#6834): a Circuit project, or a Board project on an
 *  FPGA board (a processor board's is its own, made by Add Bench: #6322). */
export const benchedProject = (pj) => !!pj && !isSystemProject(pj) && !mcuBoard(pj.board) && ['circuit', 'board'].includes(modeOf(pj));

/** The bench a project `pj` (its silinx.json; `files` its paths) is missing (#6834): { path, text }, or null (one there
 *  already, or a project whose bench is made otherwise: a System's, a processor board's). */
export function missingBench(pj, files = []) {
  if (!benchedProject(pj) || files.includes(BENCH_PATH)) return null;
  const lang = hdlLanguageOf(pj);
  const board = modeOf(pj) === 'board' ? fpgaBenchPart(pj.board, pj.device) : null;
  const m = board ? normalizeCircuit({ name: 'bench', lang, parts: [board], wires: [] }) : newCircuit('bench', lang);
  return { path: BENCH_PATH, text: `${JSON.stringify(m, null, 2)}\n` };
}

/** What the bench made is, said (the console's line when a project opens with it, the MCP's new_project's text). */
export function benchText(pj) {
  const board = modeOf(pj) === 'board' ? partDef(fpgaBenchPart(pj.board, pj.device)?.type)?.title : null;
  return board ? `its bench ${BENCH_PATH}: its ${board} on it, the parts around it placed and wired there`
    : `its bench ${BENCH_PATH}, its top: a breadboard and its supply, where its circuit is assembled and tested`;
}

// a bench's model from its text, or null
const read = (text) => { try { return normalizeCircuit(JSON.parse(text)); } catch { return null; } };
const write = (m) => `${JSON.stringify(normalizeCircuit(m), null, 2)}\n`;
// (a board, or a device's own chip, #6840)
const isBoard = (p) => ['board', 'chip'].includes(partDef(p.type)?.kind);

/** The bench `text` with the FPGA board `board`'s part (its device `device`) placed on it, below its parts (Circuit →
 *  Board, #6834): its text, or null (it cannot be read, the board has no part, or a board is on it already). */
export function benchWithBoard(text, board, device = null) {
  const m = read(text), part = fpgaBenchPart(board, device);
  if (!m || !part || m.parts.some(isBoard)) return null;
  const ids = new Set(m.parts.map((p) => p.id));
  // (its prefix its part's: F a board's, U a chip's)
  const pre = part.id.replace(/\d+$/, '');
  let n = 1;
  while (ids.has(`${pre}${n}`)) n++;
  // (below the breadboard and its bottom rails, as a processor board's under its bench's, core/processor-shield.js)
  const y = m.parts.some((p) => partDef(p.type)?.kind === 'breadboard') ? Math.ceil(17 - (partDef(part.type).size?.y0 ?? 0)) : 0;
  return write({ ...m, parts: [...m.parts, { ...part, id: `${pre}${n}`, y }] });
}

/** The bench `text` without its boards' parts (Board → Circuit, #6834: a Circuit project's bench holds none): { text,
 *  gone: their ids }, or null (none on it, or it cannot be read). */
export function benchWithoutBoards(text) {
  const m = read(text), gone = m ? m.parts.filter(isBoard).map((p) => p.id) : [];
  return gone.length ? { text: write({ ...m, parts: m.parts.filter((p) => !isBoard(p)) }), gone } : null;
}

/** A Board project's bench `text` going up to System (#6834): its board's part the System's bench's (`made`'s: its node's
 *  label and settings), where it was on the bench, its other parts and wires kept: its text (`made` when it cannot be read). */
export function benchIntoSystem(text, made) {
  const m = read(text), sys = read(made);
  if (!m || !sys) return made;
  const node = sys.parts.find(isBoard);
  const at = node ? m.parts.find((p) => isBoard(p) && p.type === node.type) : null;
  const parts = at ? m.parts.map((p) => (p === at ? { ...node, id: p.id, x: p.x, y: p.y } : p)) : [...m.parts, ...sys.parts];
  return write({ ...m, ...(sys.system ? { system: sys.system } : {}), parts });
}

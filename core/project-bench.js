// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Every project's bench (#6834; Pedro: every mode has a top bench, a circuit standing for the bench where things are
// assembled, tested and experimented with, as in reality): `bench.circ.json`. A Circuit project's is its top, a
// breadboard and its supply as a new circuit's, where the rest is developed (no Design device); a single device project's on an
// FPGA board holds the board's part; a multi-device project's and a processor board's single device project's are theirs already
// (#6477, #6788). A project with none gets it when it opens (server/bench-migrate.js, the browser's store), one made new
// too (it opens). Isomorphic module (browser + Node).
import { BENCH_PATH, mcuBoard } from './system-doc.js';
import { isSystemProject } from './project-kind.js';
import { modeOf } from './project-mode.js';
import { normalizeCircuit } from './circuit.js';
import { circuitTemplate } from './circuit-templates.js';
import { BOARD_PARTS } from './circuit-boards.js';
import { partDef, chipType, partPins, partDefOf } from './circuit-parts.js';
import { hdlLanguageOf } from './preferred-language.js';
import { resolveBoard } from './devices.js';
import { deviceDir } from './import-source.js';

/** The bench's part of the FPGA board `board` (a single device project's, its device `device` giving its variant: the Basys2's 100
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

/** Whether the project `pj` (its silinx.json) has a bench of this kind (#6834): a Circuit project, or a single device project on an
 *  FPGA board (a processor board's is its own, made by Add Bench: #6322). */
export const benchedProject = (pj) => !!pj && !isSystemProject(pj) && !mcuBoard(pj.board) && ['circuit', 'board'].includes(modeOf(pj));

/** The bench a project `pj` (its silinx.json; `files` its paths) is missing (#6834): { path, text }, or null (one there
 *  already, or a project whose bench is made otherwise: a System's, a processor board's). */
export function missingBench(pj, files = []) {
  if (!benchedProject(pj) || files.includes(BENCH_PATH)) return null;
  const lang = hdlLanguageOf(pj);
  const part = modeOf(pj) === 'board' ? fpgaBenchPart(pj.board, pj.device) : null;
  // (named by its device's folder when the project has one, #7013: renaming it renames its folder)
  const dir = deviceDir(pj), board = part && dir ? { ...part, label: dir } : part;
  // (a Circuit project's: a full breadboard and its supply wired to its rails, #7745, the Parts panel's standard board, as
  // the Circuit editor's Breadboards template makes it: its rails' halves joined, its top rails to its bottom ones)
  const m = board ? normalizeCircuit({ name: 'bench', lang, parts: [board], wires: [] }) : circuitTemplate('boards', { n: 1, size: 'full' }, { name: 'bench', lang });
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
const isBoard = (p) => ['board', 'chip'].includes(partDefOf(p)?.kind);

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
  const y = m.parts.some((p) => partDefOf(p)?.kind === 'breadboard') ? Math.ceil(17 - (partDefOf(part).size?.y0 ?? 0)) : 0;
  return write({ ...m, parts: [...m.parts, { ...part, id: `${pre}${n}`, y }] });
}

/** The bench `text` without its boards' parts (Board → Circuit, #6834: a Circuit project's bench holds none): { text,
 *  gone: their ids }, or null (none on it, or it cannot be read). */
export function benchWithoutBoards(text) {
  const m = read(text), gone = m ? m.parts.filter(isBoard).map((p) => p.id) : [];
  return gone.length ? { text: write({ ...m, parts: m.parts.filter((p) => !isBoard(p)) }), gone } : null;
}

/** A single device project's bench `text` going up to a multi-device project (#6834): its board's part the System's bench's (`made`'s: its node's
 *  label and settings), where it was on the bench, its other parts and wires kept: its text (`made` when it cannot be read). */
export function benchIntoSystem(text, made) {
  const m = read(text), sys = read(made);
  if (!m || !sys) return made;
  const node = sys.parts.find(isBoard);
  const at = node ? m.parts.find((p) => isBoard(p) && p.type === node.type) : null;
  const parts = at ? m.parts.map((p) => (p === at ? { ...node, id: p.id, x: p.x, y: p.y } : p)) : [...m.parts, ...sys.parts];
  return write({ ...m, ...(sys.system ? { system: sys.system } : {}), parts });
}

/**
 * The bench `text` once the project `pj` (its silinx.json as it is now) has another board or device (#6838: Design
 * Properties, set_design_properties): its board's part (or its device's chip, #6840) the new one's, where the old one
 * was, turned as it was, its label and (of the same kind) its id kept, its other parts and wires as they were: { text,
 * line } (what is said: the wires' ends no longer on one of its pins too), or null (nothing to change, or a bench that
 * does not read). A new board or device with no part of its own takes the old one off, said.
 */
export function benchForTarget(text, pj) {
  const m = read(text);
  if (!m) return null;
  const old = m.parts.find(isBoard), part = fpgaBenchPart(pj.board, pj.device);
  const was = old ? partDefOf(old)?.title ?? old.type : null;
  // (one with no part of its own, its device's chip none either (a package not known): the old one taken off, said)
  if (!part) return old ? { text: write({ ...m, parts: m.parts.filter((p) => p !== old) }), line: `its bench ${BENCH_PATH}: its ${was} taken off, the ${pj.board ? `board ${pj.board}` : `device ${String(pj.device?.part ?? '').toUpperCase()}`} having no part of its own` } : null;
  if (old && old.type === part.type && (old.variant ?? null) === (part.variant ?? null)) return null;
  const pre = part.id.replace(/\d+$/, ''), ids = new Set(m.parts.filter((p) => p !== old).map((p) => p.id));
  let n = 1;
  while (ids.has(`${pre}${n}`)) n++;
  const id = old && old.id.replace(/\d+$/, '') === pre ? old.id : `${pre}${n}`;
  // (its device's settings, its top, constraints, language and standard, #7191: the new part's, as the device is the same)
  const settings = old ? Object.fromEntries(['module', 'constraints', 'lang', 'vhdlStandard'].filter((k) => old[k] != null).map((k) => [k, old[k]])) : {};
  const placed = { ...part, id, ...(old ? { x: old.x, y: old.y, ...(old.rot ? { rot: old.rot } : {}), label: old.label ?? part.label, ...settings } : {}) };
  const out = normalizeCircuit({ ...m, parts: old ? m.parts.map((p) => (p === old ? placed : p)) : [...m.parts, placed] });
  // (the wires' ends on one of the old part's pins and on none of the new one's: said)
  const at = (p) => new Set(partPins(p).map((q) => `${q.x},${q.y}`));
  const before = old ? at(old) : new Set(), after = at(out.parts.find((p) => p.id === id));
  const loose = out.wires.flatMap((w) => [w.points[0], w.points.at(-1)]).filter(([x, y]) => before.has(`${x},${y}`) && !after.has(`${x},${y}`)).length;
  const now = partDefOf(part).title;
  // (the same board, another variant: its variant said)
  const what = !old ? `the ${now} placed on it` : old.type === part.type ? `its ${was} the ${part.variant ?? 'board'} variant now` : `its ${was} the ${now} now, where it was`;
  return { text: write(out), line: `${loose ? 'WARNING: ' : ''}its bench ${BENCH_PATH}: ${what}${loose ? `; ${loose} wire end(s) no longer on one of its pins` : ''}` };
}

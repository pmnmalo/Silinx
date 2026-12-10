// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor board's shield (#5898): what an Arduino, a Raspberry Pi Pico or an ESP32 alone has not, its buttons,
// switches, displays and LEDs, a circuit around the board in its single device project (#5756: core/processor-board.js). Kept as
// the way a System wires a board into a circuit (core/system-circuit.js, #5215): a circuit node of the project's System,
// `bench`, its circuit `bench.circ.json` as a multi-device project's (#6788: `shield/shield.circ.json` before, renamed when
// the project opens, core/bench-migrate.js), whose board part is the project's board, labelled with its node's id.
// The project stays a single device project (its bench holding its board alone, core/project-devices.js oneDevice); its Emulate Node and
// Simulate Node run the board with its shield. The Explorer 16/32 has its own buttons and display: no shield (its part
// is a System's circuit's, #5484). Isomorphic module.
import { mcuBoard, readSystem, writeSystem, BENCH_PATH } from './system-doc.js';
import { addNode } from './system-edit.js';
import { processorBoardOf } from './processor-board.js';
import { newCircuit, newId, normalizeCircuit } from './circuit.js';
import { partDef } from './circuit-parts.js';

import { hdlLanguageOf } from './preferred-language.js';
/** A shield's node's id and its circuit's path: the bench's, as a multi-device project's (#6788). */
export const SHIELD_ID = 'bench';
export const SHIELD_PATH = BENCH_PATH;

/** The processor board's node of a single device project's System `sys` (its one microcontroller node), or null. */
const boardNodeOf = sys => sys?.nodes?.find(n => n.kind === 'mcu') ?? null;
/** The shield of a single device project's System `sys`: its circuit node, or null. */
export const shieldOf = sys => sys?.nodes?.find(n => n.kind === 'circuit') ?? null;
/** Whether a processor board can have a shield: its part for a circuit (an Arduino, a Pico, an ESP32), unless the part says
 *  none (the Explorer's, #5484: a System's circuit's, its buttons and display its own). */
export const shieldable = board => !!mcuBoard(board) && partDef(board)?.kind === 'board' && partDef(board).shield !== false;

/** A bench-only single device project's bench that holds its board alone (#6539: its System moved onto it when it opened, #6494):
 *  its model, or null. `path` and `text` its System's file (a bench-only project's: its bench) and its text. */
export function bareBench(sys, { path, text } = {}) {
  if (!/\.circ\.json$/i.test(String(path ?? ''))) return null;
  let m = null;
  try { m = JSON.parse(text ?? ''); } catch { return null; }
  const parts = Array.isArray(m?.parts) ? m.parts : [];
  return parts.length === 1 && !m.wires?.length && parts[0].type === boardNodeOf(sys)?.board ? m : null;
}

/** Why the single device project `pj` (its silinx.json) cannot have its bench made (its shield, #6322: Add Bench, #6466), its
 *  System `sys` read, or null. `bare`: its bench holding its board alone (bareBench), completed rather than refused. */
export function shieldRefusal(pj, sys, bare = null) {
  const board = processorBoardOf(pj);
  if (!board) return `${pj?.name}: a bench is a processor board's single device project's (an Arduino, a Raspberry Pi Pico or an ESP32 alone)`;
  if (!shieldable(board)) return `${pj.name}: the ${mcuBoard(board).name} has its own buttons and display, and no bench`;
  if (!boardNodeOf(sys)) return `${pj.name}: its System has no node of its board`;
  if (shieldOf(sys) && !bare) return `${pj.name} has a bench already: ${shieldOf(sys).circuit}`;
  return null;
}

/**
 * A shield added to the single device project `pj` (its silinx.json), its System document `{ path, text }`: { writes ([{ path,
 * text }]: its circuit, a half breadboard with its supply and the board's part below it, labelled with its node's id,
 * then the System with its circuit node), node (the board's node's id), circuit (the circuit's path) } or { error }. A
 * bench-only project's bench holding its board alone (#6539): that bench completed, its board's part (its node's
 * settings) moved below the breadboard, the one file written; its System is its bench's (no System document).
 */
export function addShield(pj, { path, text }) {
  const r = readSystem(text, { path });
  if (r.error) return { error: `${path}: ${r.error}` };
  const bare = bareBench(r.system, { path, text });
  const why = shieldRefusal(pj, r.system, bare);
  if (why) return { error: why };
  const mcu = boardNodeOf(r.system), def = partDef(mcu.board);
  const c = newCircuit('bench', hdlLanguageOf(pj));
  // (the board's part below the breadboard and its bottom rails: its body's top 2 rows under them)
  const y = Math.ceil(17 - def.size.y0);
  if (bare) {
    const [board] = bare.parts, ids = new Set(c.parts.map(p => p.id));
    const own = ids.has(board.id) ? { ...board, id: newId(c, mcu.board) } : board;
    const m = { ...bare, parts: [...c.parts, { ...own, x: 0, y }], wires: c.wires };
    return { writes: [{ path, text: `${JSON.stringify(m, null, 2)}\n` }], node: mcu.id, circuit: path };
  }
  const m = normalizeCircuit({ ...c, parts: [...c.parts, { id: newId(c, mcu.board), type: mcu.board, x: 0, y, label: mcu.id }] });
  const a = addNode(r.system, { kind: 'circuit', id: SHIELD_ID, circuit: SHIELD_PATH, x: 320, y: 0 });
  if (a.error) return { error: a.error };
  return { writes: [{ path: SHIELD_PATH, text: `${JSON.stringify(m, null, 2)}\n` }, { path, text: writeSystem(a.system) }], node: mcu.id, circuit: SHIELD_PATH };
}

/** What a bench made is, said (Add Bench's line, the MCP's add_bench's text, #6322, #6466). */
export const shieldText = (name, board, circuit) => `${name}: a bench for its ${mcuBoard(board).name}, ${circuit}: place parts and shields on it and wire them to the board's pins; Emulate Node runs the board with it.`;

/** The nodes a node's Emulate Node and Simulate Node run (#5898): a processor board's with its shield, as the board and
 *  what is around it; any other node alone. */
export function withShield(sys, id) {
  const s = shieldOf(sys), mcu = boardNodeOf(sys);
  // (a bench, #6477: no node that runs, but with its boards)
  return s && !s.bench && mcu?.id === id && sys.nodes.filter(n => n.kind === 'mcu').length === 1 ? [id, s.id] : [id];
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A processor board's example made on another board of its type (#5874), moved out of core/processor-board.js so that New
// Project loads it on first use (#6477: the start-up's budget). Isomorphic module (browser + Node).
import { BOARD_TYPES, boardsOfType, isProcessorBoard, examplesFit } from './processor-board.js';
import { BOARD_SUFFIX } from './examples.js';
import { mcuBoard, mcuType, readSystem, writeSystem, isSystemFile } from './system-doc.js';

/**
 * A processor board's example (#5874: core/examples.js PROCESSOR_EXAMPLES), its project `pj` (its silinx.json) and its
 * System document (`path`, `text`), made on the board `board` of its type (an Arduino's on the Uno or the Nano, a Pico's
 * on the Pico, the Pico W or the Pico 2; New Project's board, the MCP's new_project_from_example's): { project, writes ([{ path,
 * text }]: its System document, its node's board changed; none on its own board) } or { error }. Its node keeps its id
 * and its folder.
 */
export function exampleOnBoard(pj, { path, text }, board) {
  const from = mcuBoard(pj?.board), to = mcuBoard(board);
  if (!from) return { error: `${pj?.name}: not a processor board's project` };
  const type = BOARD_TYPES.find(t => t.id === mcuType(from)).label;
  if (!to || mcuType(to) !== mcuType(from)) return { error: `'${board}' is not a board of its type, ${type} (${boardsOfType(mcuType(from)).map(b => b.id).join(', ')})` };
  if (board === pj.board) return { project: pj, writes: [] };
  // (its bench wired to its board's pins: not on a board of examples of its own, its own named, #6645)
  if (!examplesFit(pj.board, board)) {
    const own = BOARD_SUFFIX[board] && BOARD_SUFFIX[pj.board] ? pj.name.replace(new RegExp(`-${BOARD_SUFFIX[pj.board]}$`), `-${BOARD_SUFFIX[board]}`) : null;
    return { error: `${pj.name} is wired to the ${from.name}'s pins, not the ${to.name}'s: ${own ? `its own is ${own}` : `start the ${to.name}'s project empty`}` };
  }
  const r = readSystem(text, { path });
  if (r.error) return { error: `${path}: ${r.error}` };
  // (a bench's, #6477: its board's part of the other board, its node)
  if (!isSystemFile(path)) {
    const m = JSON.parse(text);
    return { project: { ...pj, board }, writes: [{ path, text: `${JSON.stringify({ ...m, parts: m.parts.map(p => (p.type === pj.board ? { ...p, type: board } : p)) }, null, 2)}\n` }] };
  }
  const system = { ...r.system, nodes: r.system.nodes.map(n => (isProcessorBoard(n.board) && n.board === pj.board ? { ...n, board } : n)) };
  return { project: { ...pj, board }, writes: [{ path, text: writeSystem(system) }] };
}

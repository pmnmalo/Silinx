// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What New Project and Design Properties say of a constraints file's ports on a board (#8356): those the board has no
// part for, left unconnected, and those on another kind's part (core/board-constraints.js misplacedPorts). The interface
// (web/js/wizards.js, loaded on first use: not at start-up) and the MCP (server/mcp-projects.js, server/mcp-settings.js)
// say the same. Isomorphic module (browser + Node).

import { bitName } from '../packages/silinx-fpga/src/parts.js';
import { misplacedLine, misplacedPorts, unconnectedLine } from './board-constraints.js';
import { constraintsPins } from './constraints-diagnostics.js';

/** The ports of a constraints file `file` (its text `text`, `ports` the top's or none) on another kind's part of the board
 *  than theirs, said in one line (core/board-constraints.js misplacedLine): Design Properties' when the board changes and
 *  the file stays; null for none. */
export function misplacedFileLine(file, text, { ports = [], device, board }) {
  const a = constraintsPins(text, { ports, device, board });
  return a ? misplacedLine(file, board, misplacedPorts(board, a)) : null;
}

// a port's bits' names (ucfPort's: msb and lsb a bus's, else null)
const bitsOf = (p) => (p.msb == null ? [bitName(p.name)] : Array.from({ length: Math.abs(p.msb - p.lsb) + 1 }, (_, i) => bitName(p.name, Math.min(p.msb, p.lsb) + i)));

/** What New Project says of the constraints file `file` (its text `text`) it wrote for an example on a board (#8356): the
 *  top's port bits (`ports` its ports, ucfPort's) the board has no part for, left unconnected, and those on another kind's
 *  part (none: New Project puts none there), a WARNING line each; none when every bit has its part. */
export function newProjectPinLines(file, text, { ports = [], device, board }) {
  const a = constraintsPins(text, { ports, device, board });
  if (!a || !ports.length) return [];
  const placed = new Set(Object.entries(a).filter(([, x]) => x?.loc).map(([n]) => n));
  return [unconnectedLine(file, board, ports.flatMap(bitsOf).filter((n) => !placed.has(n))), misplacedLine(file, board, misplacedPorts(board, a))].filter(Boolean);
}

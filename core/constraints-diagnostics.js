// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Check Constraints of a constraints file (#4732), in its format by its name: a UCF's by ucf.js checkUcf, a PCF's, an
// LPF's, a CST's, a CCF's, an XDC's and a QSF's by core/constraints-check.js; each problem ConstraintSystem's, in the file. The
// interface's check (web/js/implement.js ucfDiagnostics) and the MCP's check_constraints (server/mcp-constraints.js)
// give the same. Isomorphic module (browser + Node).

import { checkUcf } from '../packages/silinx-fpga/src/parts.js';
import { constraintsDiagnostics } from './constraints-check.js';
import { readPins } from './constraints-format.js';
import { misplacedPorts, misplacedText } from './board-constraints.js';

/**
 * The problems of constraints file `file` (its path) of text `text`: ports (the top's, ucfPort's; none when it does not
 * elaborate), top (its name), lang (its language, a UCF's names), device, board (boardOfProject's), iostandards (the
 * family's I/O standards, a UCF's and a QSF's). [{ severity, line, message, file, tool }].
 */
export function constraintsFileDiagnostics(file, text, { ports = [], top = null, lang = 'vhdl', device = null, board = null, iostandards = null } = {}) {
  const ext = String(file).split('.').pop().toLowerCase();
  const diags = ext === 'ucf' ? checkUcf(text, { top, ports, lang, iostandards, board, package: device?.package })
    : constraintsDiagnostics(ext, text, ext === 'xdc' ? { ports } : { ports, top, device, board, iostandards });
  // (with a port on another kind's part, each at its line among the others)
  const off = misplaced(text, { ports, device, board });
  return (off.length ? [...diags, ...off].sort((a, b) => a.line - b.line) : diags).map(d => ({ ...d, file, tool: 'ConstraintSystem' }));
}

/** A constraints file's pins ({ net: { loc } }), or null (no board, no device, a text it cannot read). */
export function constraintsPins(text, { ports = [], device, board }) {
  if (!board?.resources || !device) return null;
  try { return readPins(device, text, { ports }).assignments ?? {}; } catch { return null; }
}

// the ports on another kind's part of the board than theirs (#8356, core/board-constraints.js): an LED's on the VGA
// connector's pin, a constraints file of another board's; each a warning at its line
function misplaced(text, { ports, device, board }) {
  const a = constraintsPins(text, { ports, device, board });
  if (!a) return [];
  const lines = String(text).split('\n');
  // (its line: the first that names it, its pin's, as a UCF's, an XDC's x[1] or a QSF's; not a comment)
  const lineOf = (net) => { const names = [net, net.replace(/<(\d+)>$/, '[$1]')]; return lines.findIndex(l => names.some(n => l.includes(n)) && !/^\s*#/.test(l)) + 1 || 1; };
  return misplacedPorts(board, a).map(x => ({ severity: 'warning', line: lineOf(x.net), message: `${misplacedText(x, `the ${board.name}'s`)}: its pins are another board's (Update Constraints, or I/O Pin Planning)` }));
}

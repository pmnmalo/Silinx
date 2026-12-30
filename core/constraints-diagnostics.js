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
 * family's I/O standards, a UCF's and a QSF's), inputOnly (its package's input-only pins, core/input-only-pins.js), pinNames (its package's pins, core/package-pin-names.js),
 * joined (the ports that need no pin: a Zynq's joined to its processor, core/zynq-joined-ports.js).
 * [{ severity, line, message, file, tool }].
 */
export function constraintsFileDiagnostics(file, text, { ports = [], top = null, lang = 'vhdl', device = null, board = null, iostandards = null, inputOnly = [], pinNames = null, joined = [] } = {}) {
  const ext = String(file).split('.').pop().toLowerCase();
  const diags = ext === 'ucf' ? checkUcf(text, { top, ports, lang, iostandards, board, package: device?.package, pinNames })
    : constraintsDiagnostics(ext, text, { ports, top, device, board, iostandards, pinNames, joined });
  // (with a port on another kind's part and an output on an input-only pin, each at its line among the others)
  const off = [...misplaced(text, { ports, device, board }), ...onInputOnly(text, { ports, device, inputOnly })];
  return (off.length ? [...diags, ...off].sort((a, b) => a.line - b.line) : diags).map(d => ({ ...d, file, tool: 'ConstraintSystem' }));
}

/** A constraints file's pins ({ net: { loc } }), or null (no board, no device, a text it cannot read). */
export function constraintsPins(text, { ports = [], device, board }) {
  if (!board?.resources || !device) return null;
  try { return readPins(device, text, { ports }).assignments ?? {}; } catch { return null; }
}

// the line of a net's pin: the first that names it, as a UCF's, an XDC's x[1] or a QSF's; not a comment
function lineFinder(text) {
  const lines = String(text).split('\n');
  return (net) => { const names = [net, net.replace(/<(\d+)>$/, '[$1]')]; return lines.findIndex(l => names.some(n => l.includes(n)) && !/^\s*#/.test(l)) + 1 || 1; };
}

// the outputs on input-only pins of the package (#10335): an error, as Place & Route refuses them; an inout's a warning, as
// one the design only reads is an input there
function onInputOnly(text, { ports, device, inputOnly }) {
  if (!inputOnly.length || !ports.length) return [];
  let a;
  try { a = readPins(device, text, { ports }).assignments ?? {}; } catch { return []; }
  const pins = new Set(inputOnly), dirs = new Map(ports.map(p => [p.name.toLowerCase(), p.dir])), lineOf = lineFinder(text);
  return Object.entries(a).flatMap(([net, { loc } = {}]) => {
    const dir = dirs.get(net.replace(/<\d+>$/, '').toLowerCase()), pin = String(loc ?? '').toUpperCase();
    if (!pins.has(pin) || (dir !== 'out' && dir !== 'inout')) return [];
    return [dir === 'out' ? { severity: 'error', line: lineOf(net), message: `${net} is an output and ${pin} is an input-only pin` }
      : { severity: 'warning', line: lineOf(net), message: `${net} is an inout and ${pin} is an input-only pin: the design can only read it` }];
  });
}

// the ports on another kind's part of the board than theirs (#8356, core/board-constraints.js): an LED's on the VGA
// connector's pin, a constraints file of another board's; each a warning at its line
function misplaced(text, { ports, device, board }) {
  const a = constraintsPins(text, { ports, device, board });
  if (!a) return [];
  const lineOf = lineFinder(text);
  return misplacedPorts(board, a).map(x => ({ severity: 'warning', line: lineOf(x.net), message: `${misplacedText(x, `the ${board.name}'s`)}: its pins are another board's (Update Constraints, or I/O Pin Planning)` }));
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// adepttool's USB endpoints on the local server (#9550): scripts/adepttool-silinx.patch makes adepttool take them from the
// board's own descriptor, as core/adept.js does in the browser. Here, what its refusal of an unknown board says (its Python's
// traceback read), and the warning that an adepttool installed with an earlier patch is to be installed again.
import fss from 'node:fs';
import path from 'node:path';

/** The refusal of a board whose endpoints adepttool does not know, out of what its Python wrote; else null. */
export const unknownEndpoints = text => /\bUnknownEndpointsError: (.+)$/m.exec(text)?.[1].trim() ?? null;

/** The warning of an adepttool (src: its modules' folder) installed before it read the board's endpoints: it has the Basys2's
 *  on every board, so none is given for a Basys2 (board: its id, or null: not known). null: nothing to say. */
export function oldAdepttoolWarning(src, board = null) {
  if (board === 'basys2') return null;
  let device;
  try { device = fss.readFileSync(path.join(src, 'adepttool', 'device.py'), 'utf8'); } catch { return null; }
  return device.includes('UnknownEndpointsError') ? null
    : 'WARNING: the adepttool installed uses the Basys2\'s USB endpoints on every board, and another board may not answer: install it again with scripts/install-adepttool.sh';
}

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module dropped from the Design pane's Modules onto its Hierarchy's bench row (#7198, the project model #7189's phase 10):
// a chip of it placed under everything on the bench (core/circuit-edit.js addPart, the Parts panel's and edit_circuit's).
// Isomorphic module.
import { addPart } from './circuit-edit.js';
import { partPins, partCorners } from './circuit-parts.js';
import { modulePartType } from './circuit-modules.js';

/** Where a part placed with no place given goes on the circuit `m`: under everything on it, at its left edge. */
export function belowAll(m) {
  let x0 = Infinity, y1 = -Infinity;
  for (const p of m.parts) for (const [x, y] of [...partPins(p).map((q) => [q.x, q.y]), ...partCorners(p), [p.x, p.y]]) { x0 = Math.min(x0, x); y1 = Math.max(y1, y); }
  return m.parts.length ? [Math.round(x0), Math.round(y1) + 4] : [0, 0];
}

/** The circuit `m` with a chip of the module `module` placed under everything on it: addPart's { model, id } or { error }. */
export const placeModule = (m, module) => addPart(m, { type: modulePartType(module), at: belowAll(m) });

// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A module dropped from the Design pane's Modules onto its Hierarchy (#7198, the project model #7189's phase 10): on the bench's
// row a chip of it placed under everything on the bench (core/circuit-edit.js addPart, the Parts panel's and edit_circuit's);
// on a multi-device project's FPGA's row, the module in its Modules, its source where it is (#7197: a module several
// devices use, each listing it; core/bench-node.js setNodeProps, the Properties' and edit_circuit set's). Isomorphic module.
import { addPart } from './circuit-edit.js';
import { partPins, partCorners, partDef } from './circuit-parts.js';
import { modulePartType } from './circuit-modules.js';
import { setNodeProps, NODE_FIELDS } from './bench-node.js';
import { partNodeKind, mcuBoard } from './system-doc.js';
import { deviceKind } from './source-types.js';
import { sourceRefusal } from './source-guard.js';

/** Where a part placed with no place given goes on the circuit `m`: under everything on it, at its left edge. */
export function belowAll(m) {
  let x0 = Infinity, y1 = -Infinity;
  for (const p of m.parts) for (const [x, y] of [...partPins(p).map((q) => [q.x, q.y]), ...partCorners(p), [p.x, p.y]]) { x0 = Math.min(x0, x); y1 = Math.max(y1, y); }
  return m.parts.length ? [Math.round(x0), Math.round(y1) + 4] : [0, 0];
}

/** The circuit `m` with a chip of the module `module` placed under everything on it: addPart's { model, id } or { error }. */
export const placeModule = (m, module) => addPart(m, { type: modulePartType(module), at: belowAll(m) });

/**
 * The bench `m` with the module `module` in the Modules of its device `id` (its node's id): { model (null: listed already),
 * line (the console's) } or { error } (no such device; a device with no list; a microcontroller's for a module not drawn,
 * `drawn` false: its code is made from a drawing only, #7413; a module that is no Library module, `library` false: a
 * device lists the Library's alone, #7428; its `drawing` (its path) of a kind a microcontroller does not take, #7863).
 */
export function listModule(m, id, module, { drawn = false, library = true, drawing = null } = {}) {
  const p = m.parts.find((x) => String(x.label || x.id) === id);
  if (!p) return { error: `no device '${id}' on the bench` };
  const kind = partNodeKind(p, partDef(p.type));
  if (!NODE_FIELDS[kind]?.includes('modules')) return { error: `${module}: ${id} keeps no list of modules (an FPGA does): put the module in its folder` };
  // (a program's device, a microcontroller's: its drawn modules only, their code made for its pins in its build, #7193; an
  // HDL module an FPGA's; by its fields, not its kind's name, #6051, #7435)
  if (NODE_FIELDS[kind].includes('firmware') && !drawn) return { error: `${module}: ${id} lists drawn modules only (their code made for its pins): an HDL module goes in an FPGA` };
  // (its drawing one of the kinds the device takes: a schematic not a PIC24's, #7863)
  const def = partDef(p.type), why = drawing && mcuBoard(def?.board) ? sourceRefusal(deviceKind({ kind: 'mcu', board: def.board }), drawing) : null;
  if (why) return { error: why };
  if (!library) return { error: `${module}: no Library module: a device lists those of the Library (lib/) alone; move its file into lib/ first` };
  const mods = p.modules ?? [];
  if (mods.some((x) => x.toLowerCase() === String(module).toLowerCase())) return { model: null, line: `${module} is in ${id}'s Modules already` };
  const r = setNodeProps(m, p.id, { modules: [...mods, module] });
  return r.error ? r : { model: r.model, line: `${module} placed in ${id}: its Modules now ${[...mods, module].join(', ')}` };
}

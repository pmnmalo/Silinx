// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device of a project of before named as one of the project root's own folders (src, sim, lib, constraints, build, labs: #7426, #8610, the
// maintainer's decision on #7189) renamed as it opens: its id and folder `<name>_2` (the next free one), its bench's part,
// its files' and drawings' paths with it (core/bench-node.js renameNode), the console warned. A new name is refused where
// it is given (core/bench-edit.js, core/bench-layout.js reservedNameError). Isomorphic module.
import { normalizeCircuit } from './circuit.js';
import { benchDevices } from './bench-shape.js';
import { renameNode } from './bench-node.js';
import { RESERVED_NAMES } from './bench-layout.js';

const lc = (s) => String(s ?? '').toLowerCase();

/** The bench `text` (its path `path`) of a project whose `files` are its paths: { text (its bench renamed), renames ([{
 *  from, to }], each a device's folder), lines (the console's warnings) }, or null when no device has a reserved name. */
export function reservedRenames(text, files = [], path) {
  let m;
  try { m = normalizeCircuit(JSON.parse(text)); } catch { return null; }
  const roots = new Set(files.map((f) => lc(String(f).split('/')[0])));
  const renames = [], lines = [];
  for (const d of benchDevices(m)) {
    const from = String(m.parts.find((p) => p.id === d.id)?.label || d.id);
    if (!RESERVED_NAMES.includes(lc(from))) continue;
    const taken = new Set([...roots, ...m.parts.map((p) => lc(p.label || p.id)), ...RESERVED_NAMES]);
    let i = 2;
    while (taken.has(lc(`${from}_${i}`))) i++;
    const r = renameNode(m, d.id, `${lc(from)}_${i}`, { path });
    if (r.error) { lines.push(`WARNING: the device ${from}: ${lc(from)} is a reserved name of the project, and it could not be renamed: ${r.error}`); continue; }
    m = r.model;
    renames.push(r.rename);
    lines.push(`WARNING: the device ${from} renamed ${r.rename.to}: ${lc(from)} is a reserved name of the project (its root's ${RESERVED_NAMES.join(', ')}); its folder ${from}/ is ${r.rename.to}/ now`);
  }
  return renames.length || lines.length ? { text: `${JSON.stringify(m, null, 2)}\n`, renames, lines } : null;
}

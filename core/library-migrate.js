// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of before's listed modules moved into its Library (#7428, the two scopes' phase C): a device's Modules (its
// bench part's `modules`, #7197) are the Library's alone since format 4, so a module a device listed from elsewhere (the
// root's src/, another device's folder) moves into lib/ as the project opens (core/project-open.js), its drawing's HDL
// file with it and its link to it followed. A module is found by its file's name (a drawing's, else an HDL file's); one in
// the listing device's own folder is its own and stays, as does one of a name lib/ has already (the Library's: a copy
// elsewhere is not used); one not found stays (its build says it is no Library module). Isomorphic module (browser + Node).
import { VIEW_RE } from './view-hdl.js';
import { relInNode } from './bench-layout.js';
import { drawingIndent } from './drawing-kinds.js';

const HDL_RE = /\.(vhd|vhdl|v|sv)$/i;
const base = (p) => String(p).split('/').pop();
const dirOf = (p) => String(p).replace(/[^/]*$/, '');
const moduleOf = (p) => base(p).replace(VIEW_RE, '').replace(HDL_RE, '');
const inLib = (p) => /^lib\//i.test(p);

/**
 * The moves that bring the modules the bench `benchText`'s parts list into the Library, among `files` (the project's
 * paths; `texts` the drawings' texts, for their HDL file's link): { moves: [{ from, to }], writes: [{ path, text }] (the
 * drawings relinked), moved: [module names] }, or null (nothing listed outside lib/ to move).
 */
export function libraryPlan(benchText, files, texts = {}) {
  let bench;
  try { bench = JSON.parse(benchText); } catch { return null; }
  const listings = (bench?.parts ?? []).filter((p) => Array.isArray(p.modules) && p.modules.length).map((p) => ({ folder: String(p.label || p.id), names: p.modules.map(String) }));
  const moves = [], writes = [], moved = [];
  for (const { folder, names } of listings) {
    for (const name of names) {
      const same = (p) => moduleOf(p).toLowerCase() === name.toLowerCase();
      // (the Library's already, its own, or moved for another device)
      if (files.some((p) => same(p) && (inLib(p) || relInNode(p, folder) != null)) || moved.some((m) => m.toLowerCase() === name.toLowerCase())) continue;
      const drawing = files.find((p) => same(p) && VIEW_RE.test(p));
      const hdl = files.find((p) => same(p) && HDL_RE.test(p) && (!drawing || dirOf(p) === dirOf(drawing)));
      if (!drawing && !hdl) continue;   // (no file of it: its build says so)
      for (const from of [drawing, hdl].filter(Boolean)) moves.push({ from, to: `lib/${base(from)}` });
      moved.push(name);
      // (a drawing's link to its HDL file followed into lib/)
      if (drawing && hdl) {
        try {
          const d = JSON.parse(texts[drawing] ?? '');
          if (d?.generatedFile === hdl) writes.push({ path: `lib/${base(drawing)}`, text: JSON.stringify({ ...d, generatedFile: `lib/${base(hdl)}` }, null, drawingIndent(drawing)) });
        } catch { /* not read: its link as it is */ }
      }
    }
  }
  return moves.length ? { moves, writes, moved } : null;
}

/** What the console says of a plan: the project `name`'s modules moved into its Library. */
export const libraryLines = (name, plan) => `Project "${name}": the modules its devices list moved into its Library, lib/ (${plan.moved.join(', ')}), its version before kept.`;

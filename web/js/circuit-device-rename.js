// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench-only project's bench saved with its boards' nodes renamed (#6683, as the System editor's save did, #5488, and
// edit_circuit's, server/mcp-circuit.js): the nodes renamed since the bench was saved (core/bench-node.js benchRenames,
// each its part's label), their folders moved with it, one change (web/js/bench-folders-ui.js renameOnPage: one that cannot be,
// nothing changed, said), and said. Loaded when such a bench is saved.
import { api } from './api.js';
import { S } from './app.js';
import { uiLog } from './console.js';
import { renameOnPage } from './bench-folders-ui.js';
import { benchRenames } from '/core/bench-node.js';
import { readBenchModel } from '/core/bench-doc.js';
import { layoutPlan } from '/core/bench-layout.js';

/** The bench `m` at `path` saved by `write(change)` (false: refused, said; `change(text, tag)`: its write when nodes are renamed, their folders with it). Throws when one cannot be (its
 *  save's error: the bench not written, its changes kept). 'stale' when `stale()` says its editor's model changed since
 *  `m`, before anything is moved (nothing done). `later`: runs what follows the save (web/js/state-docs.js afterSave). */
export async function saveBench(path, m, write, stale = () => false, later = setTimeout) {
  let before = null;
  try { before = JSON.parse(await api.readFile(S.project.name, path)); } catch { /* (not saved yet: no folder to move) */ }
  const sys = (x) => readBenchModel(JSON.stringify(x), { path }).system;
  const renames = before ? layoutPlan(sys(before), sys(m), benchRenames(before, m)).renames : [];
  // (its model changed in its editor meanwhile, #7867: nothing moved nor written, 'stale', saved again; once its folders
  // are moved, written as it was, with them)
  if (stale()) return 'stale';
  // (one that cannot be, or the bench changed meanwhile: nothing of it changed, #9369)
  if (!renames.length) { if (await write() === false) return; } else if (!await renameOnPage(renames, write)) return;
  // (a device placed again in a folder of its name: its sources back in the project, its top found, #7570; once the save
  // is done, the bench no longer changed in its editor when its top is written)
  const was = new Set(before ? sys(before)?.nodes.map((n) => n.id) ?? [] : []), placed = (sys(m)?.nodes ?? []).filter((n) => !was.has(n.id) && !renames.some((x) => x.to === n.id)).map((n) => n.id);
  if (placed.length) later(async () => (await import('./device-remove-ui.js')).addedBack(placed, async (id, mod) => (await import('./bench-top-ui.js')).makeNodeTop(mod, (await import('./app.js')).moduleInfo(mod)?.file)));
  if (!renames.length) return;
  uiLog(`${path}: its boards and cables follow ${renames.map((x) => `${x.from} → ${x.to}`).join(', ')}`, 'info');
  await (await import('./project.js')).reloadProject();   // (the Design pane's rows, its nodes')
}

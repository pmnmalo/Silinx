// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's moves between the two scopes (#7430, core/library-moves.js, as the MCP's move_to_library and
// make_local_copy): Move to Library on a device's or the bench's module, Make Local Copy on a Library module's use by a
// device. Each one command (its Undo the project's: web/js/history.js records its files), the open documents saved first,
// those of its files closed and opened again where they are then (#7539: a module moved, its tabs following it, as
// Rename's), the console saying what was done. Loaded when one is chosen.
import { S } from './app.js';
import { appLog, commandError } from './console.js';
import { reloadProject } from './project.js';
import { saveAll, markStale } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';
import { docsState } from './state-docs.js';

// the documents of the module's files closed (they move, or a copy is named after them), saved before: their places
// (web/js/rename.js closeTouched), to open them again
async function closeOf(mod) {
  await saveAll();
  const lc = (x) => String(x).toLowerCase(), name = lc(mod);
  const mine = (p) => { const b = lc(String(p).split('/').pop()).replace(/\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$|\.[^.]*$/, ''); return b === name || b === `tb_${name}`; };
  return (await import('./rename.js')).closeTouched(new Set(docsState.docs.map((d) => d.path).filter((p) => p && mine(p))), new Map());
}
// a closed document's place moved with its file (`moved`: [[from, to]])
function follow(keep, moved) {
  const to = new Map(moved), at = (p) => to.get(p) ?? p;
  keep.reopen = keep.reopen.map(at);
  for (const o of keep.order) if (o.path) o.path = at(o.path);
  if (typeof keep.active === 'string') keep.active = at(keep.active);
  return keep;
}

async function run(what, fn, keep) {
  let r;
  const { reopenTouched } = await import('./rename.js');
  try { r = await serialDrawings(fn); } catch (e) { commandError(what, e.message); await reopenTouched(keep); return; }
  await reloadProject(false);
  markStale();
  appLog(r.message, 'ok');
  await reopenTouched(follow(keep, r.moved ?? []));   // (its tabs where they were, at their files' new places, #7539)
}

/** Move to Library: the module `mod` moved into lib/, its device listing it. */
export async function moveToLibraryCmd(mod) {
  const { moveToLibrary } = await import('/core/library-moves.js');
  const keep = await closeOf(mod);
  await run('Move to Library', () => moveToLibrary(pageStore(), S.project.name, mod), keep);
}

/** Make Local Copy: the Library module `mod`'s use by the device `node` made a copy of its own. */
export async function makeLocalCopyCmd(mod, node) {
  const { makeLocalCopy } = await import('/core/library-moves.js');
  const keep = await closeOf(mod);
  await run('Make Local Copy', () => makeLocalCopy(pageStore(), S.project.name, mod, node), keep);
}

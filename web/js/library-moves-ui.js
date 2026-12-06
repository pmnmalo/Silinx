// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's moves between the two scopes (#7430, core/library-moves.js, as the MCP's move_to_library and
// make_local_copy): Move to Library on a device's or the bench's module, Make Local Copy on a Library module's use by a
// device. Each one command (its Undo the project's: web/js/history.js records its files), the open documents saved first,
// those of its files closed, the console saying what was done. Loaded when one is chosen.
import { S, closeDoc } from './app.js';
import { appLog, commandError } from './console.js';
import { reloadProject } from './project.js';
import { saveAll, markStale } from './processes.js';
import { pageStore, serialDrawings } from './page-store.js';
import { docsState } from './state-docs.js';

// the documents of the module's files closed (they move, or a copy is named after them), saved before
async function closeOf(mod) {
  await saveAll();
  const lc = (x) => String(x).toLowerCase(), name = lc(mod);
  for (const d of [...docsState.docs]) {
    const b = lc(String(d.path ?? '').split('/').pop()).replace(/\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$|\.[^.]*$/, '');
    if (d.path && (b === name || b === `tb_${name}`)) { d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  }
}

async function run(what, fn) {
  let r;
  try { r = await serialDrawings(fn); } catch (e) { commandError(what, e.message); return; }
  await reloadProject(false);
  markStale();
  appLog(r.message, 'ok');
}

/** Move to Library: the module `mod` moved into lib/, its device listing it. */
export async function moveToLibraryCmd(mod) {
  const { moveToLibrary } = await import('/core/library-moves.js');
  await closeOf(mod);
  await run('Move to Library', () => moveToLibrary(pageStore(), S.project.name, mod));
}

/** Make Local Copy: the Library module `mod`'s use by the device `node` made a copy of its own. */
export async function makeLocalCopyCmd(mod, node) {
  const { makeLocalCopy } = await import('/core/library-moves.js');
  await closeOf(mod);
  await run('Make Local Copy', () => makeLocalCopy(pageStore(), S.project.name, mod, node));
}

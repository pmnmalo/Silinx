// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A multi-device project's renamed nodes' folders moved (#5488, core/bench-layout.js layoutPlan's renames, as the MCP's
// edit_circuit does, server/bench-folders.js): a renamed node's folder renamed with it (app.js moveFolder, Rename
// Folder's: its documents and the drawings' links follow), when its bench is saved (#6683, web/js/circuit-device-rename.js).
import { S, moveFolder } from './app.js';
import { filesState } from './state-files.js';
import { pageStore } from './page-store.js';
import { sayTakenBack } from '/core/take-back.js';
import { renameSettingsIn } from '/core/project-entries.js';
import { followWritten, saveStimuli } from './docs-written.js';

// a node's folder as the project spells it (its id in any case), and its files
const folderOf = id => {
  const files = (filesState.fileTree || []).filter(f => f.toLowerCase().startsWith(`${String(id).toLowerCase()}/`));
  return { dir: files[0]?.split('/')[0] ?? null, files };
};

/** The folders moved back by `back` after the error `e`, which says what could not be. */
export async function takenBack(back, e) {
  try { await back(); } catch (x) { sayTakenBack(e, [x.message]); }
}

/** The renamed nodes' folders (`renames`, layoutPlan's: [{ from, to }]) moved, the bench's save's (#6683,
 *  web/js/circuit-device-rename.js), what the project keeps by their names with them (#9826; `bench`: the bench as it is
 *  now, its cables). Throws when one cannot be (the bench then not written), those moved before it moved
 *  back (#9369); returns what moves them all back, for a bench that cannot be written. */
export async function moveNodeFolders(renames, bench) {
  const moved = [], name = S.project.name;
  let kept = false;
  // (its stimulus files too, #10016: an open one shown as written, a bench's save no command, which would)
  const settings = async (list) => followWritten(await renameSettingsIn(pageStore(), name, list, bench));
  const back = async () => {
    if (kept) { kept = false; await settings(renames.map(({ from, to }) => ({ from: to, to: from }))); }
    for (const m of moved.splice(0).reverse()) await moveFolder(m.to, m.dir, { whole: true });
  };
  if (renames.length) await saveStimuli();
  for (const { from, to } of renames) {
    const { dir } = folderOf(from);
    if (!dir) continue;   // (no file yet: no folder)
    if (to.toLowerCase() !== from.toLowerCase() && folderOf(to).dir) {
      const e = new Error(`the device ${from} renamed ${to}: its folder cannot be renamed, '${to}' already exists`);
      await takenBack(back, e);
      throw e;
    }
    try { await moveFolder(dir, to, { whole: true }); } catch (e) { await takenBack(back, e); throw e; }
    moved.push({ dir, to });
  }
  if (renames.length) try { await settings(renames); kept = true; } catch (e) { await takenBack(back, e); throw e; }
  return back;
}

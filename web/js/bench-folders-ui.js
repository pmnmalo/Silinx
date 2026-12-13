// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A multi-device project's renamed nodes' folders moved (#5488, core/bench-layout.js layoutPlan's renames, as the MCP's
// edit_circuit does, server/bench-folders.js): a renamed node's folder renamed with it (app.js moveFolder, Rename
// Folder's: its documents and the drawings' links follow), when its bench is saved (#6683, web/js/circuit-device-rename.js).
import { moveFolder } from './app.js';
import { filesState } from './state-files.js';

// a node's folder as the project spells it (its id in any case), and its files
const folderOf = id => {
  const files = (filesState.fileTree || []).filter(f => f.toLowerCase().startsWith(`${String(id).toLowerCase()}/`));
  return { dir: files[0]?.split('/')[0] ?? null, files };
};

/** The renamed nodes' folders (`renames`, layoutPlan's: [{ from, to }]) moved, the bench's save's (#6683,
 *  web/js/circuit-device-rename.js). Throws when one cannot be (the bench then not written). */
export async function moveNodeFolders(renames) {
  for (const { from, to } of renames) {
    const { dir } = folderOf(from);
    if (!dir) continue;   // (no file yet: no folder)
    if (to.toLowerCase() !== from.toLowerCase() && folderOf(to).dir) throw new Error(`the node ${from} renamed ${to}: its folder cannot be renamed, '${to}' already exists`);
    if (!await moveFolder(dir, to)) throw new Error(`the node ${from} renamed ${to}: its folder ${dir}/ could not be renamed`);
  }
}

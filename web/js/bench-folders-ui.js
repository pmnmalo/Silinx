// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The devices of the bench renamed on the page (#5488, #6683: as its bench is saved, web/js/circuit-device-rename.js; #7529: a
// lone one, web/js/device-rename.js): each one's folder, the drawings' links, what the project keeps by its name and the
// bench, one change (core/device-rename.js, #11712), as the MCP's edit_circuit does; the open documents of the folders
// closed before it and opened again at their new paths.
import { S } from './app.js';
import { uiLog } from './console.js';
import { filesState } from './state-files.js';
import { pageStore } from './page-store.js';
import { aroundFolders } from './files-page.js';
import { followWritten, saveStimuli } from './docs-written.js';

/** The devices renamed (`renames`: [{ from, to }]) by `write(change)`, which calls `change(text, tag)`, the bench's text with their new
 *  names and the tag of the one it was made from (none: not checked): whether it did. An Error when one cannot be, nothing changed. */
export async function renameOnPage(renames, write) {
  const name = S.project.name, { renameDevices, emptyFolder } = await import('/core/device-rename.js');
  await saveStimuli();   // (its stimulus files too, #10016)
  // (each folder as the project spells it, its device's name in any case; one after another: two devices exchange their names)
  const roots = new Map((filesState.fileTree || []).filter(f => f.includes('/')).map(f => [f.split('/')[0].toLowerCase(), f.split('/')[0]])), moves = [];
  for (const { from, to } of renames) {
    const dir = roots.get(from.toLowerCase());
    if (!dir) continue;   // (no file yet: no folder)
    if (to.toLowerCase() !== from.toLowerCase() && roots.has(to.toLowerCase())) throw new Error(`the device ${from} renamed ${to}: its folder cannot be renamed, '${to}' already exists`);
    roots.delete(from.toLowerCase());
    roots.set(to.toLowerCase(), to);
    moves.push([dir, to]);
  }
  let r = null;
  const done = await aroundFolders(moves, () => write(async (text, tag = null) => { r = await renameDevices(pageStore(), name, renames, text, { ifMatch: tag }); }), { asIs: true });
  if (!done || !r) return false;
  for (const [a, b] of r.folders) uiLog(`Folder ${a} renamed to ${b}.`, 'ok');
  if (!moves.length) await emptyFolder(pageStore(), name, renames);
  await followWritten(r.written);   // (an open one shown as written, #10016: a bench's save is no command, which would)
  return true;
}

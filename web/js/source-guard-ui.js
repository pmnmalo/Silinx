// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The interface's side of the guard on the kinds of source each device takes (#7863, core/source-guard.js): a command
// that puts a file where its device does not take it (Rename, Rename Folder, Add to Project) refused in the console with
// its reason, the MCP's words; a project opened with such files said there, its files left as they are.
import { S } from './app.js';   // (read inside the functions only: no cycle at load time)
import { pageStore } from './page-store.js';
import { commandError, commandWarning } from './console.js';
import { guardContext, pathRefusal, renameRefusal, folderDevice, misplacedSources } from '/core/source-guard.js';
import { following } from './collab-state.js';

const context = () => guardContext(pageStore(), S.project.name);

/** Whether the command `title` is refused for a file at `path` (said in the console). */
export async function refusedAt(title, path) {
  const g = await context(), why = pathRefusal(g.pj, path, g);
  if (why) commandError(title, why);
  return !!why;
}

/** Whether the command `title` is refused for a file or a folder renamed from `from` to `to` (said in the console). */
export async function refusedRename(title, from, to) {
  const g = await context(), why = renameRefusal(g.pj, from, to, g);
  if (why) commandError(title, why);
  return !!why;
}

/** The device alone on its bench that a folder's rename renames (core/source-guard.js folderDevice's, #11666), or null. */
export async function deviceRenamedBy(from, to) {
  const g = await context();
  return folderDevice(g.pj, from, to, g);
}

/** A project opened: the files its devices do not take, each a warning of Open Project's in the console (a followed
 *  project's not: its owner's to move, as its pins are, #3181; its follower cannot, #7887). */
export async function warnMisplaced() {
  if (!S.project || following()) return;
  const { pj, ...o } = await context(), lines = misplacedSources(pj, o);
  if (lines.length) commandWarning('Open Project', lines);
}

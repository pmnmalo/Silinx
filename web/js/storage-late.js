// The browser edition's workspace folder whose permission the browser answered late (#4656): the start-up did not wait for
// it (web/js/api-local.js PERMISSION_WAIT), the app opened on the browser's storage meanwhile. Granted: the folder is the
// storage again, and the project that was open is reopened where it was (its documents, the task in front), unless the
// user opened one or changed the storage meanwhile. Not granted: as at a start-up without it (Start page ▸ Reopen <folder>).
// A start-up whose folder needs the browser's permission again (a click: Reopen <folder>, #4667) keeps this tab's project
// waiting too: the click that reopens the folder reopens it where it was (reopenWaiting). Until then the work area says which
// project waits, in which folder and why, with its button (#9997, web/js/storage-waiting.js, loaded only then).
// No answer in NO_ANSWER ms (#4694: Chrome stuck on the folder answered nothing about it, not even isSameEntry, until it was
// restarted): said, with the remedy; the wait goes on.
import { api } from './api.js';
import { appLog as log, logWarning } from './console.js';   // (the application's lines, #4729)
import { S, showLeftPage } from './app.js';
import { openProject } from './project.js';
import { restoreStartTask } from './tasks.js';
import { onSilence } from './silent-answer.js';

const NO_ANSWER = 10000;

let waiting = null;   // (this tab's project, not reopened for want of the folder's permission, #4667)
let page = null;      // (web/js/storage-waiting.js, once a project waits)

// what the work area says of the waiting project: why is 'asked', 'late' or 'silent' (for `seconds`)
async function tellWork(why, seconds) {
  if (!waiting) return;
  page ||= await import('./storage-waiting.js');
  if (waiting) page.showWaiting({ project: waiting, folder: api.storage().remembered, why, seconds });
}

/** Wait for the late answer, then act on it; last: the project to reopen (this tab's last). */
export async function reopenWhenGranted(last) {
  const st0 = api.storage();
  if (st0.folderForgotten) logWarning('The browser no longer remembers the workspace folder in use before: File > Open Workspace Folder… opens it again.');
  // (the folder read, this tab's project not in it: renamed, moved or deleted outside, #9997; a listing that fails is said by the start-up)
  if (st0.kind === 'folder' && last && !S.project && await api.projects().then(l => !l.some(p => p.name === last), () => false) && !S.project) logWarning(notThere(last, st0.folder));
  // (one opened while this module loaded: nothing waits)
  if (st0.needsPermission && !S.project) waiting = last || null;
  let said = tellWork(st0.permissionPending ? 'late' : 'asked');
  const wait = globalThis.SILINX_FOLDER_NO_ANSWER ?? NO_ANSWER;   // (the tests' own)
  const granted = await onSilence(api.lateFolderPermission?.(), wait, () => {
    if (!api.storage().needsPermission) return;   // (the folder reopened, or another storage chosen, meanwhile)
    const s = Math.round(wait / 1000);
    logWarning(`The browser has not answered about the workspace folder '${api.storage().remembered}' for ${s} s: quit it completely (Cmd+Q on a Mac, ⋮ ▸ Exit on Windows and Linux; closing its window is not enough) and open it again.`);
    said = said.then(() => tellWork('silent', s));
  });
  await said;
  if (granted === undefined) return;
  const st = api.storage();
  if (!st.needsPermission) return;   // (the folder reopened by a click, or another storage chosen, meanwhile)
  if (!granted) { log(`The workspace folder '${st.remembered}' needs the browser's permission again: Start page > Reopen ${st.remembered}.`, 'warn'); await tellWork('asked'); return; }
  if (S.project) { forgetWaiting(); return; }   // (one opened meanwhile, from the browser's storage: kept; the folder stays a click away)
  const now = await api.useRememberedFolder();
  if (!now) return;
  log(`Projects are kept in the folder '${now.folder}' on the disk (the browser's permission came late).`, 'ok');
  if (!await reopenWaiting()) showLeftPage('start');
}

/** The project the start-up left closed for want of the folder's permission, reopened where it was (its documents and
 *  tasks, #1191), once the folder is the storage (#4667: Reopen <folder>; #4656: granted late): false when there is none,
 *  another project is open, or the folder does not have it (said, #9997). */
export async function reopenWaiting() {
  const last = waiting;
  forgetWaiting();
  if (!last || S.project || api.storage().kind !== 'folder') return false;
  const { folder } = api.storage();
  let projects;
  try { projects = await api.projects(); } catch (e) { logWarning(`The project '${last}' was not reopened: the folder '${folder}' cannot be read: ${e.message}`); return false; }
  if (S.project) return false;
  if (!projects.some(p => p.name === last)) { logWarning(notThere(last, folder)); return false; }
  try {
    await openProject(last, { startup: true });
    await new Promise(r => setTimeout(r, 0));
    restoreStartTask();
  } finally { delete document.documentElement.dataset.restoring; }
  return true;
}
const notThere = (name, folder) => `The project '${name}' was not reopened: the folder '${folder}' does not have it any more.`;

/** Another project opened, or another storage chosen, before the folder was reopened: nothing waits any more. */
export function forgetWaiting() { waiting = null; page?.hideWaiting(); }

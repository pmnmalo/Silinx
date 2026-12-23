// The work area while this tab's project waits for its workspace folder's permission (#9997; the browser edition,
// web/js/storage-late.js, which loads it only then): which project was open, in which folder and why it is not open now, in
// the place of "Open or create a project." (#task-empty, web/js/tasks.js; web/css/tasks.css), with one button, Reopen
// <project>, that asks for the permission and reopens it where it was. Gone once a project opens or the storage changes.
import { h } from './ui.js';
import { reopenWorkspaceFolder } from './project.js';

const WHY = {
  // (asked again after a refresh; the browser's own question may offer it for every visit)
  asked: () => ['The browser asks for its permission to that folder again: Reopen asks for it, then opens the project where it was.',
    'If the browser offers to allow the folder on every visit, choose that: a refresh does not ask again.'],
  late: () => ['Waiting for the browser\'s answer about its permission to that folder: the project opens where it was once it is given.'],
  silent: s => [`The browser has not answered about that folder for ${s} s: quit it completely (Cmd+Q on a Mac, ⋮ ▸ Exit on Windows and Linux; closing its window is not enough) and open it again.`],
};

/** Shows (or shows again, for another reason) the project that waits: why 'asked', 'late' or 'silent' (for `seconds`). */
export function showWaiting({ project, folder, why, seconds }) {
  const empty = document.getElementById('task-empty');
  if (!empty) return;
  hideWaiting();
  const go = h('button', { class: 'btn primary', type: 'button' }, `Reopen ${project}`);
  // (nothing awaited before the browser's request: the click's activation; off while it is asked)
  go.onclick = () => { go.disabled = true; reopenWorkspaceFolder().finally(() => { go.disabled = false; }); };
  empty.append(h('div', { class: 'folder-waiting', role: 'status' },
    h('p', {}, `The project '${project}' was open, kept in the workspace folder '${folder}'. It is not lost.`),
    ...WHY[why](seconds).map(line => h('p', {}, line)), go));
}

/** Nothing waits any more: "Open or create a project." again. */
export function hideWaiting() { document.querySelector('#task-empty .folder-waiting')?.remove(); }

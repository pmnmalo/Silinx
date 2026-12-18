// Open Project's place (#8874): where the projects it lists are kept, chosen above its table (the Start page's Where
// Projects Are Kept before it, #1297, #2029). The browser edition: Workspace Folder, the folder on the disk (its name,
// Choose Folder… or Change Folder…; Reopen <folder> when the browser wants its permission again), or Browser Storage (in
// red: clearing the browser's data loses them, #4957); no Git Repository (the maintainer's decision). The application
// (a server): its workspace folder, the one place, its path shown and Change Folder…, a folder of the server's disk picked
// (#8876: web/js/server-folder-picker.js; none when SILINX_WORKSPACE sets it). A place chosen is the storage in use, as
// File ▸ Open Workspace Folder… and Use Browser Storage make it (the open project closed first).
import { api } from './api.js';
import { h } from './dom.js';
import { askCopyBrowserProjects, changeServerWorkspace, openWorkspaceFolder, reopenWorkspaceFolder, useBrowserStorage } from './project.js';

/** The place's box: drawn again after each change, onChange() then (the table listed again). */
export async function placeBox({ onChange = () => {} } = {}) {
  const box = h('div', { class: 'open-project-place' });
  const changed = async done => { if (await done) await onChange(); await draw(); };
  // (the parts left out, null, not given: replaceChildren would write them as the text 'null')
  const draw = async () => box.replaceChildren(...(api.standalone ? await browserPlaces(changed) : await serverPlace(changed)).filter(Boolean));
  await draw();
  return box;
}

// the application's: its workspace folder, the server's (no other place), changed on the server's disk (#8876)
async function serverPlace(changed) {
  const ws = await api.workspace?.().catch(() => null), folder = ws?.folder;
  const change = async () => {
    const picked = await (await import('./server-folder-picker.js')).pickServerFolder({ start: folder });
    if (picked) await changed(changeServerWorkspace(picked));
  };
  return [h('div', { class: 'opp-row' }, h('span', { class: 'opp-label' }, 'Workspace Folder:'),
    h('span', { class: 'opp-folder', 'data-no-i18n': '' }, folder || ''),
    ws?.changeable ? h('button', { class: 'btn opp-choose', onclick: change }, 'Change Folder…') : null),
    h('div', { class: 'hint' }, ws && !ws.changeable ? 'Set by SILINX_WORKSPACE where Silinx is started.' : 'The projects are kept in the workspace folder on the disk.')];
}

// the browser edition's: Workspace Folder or Browser Storage
async function browserPlaces(changed) {
  const st = api.storage(), inFolder = st.kind === 'folder';
  const radio = (value, label, checked, attrs = {}) => h('label', { class: 'opp-option', ...attrs },
    h('input', { type: 'radio', name: 'open-project-place', value, checked, disabled: attrs.disabled }), h('span', {}, label));
  // (the folder: the one in use, else the one remembered from an earlier visit, its permission asked again)
  const folder = inFolder ? st.folder : st.supported ? st.remembered : null;
  const pickFolder = () => changed(openWorkspaceFolder());
  const folderRadio = radio('folder', 'Workspace Folder', inFolder, st.supported ? {} : { disabled: true, title: st.unsupportedReason });
  folderRadio.querySelector('input').addEventListener('change', () => changed(!inFolder && st.remembered ? reopenWorkspaceFolder() : openWorkspaceFolder()));
  const browserRadio = radio('browser', 'Browser Storage', !inFolder);
  browserRadio.querySelector('input').addEventListener('change', () => changed(useBrowserStorage()));
  const inBrowser = inFolder ? (await api.browserProjects().catch(() => [])).length : 0;
  return [
    h('div', { class: 'opp-row' }, folderRadio,
      folder ? h('span', { class: 'opp-folder', 'data-no-i18n': '' }, folder) : h('span', { class: 'opp-none' }, 'No folder chosen.'),
      st.supported ? h('button', { class: 'btn opp-choose', onclick: pickFolder }, folder ? 'Change Folder…' : 'Choose Folder…') : null,
      !inFolder && st.remembered && st.supported ? h('button', { class: 'btn opp-reopen', onclick: () => changed(reopenWorkspaceFolder()) }, `Reopen ${st.remembered}`) : null),
    st.supported ? null : h('div', { class: 'hint' }, 'A folder on the disk needs Chrome or Edge.'),
    inBrowser ? h('div', { class: 'opp-row opp-copy' }, h('a', { onclick: () => askCopyBrowserProjects().then(r => r && changed(true)) }, 'Copy Browser Projects to the Folder')) : null,
    h('div', { class: 'opp-row' }, browserRadio),
    // (in red: clearing the browser's data loses them, #4957)
    h('div', { class: inFolder ? 'hint' : 'hint storage-browser' }, 'Clearing the browser\'s data loses the projects kept in its storage.'),
  ];
}

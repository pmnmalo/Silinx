// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The application's folder browser (#8876): a folder of the server's disk picked for the Start page's Change Folder…, its
// folders listed by the server (GET /api/workspace/folders: no file, no hidden folder, no link), Up to the parent, Home,
// a path typed in its field and gone to (Enter; Enter again chooses it). A folder that cannot be read is said in the
// console, the browser left where it was. Resolves the folder chosen, or null.
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { commandError } from './console.js';

/** The folder browser: the folder chosen (its real path, as the server names it), or null. */
export async function pickServerFolder({ title = 'Change Workspace Folder', start = '' } = {}) {
  let at = null;
  const field = h('input', { type: 'text', class: 'sfp-path', 'data-no-i18n': '', 'aria-label': 'Folder', spellcheck: 'false' });
  const list = h('div', { class: 'sfp-list', role: 'list', 'aria-label': 'Folders' });
  const up = h('button', { class: 'btn sfp-up', onclick: () => at?.parent && enter(at.parent) }, 'Up');
  const home = h('button', { class: 'btn sfp-home', onclick: () => at && enter(at.home) }, 'Home');
  const go = async path => {
    let r;
    try { r = await api.workspaceFolders(path); } catch (e) { commandError(title, e.message); if (at) field.value = at.path; return false; }
    at = r;
    field.value = r.path;
    list.dataset.path = r.path;   // (the folder listed)
    up.disabled = !r.parent;
    list.replaceChildren(...(r.folders.length ? r.folders.map(name => h('button', { class: 'sfp-row', role: 'listitem', 'data-no-i18n': '',
      onclick: () => enter(`${r.path.replace(/[\\/]$/, '')}${r.path.includes('\\') ? '\\' : '/'}${name}`) }, `📁 ${name}`))
      : [h('div', { class: 'sfp-empty' }, 'No folders in it.')]));
    return true;
  };
  // (gone to by a button: the focus on the new list's first folder when the button went with the old list, so that Enter
  // does not choose the folder, #9295)
  const enter = async path => {
    const by = document.activeElement;
    if (await go(path) && (!by?.isConnected || by.disabled)) (list.querySelector('.sfp-row') || (up.disabled ? home : up)).focus();
  };
  if (!await go(start) && !await go('')) return null;
  return dialog({
    title, width: 520, className: 'server-folder-picker',
    body: h('div', {}, h('div', { class: 'sfp-bar' }, field, up, home), list,
      h('div', { class: 'hint' }, 'The projects are kept as folders in the folder chosen.')),
    // (a path typed: gone to first, Enter choosing it then)
    buttons: [{ label: 'Choose This Folder', primary: true, validate: async () => (field.value === at.path ? true : (await go(field.value), false)), value: () => at.path },
      { label: 'Cancel', value: null }],
  });
}

// Import Project…'s Project: row (#8837): one Choose… button, its menu the project's folder (Folder…) or its file
// (.zip file…; Xilinx ISE's .zip / .xise file(s)…), each its own picker since a browser's takes one or the other; the
// row a drop target for either, a folder dropped read through its entries (webkitGetAsEntry); what was chosen shown
// beside the button. The dialog reads the choice (web/js/project-zip-dialogs.js), the folder's files as the folder
// picker gives them (each its webkitRelativePath, '<folder>/<path>'). Merge Contribution…'s Contribution: row is the
// same (#8841, web/js/merge-dialog.js), its file item a .zip's.
import { h, popupMenu } from './ui.js';
import { droppedEntries } from './dropped-entries.js';

/**
 * The Project: row's chooser. onPick({ folder, files }) once a folder (its files) or file(s) are chosen, by a picker or
 * a drop. Returns { el, setFiles({ label, accept, multiple }) (the file item's, the software's), show({ folder, files }) }.
 */
export function projectChooser(onPick) {
  const fileInp = h('input', { type: 'file', 'data-field': 'file', hidden: true });
  const dirInp = h('input', { type: 'file', webkitdirectory: true, multiple: true, 'data-field': 'folder', hidden: true });
  const picked = h('span', { class: 'chooser-picked' });
  const button = h('button', { type: 'button', class: 'btn', 'data-field': 'choose', 'aria-haspopup': 'menu' }, 'Choose…');
  const el = h('div', { class: 'project-chooser', 'data-field': 'project' }, button, picked, fileInp, dirInp);
  let fileLabel = '.zip file…';
  const show = ({ folder = [], files = [] } = {}) => {
    if (folder.length) picked.replaceChildren(h('b', { 'data-no-i18n': '' }, (folder[0].webkitRelativePath || '').split('/')[0]), ' ', h('span', {}, `— ${folder.length} file(s)`));
    else if (files.length) picked.replaceChildren(h('b', { 'data-no-i18n': '' }, files.map(f => f.name).join(', ')));
    else picked.replaceChildren(h('span', {}, 'No folder or file chosen'));
  };
  show();
  const pick = choice => { show(choice); onPick(choice); };
  button.addEventListener('click', () => {
    const r = button.getBoundingClientRect();
    popupMenu([{ label: 'Folder…', action: () => dirInp.click() }, { label: fileLabel, action: () => fileInp.click() }], r.left, r.bottom + 2);
  });
  // (a change with no files left alone: Chrome's folder picker sends one before it has listed the folder, then another)
  fileInp.addEventListener('change', () => { if (fileInp.files.length) { dirInp.value = ''; pick({ files: [...fileInp.files] }); } });
  dirInp.addEventListener('change', () => { if (dirInp.files.length) { fileInp.value = ''; pick({ folder: [...dirInp.files] }); } });
  // a folder or files dropped on the row
  const over = on => el.classList.toggle('drop-over', on);
  el.addEventListener('dragover', e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; over(true); });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) over(false); });
  el.addEventListener('drop', async e => {
    e.preventDefault(); over(false);
    const dt = e.dataTransfer, items = [...(dt?.items || [])].filter(i => i.kind === 'file');
    // (the entries taken now: the items are gone once the event has returned)
    const entries = items.map(i => i.webkitGetAsEntry?.()).filter(Boolean);
    const choice = entries.length ? await droppedEntries(entries) : { files: [...(dt?.files || [])] };
    if (!choice.folder && !choice.files.length) return;
    fileInp.value = ''; dirInp.value = '';
    pick(choice);
  });
  return {
    el, show,
    setFiles({ label, accept, multiple }) { fileLabel = label; fileInp.accept = accept; fileInp.multiple = multiple; },
  };
}

/** A .zip file's entries' paths, none inflated (what core/project-software.js detectProject reads); an Error when the
 *  file is no zip Silinx reads. */
export async function zipNames(file) {
  return (await zipListing(file, false)).names;
}

/** A .zip file's entries' paths and its shallowest silinx.json's text (null if none), that entry alone inflated: what
 *  tells a Silinx project from Silinx's settings beside an ISE project (#8849, core/project-software.js describesFiles). */
export async function zipListing(file, json = true) {
  const { readZip, browserCodec } = await import('/core/zip.js');
  const names = [];
  const read = await readZip(new Uint8Array(await file.arrayBuffer()), json ? browserCodec() : null,
    { onEntry: e => { names.push(e.path); return json && /(^|\/)silinx\.json$/i.test(e.path) ? null : true; } });
  const pj = read.sort((a, b) => a.path.split('/').length - b.path.split('/').length)[0];
  return { names, silinxJson: pj ? new TextDecoder().decode(pj.data) : null };
}

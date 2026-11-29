// Silinx - the Files and Libraries pages of the left panel (#6281: moved from web/js/app.js as they were): the project's
// files by path, each folder a row of its own (Rename Folder…, Delete Folder…: moveFolder, dropFolder, a System node's
// folder too, #5488), and its library's modules and packages.
import { api } from './api.js';
import { icon } from './icons.js';
import { h, confirmDlg, promptDlg, popupMenu, longPressMenu } from './ui.js';
import { commandError, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { saveAll } from './processes.js';
import { designOnly, shownFiles } from './design-only.js';
import { fileContextMenu, filesPageItems, treeItem } from './design.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { S, openFile, flushDoc, closeDoc } from './app.js';   // (read inside the functions only: no cycle at load time)

const $ = id => document.getElementById(id);

export function renderFilesPage() {
  const host = $('files-page');
  host.innerHTML = '';
  if (!S.project) return;
  const lang = !designOnly();   // (a design project's: no Language column, #3891)
  const tbl = h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'File Name'), h('th', {}, 'Association'), lang ? h('th', {}, 'Language') : null));
  // files sorted by path, each folder as a row of its own (right-click: rename / delete the folder)
  const reg = new Map(S.project.files.map(f => [f.path, f]));
  const inProject = new Set(filesState.fileTree);
  const paths = shownFiles([...new Set([...S.project.files.map(f => f.path), ...(filesState.diskTree || filesState.fileTree)])]).sort((a, b) => a.localeCompare(b));   // (no HDL in a design project, #3780)
  const shown = new Set();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      if (shown.has(dir)) continue;
      shown.add(dir);
      tbl.append(h('tr', { class: 'folder-row', 'data-folder': dir, oncontextmenu: e => { e.preventDefault(); folderContextMenu(e, dir); } },
        h('td', { style: { fontWeight: 'bold', paddingLeft: `${4 + (i - 1) * 14}px` } }, icon('folder'), `${parts[i - 1]}/`), h('td', {}), lang ? h('td', {}) : null));
    }
    const f = reg.get(path);
    const pad = { paddingLeft: `${4 + (parts.length - 1) * 14}px` };
    tbl.append(h('tr', { 'data-file': path, ondblclick: () => openFile(path), oncontextmenu: e => { e.preventDefault(); fileContextMenu(e, path, { files: true }); } },
      h('td', { style: pad }, path),
      h('td', {}, !inProject.has(path) ? 'Not in project' : f ? (f.role === 'sim' ? 'Simulation' : f.role === 'impl' ? 'Implementation' : 'All') : path === S.project.constraints ? 'Implementation' : '—'),
      lang ? h('td', {}, f ? f.lang : path.split('.').pop()) : null));
  }
  longPressMenu(tbl);   // (each row's menu, on touch)
  host.append(tbl);
}

function folderContextMenu(e, dir) {
  popupMenu([
    { label: 'Rename Folder…', action: () => renameFolder(dir) },
    { label: 'Delete Folder…', action: () => deleteFolder(dir) },
    ...filesPageItems(),   // (#5939)
  ], e.clientX, e.clientY);
}

// files of the project under folder `dir`
const filesUnder = dir => [...new Set([...filesState.fileTree, ...S.project.files.map(f => f.path)])].filter(f => f.startsWith(`${dir}/`));

async function renameFolder(dir) {
  if (!S.project) return;
  const to = (await promptDlg('Rename Folder', `New path of the folder '${dir}':`, dir))?.trim().replace(/\/+$/, '');
  if (!to || to === dir) return;
  if (to.startsWith('/') || to.split('/').some(x => !x || x === '..' || x === '.')) return commandError('Rename Folder', 'Enter a folder path inside the project.');
  if (to.startsWith(`${dir}/`)) return commandError('Rename Folder', 'A folder cannot be moved into itself.');
  if (filesState.fileTree.some(f => f === to || f.startsWith(`${to}/`))) return commandError('Rename Folder', `'${to}' already exists.`);
  if (!await saveAll()) return;
  await moveFolder(dir, to);
}

/** A folder moved (`dir` → `to`: Rename Folder's; a System node's folder renamed with its node, #5488): its documents
 *  saved, closed and reopened at their new paths, the drawings' links to their HDL following. Whether it was moved. */
export async function moveFolder(dir, to) {
  const remap = p => (p && p.startsWith(`${dir}/`) ? to + p.slice(dir.length) : p);
  const views = filesState.fileTree.filter(f => /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/i.test(f));
  // the editors of moved files are closed and reopened at their new paths
  const reopen = [];
  const inside = [...docsState.docs].filter(d => d.path && d.path.startsWith(`${dir}/`));
  for (const d of inside) if (!await flushDoc(d)) return false;
  for (const d of inside) { reopen.push(remap(d.path)); d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  let moved = false;
  try {
    await api.renameFile(S.project.name, dir, to);
    moved = true;
    // synchronized charts / schematics refer to their HDL file by path: follow the move
    for (const v of views) {
      const at = remap(v);
      let d;
      try { d = JSON.parse(await api.readFile(S.project.name, at)); } catch { continue; }
      if (d.generatedFile && d.generatedFile.startsWith(`${dir}/`)) {
        d.generatedFile = remap(d.generatedFile);
        await api.writeFile(S.project.name, at, JSON.stringify(d, null, /\.(asm|tt|bool|fsm|regs)\.json$/i.test(at) ? 2 : 1));
      }
    }
    uiLog(`Folder ${dir} renamed to ${to}.`, 'ok');
  } catch (e) { uiLog(`ERROR: cannot rename folder ${dir}: ${e.message}`, 'err'); }
  await reloadProject();
  for (const p of reopen) if (filesState.fileTree.includes(p)) await openFile(p);
  return moved;
}

async function deleteFolder(dir) {
  if (!S.project) return;
  const files = filesUnder(dir);
  const trash = !api.standalone || api.keepsTrash;   // (into the workspace's .trash, #3364; a browser's storage has none)
  if (!await confirmDlg('Delete Folder', `Delete the folder '${dir}' and the ${files.length} file(s) in it from the project?${trash ? '\n(They are moved to the workspace\'s .trash folder, from where you can move them back.)' : ''}\n\n${files.slice(0, 12).join('\n')}${files.length > 12 ? '\n…' : ''}`)) return;
  await dropFolder(dir);
}

/** A project's folder deleted (Delete Folder's once asked; a removed System node's, #5488): its documents closed, into
 *  the workspace's .trash where there is one, said in the console. */
export async function dropFolder(dir) {
  const files = filesUnder(dir);
  const trash = !api.standalone || api.keepsTrash;   // (into the workspace's .trash, #3364; a browser's storage has none)
  for (const d of [...docsState.docs]) if (d.path && d.path.startsWith(`${dir}/`)) { d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  try {
    const r = await api.deleteFile(S.project.name, dir, { trash });
    uiLog(`Folder ${dir} deleted (${files.length} file(s)${r?.trashed ? `; moved to the workspace's .trash folder: ${r.trashed}` : ''}).`, 'ok');
  } catch (e) { uiLog(`ERROR: cannot delete folder ${dir}: ${e.message}`, 'err'); }
  await reloadProject();
}

export function renderLibsPage() {
  const host = $('libs-page');
  host.innerHTML = '';
  if (!designState.lib) return;
  const tree = h('ul', { class: 'tree', role: 'tree', 'aria-label': 'Libraries' });
  const work = treeItem({ label: 'work', ico: 'folder', open: true, key: 'lib:work' });
  tree.append(work.li);
  for (const m of designState.modules) {
    const it = treeItem({ label: m.name, meta: `(${m.file})`, ico: m.lang === 'vhdl' ? 'vhdl' : 'verilog', key: `lib:${m.name}`, onOpen: () => openFile(m.file, m.line) });
    it.setLeaf(); work.ul.append(it.li);
  }
  for (const p of designState.lib.packages.values()) {
    const it = treeItem({ label: p.name, meta: '(package)', ico: 'vhdl', key: `lib:p:${p.name}`, onOpen: () => openFile(p.file, p.loc?.line) });
    it.setLeaf(); work.ul.append(it.li);
  }
  host.append(tree);
}

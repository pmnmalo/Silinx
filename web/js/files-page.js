// Silinx - the Files page of the left panel (#6281: moved from web/js/app.js as it was; the Libraries page removed, #7387):
// the project's files by path, each folder a row of its own (Rename Folder…, Delete Folder…: moveFolder, dropFolder, a
// System node's folder too, #5488), each file under it by its own name, its path the row's title (#8383).
import { api } from './api.js';
import { icon } from './icons.js';
import { h, confirmDlg, promptDlg, popupMenu, longPressMenu } from './ui.js';
import { commandError, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { saveAll } from './processes.js';
import { fileContextMenu, filesPageItems } from './design.js';
import { pageStore } from './page-store.js';
import { allOrNothing } from '/core/take-back.js';
import { filesState } from './state-files.js';
import { docsState } from './state-docs.js';
import { S, openFile, flushDoc, closeDoc } from './app.js';   // (read inside the functions only: no cycle at load time)
import { VIEW_RE, drawingText } from '/core/drawing-kinds.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { benchFollows } from '/core/bench-paths.js';

const $ = id => document.getElementById(id);

export function renderFilesPage() {
  const host = $('files-page');
  host.replaceChildren();
  if (!S.project) return;
  const tbl = h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'File Name'), h('th', {}, 'Association'), h('th', {}, 'Language')));
  // files sorted by path, each folder as a row of its own (right-click: rename / delete the folder)
  const reg = new Map(S.project.files.map(f => [f.path, f]));
  const inProject = new Set(filesState.fileTree);
  const paths = [...new Set([...S.project.files.map(f => f.path), ...(filesState.diskTree || filesState.fileTree)])].sort((a, b) => a.localeCompare(b));
  const shown = new Set();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      if (shown.has(dir)) continue;
      shown.add(dir);
      tbl.append(h('tr', { class: 'folder-row', 'data-folder': dir, oncontextmenu: e => { e.preventDefault(); folderContextMenu(e, dir); } },
        h('td', { style: { fontWeight: 'bold', paddingLeft: `${4 + (i - 1) * 14}px` } }, icon('folder'), `${parts[i - 1]}/`), h('td', {}), h('td', {})));
    }
    const f = reg.get(path);
    const pad = { paddingLeft: `${4 + (parts.length - 1) * 14}px` };
    tbl.append(h('tr', { 'data-file': path, title: path, ondblclick: () => openFile(path), oncontextmenu: e => { e.preventDefault(); fileContextMenu(e, path, { files: true }); } },
      h('td', { style: pad }, parts.at(-1)),   // (its own name under its folder rows; its path the row's title, #8383)
      h('td', {}, !inProject.has(path) ? 'Not in project' : f ? (f.role === 'sim' ? 'Simulation' : f.role === 'impl' ? 'Implementation' : 'All') : path === S.project.constraints ? 'Implementation' : '—'),
      h('td', {}, f ? f.lang : path.split('.').pop())));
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
  // (a file it carries of a kind its new place does not take, #7863)
  if (await (await import('./source-guard-ui.js')).refusedRename('Rename Folder', dir, to)) return;
  if (!await saveAll()) return;
  // (the folder of a device alone on its bench: the device renamed, its folder with it, as in its Properties, #11666)
  const device = await (await import('./source-guard-ui.js')).deviceRenamedBy(dir, to);
  if (device) return (await import('./device-rename.js')).renameSingleDevice({ id: device.part, label: device.from }, device.to, { show: false });
  await moveFolder(dir, to);
}

/** `fn()` run, which moves the folders `moves` ([[from, to]], one after another) of the project, or not (false, or an Error, thrown on): their open
 *  documents saved and closed before, the project read again after, and they opened again where they are. Whether it moved
 *  them. An Error `refused` when one cannot be saved, nothing run. `asIs`: part of a command (the project read as it is). */
export async function aroundFolders(moves, fn, { asIs = false } = {}) {
  const name = S.project.name, left = () => S.project?.name !== name;   // (another project opened meanwhile: nothing of it touched, #9391)
  const remap = p => moves.reduce((g, [a, b]) => (g.startsWith(`${a}/`) ? b + g.slice(a.length) : g), p);
  const refused = why => Object.assign(new Error(why), { refused: true });
  const inside = [...docsState.docs].filter(d => d.path && moves.some(([a]) => d.path.startsWith(`${a}/`))), reopen = [];
  for (const d of inside) if (!await flushDoc(d)) throw refused(`${d.path} is not saved`);
  if (left()) throw refused('another project was opened');
  for (const d of inside) { reopen.push(d.path); d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  let done = false, failed = null;
  try { done = await fn() !== false; } catch (e) { failed = e; }
  if (!left()) await reloadProject(true, { asIs });
  for (const p of reopen) { const at = done ? remap(p) : p; if (!left() && filesState.fileTree.includes(at)) await openFile(at); }
  if (failed) throw failed;
  return done;
}

/** A folder moved (`dir` → `to`: Rename Folder's; a device's with its board, #7410): its documents
 *  saved, closed and reopened at their new paths, the drawings' links to their HDL following. Whether it was moved: whole, or
 *  taken back, said (#9369); `whole`: part of a command, an Error when it is not. */
export async function moveFolder(dir, to, { whole = false } = {}) {
  const name = S.project.name;
  const remap = p => (p && p.startsWith(`${dir}/`) ? to + p.slice(dir.length) : p);
  const views = filesState.fileTree.filter(f => VIEW_RE.test(f));
  try {
    // (the folder and the links to its files, all or nothing, #9369)
    await aroundFolders([[dir, to]], async () => {
      await allOrNothing(pageStore(), name, async P => {
        // (the bench's devices' files in it, #11753, #11754; a device's folder moved by a command: that command writes its bench)
        const files = whole ? [] : await P.fileTree(name), bench = files.includes(BENCH_PATH) ? benchFollows(await P.readFile(name, BENCH_PATH), files, { from: dir, to }) : null;
        await P.renameFile(name, dir, to);
        if (bench !== null) await P.writeFile(name, BENCH_PATH, bench);
        // synchronized charts / schematics refer to their HDL file by path: follow the move
        for (const v of views) {
          const at = remap(v);
          let d;
          try { d = JSON.parse(await P.readFile(name, at)); } catch { continue; }
          if (d.generatedFile && d.generatedFile.startsWith(`${dir}/`)) {
            d.generatedFile = remap(d.generatedFile);
            await P.writeFile(name, at, drawingText(at, d));
          }
        }
      });
      uiLog(`Folder ${dir} renamed to ${to}.`, 'ok');
    }, { asIs: whole });
    return true;
  } catch (e) {
    if (e.refused && !whole) return false;
    const failed = Object.assign(e, { message: `cannot rename folder ${dir}: ${e.message}` });
    if (whole) throw failed;
    for (const [i, l] of failed.message.split('\n').entries()) uiLog(i ? l : `ERROR: ${l}`, 'err');
    return false;
  }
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

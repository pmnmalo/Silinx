// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Remove of one source or of several (#5720: a selection of the Design pane; one Remove since #7625, Remove from Project and
// Remove and Delete Files… before, #7399). The question names them and offers to keep the files in the project folder (the
// default, as in ISE: Undo or Add to Project brings them back) or to delete them too, as Delete File does (into the
// workspace's .trash where there is one; web/js/history.js records the files deleted, so that Undo writes them back). A
// drawing's HDL file, generated from it, goes with it (#207, #220, #234); the Files view removes the one file. A Library
// module's use at a place (#7625, its row's: a device's listing, a chip on the bench, a device's top) is removed from there
// alone, asked nothing; a Library module leaving the project takes its uses on the bench with it, each named in a warning
// above the question first (core/module-remove.js, as the MCP's remove_from_project); a used Library module asked about
// before (#8231): Make Local Copies at each place that uses it, or Remove (its instances then shown missing), the MCP's in_use. The console says what was removed
// and what was deleted, in the words of the MCP's remove_from_project (core/project-entries.js removedMessage).
import { api } from './api.js';
import { h, dialog, toast } from './ui.js';
import { S, closeDoc, fixMissingTops, projectUndo } from './app.js';
import { appLog, commandError, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { markStale, saveAll } from './processes.js';
import { saveProjectJson, serialOp } from './design.js';
import { deleteEntries, hdlStays, removeFromProject, removedMessage } from '/core/project-entries.js';
import { inBench, inLibrary } from '/core/bench-layout.js';
import { devicesInFolders } from './design-bench.js';
import { deviceDir } from '/core/import-source.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { removal } from './design-removal.js';

export { removal } from './design-removal.js';
import { docsState } from './state-docs.js';

const named = r => (r.hdl ? `'${r.file}' and its HDL file '${r.hdl}'` : `'${r.file}'`);

// the question: null (cancelled), 'keep' or 'delete'; `warnings` the Library modules' uses above it (#7625)
function ask(list, warnings = []) {
  const shown = list.length + list.filter(r => r.hdl).length;
  const many = shown > 1, them = many ? 'them' : 'it';
  const del = many ? 'Remove and Delete Files' : 'Remove and Delete File';
  const trash = !api.standalone || api.keepsTrash;
  const head = list.length === 1 ? `Remove ${named(list[0])} from the project?` : `Remove these ${list.length} sources from the project?\n${list.map(named).join('\n')}`;
  const text = `${head}\n(The ${many ? 'files stay' : 'file stays'} in the project folder: Undo or Add to Project in the Files view brings ${them} back.)\n\n`
    + `${del} ${trash ? `moves ${them} to the workspace's .trash folder` : `deletes ${them} from the disk`}.`;
  return dialog({
    title: 'Remove Source', width: 560,   // (its three buttons on one row, in Portuguese too, #5748)
    body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'),
      h('div', { class: 'msg-text' }, ...warnings.map(w => h('div', { class: 'msg-uses' }, w)), ...(warnings.length ? [h('br')] : []), text)),
    buttons: [{ label: 'Remove from Project', value: 'keep', primary: true }, { label: del, value: 'delete' }, { label: 'Cancel', value: null }],
  });
}

// a used Library module's question (#8231), before the one above: 'copy' (Make Local Copies at each place that uses it),
// 'remove' (its instances then shown missing) or null (Cancel); `used` [[file, warning]]
async function askInUse(used) {
  const [{ inUseQuestion }, { libraryModuleOf }] = await Promise.all([import('/core/library-moves.js'), import('/core/module-remove.js')]);
  return dialog({
    title: 'Remove Source', width: 560,
    body: h('div', { class: 'msg msg-question' }, h('div', { class: 'msg-icon' }, '?'),
      h('div', { class: 'msg-text' }, ...used.map(([f, w]) => h('div', { class: 'msg-uses' }, inUseQuestion(libraryModuleOf(f), w))))),
    buttons: [{ label: 'Make Local Copies', value: 'copy', primary: true }, { label: 'Remove', value: 'remove' }, { label: 'Cancel', value: null }],
  });
}

// (a source's Remove in its menus, #7625: web/js/ui.js's, #7451)
export { removeItems } from './ui.js';

// the project's single device ({ id, top }; null: a multi-device project's), its top the project's (#7625)
// (by what its bench holds, #7925: design-bench.js devicesInFolders)
const singleDevice = () => (devicesInFolders() ? null : { id: deviceDir(S.project), top: S.project.top || null });
// the bench's model (null: none)
async function benchModel() {
  const [{ BENCH_PATH }, { normalizeCircuit }] = await Promise.all([import('/core/bench-doc.js'), import('/core/circuit.js')]);
  try { return normalizeCircuit(JSON.parse(await api.readFile(S.project.name, BENCH_PATH))); } catch { return null; }
}

// the warnings of the Library modules `libs` ({ file }) leaving the project: each one's uses named (#7625; a bench module's
// chips, #7942)
async function usesWarnings(libs) {
  if (!libs.length) return [];
  const [M, D] = await Promise.all([import('/core/module-remove.js'), import('./design-modules.js')]);
  const m = await benchModel(), single = singleDevice(), mineOf = await usesOfFile();
  return libs.map(r => { const mod = M.libraryModuleOf(r.file); return M.usesWarning(mod, M.leavingUses(r.file, D.usesOfModule(mod), m, { single, mine: mineOf(mod, r.file) })); }).filter(Boolean);
}

// which uses are of the module of a file, other places having one of its name (#9242): (module, file) => core/module-names.js usesOf's
async function usesOfFile() {
  const [{ usesOf }, { declaredModules }] = await Promise.all([import('/core/module-names.js'), import('./wizards.js')]);
  const mods = declaredModules();
  return (mod, file) => usesOf(mods, mod, file);
}

// the bench's uses removed (#7625): `jobs` [module, place (null: everywhere), missing: a missing module's references,
// #7940, file: the module's, when it leaves everywhere]; written once, the single device's top unset with it: the console's lines, or null (refused: said)
async function benchUsesRemoved(jobs) {
  const [M, { BENCH_PATH }] = await Promise.all([import('/core/module-remove.js'), import('/core/bench-doc.js')]);
  let m = await benchModel(), changed = false, top = false;
  const lines = [], single = singleDevice();
  const mineOf = await usesOfFile();
  for (const [mod, place, missing, file] of jobs) {
    const r = (missing ? M.removeMissing : M.removeUses)(m, mod, place, { single, mine: file ? mineOf(mod, file) : null });
    if (r.error) { commandError('Remove', r.error); return null; }
    if (r.model) { m = r.model; changed = true; }
    top ||= r.projectTop;
    lines.push(...r.removed.map(u => M.useRemovedLine(mod, u)), ...(missing ? [M.missingRemovedLine(mod)] : []));
  }
  if (changed) {
    const text = JSON.stringify(m, null, 2);
    await api.writeFile(S.project.name, BENCH_PATH, text);
    designState.viewTexts = { ...designState.viewTexts, [BENCH_PATH]: text };
    await (await import('./bench-doc-open.js')).reopenSystemDoc(BENCH_PATH);
  }
  if (top) { S.project.top = ''; await saveProjectJson(); }
  return lines;
}

/** Remove of `sources` ({ file, hdl, use }: removal's; `use` a Library module's place, its row's: 'node:<id>', 'chip:<label>',
 *  removed from there alone; { missing, use }: a missing module's references, at its row's place, else everywhere, asked
 *  nothing, #7940): `how` 'keep' (its files in the project folder) or 'delete' (its files deleted too); none: asked which.
 *  `inUse` (#8231): a used Library module's 'copy' (Make Local Copies first) or 'remove'; none: asked which. */
export async function removeSources(sources, how = null, inUse = null) {
  const lost = sources.filter(r => r.missing), at = sources.filter(r => r.use && !r.missing), list = [];
  // (each file once; a drawing's HDL file chosen too goes with its drawing)
  for (const r of sources.filter(x => !x.use && !x.missing)) if (!list.some(x => x.file === r.file)) list.push({ file: r.file, hdl: r.hdl });
  // (an HDL file that another drawing, which stays, is the source of too: it stays, #12238)
  for (const r of list) if (r.hdl && hdlStays(S.project, r.hdl, list.map(x => x.file), designState.viewTexts ?? {})) r.hdl = null;
  const owned = new Set(list.map(r => r.hdl).filter(Boolean));
  const items = list.filter(r => !owned.has(r.file));
  if (!items.length && !at.length && !lost.length) return;
  // (a Library module's uses on the bench go with it, #7625, a bench module's chips too, #7942)
  const libs = items.filter(r => inLibrary(r.file) || inBench(r.file));
  // (a used Library module asked about first, #8231: Make Local Copies at each place using it, or Remove, its instances
  // then missing; its uses not named again below)
  const libUsed = [];
  for (const r of libs.filter(x => inLibrary(x.file))) { const [w] = await usesWarnings([r]); if (w) libUsed.push([r.file, w]); }
  if (libUsed.length) {
    inUse = inUse === 'copy' || inUse === 'remove' ? inUse : await askInUse(libUsed);
    if (!inUse) return;
  }
  if (items.length) {
    how = how === 'keep' || how === 'delete' ? how : await ask(items, await usesWarnings(libs.filter(r => !libUsed.some(([f]) => f === r.file))));
    if (!how) return;
  }
  if (!await saveAll()) return;
  const { libraryModuleOf } = await import('/core/module-remove.js');
  const place = use => use?.replace(/^\w+:/, '') || null;
  const jobs = [...at.map(r => [libraryModuleOf(r.file), place(r.use)]), ...libs.map(r => [libraryModuleOf(r.file), null, false, r.file]), ...lost.map(r => [r.missing, place(r.use), true])];
  const del = how === 'delete', trash = !api.standalone || api.keepsTrash;
  const paths = items.flatMap(r => [r.file, r.hdl]).filter(Boolean);
  // (its modules' constraints files deleted with them, #8302: each device's <module>.ucf, core/top-constraints.js)
  // (not those of another place's module of the name, #9242)
  const named = del ? (await import('./wizards.js')).declaredModules() : [];
  const pins = del ? (await import('/core/module-names.js')).ownConstraints(named, paths, (await import('/core/top-constraints.js')).moduleConstraintsFiles([...named.filter(m => paths.includes(m.file)).map(m => m.name), ...paths.map(p => designState.viewModule?.[p])], filesState.fileTree || [])) : [];
  for (const d of [...docsState.docs]) {
    if (!paths.some(f => d.path === f || String(d.id || '').endsWith(`:${f}`))) continue;
    if (del) { d.dirty = false; clearTimeout(d._autosave); }
    await closeDoc(d);
  }
  return serialOp(async () => {
    const pj = S.project, failed = new Set(), missing = new Set();   // (missing: not there any more, #9761)
    // (its local copies first, #8231: the whole removal one change, #11672, core/remove-copied.js)
    const copied = inUse === 'copy' && libUsed.length > 0;
    let used;
    if (copied) {
      const [{ removeCopied }, { pageStore, serialDrawings }, { BENCH_PATH }] = await Promise.all([import('/core/remove-copied.js'), import('./page-store.js'), import('/core/bench-doc.js')]);
      let r;
      try { r = await serialDrawings(() => removeCopied(pageStore(), pj.name, { used: libUsed.map(([f]) => f), items, jobs, del, pins })); } catch (e) { commandError('Remove', e.message); await reloadProject(); return; }
      for (const l of r.copies) appLog(l, 'ok');
      used = r.uses;
      if (del) for (const p of [...paths, ...pins].filter(x => !r.deleted.includes(x))) { failed.add(p); missing.add(p); uiLog(`ERROR: cannot delete ${p}: no such file`, 'err'); }
      await reloadProject(false);
      await (await import('./bench-doc-open.js')).reopenSystemDoc(BENCH_PATH);
    // (a Library module's uses on the bench first, #7625: at its place, or everywhere when it leaves the project)
    } else used = jobs.length ? await benchUsesRemoved(jobs) : [];
    if (!used) return;
    if (items.length && !copied) {
      removeFromProject(pj, paths);   // (core/project-entries.js, as the MCP's remove_from_project, #4733)
      if (del) for (const p of paths) deleteEntries(pj, p);
      await saveProjectJson();
    }
    if (del && !copied) {
      await (await import('./page-store.js')).deletingFiles(pj.name, async () => {
        for (const p of [...paths, ...pins]) {
          try { await api.deleteFile(pj.name, p, { trash }); } catch (e) { failed.add(p); if (e.status === 404) missing.add(p); uiLog(`ERROR: cannot delete ${p}: ${e.message}`, 'err'); }
        }
      });
    }
    await reloadProject();
    await fixMissingTops();   // (the top module removed, #253)
    markStale();   // (what was made with it: out of date, its netlist models too, #9827)
    for (const l of used) appLog(l, 'info');
    // (of a file that was not there, its error is said: it is not kept in the project folder)
    for (const r of items.filter(x => !missing.has(x.file))) appLog(removedMessage({ file: r.file, hdl: r.hdl, deleted: del && !failed.has(r.file), trash }), 'info');
    const gone = pins.filter(p => !failed.has(p));
    if (gone.length) appLog((await import('/core/top-constraints.js')).constraintsDeletedMessage(gone, trash), 'info');
    const one = items.length === 1 && items[0];
    const undo = { label: 'Undo', run: () => projectUndo() };
    if (!items.length && lost.length === 1 && !at.length) return toast(`Removed ${lost[0].missing} from the project`, 'info', 10000, undo);
    if (!items.length) return toast(at.length + lost.length === 1 ? `Removed ${libraryModuleOf(at[0].file)} from ${at[0].use.replace(/^\w+:/, '')}` : `Removed ${at.length + lost.length} uses`, 'info', 10000, undo);
    toast(!one ? `Removed ${items.length} sources from the project` : one.hdl ? `Removed ${one.file.split('/').pop()} and ${one.hdl.split('/').pop()} from the project`
      : `Removed ${one.file.split('/').pop()} from the project`, 'info', 10000, undo);
  });
}

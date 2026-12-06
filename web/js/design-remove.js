// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Remove of one source or of several (#5720: a selection of the Design pane; one Remove since #7625, Remove from Project and
// Remove and Delete Files… before, #7399). The question names them and offers to keep the files in the project folder (the
// default, as in ISE: Undo or Add to Project brings them back) or to delete them too, as Delete File does (into the
// workspace's .trash where there is one; web/js/history.js records the files deleted, so that Undo writes them back). A
// drawing's HDL file, generated from it, goes with it (#207, #220, #234); the Files view removes the one file. A Library
// module's use at a place (#7625, its row's: a device's listing, a chip on the bench, a device's top) is removed from there
// alone, asked nothing; a Library module leaving the project takes its uses on the bench with it, each named in a warning
// above the question first (core/module-remove.js, as the MCP's remove_from_project). The console says what was removed
// and what was deleted, in the words of the MCP's remove_from_project (core/project-entries.js removedMessage).
import { api } from './api.js';
import { h, dialog, toast } from './ui.js';
import { S, closeDoc, fixMissingTops, projectUndo } from './app.js';
import { appLog, commandError, uiLog } from './console.js';
import { reloadProject } from './project.js';
import { saveAll } from './processes.js';
import { designOnly } from './design-only.js';
import { saveProjectJson, serialOp } from './design.js';
import { deleteEntries, removeFromProject, removedMessage } from '/core/project-entries.js';
import { HDL_RE } from '/core/file-kinds.js';
import { inLibrary } from '/core/system-layout.js';
import { isSystemProject } from '/core/project-kind.js';
import { deviceDir } from '/core/import-source.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';

/** A source as Remove takes it ({ file, hdl }): with `pair`, a module's (its drawing and the drawing's HDL file together,
 *  whichever of the two `file` is), else the one file. */
export function removal(file, pair = true) {
  const drawing = pair ? designState.hdlToSch?.[file] || (designState.schOwners?.[file] ? file : null) : null;
  const hdl = drawing ? designState.schOwners?.[drawing] : null;
  return hdl ? { file: drawing, hdl } : { file, hdl: null };
}

// (a design project's hidden HDL file, a test bench's: its module named, #3891; a drawing's HDL file never named there)
const shownName = file => (designOnly() && HDL_RE.test(file) && designState.modules?.find(m => m.file === file)?.name) || file;
const named = r => (r.hdl && !designOnly() ? `'${r.file}' and its HDL file '${r.hdl}'` : `'${shownName(r.file)}'`);

// the question: null (cancelled), 'keep' or 'delete'; `warnings` the Library modules' uses above it (#7625)
function ask(list, warnings = []) {
  const shown = list.length + (designOnly() ? 0 : list.filter(r => r.hdl).length);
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

// (a source's Remove in its menus, #7625: web/js/ui.js's, #7451)
export { removeItems } from './ui.js';

// the project's single device ({ id, top }; null: a multi-device project's), its top the project's (#7625)
const singleDevice = () => (isSystemProject(S.project) ? null : { id: deviceDir(S.project), top: S.project.top || null });
// the bench's model (null: none)
async function benchModel() {
  const [{ BENCH_PATH }, { normalizeCircuit }] = await Promise.all([import('/core/system-doc.js'), import('/core/circuit.js')]);
  try { return normalizeCircuit(JSON.parse(await api.readFile(S.project.name, BENCH_PATH))); } catch { return null; }
}

// the warnings of the Library modules `libs` ({ file }) leaving the project: each one's uses named (#7625)
async function usesWarnings(libs) {
  if (!libs.length) return [];
  const [M, D] = await Promise.all([import('/core/module-remove.js'), import('./design-modules.js')]);
  const m = await benchModel(), single = singleDevice();
  return libs.map(r => { const mod = M.libraryModuleOf(r.file); return M.usesWarning(mod, M.moduleRemovalUses(mod, D.usesOfModule(mod), m, { single })); }).filter(Boolean);
}

// the bench's uses removed (#7625): `jobs` [module, place (null: everywhere)]; written once, the single device's top unset
// with it: the console's lines, or null (refused: said)
async function benchUsesRemoved(jobs) {
  const [M, { BENCH_PATH }] = await Promise.all([import('/core/module-remove.js'), import('/core/system-doc.js')]);
  let m = await benchModel(), changed = false, top = false;
  const lines = [], single = singleDevice();
  for (const [mod, place] of jobs) {
    const r = M.removeUses(m, mod, place, { single });
    if (r.error) { commandError('Remove', r.error); return null; }
    if (r.model) { m = r.model; changed = true; }
    top ||= r.projectTop;
    lines.push(...r.removed.map(u => M.useRemovedLine(mod, u)));
  }
  if (changed) {
    const text = JSON.stringify(m, null, 2);
    await api.writeFile(S.project.name, BENCH_PATH, text);
    designState.viewTexts = { ...designState.viewTexts, [BENCH_PATH]: text };
    await (await import('./system-doc-open.js')).reopenSystemDoc(BENCH_PATH);
  }
  if (top) { S.project.top = ''; await saveProjectJson(); }
  return lines;
}

/** Remove of `sources` ({ file, hdl, use }: removal's; `use` a Library module's place, its row's: 'node:<id>', 'chip:<label>',
 *  removed from there alone): `how` 'keep' (its files in the project folder) or 'delete' (its files deleted too); none:
 *  asked which. */
export async function removeSources(sources, how = null) {
  const at = sources.filter(r => r.use), list = [];
  // (each file once; a drawing's HDL file chosen too goes with its drawing)
  for (const r of sources.filter(x => !x.use)) if (!list.some(x => x.file === r.file)) list.push({ file: r.file, hdl: r.hdl });
  const owned = new Set(list.map(r => r.hdl).filter(Boolean));
  const items = list.filter(r => !owned.has(r.file));
  if (!items.length && !at.length) return;
  const libs = items.filter(r => inLibrary(r.file));
  if (items.length) {
    how = how === 'keep' || how === 'delete' ? how : await ask(items, await usesWarnings(libs));
    if (!how) return;
  }
  if (!await saveAll()) return;
  const { libraryModuleOf } = await import('/core/module-remove.js');
  const jobs = [...at.map(r => [libraryModuleOf(r.file), r.use.replace(/^\w+:/, '')]), ...libs.map(r => [libraryModuleOf(r.file), null])];
  const del = how === 'delete', trash = !api.standalone || api.keepsTrash;
  const paths = items.flatMap(r => [r.file, r.hdl]).filter(Boolean);
  for (const d of [...docsState.docs]) {
    if (!paths.some(f => d.path === f || String(d.id || '').endsWith(`:${f}`))) continue;
    if (del) { d.dirty = false; clearTimeout(d._autosave); }
    await closeDoc(d);
  }
  return serialOp(async () => {
    const pj = S.project;
    // (a Library module's uses on the bench first, #7625: at its place, or everywhere when it leaves the project)
    const used = jobs.length ? await benchUsesRemoved(jobs) : [];
    if (!used) return;
    if (items.length) {
      removeFromProject(pj, paths);   // (core/project-entries.js, as the MCP's remove_from_project, #4733)
      if (del) for (const p of paths) deleteEntries(pj, p);
      await saveProjectJson();
    }
    const failed = new Set();
    if (del) {
      for (const p of paths) {
        try { await api.deleteFile(pj.name, p, { trash }); } catch (e) { failed.add(p); uiLog(`ERROR: cannot delete ${p}: ${e.message}`, 'err'); }
      }
    }
    await reloadProject();
    await fixMissingTops();   // (the top module removed, #253)
    for (const l of used) appLog(l, 'info');
    for (const r of items) appLog(removedMessage({ file: shownName(r.file), hdl: designOnly() ? null : r.hdl, deleted: del && !failed.has(r.file), trash }), 'info');
    const one = items.length === 1 && items[0];
    const undo = { label: 'Undo', run: () => projectUndo() };
    if (!items.length) return toast(at.length === 1 ? `Removed ${libraryModuleOf(at[0].file)} from ${at[0].use.replace(/^\w+:/, '')}` : `Removed ${at.length} uses`, 'info', 10000, undo);
    toast(!one ? `Removed ${items.length} sources from the project` : one.hdl && !designOnly() ? `Removed ${one.file.split('/').pop()} and ${one.hdl.split('/').pop()} from the project`
      : `Removed ${shownName(one.file).split('/').pop()} from the project`, 'info', 10000, undo);
  });
}

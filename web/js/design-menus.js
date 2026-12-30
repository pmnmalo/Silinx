// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Design pane's context menus (#7198: out of web/js/design.js, as they were, loaded when one opens): a module's, a
// file's (the Files page's too), the project's; Add to Project… (its dialog), Delete File.
import { api } from './api.js';
import { h, confirmDlg, dialog, popupMenu, removeItems } from './ui.js';   // (removeItems: its one Remove, #7625)
import * as wiz from './wizards.js';
import { S, addToProject, closeDoc, fixMissingTops, openFile } from './app.js';
import { commandInfo, log, uiLog } from './console.js';
import { closeProject, reloadProject } from './project.js';
import { checkUcfFile } from './implement.js';
import { convertToAsm, convertToFsm, convertToSchematic, drawingCommands, viewContextMenu } from './drawings.js';
import { checkFileSyntax, checkSyntax, markStale, saveAll } from './processes.js';
import { openSchematic, runSimulation } from './viewers.js';
import { renameDialog } from './rename.js';
import { gitMenuItems, gitStartItems, hasGit } from './git.js';
import { noDevice } from '/core/project-devices.js';
import { editorItem, projectEditorItem } from './open-editor.js';
import { addedMessage } from '/core/project-entries.js';
import { deletingFiles } from './page-store.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';
import { devicesInFolders, systemTop, shownSystem } from './design-bench.js';
import { checkItem } from './device-menu.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { inCpuNode } from '/core/drawing-code.js';
import { CONSTRAINTS_FILE } from '/core/flow-files.js';
import { following } from './collab-state.js';
import { filesPageItems, openModuleSource, removeFile, removeModule, saveProjectJson, serialOp, setTop, topMenuItem, viewOfModule } from './design.js';
const removeSources = (...a) => import('./design-remove.js').then(m => m.removeSources(...a));   // (loaded when used, #8302)
import { inLibrary } from '/core/bench-layout.js';
import { BENCH, LIBRARY, movePlaces, placeOfFile, placeText } from '/core/module-places.js';
import { deviceDir } from '/core/import-source.js';
import { twinPlace } from './place-modules.js';
import { VIEW_RE as VIEW_FILE } from '/core/drawing-kinds.js';

// the commands of a module's own drawing (its view, not a block of a drawing's HDL), or none
function ownDrawingCommands(mod, file) {
  const v = VIEW_FILE.test(file) ? file : viewOfModule(mod, file);   // (a drawing of the bench its module's file, #8219)
  return v ? drawingCommands(v) : [];
}
export function moduleContextMenu(e, mod, file) {
  const isSimView = designState.view === 'sim';
  const device = twinPlace(mod, file);   // (its place, another having one of its name, #11301: null, its name says which)
  popupMenu([
    topMenuItem(mod, () => setTop(mod, false, null, file), file),
    // (what a double-click opens: its drawing, else its HDL, #2872)
    { label: 'Open', action: () => openModuleSource(mod, file) },
    // (its HDL or C in the user's editor, #4017: not a drawing's, which the drawing makes)
    designState.hdlToSch?.[file] || VIEW_FILE.test(file) ? null : editorItem(file),
    { label: 'Rename…', action: () => renameDialog(file, mod) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (a copy of its module, #5862)
    // (the moves between the two scopes, #7430: a device's or the bench's module into the Library; a Library module's use
    // by a device a copy of its own)
    ...scopeMoves(e, mod, designState.hdlToSch?.[file] || file),
    // (a drawing's HDL made a source of its own, #7193: web/js/eject-ui.js)
    designState.hdlToSch?.[file] ? { label: 'Eject', action: () => import('./eject-ui.js').then(m => m.ejectFile(file)) } : null,
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    { label: 'Check Syntax', action: () => checkSyntax(mod, isSimView, { device }) },
    isSimView ? null : { label: 'Check for a Chip', action: () => import('./chip-check.js').then(m => m.checkForChip(mod, null, device)) },   // (what a chip's flow refuses, #11127)
    { label: 'View RTL Schematic', action: () => openSchematic(mod, { device }) },
    // (its symbol in the schematics, the Symbol Editor's: its pins' order and sides, #3755)
    { label: 'Edit Symbol', action: () => import('./symbol-doc.js').then(m => m.editSymbol(mod, file)) },
    // (its equivalence with a reference module, #3177: the Silinx interface's way to it, the ISE style's Processes too)
    { label: 'Verify Equivalence…', action: () => import('./verify.js').then(m => m.verifyProcess(mod, { device })) },
    { label: 'Verify Assertions…', action: () => import('./verify.js').then(m => m.assertProcess(mod, { device })) },
    // (its test benches on the Test page, New; not here)
    // a plain HDL module can be drawn (the drawing then its base); a drawing's module has the drawing's commands
    // (#2872: here, on its name and on every badge alike); a block of a drawing's HDL (#175: its file is the
    // drawing's) neither
    ...(designState.hdlToSch?.[file] || VIEW_FILE.test(file) ? ownDrawingCommands(mod, file) : [
      { label: 'Convert to Schematic (editable)…', action: () => convertToSchematic(mod, file) },
      { label: 'Convert to State Machine (ASM)…', action: () => convertToAsm(mod, file) },
      { label: 'Convert to State Diagram (FSM)…', action: () => convertToFsm(mod, file) },
    ]),
    isSimView ? { label: 'Simulate Behavioral Model', action: () => runSimulation(mod, undefined, { device }) } : null,
    // (no Share Module… since #5897: Share Project… chooses the module and the view in its window)
    '-',
    { label: 'Add Source…', action: () => wiz.newSourceWizard() },   // (New Source and Import Source in one, #6417)
    '-',
    // (its file's versions, #6529: a drawn module's are its drawing's, its HDL made from it)
    versionsItem(designState.hdlToSch?.[file] || file),
    { label: 'Source Properties…', action: () => wiz.sourceProperties(file) },
  ].filter(Boolean), e.clientX, e.clientY);
}
/** A missing module's row's menu (#7940: the project refers to `mod`, its source gone): its Remove, its references taken
 *  away at its row's place (a chip of the bench, a device's top or listing), none on an instance in another module (that
 *  module's code); Add Source…. */
export function missingContextMenu(e, mod) {
  popupMenu([
    ...removeItems((how, use) => removeSources([{ missing: mod, use }]), e),
    { label: 'Add Source…', action: () => wiz.newSourceWizard() },
  ], e.clientX, e.clientY);
}
/** A microcontroller's drawing's row's menu (#7803): its drawing's, with its module's moves, Move to ▸ and Move to Library,
 *  as an FPGA's module's; a Library drawing's it lists its Make Local Copy (#11279) (`mod` its module's name, as the moves know it: its file's). */
export const cpuDrawingMenu = (e, file, mod) => viewContextMenu(e, file, scopeMoves(e, mod, file));
// a module's moves (#7430, #7603): Move to ▸ the project's other places, each device and the bench (core/module-places.js),
// beside Move to Library, the Library's (not a design project's); Make Local Copy, a Library module's, for the device whose
// branch its row is in, else for one of the devices chosen
function scopeMoves(e, mod, src) {
  if (noDevice(S.project)) return [];
  const moves = () => import('./library-moves-ui.js');
  let bench = null;
  try { bench = JSON.parse(designState.viewTexts?.[BENCH_PATH] ?? 'null'); } catch { /* none */ }
  const places = movePlaces(S.project, bench, placeOfFile(src)).filter(p => p.id !== LIBRARY).map(p => ({ label: p.label, raw: p.id !== BENCH, command: `Move to ${placeText(p.id)}`,
    action: () => moves().then(m => m.moveModuleCmd(mod, p.id, placeOfFile(src))) }));
  const out = [{ label: 'Move to', submenu: places }];
  if (!inLibrary(src)) return [...out, { label: 'Move to Library', action: () => moves().then(m => m.moveToLibraryCmd(mod, placeOfFile(src))) }];
  // (a chip of it on the bench: the bench's own copy, its chips retargeted, #7736)
  if (e?.target?.closest?.('.row')?.dataset.key?.startsWith('m:chip:')) return [...out, { label: 'Make Local Copy', action: () => moves().then(m => m.makeLocalCopyCmd(mod, 'bench')) }];
  const node = deviceOfRow(e?.target);
  if (node) return [...out, { label: 'Make Local Copy', action: () => moves().then(m => m.makeLocalCopyCmd(mod, node)) }];
  const devices = [...new Set((filesState.fileTree || []).map(f => f.split('/')).filter(s => s.length > 1 && !/^(src|sim|constraints|lib|labs|build)$/i.test(s[0])).map(s => s[0]))].sort();
  return devices.length ? [...out, { label: 'Make Local Copy', submenu: devices.map(d => ({ label: d, raw: true, action: () => moves().then(m => m.makeLocalCopyCmd(mod, d)) })) }] : out;
}
/** The device whose branch of the Design pane's tree the element `el` is in: a System's node's id, a single device's folder;
 *  null (the Library's row, the project's): a Library module's Make Local Copy (#7430) and its Set / Unset as Top Module
 *  (#8228) are that device's. */
export function deviceOfRow(el) {
  for (let li = el?.closest?.('li'); li; li = li.parentElement?.closest('li')) {
    const key = li.querySelector(':scope > .row')?.dataset.key ?? '';
    if (key === 'library') return null;
    if (key.startsWith('node:')) return key.split(':').pop();
    if (key === 'device') return deviceDir(S.project);
  }
  return null;
}

// a source's Versions… (#6529): the versions that changed its file (none on a follower's page: the owner keeps them)
const versionsItem = file => (following() ? null : { label: 'Versions…', action: () => import('./versions.js').then(m => m.fileVersionsDialog(file)) });
// a file the user's editor opens as text (#4017): not a drawing, a symbol, an image
const textFile = file => !/\.(json|png|jpe?g|gif|bmp|svg|pdf|zip|bit|bin|wcfg|xise)$/i.test(file);
/** A file's menu (`files`: the Files page's, its Add to Project… and Add Copy to Project… too, #5939; `mod`: its module, one
 *  another place has one of too, #9242: its Set / Unset as Top Module and its moves). */
export function fileContextMenu(e, file, { files = false, open = null, mod = null } = {}) {
  if (!filesState.fileTree.includes(file)) {   // a file of the folder that is not in the project
    popupMenu([
      { label: 'Add to Project', action: () => addToProject(file).then(added => added !== false && uiLog(addedMessage(file, added), 'ok')) },
      { label: 'Open', action: () => openFile(file) },
      textFile(file) ? editorItem(file) : null,
      '-',
      { label: 'Delete File…', action: () => deleteFile(file) },
      ...(files ? filesPageItems({ free: false }) : []),
    ].filter(Boolean), e.clientX, e.clientY);
    return;
  }
  popupMenu([
    mod ? topMenuItem(mod, () => setTop(mod, false, null, file), file) : null,
    // (a constraints file's row in the Design pane: opened in I/O Pin Planning, #8069)
    { label: open ? 'Open in I/O Pin Planning' : 'Open', action: () => (open ? open() : openFile(file)) },
    textFile(file) ? editorItem(file) : null,   // (#4017)
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862)
    ...(mod ? scopeMoves(e, mod, designState.hdlToSch?.[file] || file) : []),
    ...removeItems((how) => removeFile(file, how)),   // (after Duplicate, #5897)
    // (a microcontroller's program source: its node's program, its top, #7197)
    devicesInFolders() && /\.(ino|c|cpp|s|asm|py)$/i.test(file) && inCpuNode(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} })(file) === true
      ? { label: 'Set as Top Module', action: async () => (await import('./bench-top-ui.js')).makeNodeTop(null, file) } : null,
    /\.(vhdl?|v|sv|c)$/i.test(file) ? { label: 'Check Syntax', action: () => checkFileSyntax(file) } : null,   // (.c: Silinx HLS, #1524)
    CONSTRAINTS_FILE.test(file) ? { label: 'Check Syntax', action: () => checkUcfFile(file) } : null,
    // (no Delete File… of its own: Remove above, its question deleting the files too, #7399, #7625)
    versionsItem(file),   // (#6529)
    { label: 'Source Properties…', action: () => wiz.sourceProperties(file), disabled: !S.project.files.some(f => f.path === file) && designState.viewTexts?.[file] === undefined },
    ...(files ? filesPageItems() : []),
  ].filter(Boolean), e.clientX, e.clientY);
}
// Delete File…: out of the project if it was in it, and off the project folder (#1215; Remove from Project keeps the
// file in the project folder): into the workspace's .trash, from where it can be moved back (#3364), or, in a browser's
// storage, which has no .trash, deleted for good
async function deleteFile(file) {
  const trash = !api.standalone || api.keepsTrash;
  if (!await confirmDlg('Delete File', trash ? `Delete '${file}'?\n(It is moved to the workspace's .trash folder, from where you can move it back. Remove from Project keeps the file in the project folder.)`
    : `Delete '${file}' from the disk?\n(It cannot be undone: Remove from Project keeps the file in the project folder.)`)) return;
  if (!await saveAll()) return;
  for (const d of [...docsState.docs]) if (d.path === file || String(d.id || '').endsWith(`:${file}`)) { d.dirty = false; clearTimeout(d._autosave); await closeDoc(d); }
  return serialOp(async () => {
    const pj = S.project;
    pj.files = pj.files.filter(x => x.path !== file);
    if (pj.constraints === file) pj.constraints = '';
    pj.excluded = (pj.excluded || []).filter(f => f !== file);
    await saveProjectJson();
    try {
      const r = await deletingFiles(pj.name, () => api.deleteFile(pj.name, file, { trash }));
      log(r?.trashed ? `${file} deleted (moved to the workspace's .trash folder: ${r.trashed}).` : `${file} deleted.`, 'ok');
    } catch (e) { uiLog(`ERROR: cannot delete ${file}: ${e.message}`, 'err'); }
    await reloadProject();
    await fixMissingTops();
    markStale();   // (as Remove, #9827)
  });
}
/** Add to Project…: the files of the project folder that are not in the project, chosen and added (#1214). */
export async function addFromFolderDialog() {
  if (!S.project) return;
  const listed = new Set(filesState.fileTree);
  const free = (filesState.diskTree || []).filter(f => !listed.has(f)).sort((a, b) => a.localeCompare(b));
  if (!free.length) return commandInfo('Add to Project', 'Every file of the project folder is in the project.');
  const boxes = free.map(f => h('input', { type: 'checkbox', value: f }));
  const r = await dialog({
    title: 'Add to Project', width: 480,
    body: h('div', {}, h('div', { class: 'hint' }, 'The files of the project folder that are not in the project:'),
      h('div', { class: 'add-free-list' }, ...free.map((f, i) => h('label', { style: { display: 'block' } }, boxes[i], ` ${f}`)))),
    buttons: [{ label: 'OK', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  if (!r) return;
  for (const b of boxes.filter(x => x.checked)) {
    const added = await addToProject(b.value);
    if (added !== false) uiLog(addedMessage(b.value, added), 'ok');
  }
}
/** The project's row's menu (the Tasks interface's hierarchies' too, #5878: `extra`, the task's own items, first). */
export function projectContextMenu(e, extra = []) {
  popupMenu([
    ...extra, ...(extra.length ? ['-'] : []),
    // (a bench with no device's Try it: its circuit run, #8129; a bench of devices' its own processes', `extra`)
    noDevice(S.project) && !extra.some(x => x?.label === 'Try it') ? { label: 'Try it', action: () => import('./circuit-try-bench.js').then(m => m.runCircuitBench()) } : null,
    // (the bench of a project with no device: its circuit's own command, its row being the project's, #3901)
    noDevice(S.project) && filesState.fileTree?.includes(BENCH_PATH) ? drawingCommands(BENCH_PATH)[0] : null,
    { label: 'Add Source…', action: () => wiz.newSourceWizard() },   // (New Source and Import Source in one, #6417)
    projectEditorItem(),   // (its folder in the user's editor, #4017)
    // (Check Design: the top's Check Syntax; a multi-device project's Check Bench; under the tree before, #5939)
    // (the bench's Check Bench once: its own processes' before it, #7567)
    extra.some(x => x?.label === 'Check Bench') ? null : checkItem({ system: systemTop() ? shownSystem()?.file : null }),
    '-',
    // (the project's own properties, its name and mode, #6808: Design Properties are its device's, on the device's row)
    { label: 'Project Properties…', action: () => import('./project-properties.js').then(m => m.projectPropertiesDialog()) },
    { label: 'Share Project…', action: () => import('./share-how.js').then(m => m.shareDialog()) },   // (a copy, #2826, or live, #3479: chosen in its window, #3698)
    // (the project's versions, #6529: the ISE style's Project menu's before, #5740)
    { label: 'Save Version…', action: () => import('./versions.js').then(m => m.saveVersionDialog()) },
    { label: 'Versions…', action: () => import('./versions.js').then(m => m.versionsDialog()) },
    // (Store Project in a GitHub Repository…, Sign in with GitHub…: where they apply, before the Git submenu that has them too, #3534)
    ...gitStartItems().map(({ label, action }) => ({ label, action })),
    // (git, the server editions: here in both interfaces, the Silinx one having no File menu, #3195)
    hasGit() ? { label: 'Git', submenu: gitMenuItems() } : null,
    '-',
    { label: 'Rename Project…', action: () => import('./project-rename.js').then(m => m.renameProjectDialog()) },   // (#4641)
    { label: 'Close Project', action: () => closeProject() },   // (#1300)
  ].filter(Boolean), e.clientX, e.clientY);
}

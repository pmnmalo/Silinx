// The drawings and their HDL files (#405: out of app.js): ASM charts, truth tables, state diagrams, Petri nets
// and schematics opened in their editors, each kept in sync with the HDL module it is the base of; the views of an
// HDL file (schematic, ASM chart), the conversions between them, and a drawing whose HDL file name is taken.
import { api } from './api.js';
import { h, confirmDlg, popupMenu, removeItems } from './ui.js';   // (removeItems: its one Remove, #7625)
import { elaborate } from '/core/compile.js';
import { viewHdl, drawnHdlPath, drawnHdlClash, modelLanguage, whyNotMade } from '/core/view-hdl.js';
import { drawingChoice, modelLanguageId, withProjectStandard } from '/core/preferred-language.js';
import { inCpuNode } from '/core/drawing-code.js';
import { deviceViews } from '/core/source-types.js';
import { benchDrawingOf, fileDevices, shownSystem } from './design-bench.js';
import { oneDevice, severalDevices, systemOnBench, ownBench as isOwnBench } from '/core/project-devices.js';
import { partRefusal, benchPlace } from '/core/mode-parts.js';
import { subCircuitRefusal, benchModule } from '/core/bench-flatten.js';
import { readBenchModel, BENCH_PATH } from '/core/bench-doc.js';
import { deviceDir } from '/core/import-source.js';
import { modulesFromLibrary } from '/core/schdoc.js';
import { setModuleParts, partDefOf, setInstanceDefs } from '/core/circuit-parts.js';
import { moduleParts } from '/core/circuit-modules.js';
import { docsState } from './state-docs.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { loadTranslator, needsTranslator } from '/core/translate-lazy.js';   // (#10009)
import { circuitChipsOf } from '/core/circuit-check.js';
import { S, activateDoc, closeDocByPath, compileProject, findDoc, flushDoc, hdlInProject, moduleInfo, openDoc,
  openFile, setDirty } from './app.js';
import { changedMeanwhile, textTag, NO_FILE } from '/core/text-tag.js';
import { appLog, commandError, commandWarning, dropRun, log, logError, logWarning, uiLog } from './console.js';
import { newerDrawing, olderDrawing } from '/core/doc-format.js';
import { getNotation } from './notation.js';
import { editorProblems } from './editor-problems.js';
import { t } from './i18n.js';
import { schMessage } from './sch-messages.js';
import { reloadProject } from './project.js';
import { markStale, saveAll } from './processes.js';
import { openModuleSource, removeModule, renderHierarchy, saveProjectJson, setTop, topMenuItem } from './design.js';
import { renameDialog } from './rename.js';
import { pageStore, serialDrawings } from './page-store.js';
import {
  openTt, openTtSchematic, ttContextMenu, ttFromHdl
} from './drawings-tt.js';
export {
  openTt, openTtSchematic, ttContextMenu
};
import { openPetriFsm } from './petri-fsm-doc.js';
import { openCircuitSchematic, refreshCircuitSchematic } from './drawings-circ-sch.js';
import { openFsmSchematic, refreshFsmSchematic } from './drawings-fsm-sch.js';
export { openCircuitSchematic, openFsmSchematic };
import { following, followNotice, editsDrawingHere } from './collab-state.js';
import { phoneOnly } from './phone-readonly.js';
import { ucfPort } from '/core/board-constraints.js';
import { syncState } from './state-sync.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
export { openPetriFsm };
// a project followed (#3181): its drawings read only, the follower's notice at the end of their toolbar; but those an
// editor's link edits live (#3183, `path`: collab-drawing.js binds them)
// (its Try it there, a schematic's too: the owner's followed, or the follower's own, #4244)
// a drawing a newer Silinx saved (#4756, core/doc-format.js): read only too, its notice at the end of its toolbar and
// why in the console's warnings, so that it is not saved in the older format, losing what that Silinx added
// (on a phone, #5121: read only, its Try it kept, the phone's notice; a newer Silinx's notice first)
// a drawing's signal renamed everywhere from its Properties: one project command (#7644, web/js/signal-rename-ui.js)
const renameSignalOf = (path, from, to) => import('./signal-rename-ui.js').then((r) => r.renameSignalCommand(path, from, to));
const followOnly = (path = null, model = null) => {
  if (following() && !(path && editsDrawingHere(path))) return { readOnly: true, simulate: true, banner: followNotice() };
  return { ...phoneOnly(), ...newerOnly(path, model) };
};
export function newerOnly(path, model) {
  const n = path && newerDrawing(path, model);
  // (one in an older format, #5906: read in the new one, said; written so on its next save, a version kept first)
  const older = !n && path && olderDrawing(path, model);
  if (older) appLog(older, 'info');
  if (!n) return {};
  logWarning(n.message);
  return { readOnly: true, simulate: true, banner: h('span', { class: 'gen-banner read-only', 'data-newer-notice': '' }, 'Read-only, saved by a newer Silinx') };
}

// (a drawing's save, over the text its editor had only, else which to keep asked, #9329)
const saveDrawing = async (...a) => (await import('./docs-written.js')).saveText(...a);
const savedClean = async (d, ...a) => { const ok = await saveDrawing(d, ...a); if (ok) setDirty(d, false); return ok; };

// ---- ASM
export async function openAsm(path) {
  const id = `asm:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  let model, text;
  const pj = S.project.name;
  try { model = JSON.parse(text = await api.readFile(pj, path)); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  const { mountAsmEditor } = await import('./asm-editor.js');
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its drawing (#1231)
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'asm',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      // (its problems in the console's Errors and Warnings, a click selecting the box, #2730)
      // (a new, empty chart: no error until it is drawn or validated, #7540)
      const problems = editorProblems({ file: path, tool: 'ASM', goto: (x) => { activateDoc(d); if (x.nodeId) ed.focusNode(x.nodeId); }, inLanguage: true,
        empty: () => !((d.asmEditor?.getModel?.() ?? model).nodes ?? []).some((n) => n.type === 'state') });   // (its parser's errors in Portuguese, #5196)
      const ed = mountAsmEditor(host, {
        model, ...followOnly(path, model),
        onChange: () => setDirty(d, true),
        onProblems: (diags) => problems.set(diags),
        onValidate: (diags) => problems.log(diags),
        onMessage: (text) => log(`${path.split('/').pop()}: ${t(text)}`, 'info'),
        renameSignal: (from, to) => renameSignalOf(path, from, to),
        onVerify: (m) => import('./verify-props.js').then(v => v.propertyProcess(m)),
      });
      d.asmEditor = ed; d.had = text;
      return {
        save: async (opts) => {
          if (!await savedClean(d, path, JSON.stringify(ed.getModel(), null, 2), opts)) return { refused: true };
          syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
        },
        destroy: () => { problems.clear(); ed.destroy?.(); },
      };
    },
  });
}

// ---- ASM chart -> HDL synchronization (the chart is the base: its HDL file is read-only, #1176)
// The HDL files a drawing could not generate again (it has errors, #303): syncState.staleHdl[file] = { from, why }.
// Check Syntax (and so the simulation and the implementation) stops on them: they no longer say what the
// drawing does (a schematic net with two drivers, its HDL as it was before)
export function staleHdl(target, from, why, notLoaded = false) { (syncState.staleHdl ||= {})[target] = { from, why, ...(notLoaded ? { notLoaded } : {}) }; }
export function freshHdl(target) { if (syncState.staleHdl) delete syncState.staleHdl[target]; }
// (its warnings, a run of their own: in the Warnings tab until the HDL file is made again, then dropped, the Console's
// lines kept, #5008; an editor's save of an unfinished drawing no longer leaves "not updated" listed once it is done)
const syncRun = (target) => `HDL of ${target}`;

// A drawing's HDL file made again from it as its editor saves it (#4750): core/drawing-sync.js syncDrawing, the MCP
// server's, with its messages; a drawing in another language than its file's gets its HDL file in that language, the
// other one removed (#220, #1477). Its outcome where the user works: the HDL file's text and its editor, its banner and
// the drawing's link (out of sync, and why), Check Syntax's stale files, the console (each reason once). In the drawings'
// queue (page-store.js). Returns syncDrawing's result (null: a drawing with no HDL file in the project).
export function syncDrawingHdl(path) {
  return serialDrawings(async () => {
    const { syncDrawing } = await import('/core/drawing-sync.js');
    const r = await syncDrawing(pageStore(), S.project.name, path, viewKind(path) === 'sch' ? await schModules() : null);
    if (!r) return null;
    const { target } = r;
    const relink = () => drawingEditor(path)?.refreshLink?.();
    syncState.outOfSync ||= {};
    if (r.removed) {
      closeDocByPath(r.removed);
      linkOpenEditor(path, target);
      for (const m of r.messages) log(m, 'info');
      await reloadProject(false);
      markStale();
      relink();
      return r;
    }
    if (r.stale) {
      const why = r.notLoaded ? r.stale : `the ${STALE_NOUN[viewKind(path)]} has errors: ${r.stale}`;
      if (syncState.outOfSync[target] !== why) for (const m of r.messages) log(m, 'warn', { run: syncRun(target) });
      syncState.outOfSync[target] = why;
      staleHdl(target, path, r.notLoaded ? r.stale : `it has errors: ${r.stale}`, r.notLoaded);
      findDoc(`sch:${path}`)?.schEditor?.check();
      refreshSyncBanner(target);
      relink();
      return r;
    }
    // (its HDL not made in the drawing's language: that file there already)
    if (!r.written && r.messages.length) { for (const m of r.messages) log(m, 'warn'); return r; }
    freshHdl(target);
    dropRun(syncRun(target));
    if (syncState.outOfSync[target]) { delete syncState.outOfSync[target]; refreshSyncBanner(target); relink(); }
    if (!r.written) return r;
    const text = await api.readFile(S.project.name, target);
    const src = designState.sources.find(x => x.path === target); if (src) src.text = text;
    refreshOpenEditor(target, text);
    if (needsTranslator(Object.keys(designState.viewTexts || {}))) await loadTranslator(); compileProject(); renderHierarchy(); markStale();
    return r;
  });
}
// (what its HDL editor's banner and its link call it)
const STALE_NOUN = { sch: 'schematic', asm: 'ASM chart', tt: 'truth table', fsm: 'state diagram', pn: 'Petri net', circ: 'circuit', regs: 'register map' };
// a drawing's editor, when it is open
function drawingEditor(path) {
  const d = findDoc(`${viewKind(path)}:${path}`);
  return d?.schEditor || d?.asmEditor || d?.ttEditor || d?.fsmEditor || d?.petriEditor || d?.circuitEditor || d?.regsEditor || null;
}

async function asmFromHdlFile(hdlPath, opts = {}) {
  let mod;
  try { mod = await import('/core/asm-from-hdl.js'); } catch { throw new Error('HDL to state machine conversion is not available in this version'); }
  const text = designState.sources.find(x => x.path === hdlPath)?.text ?? await api.readFile(S.project.name, hdlPath);
  // (the conditions it writes in the Settings' Boolean notation, #3915)
  return mod.asmFromHdl(text, { path: hdlPath, lang: /\.v$/i.test(hdlPath) ? 'verilog' : 'vhdl', notation: getNotation(), ...opts });
}

// HDL module -> ASM chart, linked to the HDL file (the chart becomes the base).
export async function convertToAsm(mod) {
  const info = moduleInfo(mod);
  if (!info) return;
  if (!await saveAll()) return;
  let r;
  try { r = await asmFromHdlFile(info.file, { module: mod }); }
  catch (e) { commandError('Convert to State Machine', `'${mod}' cannot be shown as an ASM chart: ${e.message}`); return; }
  const dir = info.file.includes('/') ? info.file.replace(/\/[^/]*$/, '') : 'src';
  const target = `${dir}/${mod}.asm.json`;
  if (filesState.fileTree.includes(target) && !await confirmDlg('Convert to State Machine', `${target} already exists. Overwrite it?`)) return;
  const model = withProjectStandard(S.project, { ...r.model, generatedFile: info.file });
  await api.writeFile(S.project.name, target, JSON.stringify(model, null, 2));
  uiLog(`'${mod}' converted to the ASM chart ${target}; it stays in sync with ${info.file}.`, 'ok');
  for (const w of r.warnings || []) uiLog(`WARNING: ${target}: ${w}`, 'warn');
  await reloadProject(false);
  openAsm(target);
}

export function asmContextMenu(e, file, moves = []) {
  popupMenu([
    { label: 'Open', action: () => openAsm(file) },
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862; a microcontroller's drawing's moves after it, #7803)
    ...moves,
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    { label: 'Convert to State Diagram (FSM)…', action: () => asmToFsmDiagram(file) },
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}

// ---- state diagrams (.fsm.json): bubble diagram -> HDL module, synchronized like ASM charts
// The generated module is linked by generatedFile: every change of the diagram rewrites it (its HDL
// file is read-only, #1176); a diagram with errors leaves it as it was, and the HDL editor and the
// diagram show the out-of-sync banner with the reason. Editor: fsm-editor.js; model, tables, HDL: core/fsm.js.
export async function openFsm(path) {
  const id = `fsm:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  let model, text;
  const pj = S.project.name;
  try { model = JSON.parse(text = await api.readFile(pj, path)); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  const { mountFsmEditor } = await import('./fsm-editor.js');
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its drawing (#1231)
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'fsm',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      // (its problems in the console's Errors and Warnings, a click selecting the state or the transition, #2737)
      // (in the interface's language, as the panel had them, again when it changes: the console shows a message as given)
      // (a new, empty diagram: no error until it is drawn or checked, #7540)
      const problems = editorProblems({ file: path, tool: 'FSM', what: 'Check State Diagram', goto: (x) => { activateDoc(d); ed.focus(x); }, inLanguage: true,
        empty: () => !((d.fsmEditor?.getModel?.() ?? model).states ?? []).length });
      const ed = mountFsmEditor(host, {
        model, ...followOnly(path, model),
        onChange: () => { setDirty(d, true); refreshFsmSchematic(path, ed.getModel()); },   // (its schematic, when open, follows: #4910)
        linkInfo: () => { const f = designState.schOwners?.[path]; return f ? { file: f, why: syncState.outOfSync?.[f] } : null; },
        onOpenFile: f => openFile(f),
        onTruthTables: () => fsmTruthTables(path),
        onToAsm: () => fsmToAsmChart(path),
        renameSignal: (from, to) => renameSignalOf(path, from, to),   // (its Properties' signal renamed everywhere, #7644)
        onVerify: (m) => import('./verify-props.js').then(v => v.propertyProcess(m)),
        onMessage: msg => log(`WARNING: ${path}: ${t(msg)} ${t('(not applied)')}`, 'warn'),   // (in the page's language, #5164)
        onProblems: (diags) => problems.set(diags),
        onCheck: (diags) => problems.log(diags),   // (Check: in the Console too, #2803)
      });
      d.fsmEditor = ed; d.had = text;
      return {
        save: async (opts) => {
          if (!await savedClean(d, path, JSON.stringify(ed.getModel(), null, 2), opts)) return { refused: true };
          syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
        },
        destroy: () => { problems.clear(); ed.destroy?.(); },
      };
    },
  });
}
const fsmModel = async path => { const d = findDoc(`fsm:${path}`); if (d?.fsmEditor) { await flushDoc(d); return d.fsmEditor.getModel(); } return JSON.parse(await api.readFile(S.project.name, path)); };
const fsmDir = p => (p.includes('/') ? p.replace(/\/[^/]*$/, '') : 'src');
/** A file name `${dir}/${base}${ext}` (and module name) not used yet in the project. */
function freeName(dir, base, ext) {
  let name = base, k = 1;
  // (a circuit's ICs' modules taken too, #4216)
  while (filesState.fileTree.includes(`${dir}/${name}${ext}`) || designState.modules.some(x => x.name.toLowerCase() === name.toLowerCase()) || designState.partModules?.has(name.toLowerCase())) name = `${base}${++k}`;
  return name;
}

// the state diagram `old` made again from its HDL module: { model, warnings }; throws why it cannot be
async function fsmFromHdlFile(hdlPath, old) {
  const mods = designState.modules.filter(m => m.file === hdlPath && m.kind !== 'package');
  const mod = mods.find(m => m.name.toLowerCase() === String(old.name || '').toLowerCase()) || mods[0];
  if (!mod) throw new Error(`${hdlPath.split('/').pop()} has no module`);
  const { fsmFromHdl, normalizeFsm } = await import('/core/fsm.js');
  const text = designState.sources.find(x => x.path === hdlPath)?.text ?? await api.readFile(S.project.name, hdlPath);
  let r;
  try { r = fsmFromHdl(text, { path: hdlPath, module: mod.name, lang: /\.v$/i.test(hdlPath) ? 'verilog' : 'vhdl', previous: old, notation: getNotation() }); }
  catch (e) { throw new Error(`the diagram cannot show it: ${e.message}`); }
  return { model: normalizeFsm({ ...r.model, generatedFile: hdlPath }), warnings: r.warnings };
}

// HDL module -> state diagram, linked to the HDL file (the diagram becomes the base)
export async function convertToFsm(mod) {
  const info = moduleInfo(mod);
  if (!info) return;
  if (!await saveAll()) return;
  const { fsmFromHdl } = await import('/core/fsm.js');
  const text = designState.sources.find(x => x.path === info.file)?.text ?? await api.readFile(S.project.name, info.file);
  let r;
  try { r = fsmFromHdl(text, { path: info.file, module: mod, lang: info.lang, notation: getNotation() }); }
  catch (e) { commandError('Convert to State Diagram', `'${mod}' cannot be shown as a state diagram: ${e.message}`); return; }
  const target = `${fsmDir(info.file)}/${mod}.fsm.json`;
  if (filesState.fileTree.includes(target) && !await confirmDlg('Convert to State Diagram', `${target} already exists. Overwrite it?`)) return;
  const model = withProjectStandard(S.project, { ...r.model, generatedFile: info.file });
  await api.writeFile(S.project.name, target, JSON.stringify(model, null, 2));
  uiLog(`'${mod}' converted to the state diagram ${target}; it stays in sync with ${info.file}.`, 'ok');
  for (const w of r.warnings || []) uiLog(`WARNING: ${target}: ${w}`, 'warn');
  await reloadProject(false);
  openFsm(target);
}

// "Convert to ASM chart": a new (unlinked) ASM chart of the machine
async function fsmToAsmChart(fsmPath) {
  const { fsmToAsm, fsmErrors, normalizeFsm } = await import('/core/fsm.js');
  const m = normalizeFsm(await fsmModel(fsmPath));
  const errs = fsmErrors(m);
  if (errs.length) { commandError('Convert to ASM chart', errs.map(x => x.message)); return; }
  const dir = fsmDir(fsmPath);
  const name = freeName(dir, `${m.name}_asm`, '.asm.json');
  const asm = withProjectStandard(S.project, { ...fsmToAsm(m), name });
  delete asm.generatedFile; delete asm.base;
  const target = `${dir}/${name}.asm.json`;
  await api.writeFile(S.project.name, target, JSON.stringify(asm, null, 2));
  uiLog(`State diagram '${fsmPath}' -> ASM chart ${target} (module '${name}'; not linked to the diagram).`, 'ok');
  await reloadProject(false);
  openAsm(target);
}

// ASM chart context menu: a new (unlinked) state diagram of the chart
async function asmToFsmDiagram(asmPath) {
  const { asmToFsm } = await import('/core/fsm.js');
  let asm;
  try { asm = JSON.parse(await api.readFile(S.project.name, asmPath)); } catch (e) { logError(`cannot open ${asmPath}: ${e.message}`); return; }
  let m;
  try { m = asmToFsm(asm, { notation: getNotation() }); }
  catch (e) { commandError('Convert to State Diagram', `${asmPath.split('/').pop()} cannot be shown as a state diagram: ${e.message}`); return; }
  const dir = fsmDir(asmPath);
  const name = freeName(dir, `${asm.name || 'fsm'}_fsm`, '.fsm.json');
  m.name = name;
  delete m.generatedFile; delete m.base;
  const target = `${dir}/${name}.fsm.json`;
  await api.writeFile(S.project.name, target, JSON.stringify(withProjectStandard(S.project, m), null, 2));
  uiLog(`ASM chart '${asmPath}' -> state diagram ${target} (module '${name}'; not linked to the chart).`, 'ok');
  await reloadProject(false);
  openFsm(target);
}

// "Create Boolean Algebra": next-state bits and outputs as functions of the state bits and the inputs
async function fsmTruthTables(fsmPath) {
  const { truthTablesOf, normalizeFsm } = await import('/core/fsm.js');
  const m = normalizeFsm(await fsmModel(fsmPath));
  const r = truthTablesOf(m);
  if (r.error) { commandError('Create Boolean Algebra', r.error); return; }
  const dir = fsmDir(fsmPath);
  const made = [];
  for (const t of r.tables) {
    const name = freeName(dir, t.doc.name, '.bool.json');
    const target = `${dir}/${name}.bool.json`;
    await api.writeFile(S.project.name, target, JSON.stringify(withProjectStandard(S.project, { ...t.doc, name }), null, 2));
    made.push(target);
  }
  uiLog(`State diagram '${fsmPath}' -> Boolean algebra ${made.join(', ')} (next-state and output logic of the ${m.encoding} encoding; unused codes are don't cares).`, 'ok');
  await reloadProject(false);
  for (const f of made.reverse()) await openTt(f);
}

// ---- Petri nets (.pn.json): their HDL file made with them (#207), kept in sync with the net, one way
// (its HDL language: the net's, #220); a module by itself while it has errors (core/view-hdl.js)
export async function openPetri(path) {
  const id = `pn:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  let model, text;
  const pj = S.project.name;
  try { model = JSON.parse(text = await api.readFile(pj, path)); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  const { mountPetriEditor } = await import('./petri-editor.js');
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its drawing (#1231)
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'petri',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      // (its problems in the console's Errors and Warnings, a click selecting the item; its messages in the console, #2718)
      const problems = editorProblems({ file: path, tool: 'PetriNet', what: 'Check Petri Net', goto: (x) => { activateDoc(d); if (x.ref?.id) ed.select(x.ref); }, inLanguage: true });   // (#5185)
      const ed = mountPetriEditor(host, {
        model,
        onChange: () => setDirty(d, true),
        linkInfo: () => { const f = designState.schOwners?.[path]; return f ? { file: f } : null; },
        onOpenFile: f => openFile(f),
        onProblems: (diags) => problems.set(diags),
        renameSignal: (from, to) => renameSignalOf(path, from, to),
        onCheck: (diags) => problems.log(diags),   // (Check: in the Console too, #2803)
        onMessage: (text, err) => log(err ? `WARNING: ${path.split('/').pop()}: ${t(text)}` : `${path.split('/').pop()}: ${t(text)}`, err ? 'warn' : 'info'),   // (in the page's language, #5164)
        ...followOnly(path, model),
      });
      d.petriEditor = ed; d.had = text;
      return {
        save: async (opts) => {
          if (!await savedClean(d, path, JSON.stringify(ed.getModel(), null, 2), opts)) return { refused: true };
          await syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
        },
        destroy: () => { problems.clear(); ed.destroy?.(); },
      };
    },
  });
}
export function petriContextMenu(e, file, moves = []) {
  popupMenu([
    { label: 'Open', action: () => openPetri(file) },
    { label: 'View State Machine (FSM)', action: () => openPetriFsm(file) },   // (its state space, #2696)
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862; a microcontroller's drawing's moves after it, #7803)
    ...moves,
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}

// ---- digital circuits (.circ.json, #3897): their HDL file made with them (#207), kept in sync with the circuit, one way
// the project's modules, as the Check of a circuit reads them (#4283), and their live models, as Try it runs them (#4284):
// made again when the project was compiled again
let circuitHdl = {}, circuitHdlLib = null;
let live = null;   // (core/circuit-live-model.js, not at start-up, #9844: openCircuit awaits it before its editor; read before, it throws, no check left out)
function circuitModules() {
  if (!designState.lib) return {};
  const { modelRunners, withDrawingModels, instanceDefs } = live;
  if (designState.lib !== circuitHdlLib) {
    circuitHdlLib = designState.lib;
    try { circuitHdl = { modules: modulesFromLibrary(designState.lib, { sources: Object.fromEntries(designState.sources.map((s) => [s.path, s.text])) }), runner: withDrawingModels(modelRunners(designState.lib), designState.viewTexts || {}, { sources: designState.sources }),
      circuitChips: circuitChipsOf(Object.fromEntries(Object.entries(designState.viewTexts || {}).filter(([f]) => /\.circ\.json$/i.test(f)))), bench: benchModule(designState.viewTexts || {}) }; } catch { circuitHdl = {}; }   // (#7195: a circuit holding itself through others; #7780: the bench's module, a chip of it said)
    // (every module of the project a part of the Circuit editor's, #6839: not a circuit's ICs' entities, #4216)
    const own = Object.fromEntries(Object.entries(circuitHdl.modules ?? {}).filter(([n]) => !designState.partModules?.has(n.toLowerCase())));
    // (a schematic's palette blocks by their symbols, their compositions' levels parts too, #7052)
    setModuleParts(moduleParts(own, { sources: Object.fromEntries(designState.sources.map((s) => [s.path, s.text])), circuits: designState.viewTexts }).defs);
    setInstanceDefs(instanceDefs(designState.lib));   // (a module's instance with parameters, #7194: its own pins)
  }
  return circuitHdl;
}
/** The project's modules' parts made again (#6839), its open circuits' Parts panels drawn again, once the project's sources are read again. */
export function refreshModuleParts() {
  if (!docsState.docs.some((d) => d.circuitEditor)) return;
  circuitModules();
  for (const d of docsState.docs) d.circuitEditor?.partsChanged?.();
}
export async function openCircuit(path) {
  const id = `circ:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  const pj = S.project.name;
  live ??= await import('/core/circuit-live-model.js');
  if (S.project?.name !== pj) return;   // (another project opened meanwhile, #1231)
  circuitModules();   // (its Parts panel's project modules, #6839)
  let model, tag, had;
  try { had = await api.readFile(pj, path); tag = textTag(had); model = JSON.parse(had); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  const [{ mountCircuitEditor }] = await Promise.all([import('./circuit-editor.js'), import('/core/circuit-boards.js').then((m) => m.loadBoardIo())]);   // (the boards' I/O pins, #8992)
  // (the project's KiCad parts, its parts/ folder, #4281)
  const K = await import('./circuit-kicad-import.js'), KB = await import('./circuit-kicad-browse.js'), KC = await import('./circuit-kicad-catalogue.js'), KX = await import('./circuit-kicad-export.js');
  await K.loadCircuitParts();
  await loadPrimitives();   // (a schematic's chip run by Try it's engine, #8219: its palette's flip-flops' primitives)
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its drawing (#1231)
  // (a bench-only project's bench: its System itself, #6477)
  const ownBench = () => { const s = shownSystem(); return severalDevices(S.project) && s?.file === path; };
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'circuit',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      // (the text it last read or wrote: a change on disk that is that text is no change, #6707, web/js/project-watch.js)
      d.diskTag = () => tag; d.had = had;
      const problems = editorProblems({ file: path, tool: 'Circuit', what: 'Check Circuit', goto: (x) => { activateDoc(d); if (x.ref?.id) ed.select(x.ref); }, inLanguage: true });   // (#5185)
      const ed = mountCircuitEditor(host, {
        model,   // (its ⋮ menu: no HDL Language, #4168: Source Properties choose it)
        onChange: (m) => { setDirty(d, true); refreshCircuitSchematic(path, m); },   // (its schematic, when open, follows: #4069)
        onProblems: (diags) => problems.set(diags),
        onCheck: (diags) => problems.log(diags),
        onMessage: (text, err) => log(err ? `WARNING: ${path.split('/').pop()}: ${t(text)}` : `${path.split('/').pop()}: ${t(text)}`, err ? 'warn' : 'info'),   // (in the page's language, #5164)
        hdl: circuitModules,   // (a KiCad part modelled by a module of the project, #4283, #4284)
        // (a System's bench: its cables; a board placed on it, its node written in the System, #6328)
        // (the boards, shields and instruments its project's mode allows, #6590: core/mode-parts.js)
        // (the bench's and its circuits' alone hold a board, #6809, #7716; a circuit holding devices out of the Library placed once)
        partRefusal: (type, m) => {
          const here = benchPlace(path, S.project), texts = designState.viewTexts || {};
          return partRefusal(type, m, path, { inBench: here }) ?? subCircuitRefusal(type, m, path, texts, { inBench: here });
        },
        // (a device deleted from the bench: its sources asked about, one command, #7570)
        deleteDevices: path === BENCH_PATH ? (ids) => import('./device-remove-ui.js').then((r) => r.deleteDevices(ed, ids)) : null,
        openModule: (mod) => import('./module-open.js').then((r) => r.openModuleOfChip(mod)), openPins: path === BENCH_PATH ? (p) => import('./device-menu.js').then((r) => r.openPartPins(p)) : null, openProgram: path === BENCH_PATH ? (p) => import('./device-menu.js').then((r) => r.openPartProgram(p)) : null,   // (a module's chip double-clicked, #7621; a board's chip, its I/O Pin Planning, #8225)
        // (a device changed for another board, #7604: an FPGA's, a processor board's)
        changeDevice: path === BENCH_PATH ? { can: (p) => (p && ['chip', 'board'].includes(partDefOf(p)?.kind) ? `Change Device ${p.label || p.id}` : null), run: (id) => import('./device-change-ui.js').then((r) => r.changeDevicePart(ed, id)) } : null,
        // (a single device's bench holding its device: its Boards folded at first, #6906, a second one a click away; their
        // drawings not made while the project opens)
        foldedParts: path === BENCH_PATH && oneDevice(S.project) && model.parts?.some((p) => ['board', 'chip'].includes(partDefOf(p)?.kind)) ? ['Boards'] : [],
        // (a multi-device project's bench: drawn as its components at first, #6590)
        componentView: severalDevices(S.project) && shownSystem()?.file === path,
        bench: () => ({ path, system: shownSystem()?.system ?? null, project: S.project, texts: designState.viewTexts, own: ownBench(),
          files: () => filesState.fileTree ?? [], read: (f) => api.readFile(S.project.name, f),   // (its devices' constraints files, #8070: the signals at its boards and chips)   // (its nodes renamed, #6683)
          // (a single device's part renamed, its folder with it, #7529: its label its folder's; a processor board's always, #9254)
          deviceRename: oneDevice(S.project) && path === BENCH_PATH ? (p) => (systemOnBench(S.project) || (deviceDir(S.project) && String(p.label) === deviceDir(S.project)) ? (to) => import('./device-rename.js').then((m) => m.renameSingleDevice(p, to)) : null) : null,
          saveSystem: async (sys) => { const s = shownSystem(); if (!s) return;
            // (a bench-only project's System its bench's, #6433: the board placed is its node, the bench saved now, as a
            // System document was written, so the Design pane has it, #6477)
            if (s.file === path) { if (!await writeBench(JSON.stringify(ed.getModel(), null, 2))) return; setDirty(d, false); }
            await (await import('./project.js')).reloadProject(); },
          settled: () => import('./project.js').then((m) => m.currentProject()) }),   // (once the reloads asked are done, #7673)
        ngspice: api.standalone ? null : (netlist) => api.ngspice(netlist),   // (ngspice, #5386: the local server's)
        importKicad: K.importKicadDialog, browseKicad: KB.canBrowseKicad() ? KB.browseKicadDialog : null, importCatalogue: KC.importCatalogue, kicadExport: { ics: KX.exportIcsDialog, pkg: KX.exportPackageDialog },   // (Import KiCad Part…, #4281;
        // Browse KiCad Libraries…, #4285; the KiCad catalogue, #4305; the ⋮ menu's KiCad exports, #4282)
        packages: { run: async (name, ...a) => (await import('./circuit-part-packages.js')).PART_ACTIONS[name](...a) },   // (part packages, #6394: loaded on first use)
        ...followOnly(path, model),
      });
      d.circuitEditor = ed;
      // (a System's bench, its storage, #6655: written over the bench it read only, as the System editor's save was, #5915:
      // changed meanwhile by the MCP or another tab, not written and said, still to save; written over the newer one only when
      // the user says so, #9296: Ctrl+S once it was said, Keep the Editor's; the autosaves say it once); whether written
      // (changed meanwhile, its If-Match's check alone, said: before its renamed nodes' folders are moved, #6683)
      // (one at a time, #7961: a node's save, saveSystem's, and the editor's own, each reading the bench then writing it with
      // its If-Match, overlapped: the one that read while the other's write was under way took it for a change by another
      // window, refused and said in an ERROR; a change by another writer still found, each reading the bench in its turn)
      let benchTurn = Promise.resolve(), said = null;   // (said: the disk's text the last refusal said)
      const inTurn = (f) => (...a) => { const r = benchTurn.then(() => f(...a)); benchTurn = r.catch(() => {}); return r; };
      const isChanged = async ({ auto, user, keep } = {}) => {
        const now = await api.readFile(S.project.name, path).catch(() => null), changed = changedMeanwhile(path, now, tag), seen = textTag(now);
        if (!changed) return false;
        if (keep ? seen === textTag(keep.over) : user && said === seen) { tag = seen ?? NO_FILE; return false; }   // (kept over what was asked about, #9497)
        if (!auto || said !== seen) logError(changed);
        return !!(said = seen);
      };
      const benchChanged = inTurn(isChanged), writeBench = inTurn(async (text, opts) => {
        if (await isChanged(opts)) return false;
        try { await api.writeFile(S.project.name, path, text, { ifMatch: tag }); } catch (e) {
          if (e.status !== 412) throw e;
          said = e.tag ?? null; logError(e.message); return false;
        }
        tag = textTag(d.had = text);
        // (a Zynq node's PS program named and not in the project: its starter, as the System editor's save wrote it, #6674:
        // core/zynq-ps.js, loaded when a bench is saved)
        const sys = readBenchModel(text, { path, project: S.project.name }).system, starters = sys ? (await import('/core/zynq-ps.js')).psWrites(sys, filesState.fileTree || []) : [];
        for (const w of starters) { await api.writeFile(S.project.name, w.path, w.text); uiLog(`${path}: ${w.path}: the PS's starter program written`, 'info'); }
        if (starters.length) await (await import('./project.js')).reloadProject();
        return true;
      });
      // the circuit's text written (its model m): whether it was (a System's bench not, changed meanwhile; 'stale': its
      // model changed in its editor since, `stale()`: not written, or written as it was once its folders were moved)
      async function write(m, text, stale, opts) {
        if (shownSystem()?.file !== path) { if (!await saveDrawing(d, path, text, opts)) return false; tag = textTag(text); return true; }
        // (a bench-only project's bench: once known unchanged meanwhile, #6655, its renamed nodes' folders moved first,
        // #6683; one that cannot be, not written)
        let written = true;
        const put = async () => (written = await writeBench(text, opts));
        if (!ownBench()) { if (stale()) return 'stale'; await put(); }
        else if (await benchChanged(opts)) return false;
        else if (await (await import('./circuit-device-rename.js')).saveBench(path, m, put, stale) === 'stale') return 'stale';
        return written === true && stale() ? 'stale' : written;
      }
      // (the model changed while it was being saved, #7867: a board placed meanwhile, its own save written, not written
      // over with the older one nor its change judged on it (a device removed): saved again, three times at most, then as
      // it is, its later changes still to save, said)
      async function save(opts, tries = 0) {
        const m = ed.getModel(), text = JSON.stringify(m, null, 2), stale = () => tries < 3 && JSON.stringify(ed.getModel(), null, 2) !== text;
        // (the bench decides what the project is, #6906: a device placed raises it)
        const B = path === BENCH_PATH ? await import('./bench-shape-ui.js') : null, shape = B ? await B.benchBeforeSave(m) : null;
        if (shape?.refused) return { refused: true };
        if (stale()) return save(opts, tries + 1);
        const done = () => { if (JSON.stringify(ed.getModel(), null, 2) === text) setDirty(d, false); else uiLog(`${path}: changed while it was being saved: saved as it was, its later changes still to save`, 'info'); };
        // (a device placed that changes what the project is: its write and its plan one command, #7536; refused before it, #9296)
        if (shape && !shape.placed && shownSystem()?.file === path && await benchChanged(opts)) return { refused: true };
        if (shape && !shape.placed) return B.benchChangeCommand(shape, async () => { const w = await write(m, text, stale, opts); if (w === 'stale') setTimeout(() => save(opts, tries + 1)); if (w === true) done(); return w === true; });
        const w = await write(m, text, stale, opts);
        if (w === 'stale') return save(opts, tries + 1);
        if (!w) return { refused: true };
        done();
        if (shape?.placed) setTimeout(shape.placed);   // (a single device's sources back, #7570)
        await syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
      }
      return {
        save: (opts) => save(opts),
        destroy: () => { problems.clear(); ed.destroy?.(); },
      };
    },
  });
}
export function circuitContextMenu(e, file) {
  popupMenu([
    { label: 'Open', action: () => openCircuit(file) },
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862)
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    ...drawingCommands(file),
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}

export function fsmContextMenu(e, file, moves = []) {
  popupMenu([
    { label: 'Open', action: () => openFsm(file) },
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862; a microcontroller's drawing's moves after it, #7803)
    ...moves,
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    { label: 'Convert to ASM chart', action: () => fsmToAsmChart(file) },
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}

// ---- schematic editor (.sch.json): schematic <-> HDL
export async function schModules() {
  const { attachSymbols, modulesFromLibrary } = await import('/core/schdoc.js');
  const sources = Object.fromEntries(designState.sources.map(s => [s.path, s.text]));
  // (their symbols of their own, the Symbol Editor's, #3755)
  const mods = attachSymbols(modulesFromLibrary(designState.lib, { sources }), designState.symbolFiles);
  // the test benches (Simulation-only sources, #332): not offered in the palette's Project modules
  const sim = new Set(designState.sources.filter(s => s.role === 'sim').map(s => s.path));
  for (const m of Object.values(mods)) if (sim.has(m.file)) m.testbench = true;
  // (a circuit's ICs' modules: the circuit's, not the project's, #4216)
  for (const n of Object.keys(mods)) if (designState.partModules?.has(n.toLowerCase())) delete mods[n];
  return mods;
}

/** The project's part: its record in the device database (a Device Primitives' family and count, #791). */
export const projectPart = () => S.devices?.parts?.find(p => p.part === S.project?.device?.part) || null;

export async function openSch(path) {
  const id = `sch:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  let doc, text;
  const pj = S.project.name;
  try { doc = JSON.parse(text = await api.readFile(pj, path)); }
  catch (e) { logError(`cannot open ${path}: ${e.message}`); return; }
  const { mountSchEditor } = await import('./sch-editor.js');
  const modules = await schModules();
  if (S.project?.name !== pj) return;   // another project opened meanwhile: not its drawing (#1231)
  openDoc({
    id, path, title: path.split('/').pop(), icon: 'schematic',
    create(el, d) {
      const host = h('div', { class: 'doc-body' });
      el.append(host);
      const only = followOnly(path, doc);   // (followed, or saved by a newer Silinx, #4756)
      const ed = mountSchEditor(host, {
        doc, modules, device: projectPart(), ...only,
        simSources: () => designState.sources,   // live simulation: bodies of the module symbols
        onChange: () => setDirty(d, true),
        // (its drawing when it has one, as its Design row's double-click, else its HDL, #2046)
        onOpenModule: name => openModuleSource(name),
        onEditSymbol: name => import('./symbol-doc.js').then(m => m.editSymbol(name)),   // (#3755)
        // (a palette symbol built of others: its composition, its values the symbol's in a Try it, #4808)
        onOpenComposition: s => import('./sch-composition.js').then(m => m.openComposition(s, s.symId ? { editor: ed, symId: s.symId, instance: s.instance, docName: path.split('/').pop().replace(/\.sch\.json$/i, '') } : null)),
        onLiveUpdate: () => import('./sch-composition.js').then(m => m.liveUpdated(ed)),
        // (its Language, Source Properties' four choices, #6801)
        sourceLanguage: { value: m => drawingChoice(S.project, path, modelLanguage(m) === 'verilog' ? modelLanguageId(m, 'verilog') : 'vhdl'),
          set: v => import('./drawings-lang.js').then(x => x.setSourceLanguage(path, v)).then(() => reloadProject(false)) },
        // (its tools' messages: the markers a rectangle added, #4000)
        onMessage: schMessage(path.split('/').pop()),   // (its refusals ERROR lines, a move's changed connections a WARNING, #8599)
      });
      d.schEditor = ed; d.had = text;
      if (following()) ed.setBanner(followNotice(path));
      else if (only.banner) ed.setBanner(only.banner);
      return {
        save: async (opts) => {
          if (!await savedClean(d, path, JSON.stringify(ed.getDoc(), null, 1), opts)) return { refused: true };
          syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
        },
        destroy: () => ed.destroy?.() };
    },
  });
}

// ---- views of an HDL file: schematic or ASM chart
export const isAsm = p => /\.asm\.json$/i.test(p || '');
export const isTt = p => /\.(tt|bool)\.json$/i.test(p || '');
export const isFsm = p => /\.fsm\.json$/i.test(p || '');
export const isPn = p => /\.pn\.json$/i.test(p || '');
export const isCirc = p => /\.circ\.json$/i.test(p || '');
const isRegs = p => /\.regs\.json$/i.test(p || '');   // (a System's register map, #5288)
export const viewNoun = p => (isAsm(p) ? 'state machine' : isTt(p) ? 'Boolean algebra' : isFsm(p) ? 'state diagram' : isPn(p) ? 'Petri net' : isCirc(p) ? 'circuit' : isRegs(p) ? 'register map' : 'schematic');
export const viewTitle = p => (isAsm(p) ? 'State Machine' : isTt(p) ? 'Boolean Algebra' : isFsm(p) ? 'State Diagram' : isPn(p) ? 'Petri Net' : isCirc(p) ? 'Circuit' : isRegs(p) ? 'Register Map' : 'Schematic');
export const viewIcon = p => (isAsm(p) ? 'asm' : isTt(p) ? 'algebra' : isFsm(p) ? 'fsm' : isPn(p) ? 'petri' : isCirc(p) ? 'circuit' : isRegs(p) ? 'regmap' : 'schematic');
export const viewKind = p => (isAsm(p) ? 'asm' : isTt(p) ? 'tt' : isFsm(p) ? 'fsm' : isPn(p) ? 'pn' : isCirc(p) ? 'circ' : isRegs(p) ? 'regs' : 'sch');
export const viewContextMenu = (e, f, moves = []) => (isAsm(f) ? asmContextMenu : isTt(f) ? ttContextMenu : isFsm(f) ? fsmContextMenu : isPn(f) ? petriContextMenu : isCirc(f) ? circuitContextMenu : isRegs(f) ? regsMenu : schContextMenu)(e, f, moves);
export function openView(p) { return isAsm(p) ? openAsm(p) : isTt(p) ? openTt(p) : isFsm(p) ? openFsm(p) : isPn(p) ? openPetri(p) : isCirc(p) ? openCircuit(p) : isRegs(p) ? openRegsLazy(p) : openSch(p); }
// a view's badge in the Design tree (#207)
export const viewBadge = p => (isAsm(p) ? 'ASM' : isTt(p) ? 'Algebra' : isFsm(p) ? 'FSM' : isPn(p) ? 'Petri' : isCirc(p) ? 'Circuit' : isRegs(p) ? 'Registers' : 'Schematic');
// (the register maps' module loaded when one is opened, #5288)
const openRegsLazy = async p => (await import('./drawings-regs.js')).openRegs(p);
const regsMenu = async (e, f) => (await import('./drawings-regs.js')).regsContextMenu(e, f);

// the commands of a module's drawing (the drawing its base, its HDL file generated from it, #220), in the module's menu,
// on its name and on every badge of its row alike (#2872)
export function drawingCommands(sch) {
  return [
    isAsm(sch) ? { label: 'Convert to State Diagram (FSM)…', action: () => asmToFsmDiagram(sch) } : null,
    isFsm(sch) ? { label: 'Convert to ASM chart', action: () => fsmToAsmChart(sch) } : null,
    isCirc(sch) ? { label: 'Convert to Schematic', action: () => import('./circuit-convert.js').then(m => m.convertCircuitToSchematic(sch)) } : null,   // (#3901)
    isPn(sch) ? { label: 'View State Machine (FSM)', action: () => openPetriFsm(sch) } : null,   // (its state space, #2696)
  ].filter(Boolean);
}

// Every source has its HDL file (#207): a drawn source without one (a module by itself, #177) gets
// it, the HDL made for it (core/view-hdl.js) written next to it and linked (generatedFile), the
// drawing staying the base. Not when it has errors (it stays a module by itself until it has none)
// or a file of that name is there already (said, and resolved from its menu: drawnHdlClashes, #230).
// Returns how many were linked.
export async function adoptDrawnHdl() {
  let n = 0;
  // (a drawing of a node that is no device, a processor board's shield: no HDL file, #6160; a drawing of the bench, #8219)
  const deviceOf = fileDevices(), onBench = await benchDrawingOf();
  for (const v of designState.viewSources || []) {
    if (v.errors || !v.module || !S.project) continue;
    if (v.lost && following()) continue;   // (its HDL renamed or deleted: the owner's side links it again or makes it, #9377)
    if (!deviceViews(deviceOf(v.path)).gates || isOwnBench(S.project, v.path) || onBench(v.path)) continue;   // (a project's bench: no HDL file, #6834)
    const target = drawnHdlPath(v.path, v.module, v.language || v.lang);   // (SystemVerilog's .sv, #8034)
    if ((filesState.diskTree || filesState.fileTree || []).includes(target)) continue;
    if (!await writeDrawnHdl(v.path, target, v.text)) continue;
    // (#231: its HDL file was deleted, or removed from the project and another name is free)
    appLog(`${target} generated from ${v.path} (${!v.lost ? 'every source has its HDL' : `its HDL file ${v.lost} ${(filesState.diskTree || []).includes(v.lost) ? 'was removed from the project' : 'is no longer in the project folder'}`})`, 'info');
    n++;
  }
  // (a System's CPU node's drawing with no C: its C, core/drawing-sync.js adoptDrawing's, as the MCP's; #5486)
  const cpu = inCpuNode(S.project, { files: filesState.fileTree || [], texts: designState.viewTexts || {} });
  for (const f of Object.keys(designState.viewTexts || {}).filter(f => cpu(f) && !/"generatedFile"/.test(designState.viewTexts[f]))) {
    const r = await (await import('/core/drawing-sync.js')).adoptDrawing(pageStore(), S.project.name, f);
    // (with errors, nothing said here: the editor's problems say them, as an FPGA's drawing's, #7645)
    if (!r?.stale) for (const m of r?.messages ?? []) log(m, /^WARNING: /.test(m) ? 'warn' : 'info');
    // (its open editor linked to its code, as an FPGA's drawing's to its HDL: its next save keeps the link, #7645)
    if (r?.written) { linkOpenEditor(f, r.target); n++; }
  }
  return n;
}

// the drawing `path` written over the text the project read only (its If-Match, #9394): whether it was
const writeOverRead = (path, text) => api.writeFile(S.project.name, path, text, { ifMatch: textTag(designState.viewTexts[path]) })
  .then(() => true, (e) => { if (e.status === 412) return false; throw e; });

// writes `hdl` (the HDL made from the drawing `path`) to `target` and links the drawing to it
// (generatedFile); false when the drawing cannot be read, or was changed on the disk since the project read it (#9394: the
// next reading makes it)
async function writeDrawnHdl(path, target, hdl) {
  let m;
  try { m = JSON.parse(designState.viewTexts[path]); } catch { return false; }
  m.generatedFile = target;
  const text = JSON.stringify(m, null, isAsm(path) || isTt(path) || isFsm(path) || isPn(path) || isCirc(path) ? 2 : 1);
  // (its silinx-sync line too, #5872: core/hdl-cache.js)
  const { drawingHash, stampHdl } = await import('/core/hdl-cache.js');
  if (!await writeOverRead(path, text)) return false;
  await api.writeFile(S.project.name, target, await stampHdl(hdl, await drawingHash(m), /\.s?v$/i.test(target) ? 'verilog' : 'vhdl'));   // (registers the module in the project)
  designState.viewTexts[path] = text;
  linkOpenEditor(path, target);
  return true;
}

// an open editor of the drawing keeps the link (its next save writes it): the link alone, its undo
// history, selection and view kept (#245: not the whole model again, which reset them)
function linkOpenEditor(path, target) {
  drawingEditor(path)?.setLink(target);
}

// ---- a drawing whose HDL file name is taken (#230)
// A drawn source (no errors) left without its HDL file because a file is in the way: the file of its
// name (src/<module>.vhd) holds something else, or a file (that one or another HDL file of the project)
// defines its module already. Found after every load (syncState.hdlClash: drawing -> drawnHdlClash), said once
// in the console per opening of the project (never a dialog then), shown on its Design-pane row (a
// [No HDL] badge, its tip says why) and resolved from its menu, Generate HDL File… (resolveHdlClash).
export const clashTip = c => (c.kind === 'same'
  ? `No HDL file: ${c.file} defines its module ${c.module} already. Generate HDL File… (right-click) replaces it with the HDL generated from the drawing.`
  : c.kind === 'removed'
    ? `No HDL file: its HDL file ${c.file} was removed from the project. Generate HDL File… (right-click) makes it again from the drawing.`
  : c.kind === 'drawn'
    ? `No HDL file: its module ${c.module} is the module of ${c.other}. Rename one of them.`
    : `No HDL file: ${c.target} holds something else. Generate HDL File… (right-click) writes its HDL to ${c.free}.`);
export async function drawnHdlClashes() {
  // (found whole, then put in place: a row's menu opened meanwhile has the clashes of before, its Generate HDL File… too,
  // not none while the files are read, #245, #8388)
  if (!S.project) { syncState.hdlClash = {}; return; }
  const found = {}, pj = S.project;
  const disk = new Set(filesState.diskTree || filesState.fileTree || []);
  const texts = {}, onBench = await benchDrawingOf();   // (a drawing of the bench: no HDL file to clash, #8219)
  const cands = [
    ...(designState.viewSources || []).filter(v => !v.errors && v.module && !onBench(v.path)).map(v => ({ path: v.path, module: v.module, lang: v.language || v.lang, definedIn: null, lost: v.lost })),
    ...Object.entries(designState.viewElsewhere || {}).map(([path, v]) => ({ path, module: v.module, lang: v.lang, definedIn: v.file, lost: v.lost })),
  ];
  for (const v of cands) {
    const target = drawnHdlPath(v.path, v.module, v.lang);
    if (!v.definedIn && disk.has(target) && texts[target] === undefined) {
      texts[target] = designState.sources.find(s => s.path === target && !s.view)?.text ?? await api.readFile(S.project.name, target).catch(() => null);
    }
    let c = drawnHdlClash({ ...v, exists: p => disk.has(p), read: p => texts[p] ?? null });
    if (!c) continue;
    // (its module is another drawing's, that file the other drawing's HDL: not replaced, one is renamed)
    if (c.kind === 'same' && designState.hdlToSch?.[c.file] && designState.hdlToSch[c.file] !== v.path) c = { ...c, kind: 'drawn', other: designState.hdlToSch[c.file] };
    // (#231: that file is its own HDL file, removed from the project: made again from it, once the user says so)
    else if (c.kind === 'same' && c.file === v.lost && !hdlInProject(c.file)) c = { ...c, kind: 'removed' };
    found[v.path] = c;
    const key = `${S.project.name}|${v.path}|${c.kind}|${c.file}`;
    if (syncState.hdlClashWarned?.has(key)) continue;
    (syncState.hdlClashWarned ||= new Set()).add(key);
    log(c.kind === 'same'
      ? `WARNING: ${v.path} has no HDL file: ${c.file} exists already and defines its module ${c.module}. Generate HDL File… (its right-click menu in the Design pane) replaces ${c.file} with the HDL generated from it.`
      : c.kind === 'removed'
        ? `WARNING: ${v.path} has no HDL file: its HDL file ${c.file} was removed from the project (it is still in the project folder). Generate HDL File… (its right-click menu in the Design pane) makes it again from ${v.path}; Add to Project (Files) brings it back as it is.`
      : c.kind === 'drawn'
        ? `WARNING: ${v.path} has no HDL file: its module ${c.module} is the module of ${c.other} (${c.file}). Rename one of them.`
        : `WARNING: ${v.path} has no HDL file: ${c.target} exists already and holds something else. Generate HDL File… (its right-click menu in the Design pane) writes its HDL to ${c.free}.`, 'warn');
  }
  if (S.project === pj) syncState.hdlClash = found;
}
// the menu item of a drawing without its HDL file
export const clashItem = file => (syncState.hdlClash?.[file] && syncState.hdlClash[file].kind !== 'drawn' ? { label: 'Generate HDL File…', action: () => resolveHdlClash(file) } : null);
// Generate HDL File…: the file that defines its module replaced (once the user says so) or the free
// name written; the drawing linked to it
export async function resolveHdlClash(path) {
  const c = syncState.hdlClash?.[path];
  if (!c || !S.project) return false;
  const title = 'Generate HDL File';
  if (c.kind === 'drawn') { commandWarning(title, clashTip(c)); return false; }
  const name = path.split('/').pop();
  if (c.kind === 'same' && !await confirmDlg(title, `${c.file} defines the module ${c.module} already.\n\nReplace it with the HDL generated from ${name}? Its current contents will be lost.`)) return false;
  if (c.kind === 'removed' && !await confirmDlg(title, `${c.file}, the HDL file of ${name}, was removed from the project.\n\nMake it again from ${name} and put it back in the project? Its current contents will be lost.`)) return false;
  if (needsTranslator(path)) await loadTranslator(); const r = viewHdl(path, designState.viewTexts?.[path] ?? '', { modules: viewKind(path) === 'sch' ? await schModules() : {}, linked: hdlInProject });
  if (!r?.text || r.errors.length) { commandError(title, r?.notLoaded ? `${name}: ${whyNotMade(r, path)}` : `${name} has errors: correct them first.`); return false; }
  const target = c.kind === 'same' || c.kind === 'removed' ? c.file : c.free;
  closeDocByPath(target);
  if (!await writeDrawnHdl(path, target, r.text)) return false;
  appLog(c.kind === 'same' ? `${target} replaced by the HDL generated from ${path}, linked to it`
    : c.kind === 'removed' ? `${target} generated again from ${path}, back in the project`
      : `${target} generated from ${path} (${c.target} holds something else)`, 'info');
  await reloadProject(false);
  markStale();
  return true;
}

// banner of an HDL editor: a file generated from a drawing (the drawing is the base, #220) is read-only,
// edited in the drawing (#1176): it says so, links to the drawing, and says when it is out of sync and
// why. Any other file: the element stays, empty and hidden, for a file linked to a drawing later
export function syncBanner(path) {
  const sch = designState.hdlToSch?.[path];
  if (!sch) return h('span', { class: 'gen-banner', hidden: true, 'data-sync-banner': path });
  const why = syncState.outOfSync?.[path];
  const link = h('a', { onclick: () => openView(sch) }, sch.split('/').pop());
  if (!why) return h('span', { class: 'gen-banner read-only', 'data-sync-banner': path }, 'Read-only, generated from ', link);
  return h('span', { class: 'gen-banner read-only out-of-sync', 'data-sync-banner': path }, 'Read-only, not in sync with ', link,
    ` — ${why}`);
}
export function refreshSyncBanner(path) {
  for (const el of document.querySelectorAll('[data-sync-banner]')) if (el.dataset.syncBanner === path) el.replaceWith(syncBanner(path));
}

// a top port as the UCF sees it: vectors (also 1-bit ones, x<0>) have msb / lsb
// the top's ports as parseUcf takes them (undefined when the design does not elaborate: parseUcf then
// treats any name[i] as a bus bit, as before)
export function topUcfPorts() {
  try { const d = designState.lib && S.project?.top ? elaborate(designState.lib, S.project.top) : null; return d?.top ? d.top.ports.map(ucfPort) : undefined; } catch { return undefined; }
}

// (a top port as the constraints read it: core/board-constraints.js, the MCP's too, #4732)
export { ucfPort };

export function refreshOpenEditor(path, text) {
  const od = findDoc(`file:${path}`);
  if (od && !od.dirty) { od.editor.setValue(text); od.editor.markClean(); setDirty(od, false); }
}

// HDL -> editable schematic, for any HDL module (#225). The schematic becomes the module's base and
// its HDL file is generated from it at once (core/hdl-to-sch.js): what can be drawn is drawn, the rest
// (processes, always blocks, generates…) kept as HDL blocks of the schematic, so that the design does
// not change (checked: the conversion is refused when the generated HDL would not compile as the
// module did). A file that holds other design units too keeps them; the module's HDL then goes to a
// file of its own.
export async function convertToSchematic(mod) {
  const info = moduleInfo(mod);
  if (!info) return;
  if (!await saveAll()) return;
  const { convertModuleToSchematic, writeConversion } = await import('/core/hdl-to-sch.js');
  try {
    const layout = await (await import('./elk.js')).elkLayout();
    // (the drawn sources without an HDL file of their own too: modules of the project, #177)
    const sources = designState.sources.filter(s => s.lang === 'vhdl' || s.lang === 'verilog')
      .map(s => ({ ...s, role: S.project.files.find(f => f.path === s.path)?.role || s.role || 'design' }));
    const r = await convertModuleToSchematic({ sources, module: info.name, layout, exists: p => (filesState.diskTree || filesState.fileTree || []).includes(p) });
    const target = r.schPath;
    if (filesState.fileTree.includes(target) && !await confirmDlg('Convert to Schematic', `${target} already exists. Overwrite it?`)) return;
    const doc = withProjectStandard(S.project, { ...r.doc });
    delete doc.importDiagnostics;
    // (all its files or none; the open editors on what was written once it is)
    await serialDrawings(() => writeConversion(pageStore(), S.project.name, r, doc));
    for (const [p, text] of Object.entries(r.writes)) if (text == null) closeDocByPath(p); else refreshOpenEditor(p, text);
    const { blocks, drawn } = r.counts;
    uiLog(`'${mod}' converted to the schematic ${target} (${drawn} symbol${drawn === 1 ? '' : 's'} drawn, ${blocks} HDL block${blocks === 1 ? '' : 's'} keeping the HDL that is not drawn): it is now the module's base, ${r.hdlPath} generated from it.`, 'ok');
    for (const p of Object.keys(r.newFiles)) {
      log(p === r.hdlPath ? `'${mod}' taken out of ${r.kept.join(', ')} into ${p}: the other design units of ${r.kept.length === 1 ? 'that file' : 'those files'} stay there.`
        : `The other design units of ${r.hdlPath} moved to ${p}.`, 'info');
    }
    for (const p of Object.keys(r.writes).filter(p => r.writes[p] == null)) uiLog(`${p} removed: what it held is in ${r.hdlPath}.`, 'info');
    for (const w of r.warnings) uiLog(`WARNING: ${w}`, 'warn');
    await reloadProject(false);
    markStale();
    openSch(target);
  } catch (e) {
    commandError('Convert to Schematic', e.message);
  }
}

// A drawing is always the base, its HDL file generated from it (#220). A project made before may
// have a drawing whose base was its HDL (`base: 'hdl'` in the drawing's file: the HDL edited, the
// drawing following it): the drawing becomes the base without losing the user's work. As it is when
// its HDL file is what it makes; else an ASM chart, state diagram or truth table is made again from
// its HDL file, that file kept as it is (what the drawing does not make of it is said: an edit of
// the drawing rewrites it); else (a schematic or a Petri net, not made again from HDL that is not
// theirs; HDL the drawing cannot show) the HDL file stays as it is, a plain HDL module, and the
// drawing leaves the project (its file kept in the project folder, as Remove from Project). Each one
// is logged. Returns how many it changed.
export async function drawingsAsBase() {
  let n = 0;
  for (const [f, hdlPath] of Object.entries(designState.schOwners || {})) {
    let old;
    try { old = JSON.parse(designState.viewTexts[f]); } catch { continue; }
    if (old?.base !== 'hdl') continue;
    const kind = viewKind(f), noun = viewNoun(f);
    const hdl = designState.sources.find(s => s.path === hdlPath)?.text;
    const lang = /\.v$/i.test(hdlPath) ? 'verilog' : 'vhdl'; if (needsTranslator(f)) await loadTranslator();
    // the HDL a model of the drawing makes (a schematic in its own language, as its HDL is written)
    const makes = async m => viewHdl(f, JSON.stringify({ ...m, generatedFile: undefined, base: undefined, ...(kind === 'sch' ? {} : { lang }) }), { modules: kind === 'sch' ? await schModules() : {} })?.text;
    let next = null, warnings = [], why = `${hdlPath.split('/').pop()} is not what the ${noun} makes`;
    // (blank lines aside: the generators' layout may change, e.g. #224)
    // (its silinx-sync line aside, #5872)
    const { readStamp } = await import('/core/hdl-cache.js');
    const same = (a, b) => readStamp(a).body.replace(/\n[ \t]*(?=\n)/g, '') === readStamp(b).body.replace(/\n[ \t]*(?=\n)/g, '');
    if (same(await makes(old), hdl)) next = old;
    else if (kind === 'asm' || kind === 'fsm' || kind === 'tt') {
      try {
        if ((designState.lib?.errors || []).some(x => x.severity === 'error' && x.file === hdlPath)) throw new Error(`${hdlPath.split('/').pop()} has errors`);
        const r = kind === 'asm' ? await asmFromHdlFile(hdlPath, { module: old.name, previous: old }) : kind === 'fsm' ? await fsmFromHdlFile(hdlPath, old) : { model: await ttFromHdl(hdlPath, old) };
        next = { ...r.model, generatedFile: hdlPath };
        warnings = r.warnings?.length ? r.warnings : same(await makes(next), hdl) ? [] : [`${hdlPath} is not what the ${noun} makes (edited by hand): it is kept as it is until the ${noun} is edited, which rewrites it`];
      } catch (e) { why = e.message; }
    }
    const d = findDoc(`${kind}:${f}`);
    const ed = d?.schEditor || d?.asmEditor || d?.ttEditor || d?.fsmEditor || d?.petriEditor;
    const m = { ...(next || old) };
    delete m.base;
    if (!next) delete m.generatedFile;
    const text = JSON.stringify(m, null, kind === 'sch' ? 1 : 2);
    if (!await writeOverRead(f, text)) continue;   // (changed on the disk since: at the next reading)
    designState.viewTexts[f] = text;
    if (ed?.setDoc) ed.setDoc(m); else ed?.setModel?.(m);
    if (next) {
      // (its HDL kept as it is, the drawing's from now on: its silinx-sync line the drawing's, #5872, so that the
      // drawings' check takes it as made from it until the drawing is edited, which rewrites it)
      const { drawingHash, readStamp, stampHdl } = await import('/core/hdl-cache.js');
      const stamped = await stampHdl(readStamp(hdl).body, await drawingHash(m), lang);
      if (stamped !== hdl) await api.writeFile(S.project.name, hdlPath, stamped);
      log(next === old ? `${f} is now the base of ${hdlPath} (its base until now): that file is what the ${noun} makes, generated from it from now on.`
                       : `${f} made again from ${hdlPath} (its base until now) and now its base: that file is generated from the ${noun} from now on.`, 'info');
      for (const w of warnings) uiLog(`WARNING: ${f}: ${w}`, 'warn');
    } else {
      S.project.excluded = [...new Set([...(S.project.excluded || []), f])];
      await saveProjectJson();
      uiLog(`WARNING: ${f} had its HDL ${hdlPath} as the base and cannot be made again from it (${why}): ${hdlPath} is kept as it is, a plain HDL module, and ${f} is removed from the project (the file stays in the project folder).`, 'warn');
    }
    n++;
  }
  return n;
}

// A schematic, ASM chart, state diagram or truth table on its own as the top: its HDL is generated
// (kept in sync, the drawing staying the base: as ISE makes a top-level schematic's HDL itself),
// and the module it defines becomes the top
export async function setViewAsTop(path) {
  // a drawn source without an HDL file is a module of the project by itself (its HDL made when it is
  // compiled or implemented, #177): it becomes the top as it is, no file written
  const mod = designState.modules.find(m => m.file === path && m.kind !== 'package')?.name || topOfView(path);
  if (mod) {
    await setTop(mod, false);
    log(`Top module: ${mod} (${path.split('/').pop()}${designState.schOwners?.[path] ? `, its HDL ${designState.schOwners[path].split('/').pop()} generated from it` : ', no HDL file needed'}).`, 'ok');
    return;
  }
  // it does not make a module (errors in it): say why
  if (needsTranslator(path)) await loadTranslator(); const r = viewHdl(path, designState.viewTexts?.[path] ?? await api.readFile(S.project.name, path), { linked: hdlInProject });
  commandError('Set as Top Module', r?.errors?.length ? [`${path.split('/').pop()} cannot be the top yet:`, ...r.errors.slice(0, 8)] : `${path.split('/').pop()} defines no module that can be the top.`);
}
export const viewSel = () => (['sch', 'asm', 'tt', 'fsm', 'pn', 'circ', 'regs'].includes(panes.sel?.type) ? panes.sel.file : null);
// the module a drawing is (its HDL file's, or its own while it has none): Set or Unset as Top Module (#1220)
export const drawnTop = path => designState.modules.find(m => m.file === path && m.kind !== 'package')?.name || topOfView(path);
export const topOfView = path => { const gen = designState.schOwners?.[path] || path; return designState.modules.find(m => m.file === gen && m.kind !== 'package')?.name || null; };

export function schContextMenu(e, file) {
  popupMenu([
    { label: 'Open', action: () => openSch(file) },
    topMenuItem(drawnTop(file), () => setViewAsTop(file), file),
    { label: 'Rename…', action: () => renameDialog(file) },
    { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(file)) },   // (#5862)
    ...removeItems((how, use) => removeModule(file, how, use), e),   // (after Duplicate, #5897; its row's Library use, #7625)
    clashItem(file),
  ].filter(Boolean), e.clientX, e.clientY);
}

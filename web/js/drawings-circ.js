// The digital circuits (#10079: out of drawings.js): a circuit (.circ.json, #3897), a project's bench too, opened in its editor, kept
// in sync with its HDL file, saved over what its editor read only; the project's modules as its parts; its row's menu.
import { S, activateDoc, findDoc, history, openDoc, setDirty } from './app.js';
import { keepSteps, stepsFor } from './kept-steps.js';
import { h, popupMenu, removeItems, runAction } from './ui.js';   // (removeItems: its one Remove, #7625)
import { api } from './api.js';
import { log, logError, uiLog } from './console.js';
import { removeModule, topMenuItem } from './design.js';
import { renameDialog } from './rename.js';
import { clashItem, drawingCommands, drawnTop, followOnly, saveDrawing, setViewAsTop, syncDrawingHdl } from './drawings.js';
import { refreshCircuitSchematic } from './drawings-circ-sch.js';
import { shownSystem } from './design-bench.js';
import { editorProblems } from './editor-problems.js';
import { t } from './i18n.js';
import { afterSave, docsState, oneByOne } from './state-docs.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { oneDevice, severalDevices, systemOnBench } from '/core/project-devices.js';
import { partRefusal, benchPlace } from '/core/mode-parts.js';
import { subCircuitRefusal, benchModule } from '/core/bench-flatten.js';
import { readBenchModel, BENCH_PATH } from '/core/bench-doc.js';
import { deviceDir } from '/core/import-source.js';
import { modulesFromLibrary } from '/core/schdoc.js';
import { normalizeCircuit } from '/core/circuit.js';
import { setModuleParts, partDefOf, setInstanceDefs } from '/core/circuit-parts.js';
import { moduleParts } from '/core/circuit-modules.js';
import { chipNameRefusal, chipSources } from '/core/device-sources.js';
import { compile } from '/core/compile.js';
import { benchDevices } from './top-sources.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { circuitChipsOf } from '/core/circuit-check.js';
import { changedMeanwhile, textTag, NO_FILE } from '/core/text-tag.js';

// ---- digital circuits (.circ.json, #3897): their HDL file made with them (#207), kept in sync with the circuit, one way
// the project's modules, as the Check of a circuit reads them (#4283), and their live models, as Try it runs them (#4284):
// made again when the project was compiled again
let circuitHdl = {}, circuitHdlLib = null;
let live = null;   // (core/circuit-live-model.js, not at start-up, #9844: openCircuit awaits it before its editor; read before, it throws, no check left out)
function circuitModules() {
  if (!designState.lib) return {};
  const { chipRunner, instanceDefs } = live;
  if (designState.lib !== circuitHdlLib) {
    circuitHdlLib = designState.lib;
    // (of a name several places have, the bench's module, else the Library's, #11308)
    const hdl = designState.sources.filter((s) => s.lang === 'vhdl' || s.lang === 'verilog'), ids = benchDevices(), its = chipSources(hdl, ids);
    const sources = Object.fromEntries(its.map((s) => [s.path, s.text]));
    let lib = designState.lib;
    try { if (its !== hdl) lib = compile(its); circuitHdl = { modules: modulesFromLibrary(lib, { sources }), runner: chipRunner({ hdl, drawings: designState.viewTexts || {}, ids, lib: designState.lib }),
      circuitChips: circuitChipsOf(Object.fromEntries(Object.entries(designState.viewTexts || {}).filter(([f]) => /\.circ\.json$/i.test(f)))), bench: benchModule(designState.viewTexts || {}) }; } catch { circuitHdl = {}; }   // (#7195: a circuit holding itself through others; #7780: the bench's module, a chip of it said)
    // (every module of the project a part of the Circuit editor's, #6839: not a circuit's ICs' entities, #4216)
    const own = Object.fromEntries(Object.entries(circuitHdl.modules ?? {}).filter(([n]) => !designState.partModules?.has(n.toLowerCase())));
    // (a schematic's palette blocks by their symbols, their compositions' levels parts too, #7052)
    setModuleParts(moduleParts(own, { sources, circuits: designState.viewTexts }).defs);
    setInstanceDefs(instanceDefs(lib));   // (a module's instance with parameters, #7194: its own pins)
  }
  return circuitHdl;
}
/** The project's modules' parts made again (#6839), its open circuits' Parts panels drawn again, once the project's sources are read again. */
export function refreshModuleParts() {
  if (!docsState.docs.some((d) => d.circuitEditor)) return;
  circuitModules();
  for (const d of docsState.docs) d.circuitEditor?.partsChanged?.();
}
// a circuit's file's text as a step of its editor has it (web/js/kept-steps.js, #11787)
const asStep = (text) => { try { return JSON.stringify(normalizeCircuit(JSON.parse(text))); } catch { return null; } };
export async function openCircuit(path) {
  const id = `circ:${path}`;
  if (findDoc(id)) return activateDoc(findDoc(id));
  const pj = S.project.name;
  live ??= await import('/core/circuit-live-model.js');
  if (S.project?.name !== pj) return;   // (another project opened meanwhile, #1231)
  circuitModules();   // (its Parts panel's project modules, #6839)
  let model, tag, had;
  const read = async () => {
    try { had = await api.readFile(pj, path); tag = textTag(had); model = JSON.parse(had); return true; }
    catch (e) { logError(`cannot open ${path}: ${e.message}`); return false; }
  };
  if (!await read()) return;
  const [{ mountCircuitEditor }] = await Promise.all([import('./circuit-editor.js'), import('/core/circuit-boards.js').then((m) => m.loadBoardIo())]);   // (the boards' I/O pins, #8992)
  // (the project's KiCad parts, its parts/ folder, #4281)
  const K = await import('./circuit-kicad-import.js'), KB = await import('./circuit-kicad-browse.js'), KC = await import('./circuit-kicad-catalogue.js'), KX = await import('./circuit-kicad-export.js');
  await K.loadCircuitParts();
  await loadPrimitives();   // (a schematic's chip run by Try it's engine, #8219: its palette's flip-flops' primitives)
  // (the bench read again, last: written meanwhile by the page itself, as its project opens, it would be shown as it was, #10155)
  if (path === BENCH_PATH && !await read()) return;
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
        // (its schematic, when open, follows: #4069; when the user made the edit, 0: not theirs, #11787)
        onChange: (m) => { const t0 = Date.now(); setDirty(d, true); refreshCircuitSchematic(path, m); return d._editedAt >= t0 ? d._editedAt : 0; },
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
        // (a chip whose module's name does not say whose it is, #11308)
        chipRefusal: (type) => chipNameRefusal(type, path, designState.sources, benchDevices()),
        // (a device deleted from the bench: its sources asked about, one command, #7570)
        deleteDevices: path === BENCH_PATH ? (ids) => import('./device-remove-ui.js').then((r) => r.deleteDevices(ed, ids)) : null,
        // (a device pasted: its own copies of its original's files, #11299)
        pasteDevices: benchPlace(path, S.project) && !/^lib\//.test(path) ? (M, clip, by) => import('./device-copy-ui.js').then((r) => r.pasteDevices(d, path, M, clip, by)) : null,
        openModule: (mod) => import('./module-open.js').then((r) => r.openModuleOfChip(mod, path)), openPins: path === BENCH_PATH ? (p) => import('./device-menu.js').then((r) => r.openPartPins(p)) : null, openProgram: path === BENCH_PATH ? (p) => import('./device-menu.js').then((r) => r.openPartProgram(p)) : null,   // (a module's chip double-clicked, #7621; a board's chip, its I/O Pin Planning, #8225)
        // (a device changed for another board, #7604: an FPGA's, a processor board's)
        changeDevice: path === BENCH_PATH ? { can: (p) => (p && ['chip', 'board'].includes(partDefOf(p)?.kind) ? `Change Device ${p.label || p.id}` : null), run: (id) => import('./device-change-ui.js').then((r) => r.changeDevicePart(ed, id)) } : null,
        // (a single device's bench holding its device: its Boards folded at first, #6906, a second one a click away; their
        // drawings not made while the project opens)
        foldedParts: path === BENCH_PATH && oneDevice(S.project) && model.parts?.some((p) => ['board', 'chip'].includes(partDefOf(p)?.kind)) ? ['Boards'] : [],
        // (a multi-device project's bench: drawn as its components at first, #6590)
        componentView: severalDevices(S.project) && shownSystem()?.file === path,
        bench: () => ({ path, system: shownSystem()?.system ?? null, project: S.project, texts: designState.viewTexts, hdl: async () => [...(designState.sources || []), ...(designState.viewSources || [])], own: ownBench(),
          files: () => filesState.fileTree ?? [], read: (f) => api.readFile(S.project.name, f),   // (its devices' constraints files, #8070: the signals at its boards and chips)   // (its nodes renamed, #6683)
          // (a single device's part renamed, its folder with it, #7529: its label its folder's; a processor board's always, #9254)
          deviceRename: oneDevice(S.project) && path === BENCH_PATH ? (p) => (systemOnBench(S.project) || (deviceDir(S.project) && String(p.label) === deviceDir(S.project)) ? (to) => runAction('Rename Device', async () => (await import('./device-rename.js')).renameSingleDevice(p, to)) : null) : null,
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
      // (its own Undo steps, kept while it was closed by a command, its Undo or Redo, or its tab's ×, #11787)
      const before = stepsFor(pj, path, asStep(had), { back: history.restoring() });
      if (before) ed.giveSteps(before);
      // (the texts the file was read with, by their circuits: a circuit undone to one of them is written so, as the command that wrote it
      // left it, so that its Undo finds its file unchanged)
      const texts = new Map([...(before?.texts ?? []), [asStep(had), had]]), textOf = (m) => texts.get(JSON.stringify(m)) ?? JSON.stringify(m, null, 2);
      // (a System's bench, its storage, #6655: written over the bench it read only, as the System editor's save was, #5915:
      // changed meanwhile by the MCP or another tab, not written and said, still to save; written over the newer one only when
      // the user says so, #9296: Ctrl+S once it was said, Keep the Editor's; the autosaves say it once); whether written
      // (changed meanwhile, its If-Match's check alone, said: before its renamed nodes' folders are moved, #6683)
      // (one at a time, #7961: a node's save, saveSystem's, and the editor's own, each reading the bench then writing it with
      // its If-Match, overlapped: the one that read while the other's write was under way took it for a change by another
      // window, refused and said in an ERROR; a change by another writer still found, each reading the bench in its turn)
      const saveTurn = oneByOne();   // (#10857)
      let benchTurn = Promise.resolve(), said = null;   // (said: the disk's text the last refusal said)
      const inTurn = (f) => (...a) => { const r = benchTurn.then(() => f(...a)); benchTurn = r.catch(() => {}); return r; };
      const isChanged = async ({ auto, user, keep } = {}) => {
        const now = await api.readFile(S.project.name, path).catch(() => null), changed = changedMeanwhile(path, now, tag), seen = textTag(now);
        if (!changed) return false;
        if (keep ? seen === textTag(keep.over) : user && said === seen) { tag = seen ?? NO_FILE; return false; }   // (kept over what was asked about, #9497)
        if (!auto || said !== seen) logError(changed);
        return !!(said = seen);
      };
      // (its file written again by the page itself, #10155: `write()` in the saves' turn, { from, to, change }: over the text it
      // last read or wrote, the editor follows it, its edits kept; over another, a change it has not seen, found by its save)
      d.rewritten = inTurn(async (write) => {
        const w = await write();
        if (tag === textTag(w.from)) { tag = textTag(d.had = w.to); ed.rewrite(w.change); }
      });
      const benchChanged = inTurn(isChanged), putBench = inTurn(async (text, opts) => {
        if (await isChanged(opts)) return { written: false };
        try { await (opts?.by ? opts.by(text, tag) : api.writeFile(S.project.name, path, text, { ifMatch: tag })); } catch (e) {
          if (e.status !== 412) throw e;
          said = e.tag ?? null; logError(e.message); return { written: false };
        }
        tag = textTag(d.had = text);
        // (a Zynq node's PS program named and not in the project: its starter, as the System editor's save wrote it, #6674:
        // core/zynq-ps.js, loaded when a bench is saved)
        const sys = readBenchModel(text, { path, project: S.project.name }).system, starters = sys ? (await import('/core/zynq-ps.js')).psWrites(sys, (opts?.by ? (await api.project(S.project.name, { asIs: true })).fileTree : filesState.fileTree) || []) : [];   // (by: its folders just moved)
        for (const w of starters) { await api.writeFile(S.project.name, w.path, w.text); uiLog(`${path}: ${w.path}: the PS's starter program written`, 'info'); }
        return { written: true, reload: starters.length > 0 };
      });
      // (its reload once the turn is let go: a reload waits for the one under way, which may wait for the turn, `rewritten`'s,
      // #10155; nothing in a turn awaits a reload)
      const writeBench = async (text, opts) => {
        const { written, reload } = await putBench(text, opts);
        if (reload) await (await import('./project.js')).reloadProject();
        return written;
      };
      // the circuit's text written (its model m): whether it was (a System's bench not, changed meanwhile; 'stale': its
      // model changed in its editor since, `stale()`: not written, or written as it was once its folders were moved)
      async function write(m, text, stale, opts) {
        if (shownSystem()?.file !== path) { if (!await saveDrawing(d, path, text, opts)) return false; tag = textTag(d.had = text); return true; }
        // (a bench-only project's bench: once known unchanged meanwhile, #6655, its renamed nodes' folders moved first,
        // #6683; one that cannot be, not written)
        let written = true;
        const put = async (by) => (written = await writeBench(text, { ...opts, by }));   // (by: devices renamed, their folders with it, #11712)
        if (!ownBench()) { if (stale()) return 'stale'; await put(); }
        else {
          // (the whole save in its turn, #10857: a device placed is saved after its document's save, and again when the bench
          // changed meanwhile, beside the next one's; the two read the bench as it was and both moved a renamed node's folder;
          // nothing awaited in the turn saves or closes the bench's own document: each would wait for the other)
          const w = await saveTurn(async () => (await benchChanged(opts) ? false
            : (await import('./circuit-device-rename.js')).saveBench(path, m, put, stale, (fn) => afterSave(fn, (e) => logError(`${path}: ${e.message}`)))));
          if (w === false || w === 'stale') return w;
        }
        return written === true && stale() ? 'stale' : written;
      }
      // (the model changed while it was being saved, #7867: a board placed meanwhile, its own save written, not written
      // over with the older one nor its change judged on it (a device removed): saved again, three times at most, then as
      // it is, its later changes still to save, said)
      async function save(opts, tries = 0) {
        const m = ed.getModel(), text = textOf(m), stale = () => tries < 3 && textOf(ed.getModel()) !== text;
        // (the bench decides what the project is, #6906: a device placed raises it)
        const B = path === BENCH_PATH ? await import('./bench-shape-ui.js') : null, shape = B ? await B.benchBeforeSave(m) : null;
        if (shape?.refused) return { refused: true };
        if (stale()) return save(opts, tries + 1);
        const done = () => { if (textOf(ed.getModel()) === text) setDirty(d, false); else uiLog(`${path}: changed while it was being saved: saved as it was, its later changes still to save`, 'info'); };
        // (a device placed that changes what the project is: its write and its plan one command, #7536; refused before it, #9296)
        if (shape && !shape.placed && shownSystem()?.file === path && await benchChanged(opts)) return { refused: true };
        const later = (fn) => afterSave(fn, (e) => logError(`${path}: ${e.message}`));
        if (shape && !shape.placed) return later(() => B.benchChangeCommand(shape, async () => { const w = await write(m, text, stale, opts); if (w === 'stale') later(() => save(opts, tries + 1)); if (w === true) done(); return w === true; }));
        const w = await write(m, text, stale, opts);
        if (w === 'stale') return save(opts, tries + 1);
        if (!w) return { refused: true };
        done();
        if (shape?.placed) later(shape.placed);   // (a single device's sources back, #7570)
        await syncDrawingHdl(path).catch(e => uiLog(`WARNING: HDL not synchronized: ${e.message}`, 'warn'));
      }
      return {
        save: (opts) => save(opts),
        destroy: () => {
          // (one another program changed, or of a project left: not kept, #11787; a new command drops the steps undone, as an edit does)
          const its = d.stepsOver ? null : ed.steps();
          if (its) keepSteps(pj, path, { ...its, texts }, asStep(d.had), { undone: history.restoring() || history.settled() });
          problems.clear(); ed.destroy?.();
        },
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

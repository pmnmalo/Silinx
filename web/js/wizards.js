// Wizards and dialogs modelled on ISE (New Project Wizard, New Source, properties...).
import { nameTaken } from '/core/module-names.js';
import { devicesOf } from '/core/module-places.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { SYNTH_TOOLS, boardOptions, devicePicker, noFlowWarning } from './device-picker.js';
import { constraintsForDevice } from './constraints-format.js';
import { api } from './api.js';
import { PRODUCT, VERSION, VERSION_LABEL, BUILD, REPOSITORY, compareVersions, versionLabel } from '/core/version.js';
import { icons } from './icons.js';
import { h, dialog, confirmDlg, toast } from './ui.js';
import { S, app } from './app.js';
import { appLog, commandError, commandInfo } from './console.js';   // (the application's lines, under every filter, #4729)
import { drawnHdlPath, isView } from '/core/view-hdl.js';
import { assignImported, importSourceFile, deviceDir, libraryModules } from '/core/import-source.js';
import { importAcceptOf } from '/core/source-types.js';
import { reservedNameDiags } from './processes.js';
import { countEvent } from './analytics.js';
import { confirmDeviceChange, folderWithBoard } from './device-change.js';
import { boardTop } from './board-top.js';
import { DEVICES_NOTE, startFields, openNewSystem, syncTemplates, markExamples } from './project-start-ui.js';
import { simulationExample } from '/core/examples.js';
import { startStep } from './project-start-step.js';
import { CIRCUIT_TYPES } from '/core/project-start.js';
import { addProcessorBoards, processorFields, processorSummary, createProcessorProject } from './processor-new.js';
import { deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import { projectToolchain } from '/core/family-profile.js';
import { systemOnBench, noDevice, oneDevice, benchHoldsText, psTopped } from '/core/project-devices.js';
import { isMultiDevice, processorBoardOf } from '/core/processor-board.js';
import { placeLines, placeText } from '/core/project-place.js';
import { currentProject, opened } from './project.js';
import { prefKey } from './prefs.js';
import { safeReleaseUrl } from './release-url.js';
import { NAME_RE } from '/core/ident.js';
import { projectNameError, projectNameFrom, sameProject } from '/core/project-name.js';
import { DEFAULT_LANGUAGE, LANGUAGES, SOURCE_LANGUAGES, asSourceChoice, fileStandard, hdlExtOf, hdlOf, sourceLanguageIn, languageName, languageOf, setLanguage } from '/core/preferred-language.js';
import { silinxFolderError, silinxFolderSkips } from '/core/project-folder.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';
import { openFirstDocument } from './view-state.js';

// Device used when no evaluation board is selected.
const DEFAULT_DEVICE = { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' };

export function field(label, input) { return [h('label', {}, label), input]; }
export function select(options, value) {
  const s = h('select');
  for (const o of options) {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    s.append(h('option', { value: v, selected: v === value }, l));
  }
  return s;
}
// a new source's Language (#6801): the five choices (core SOURCE_LANGUAGES, #8034), at `choice` (or a language given as
// before: asSourceChoice); the HDL a choice writes, its file's end (SystemVerilog's .sv); what an HDL file (`path`, its HDL
// `lang`) is in (a wizard's module again)
export const languageSelect = (choice) => select(SOURCE_LANGUAGES, asSourceChoice(S.project, choice ?? ''));   // (a drawing's too, #8034's phase 4)
export const hdlOfChoice = choice => hdlOf(sourceLanguageIn(S.project, asSourceChoice(S.project, choice ?? '')));
export const extOfChoice = choice => hdlExtOf(sourceLanguageIn(S.project, asSourceChoice(S.project, choice ?? '')));
export const languageNow = (path, lang) => (lang === 'verilog' ? (/\.sv$/i.test(path) ? 'systemverilog' : 'verilog') : `vhdl-${fileStandard(S.project, path)}`);

// Multi-page wizard driver. pages: [{ title, render() -> Node, validate?() -> string|null, noNext?() -> true: Next > disabled }],
// or a function returning the pages now (they may change with a choice on a page: New Source's type). The steps on
// the side and the buttons follow the pages now on every render; bind(refresh) hands the page that changes them a
// way to show the change at once.
// extra: a button before < Back on the pages it is shown on, closing the wizard with its value
// ({ label, value, shown(page), disabled?(), validate?() -> string|null }; New Source's Wizard, #958)
// back: < Back on the first page closes the wizard and calls it (a wizard opened by New Source goes back to it,
// #2082); start: the page shown first; finish: () -> string|null, Finish's last check (#4747: what the wizard makes,
// made; its error in the wizard, beside its fields, never a second box after it closed); className: the dialog's
// class (New Project's: one height for its pages, #6143). The steps list on the left: the pages' titles, the one shown
// highlighted; a wizard opened by Add Source (its back) has Add Source's step before its own, done (#7794: one flow)
export function wizard(title, pages, { width = 720, finishLabel = 'Finish', extra = null, bind = null, back = null, start = 0, finish = null, className = '' } = {}) {
  const now = typeof pages === 'function' ? pages : () => pages;
  return new Promise(resolve => {
    let idx = start;
    const side = h('div', { class: 'wiz-side' });
    const main = h('div', { class: 'wiz-main' });
    const err = h('div', { style: { color: 'var(--danger)', minHeight: '16px', marginTop: '6px' } });
    const body = h('div', {}, h('div', { class: 'wiz' }, side, h('div', { style: { flex: 1, display: 'flex', flexDirection: 'column' } }, main, err)));
    let ctl;
    // the steps and the buttons of the pages now
    const refresh = () => {
      const ps = now(), p = ps[idx];
      side.replaceChildren(h('div', { class: 'logo' }, 'Silinx'), ...(back ? [h('div', { class: 'step done' }, 'New or Imported Source')] : []), ...ps.map((q, i) => h('div', { class: `step${i === idx ? ' cur' : ''}` }, q.title)));
      if (!ctl) return;
      const k = extra ? 1 : 0;
      if (extra) { const b = ctl.buttons[0].el; b.style.display = extra.shown(p) ? '' : 'none'; b.disabled = !!extra.disabled?.(); }
      ctl.buttons[k].el.disabled = idx === 0 && !back;
      ctl.buttons[k + 1].el.textContent = idx === ps.length - 1 ? finishLabel : 'Next >';
      ctl.buttons[k + 1].el.disabled = !!p.noNext?.();
    };
    const render = () => {
      const p = now()[idx];
      main.replaceChildren();
      main.append(h('h3', {}, p.title), p.node ||= p.render());
      p.onShow?.();
      refresh();
      err.textContent = '';
    };
    bind?.(refresh);
    // (a check that fails, the server stopped or the storage refused: said here too, #11465)
    const said = async (fn) => { try { return await fn(); } catch (e) { return e.message; } };
    const next = async () => {
      const msg = await said(() => now()[idx].validate?.());
      if (msg) { err.textContent = msg; return false; }
      if (idx === now().length - 1) {
        const fail = await said(() => finish?.());
        if (fail) { err.textContent = fail; return false; }
        return true;
      }
      idx++; render();
      return false;
    };
    dialog({
      title, width, body, className,
      buttons: [
        ...(extra ? [{ label: extra.label, value: extra.value, validate: async () => { const msg = await said(() => extra.validate?.()); err.textContent = msg || ''; return !msg; } }] : []),
        { label: '< Back', value: 'back', validate: () => { if (idx > 0) { idx--; render(); return false; } return !!back; } },
        { label: 'Next >', primary: true, value: true, validate: next },
        { label: 'Cancel', value: false },
      ],
      onOpen: c => { ctl = c; render(); },
    }).then(v => (v === 'back' ? Promise.resolve(back()).then(() => resolve(false)) : resolve(v)));
  });
}

// ------------------------------------------------------------------ New Project
// A project with this name already exists: ask whether to replace it. With the server the old
// project is moved to <workspace>/.trash (recoverable); in the standalone edition it is deleted,
// unless the projects are kept in a workspace folder on the disk (it has a .trash folder too).
const deletesProjects = () => api.standalone && !api.keepsTrash;
// (a project of the name in another case too: the same folder on a case-insensitive file system, #3538)
export async function askReplaceProject(name) {
  const pname = sameProject(await api.projects(), name)?.name;
  if (!pname) return true;
  return confirmDlg('Replace Project',
    `A project named '${pname}' already exists.\n\nReplace it? ${deletesProjects() ? 'The existing project will be deleted from this browser.' : 'The existing project is moved to the workspace .trash folder.'}`);
}
// Replace an existing project by running `fn` (an import): the old project is removed first; if
// the import then fails, it comes back from a snapshot taken before (a Silinx zip of the whole project)
// and is opened again if it was open. Should the restore fail
// too, the server still has the old project in the workspace .trash folder. With no .trash folder (the browser's storage)
// and no snapshot, nothing is removed: the error says why (#9298).
export async function replaceProjectWith(pname, fn) {
  const old = sameProject(await api.projects(), pname)?.name, exists = !!old;
  const wasOpen = !!old && S.project?.name === old;
  let backup = null;
  if (exists) {
    try { backup = { zip: (await api.exportZip(old, 'silinx')).blob }; } catch (e) {
      // (no snapshot: the server keeps the old project in .trash)
      if (deletesProjects()) throw new Error(`the project '${old}' was not replaced: its backup could not be made (${e.message})`);
    }
  }
  await removeExistingProject(pname);
  try { return await fn(); }
  catch (e) {
    try { await api.deleteProject(pname); } catch { /* nothing was created */ }
    let restored = false;
    try {
      if (backup?.zip) { await api.importZip(old, backup.zip); restored = true; }
    } catch { /* keep the import error */ }
    if (restored) {
      appLog(`The previous project '${old}' was restored.`, 'info');
      if (wasOpen) { try { await app.openProject(old); app.showOpenedPage(); } catch { /* it is in the project list */ } }
    } else if (exists && !deletesProjects()) appLog(`The previous project '${old}' is in the workspace .trash folder.`, 'info');
    throw e;
  }
}

async function removeExistingProject(name) {
  const pname = sameProject(await api.projects(), name)?.name;
  if (!pname) return;
  if (S.project?.name === pname) await app.closeProject();
  const r = await api.deleteProject(pname);
  if (r?.warning) appLog(r.warning, 'warn');   // (its versions not deleted, #10557)
  appLog(`Project '${pname}' replaced${deletesProjects() ? '' : ' (the old one is in the workspace .trash folder)'}.`, 'info');
}


export async function newProjectWizard({ template = 'empty' } = {}) {
  const db = S.devices || await api.devices();
  const templates = await api.templates().catch(() => []);
  const st = {
    name: template !== 'empty' ? template : '', template, board: '',
    device: { ...DEFAULT_DEVICE }, lang: 'vhdl',
  };
  // where the project goes: the server's workspace folder; in the browser edition, the browser's
  // storage or the workspace folder picked on the disk (#107, #125)
  const kept = api.standalone ? api.storage() : null;
  const where = !kept ? { location: '<workspace>/', hint: 'Projects are stored in the Silinx workspace folder (default ~/Silinx-projects).' }
    : kept.kind === 'folder' ? { location: `${kept.folder}/`, hint: `Projects are kept in the folder ${kept.folder} on the disk (File ▸ Open Workspace Folder… to change it).` }
      : { location: 'this browser: ', browser: true, hint: kept.supported ? "Projects are kept in this browser's storage (File ▸ Open Workspace Folder… keeps them in a folder on the disk)." : "Projects are kept in this browser's storage (a folder on the disk needs Chrome or Edge)." };
  const name = h('input', { type: 'text', value: st.name, placeholder: 'project name' });
  const tplSel = select([['empty', 'Empty project'], ...templates.map(t => [t, `Example: ${t}`])], template);
  syncTemplates(tplSel, 'board');   // (a single device's first: no multi-device example, #4702)
  // what the project starts with, asked first (#5041, #3780, #6906): a circuit (no device), a single device, or several
  // (multi-device)
  const starts = startStep('single', () => syncStart());
  const tplField = field('Example:', tplSel);   // (Start from before #6906: Start with is the first page's)
  const boardSel = select(boardOptions(db), '');
  // (the processor boards, a single device project's alone, #5756: web/js/processor-new.js)
  addProcessorBoards(boardSel);
  const proc = processorFields(boardSel);
  const dp = devicePicker(db, st.device);
  boardSel.addEventListener('change', () => {
    syncStart();
    const b = db.boards.find(x => x.id === boardSel.value);
    st.device = b ? { ...b.device } : { ...DEFAULT_DEVICE };
    dp.set(st.device);
    dp.disable(!!b);
  });
  // the synthesis tool: the device's first, not asked (#6143: Silinx, or on the Artix-7 AMD Vivado; Design Properties
  // changes it), its simulator SSim
  const synthSel = select(SYNTH_TOOLS, 'silinx');
  dp.lockSynth(synthSel, null);   // (the device's first: Silinx, or on the Artix-7 AMD Vivado, #3146)
  // (VHDL-93, VHDL-2008 or Verilog: the VHDL standard the project's, #6147; by default the FPGA's of Settings ▸ Device
  // Languages, #7192)
  const langSel = select(LANGUAGES, await (await import('./device-languages.js')).deviceLanguages().then((l) => l.fpga, () => DEFAULT_LANGUAGE));
  // (an example chosen leaves the board, the device and the language as the user set them, in either order, #7930: the
  // example made for them; before, its own board and language were written over them, #6270, #6898)
  const isDesign = () => starts.circuit();   // (from a Circuit example too, #5757)
  const fpgaList = [boardSel, dp.famSel, dp.partSel, dp.pkgSel, dp.spdSel, langSel];
  const fpgaFields = startFields(() => isDesign() || starts.multi(), fpgaList);
  const syncStart = () => {
    // (each start its examples, #4702, #5757: a Circuit project's its Circuit Type's, #12125; a single device project's its Board Type's, #5874)
    syncTemplates(tplSel, starts.start(), starts.boardType(), boardSel.value, starts.circuitType() ?? undefined);
    markExamples(tplSel, starts.start() === 'single' && starts.boardType() === 'fpga' ? boardSel.value || null : null);
    nameFromTemplate();   // (another start's examples: Empty project chosen again, the example's name gone)
    fpgaFields();
    systemNote.style.display = starts.multi() ? '' : 'none';
    syncHint();
    proc.sync(fpgaList, starts.boardType(), tplSel.value !== 'empty');
  };
  const systemNote = h('div', { class: 'hint system-note', style: { display: 'none' } }, DEVICES_NOTE);
  // (the settings' lead: the Board mode's, a design and simulation project and a System have no device to choose)
  const settingsHint = h('div', { class: 'hint wiz-section' }, 'Select the device and design flow for the project.');
  const syncHint = () => { settingsHint.style.display = isDesign() || starts.multi() ? 'none' : ''; };
  // the name from Start from (#6175): an empty name, or the one the example chosen before gave, becomes the example's
  // name (empty again for Empty project); a name typed is the user's, never changed
  let fromTemplate = template !== 'empty' ? template : '';
  const nameFromTemplate = () => {
    const now = tplSel.value !== 'empty' ? tplSel.value : '';
    if (!name.value.trim() || name.value.trim() === fromTemplate) name.value = now;
    fromTemplate = now;
  };
  tplSel.addEventListener('change', () => { nameFromTemplate(); syncStart(); });
  // the project's name and location, then its device and design flow: one page (ISE's Create New Project and Project
  // Settings, #6143)
  const p1 = {
    title: 'Create New Project',
    render: () => h('div', { class: 'new-project-page' },
      h('div', { class: 'hint' }, 'Enter a name and location for the project.'),
      h('div', { class: 'form-grid' },
        ...field('Name:', name),
        ...field('Location:', h('input', { type: 'text', value: where.location + (st.name || '…'), disabled: true })),
        ...tplField),
      // (in the browser's storage, in red: clearing the browser's data loses them, #4957)
      h('div', { class: where.browser ? 'hint storage-browser' : 'hint', style: { marginTop: '6px' } }, where.hint),
      settingsHint, systemNote,
      h('div', { class: 'form-grid' },
        // (no Product Category: ISE's, one option, All, filtering nothing, #6173)
        ...field('Evaluation Development Board:', boardSel)),
      // (the device's short fields two by two: the page fits a laptop's screen; one by one on a narrow one)
      h('div', { class: 'form-grid wiz-pairs' },
        ...field('Family:', dp.famSel),
        ...field('Device:', dp.partSel),
        ...field('Package:', dp.pkgSel),
        ...field('Speed:', dp.spdSel)),
      h('div', { class: 'form-grid' },
        ...field('Preferred Language:', langSel),
        ...proc.rows,   // (a Pico's Python firmware, #5756: last, the other fields' order kept)
      )),
    validate: async () => {
      const bad = projectNameError(name.value.trim());   // (the server's rule and message, core/project-name.js, #3538)
      if (bad) return bad;
      st.replace = false;
      const other = sameProject(await api.projects(), name.value.trim())?.name;
      if (other) {
        if (!await askReplaceProject(other)) return `A project named '${other}' already exists: choose another name.`;
        st.replace = true;
      }
      return null;
    },
    onShow: () => syncStart(),
  };
  const summary = h('div');
  const p3 = {
    title: 'Project Summary',
    render: () => summary,
    onShow: () => {
      summary.replaceChildren();
      const b = db.boards.find(x => x.id === boardSel.value);
      if (proc.chosen()) { summary.append(h('pre', { class: 'code-box', 'data-i18n-lines': '' }, processorSummary(name.value.trim(), proc.chosen(), proc.runtime(), tplSel.value))); return; }
      if (starts.multi()) {
        summary.append(h('pre', { class: 'code-box', 'data-i18n-lines': '' }, `Project Navigator will create a new project with the following specifications.\n\n` +
          `Project:\n  Project Name: ${name.value.trim()}\n  Template:     ${tplSel.value}\n  Start with:   Multi-device\n\n` +
          `Flow:\n  Top-Level Source: its bench (FPGA and microcontroller boards)\n  Simulator:        Simulate Bench`));
        return;
      }
      if (isDesign()) {
        summary.append(h('pre', { class: 'code-box', 'data-i18n-lines': '' }, `Project Navigator will create a new project with the following specifications.\n\n` +
          `Project:\n  Project Name: ${name.value.trim()}\n  Template:     ${tplSel.value}\n  Start with:   Circuit\n  Circuit Type: ${CIRCUIT_TYPES.find(x => x.id === starts.circuitType()).label}`));   // (no Simulator: SSim not asked, #6176)
        return;
      }
      summary.append(h('pre', { class: 'code-box', 'data-i18n-lines': '' },
        `Project Navigator will create a new project with the following specifications.\n\n` +
        `Project:\n  Project Name: ${name.value.trim()}\n  Template:     ${tplSel.value}\n  Start with:   Single device\n\n` +
        `Device:\n  Board:        ${b ? b.name : 'None Specified'}\n  Family:       ${dp.familyName()}\n  Device:       ${dp.value().part.toUpperCase()}\n  Package:      ${dp.value().package.toUpperCase()}\n  Speed:        ${dp.value().speed}\n\n` +
        // (no Synthesis Tool nor Simulator: not asked, the device's tool and SSim, Design Properties' to change, #6176)
        `Flow:\n  Preferred Language: ${languageName(langSel.value)}`));
    },
  };
  // (an example asked for: an FPGA project, its kind's page passed)
  const ok = await wizard('New Project Wizard', [starts.page, p1, p3], { width: 800, className: 'new-project-wizard', start: template !== 'empty' ? 1 : 0 });
  if (!ok) return;
  try {
    if (st.replace) await removeExistingProject(name.value.trim());
    if (proc.chosen()) { await createProcessorProject(name.value.trim(), proc.chosen(), proc.runtime(), tplSel.value); countEvent('new-project'); app.showOpenedPage(); toast(`Project ${name.value.trim()} created`, 'ok'); return; }
    // (an empty project of its mode, #5786: its top added with New Source, as any module)
    const design = isDesign(), asSystem = starts.multi();
    const pj = await api.createProject(asSystem ? { name: name.value.trim(), template: tplSel.value, start: 'multi' } : design ? { name: name.value.trim(), template: tplSel.value, start: 'circuit', circuitType: starts.circuitType() } : {
      name: name.value.trim(), template: tplSel.value,
      device: dp.value(),
      board: boardSel.value || null,   // (None Specified: no board, an example's too, #6898)
    });
    countEvent('new-project');
    // (an example's in the language chosen, #7930: core/example-language.js, as the MCP's new_project_from_example)
    const example = tplSel.value !== 'empty' && !design && !asSystem;
    if (!asSystem && !example) setLanguage(pj, design ? DEFAULT_LANGUAGE : langSel.value);   // (a System's nodes have their own, #6270)
    if (!design && !asSystem) pj.synthTool = synthSel.value;
    await api.saveProject(pj.name, pj);
    const inLanguage = example ? await (await import('/core/example-language.js')).exampleInLanguage((await import('./page-store.js')).pageStore(), pj.name, langSel.value, { example: tplSel.value }) : { lines: [] };
    // (the browser edition: the chosen board's pins, as the server's, #2430; written as it opens, before a process chosen
    // meanwhile runs, #10309)
    const pins = api.standalone && tplSel.value !== 'empty' && !asSystem;
    await app.openProject(pj.name, pins ? { finish: () => app.boardUcf().catch(e => commandError('New Project', e.message)) } : {});
    if (noFlowWarning(pj.device)) appLog(noFlowWarning(pj.device), 'warn');
    for (const l of inLanguage.lines) appLog(l, /^WARNING/.test(l) ? 'warn' : 'info');
    // (on a board: the ports it has no part for, left unconnected, said, #8356, as the MCP's new_project_from_example; the
    // browser edition's Update Constraints says them)
    if (!pins && example && pj.board && pj.constraints) await (await import('./board-ports-ui.js')).sayNewProjectPins();
    // (an example with no board: its bench the chip and the parts around it, said, #6898)
    if (tplSel.value !== 'empty' && !design && !asSystem && !pj.board) {
      // (its pins chosen by Silinx on another package, #8049: its constraints' header says so)
      const line = (await import('/core/chip-bench.js')).chipBenchLine(JSON.parse(await api.readFile(pj.name, 'bench.circ.json').catch(() => 'null')), pj.constraints ? await api.readFile(pj.name, pj.constraints).catch(() => null) : null);
      if (line) { const warn = / not wired/.test(line); appLog(`${warn ? 'WARNING: ' : ''}${pj.name}: ${line}.`, warn ? 'warn' : 'info'); }
    }
    // (an example on a board without all it uses: the parts on its bench, said, #10324)
    if (example && pj.board) {
      const line = (await import('/core/board-example-bench.js')).boardBenchLine(JSON.parse(await api.readFile(pj.name, 'bench.circ.json').catch(() => 'null')));
      if (line) appLog(`${pj.name}: ${line}.`, 'info');
    }
    app.showOpenedPage();
    // (an example's circuit first, #6786: its bench, or a circuit of its own; with none, its Design Summary; an empty
    // System's, its System, #4702; a simulation-only example's, its test bench, #9116)
    const first = tplSel.value !== 'empty' && (await import('/core/first-document.js')).firstDocument((await api.project(pj.name)).fileTree || [], { top: pj.top, circuitProject: noDevice(pj), testBench: simulationExample(tplSel.value) ? pj.simTop : '' });
    // (behind a document the user opened meanwhile, #9965)
    if (first) await openFirstDocument(first);
    else if (asSystem) await openNewSystem(pj.name);   // (its System, its top, #4702)
    else if (design) await openFirstDocument('bench.circ.json');   // (an empty Circuit project's bench, its breadboard and supply ready, #7745)
    toast(`Project ${pj.name} created`, 'ok');
  } catch (e) { commandError('New Project', e.message); }
}

// a date as the lists show it: 2026-10-24 15:07, local time
const dateText = ms => { const d = new Date(ms), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };

export async function openProjectDialog() {
  // the projects by when they were last changed or opened, the newest first, that date last (#1156); no Top column (its
  // top module said little, #4314)
  // (the browser edition's store, loaded as the list is first shown, not at start-up, #5093)
  const { byLastUsed } = await import('./project-store.js');
  const list = byLastUsed(await api.projects(), opened());
  const tbl = h('table', { class: 'grid open-project-list' }, h('tr', {}, h('th', {}, 'Project'), h('th', {}, 'Device'), h('th', {}, 'Board'), h('th', {}, 'Stored In'), h('th', {}, 'Last Used')));
  const rows = [];
  for (const p of list) {
    // (a project with no device: no FPGA device, #3891; several devices: none of their own, #7547; a processor board's: its
    // board, no FPGA device, #7631; the Board cell what its bench holds, no type of project, #7925)
    const design = noDevice(p), multi = !design && isMultiDevice(p), proc = !!processorBoardOf(p);
    const tr = h('tr', { 'data-project': p.name }, h('td', { 'data-no-i18n': '' }, p.name),   // (its name: not translated, 'clock' not 'relógio', #4705)
      // (a damaged one, its silinx.json unreadable: said in its row, why in its tip; opened, the console says it, #4755)
      p.damaged ? h('td', { class: 'pj-damaged', colspan: 2, title: p.damaged }, 'Damaged: silinx.json cannot be read')
        : h('td', {}, p.device && !design && !multi && !proc ? `${p.device.part}${p.device.speed}-${p.device.package}` : ''), p.damaged ? null : h('td', {}, benchHoldsText(p)),
      // (where it is kept: the workspace folder or this browser's storage, its GitHub repository, #4314)
      h('td', { class: 'pj-place', title: placeText(p) }, ...placeLines(p).map((l, i) => h('div', i ? { 'data-no-i18n': '' } : {}, l))),
      h('td', { class: 'pj-used', 'data-no-i18n': '' }, p.used ? dateText(p.used) : ''));
    tr.addEventListener('dblclick', e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { sel.set([p.name]); document.querySelector('.dlg .btn.primary')?.click(); } });
    tbl.append(tr);
    rows.push({ tr, name: p.name });
  }
  // several selected, and Delete (#5785, web/js/open-project-delete.js): Open for one project, Delete for one or more
  let btns = [];
  const enable = names => { if (btns[0]?.el) { btns[0].el.disabled = names.length !== 1; btns[1].el.disabled = !names.length; } };
  const del = async names => {
    const { deleteProjects } = await import('./open-project-delete.js');
    for (const n of await deleteProjects(names)) { const i = rows.findIndex(r => r.name === n); rows[i].tr.remove(); rows.splice(i, 1); }
    sel.set(sel.names().filter(n => rows.some(r => r.name === n)));
    tbl.focus();
  };
  const { listSelection } = await import('./open-project-delete.js');
  const sel = listSelection(tbl, rows, { onChange: enable, onDelete: del });
  const r = await dialog({
    title: 'Open Project', width: 800, className: 'open-project',
    body: h('div', {}, list.length ? h('div', { style: { maxHeight: '320px', overflow: 'auto', border: '1px solid var(--frame)' } }, tbl) : h('div', {}, 'No projects found in the workspace.')),
    buttons: [{ label: 'Open', primary: true, value: () => (sel.names().length === 1 ? sel.names()[0] : null), disabled: true },
      { label: 'Delete', keep: true, disabled: true, value: () => del(sel.names()) }, { label: 'Cancel', value: null }],
    onOpen: ({ buttons }) => { btns = buttons; },
  });
  if (r) { await app.openProject(r); app.showOpenedPage(); }
}

// ISE outputs that never need importing (regenerated by the flow), and a size cap per file.
const ISE_OUTPUT_DIRS = /(^|\/)(xst|_ngo|_xmsgs|iseconfig|isim|xlnx_auto_0_xdb|planAhead_run_\d+|ipcore_dir\/tmp|build|\.Xil)\//i;
const ISE_OUTPUT_FILES = /\.(ngc|ngd|ncd|ngr|ngm|pcf|bld|map|mrp|par|pad|twr|twx|xpi|unroutes|bgn|drc|bit|bin|mcs|prm|syr|lso|xrpt|xwbt|ptwx|cmd_log|stx|gise|wdb|exe|log|html|xml)$/i;

// Zip the files picked from a folder (<input webkitdirectory>), relative to that folder: an ISE project's (its outputs
// left out), or a Silinx project's (software 'silinx': its hidden files and its build folder left out, as its export's
// zip, core/project-folder.js, #3965).
export async function zipFolderSelection(fileList, software = 'xilinx') { // exported for tests
  const { createZip, browserCodec } = await import('/core/zip.js');
  const files = [...fileList];
  const rootName = (files[0]?.webkitRelativePath || '').split('/')[0];
  const silinx = software === 'silinx';
  const entries = [];
  let skipped = 0;
  for (const f of files) {
    const rel = (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name;
    if (silinx ? silinxFolderSkips(rel) : ISE_OUTPUT_DIRS.test(rel) || ISE_OUTPUT_FILES.test(rel) || f.size > 20 * 1024 * 1024 || /(^|\/)\./.test(rel)) { skipped++; continue; }
    entries.push({ path: rel, data: new Uint8Array(await f.arrayBuffer()) });
  }
  if (silinx) { const e = silinxFolderError(entries.map(x => x.path), rootName); if (e) throw new Error(e); }
  else if (!entries.some(e => /\.xise$/i.test(e.path))) throw new Error(`no .xise project file in the folder '${rootName}'`);
  const zip = await createZip(entries, browserCodec());
  return { blob: new Blob([zip], { type: 'application/zip' }), rootName, count: entries.length, skipped };
}

// ------------------------------------------------------------------ replacing an existing file
// A wizard that would create a file which already exists asks once whether to replace it: Replace / Cancel (#1467)
// (returns null = go on, or the message that keeps the wizard on its page).
export function replaceGuard(title) {
  const ok = new Set();
  return async (path) => {
    if (!(filesState.diskTree || filesState.fileTree).includes(path) || ok.has(path)) return null;   // on disk (also a file removed from the project)
    if (await confirmDlg(title, `${path} already exists.\n\nReplace it? Its current contents will be lost.`, { yes: 'Replace', no: 'Cancel' })) { ok.add(path); return null; }
    return `${path} already exists: choose another name.`;
  };
}
// close the editors of a file about to be replaced (its new contents are opened afterwards); a drawing's HDL file,
// generated from it (generatedFile), goes with it: made again from the new drawing when the project is reloaded
// (#1467: else it was in the new drawing's way, a clash)
export async function closeBeforeReplace(path) {
  let owned = null;
  if (isView(path)) { try { owned = JSON.parse(designState.viewTexts?.[path] ?? '').generatedFile || null; } catch { /* not read */ } }
  for (const p of [path, owned].filter(Boolean)) {
    for (const d of [...docsState.docs]) {
      if (d.path === p || String(d.id || '').endsWith(`:${p}`)) { d.dirty = false; clearTimeout(d._autosave); await app.closeDoc(d); }
    }
  }
  if (owned && (filesState.diskTree || filesState.fileTree || []).includes(owned)) await api.deleteFile(S.project.name, owned).catch(e => { if (e.status !== 404) throw e; });   // (the replaced drawing's own file: not there any more is nothing to do, #9761)
}
// every file of the project that declares a module, two places' of one name both (#9242, core/module-names.js nameTaken's)
export const declaredModules = () => {
  const own = designState.modules, seen = new Set(own.map(m => `${m.name.toLowerCase()} ${m.file}`)), parts = designState.partModules;
  const more = (designState.lib?.parsed ?? []).flatMap(p => p.units.filter(u => u.kind === 'module' || u.kind === 'package').map(u => ({ name: u.name, file: p.file })));
  return [...own, ...more.filter(m => !seen.has(`${m.name.toLowerCase()} ${m.file}`)).map(m => (parts?.has(m.name.toLowerCase()) ? { ...m, part: true } : m))];
};
// the project's devices' ids (their folders)
export function deviceIds() {
  let bench = null;
  try { bench = JSON.parse(designState.viewTexts?.[BENCH_PATH] ?? 'null'); } catch { /* none */ }
  return devicesOf(S.project, bench).map(d => d.id);
}
// the module that takes the name for one in `path` (its place's or the Library's, #9242), not of the file being replaced
export const moduleElsewhere = (name, path) => nameTaken(declaredModules().filter(m => designState.hdlToSch?.[m.file] !== path), name, path, [], deviceIds());   // (the synchronized HDL of a schematic / chart being replaced)

// the HDL file a new drawing (`path`, its module `name`) gets (drawnHdlPath, #207) is taken by a file
// that is not its own (#230): the message that keeps the wizard on its page, or null
export function drawnHdlTaken(path, name, lang) {
  if (!isView(path)) return null;
  const hdl = drawnHdlPath(path, name, lang);
  if (!(filesState.diskTree || filesState.fileTree || []).includes(hdl) || designState.hdlToSch?.[hdl] === path) return null;
  return `${hdl} already exists: the HDL generated from the new source would be written there. Choose another name.`;
}

// ------------------------------------------------------------------ Add Source (web/js/new-source.js, #405, #6417)
export { newSourceWizard } from './new-source.js';

/** Add Copy to Project… and Import Test Bench… (`role`: the association first chosen; `title`: Import Test Bench,
 *  Simulation only, #1385, #1501; `node`: a System's node, else the selected one, else the project's first): the files
 *  picked, then importSources. Add Source's Import Files tab is the same, #6417. */
export async function addSourceDialog({ role = 'design', title = 'Add Copy to Project', node = null } = {}) {
  const D = await import('./design-bench.js'), at = D.newSourcePlace('src', node);
  const device = at?.kind ?? D.singleKind(), part = at ? at.device : S.project?.device;   // (an FPGA's family's constraints only, #6096)
  const inp = h('input', { type: 'file', multiple: true, accept: importAcceptOf(device, part) });
  // (no association asked: Add Copy to Project's All, Import Test Bench's Simulation only, #1501)
  const r = await dialog({
    title, width: 480,
    body: h('div', { class: 'form-grid' }, ...field('Files:', inp)),
    buttons: [{ label: 'OK', primary: true, value: true }, { label: 'Cancel', value: null }],
  });
  if (r) await importSources([...inp.files], { role, title, node });
}

/** The files `files` (File objects) copied into the project (Add Source's Import Files, #6417, and addSourceDialog's):
 *  of the device's kind only (core/source-types.js), in its node's folder (`node`, as addSourceDialog's); `ps`: a Zynq's
 *  PS row's, its program's files into its ps/, #6100; `role` their association; `title` the messages'. */
export async function importSources(files, { role: first = 'design', title = 'Add Source', node = null, ps = false } = {}) {
  const D = await import('./design-bench.js'), at = D.newSourcePlace('src', node);
  const device = at?.kind ?? D.singleKind(), part = at ? at.device : S.project?.device;
  // (a Zynq's PS row's: its program's files into its ps/, #6100)
  const Z = ps ? await import('/core/zynq-ps.js') : null;
  const role = { value: typeof first === 'string' ? first : 'design' };
  const written = [];
  const tree = [...filesState.fileTree];
  // (the project's modules: a copy declaring a name its place or the Library has refused, #7732, #9242; as compiled, the Library's drawings')
  const library = [...declaredModules().filter(m => m.kind !== 'package').map(m => ({ name: m.name, file: m.file, part: m.part, drawing: designState.hdlToSch?.[m.file] })),
    ...libraryModules(tree.filter(f => /^lib\//i.test(f) && /\.json$/i.test(f)).map(path => ({ path })))];
  const { importFileRefusal } = await import('/core/source-guard.js');   // (a drawing judged by its kind too, #8042)
  for (const f of files) {
    // through the import gate (#2830): a file it refuses is not added, said in the console; a drawing named with a
    // reserved word refused (#679) (core/import-source.js)
    const why = ps ? Z.psImportRefusal(f.name) : importFileRefusal(device, f.name, part);
    if (why) { commandError(title, why); continue; }
    const c = importSourceFile(f.name, new Uint8Array(await f.arrayBuffer()), role.value, at?.node, { ps, device: deviceDir(S.project), src: at?.location, library, devices: deviceIds() });   // (a device's folder, #7013)
    if (c.refused === 'gate') { appLog(`WARNING: ${c.message}`, 'warn'); continue; }
    if (c.refused) { await commandError(title, c.message); continue; }
    if (c.warning) appLog(`WARNING: ${c.warning}`, 'warn');
    if ((filesState.diskTree || filesState.fileTree).includes(c.path) && !await confirmDlg(title, `${c.path} already exists in the project. Replace it with the copy of ${f.name}?`)) continue;
    await api.writeFile(S.project.name, c.path, c.text);
    written.push(c.path);
  }
  if (!written.length) return;
  // the association (role) of exactly the files written, and the constraints file
  const pj = assignImported(await api.project(S.project.name), written, role.value, tree, at?.node, { ps });
  delete pj.fileTree;
  await api.saveProject(pj.name, pj);
  // (a PS's first .c its device's program, alone or beside others, #11686)
  if (ps) await (await import('/core/zynq-ps-new.js')).importedPs((await import('./page-store.js')).pageStore(), pj.name, written, S.project, { files: [...tree, ...written], texts: designState.viewTexts || {} });
  await app.reloadProject();
  appLog(`Added ${written.length} source file(s).`, 'ok');
  for (const d of reservedNameDiags().filter(d => written.includes(d.file))) appLog(`WARNING:${d.tool} - "${d.file}" Line ${d.line}: ${d.message}`, 'warn');
}

export async function sourceProperties(path) {
  const f = S.project.files.find(x => x.path === path);
  const { setSourceLanguage, setFileLanguage, sourceLanguageChoice } = await import('./drawings-lang.js');
  const own = await sourceLanguageChoice(path);
  if (!f && !own) return;
  // (the five choices, #6801: a VHDL file written by hand its standard alone, Verilog and SystemVerilog shown, not chosen;
  // a drawing's every one, #8034)
  const lang = own && select(SOURCE_LANGUAGES, own.choice);
  if (lang && own.vhdlOnly) for (const v of ['verilog', 'systemverilog']) Object.assign(lang.querySelector(`option[value="${v}"]`), { disabled: true, title: 'A VHDL file written by hand: its VHDL standard only' });
  const shown = path;
  const r = await dialog({
    title: `Source Properties - ${shown}`, width: 440,
    body: h('div', { class: 'form-grid' }, ...field('File:', h('span', {}, shown)), ...field('Language:', lang || h('span', {}, f.lang))),
  });
  if (!r || !lang || lang.value === own.choice) return;
  if (own.file) await setFileLanguage(own.file, lang.value); else await setSourceLanguage(own.drawing, lang.value);
  await app.reloadProject();
}

export async function projectProperties() {
  const db = S.devices || (S.devices = await api.devices().catch(() => null));
  if (!db) return commandError("Design Properties", "The device database could not be loaded (is the Silinx server running?).");
  const pj0 = S.project;
  let pj = pj0;
  // (the device's properties, #6808: the project's name is Project Properties'; a project with no FPGA of its own, no
  // device or several on its bench, has none, #7925 A3)
  if (!oneDevice(pj) || (systemOnBench(pj) && !pj.top)) return commandInfo('Design Properties', 'This project has no FPGA of its own: its name is in Project Properties (the project\'s menu in the Design pane, or the Project menu).');
  const boardSel = select(boardOptions(db), pj.board || '');
  const buttons = [{ label: 'OK', value: true, primary: true }, { label: 'Cancel', value: null }];
  const dp = devicePicker(db, pj.device);
  dp.disable(!!pj.board);
  const lang = select(LANGUAGES, languageOf(pj));   // (#6147)
  // (the project's toolchain, its device's: a project that chose XST, which Silinx no longer runs, the Silinx toolchain, #6940)
  const synth = select(SYNTH_TOOLS, projectToolchain(pj, { standalone: api.standalone }));
  if (psTopped(pj)) synth.disabled = true; else dp.lockSynth(synth, pj.synthTool);   // (its own choice kept where the device offers it; a new device's default otherwise)
  boardSel.addEventListener('change', () => {
    const b = db.boards.find(x => x.id === boardSel.value);
    if (b) dp.set(b.device);
    dp.disable(!!b);
  });
  const r = await dialog({
    title: 'Design Properties', width: 520, buttons,
    body: h('div', { class: 'form-grid' },
      ...field('Evaluation Development Board:', boardSel),
      ...field('Family:', dp.famSel),
      ...field('Device:', dp.partSel), ...field('Package:', dp.pkgSel), ...field('Speed:', dp.spdSel),
      // (no Top Module row: Set as Top Module chooses it, #4105; no Top-Level Source Type, #5786)
      // (the project's toolchain, its device's, #6800: Toolchain Settings' This project too)
      ...field('Toolchain:', synth),
      ...field('Preferred Language:', lang)),
  });
  if (!r) return;
  // (the choices applied to the project as it is now: a reload while the dialog was open replaced it, #2281)
  pj = await currentProject();
  if (pj?.name !== pj0.name) return;
  // a new device: the design checked against it first, the user told (#796)
  const next = dp.value();
  if ((next.part !== pj.device.part || next.package !== pj.device.package) && !await confirmDeviceChange(pj, next, db)) return;
  const oldBoard = pj.board, oldDev = `${pj.device.part}-${pj.device.package}`, oldLang = languageOf(pj);
  // (an example's bench as New Project made it, #10324: made again for the new board with its constraints, below)
  const E = boardSel.value && (boardSel.value !== oldBoard || `${next.part}-${next.package}` !== oldDev) ? await import('/core/board-example-bench.js') : null;
  const store = E && (await import('./page-store.js')).pageStore(), example = await E?.exampleBenchOf(store, pj.name);
  const before = structuredClone(pj);   // (its device's folder renamed with its board, #7410)
  pj.board = boardSel.value || null;
  pj.device = dp.value();
  setLanguage(pj, lang.value);
  pj.synthTool = synth.value;
  constraintsForDevice(pj, filesState.fileTree, app.log);
  await app.saveProjectJson();
  // every drawing in the new language, its HDL file made again in it (#1477)
  // (VHDL-93 to VHDL-2008 or back too: their HDL made again in its standard, a VHDL-2008 one's process(all))
  if (lang.value !== oldLang) {
    const n = (await (await import('./drawings-lang.js')).drawingsInLanguage(lang.value)).length;
    appLog(`Preferred Language: ${languageName(lang.value)}${n ? ` (${n} drawing(s) now in it, their HDL made again in it)` : ''}.`, 'info');
  }
  // (its device's folder renamed with its board, #7410: basys2/ to nexys2/, as the MCP's set_design_properties)
  if (await folderWithBoard(before)) pj = await currentProject();
  // (its bench's board the new one's, #6838: core/project-bench.js benchForTarget, as the MCP's set_design_properties)
  const written = [], say = (line) => appLog(line.replace(/^WARNING: /, ''), /^WARNING: /.test(line) ? 'warn' : 'info');
  let bench = null;
  if ((pj.board !== oldBoard || `${pj.device.part}-${pj.device.package}` !== oldDev) && filesState.fileTree.includes('bench.circ.json')) {
    const b = (await import('/core/project-bench.js')).benchForTarget(await api.readFile(pj.name, 'bench.circ.json'), pj);
    if (b) { await api.writeFile(pj.name, 'bench.circ.json', b.text); written.push('bench.circ.json'); if (example) bench = b; else say(b.line); }
  }
  // (the bench open: opened again from its file, its new board or chip shown, #6896)
  await app.reopenFiles(written, () => app.reloadProject());
  appLog(`Device set to ${deviceLabel(pj.device)}${pj.board ? ` (board ${pj.board})` : ''}.`, 'info');
  if (noFlowWarning(pj.device)) appLog(noFlowWarning(pj.device), 'warn');
  const changed = pj.board !== oldBoard || `${pj.device.part}-${pj.device.package}` !== oldDev;
  const board = app.projectBoard();
  // another board: its clock and its inputs' levels as the defaults of the top's generics (#3710)
  if (pj.board !== oldBoard && board && await boardTop(pj, board, app.log)) await app.reloadProject();
  if (changed && board && pj.top && await confirmDlg('Update Constraints',
    `The target changed to the ${board.name}.\nPin locations (LOC) in the constraints file are board specific.\n\nRegenerate ${pj.constraints || 'the UCF'} from the ${board.name} pin table? (ports are matched by name: clk, led, sw, btn, seg, an…)`)) {
    await app.regenerateUcf(board);
    if (example) {
      if (bench) say(bench.plain ?? bench.line);
      const again = await E.remakeExampleBench(store, pj.name, example);
      if (again) say(again);
      await app.reopenFiles(['bench.circ.json'], () => app.reloadProject());
    }
    return;
  }
  // (the constraints kept: the bench too, its wires left off the new board's pins said)
  if (bench) say(bench.line);
  if (changed && !board && filesState.fileTree.includes(pj.constraints)) {
    appLog(`WARNING: check the pin locations in ${pj.constraints} — they must exist on the ${pj.device.package.toUpperCase()} package.`, 'warn');
  } else if (changed && board && filesState.fileTree.includes(pj.constraints)) {
    // (its constraints kept on another board: their ports on another kind's part of it said, #8356, as the MCP's)
    await (await import('./board-ports-ui.js')).sayKeptPins(pj, board);
  }
}

export async function implProperties() {
  const pj0 = S.project;
  let pj = pj0;
  pj.impl ||= {};
  // the Optimization (#2470): Fast, Area or Speed, kept as ISE's Optimization Goal and Effort (GOAL_IMPL); Maximum (#9522),
  // Speed's and impl.maximum, on the families that have it
  const { synthGoal, GOAL_IMPL } = await import('/packages/silinx-fpga/src/index.js');
  const clk = select([['JtagClk', 'JTAG Clock'], ['CCLK', 'CCLK'], ['UserClk', 'User Clock']], pj.impl.startupClk || 'JtagClk');
  // a Spartan-6's Map (#3138): nextpnr's packer, the default since its parity (#3139, #3140), or Silinx's
  const { deviceFamily, s6MapOf, xc7SeedsOf, maximumOf } = await import('/packages/silinx-fpga/src/parts.js');
  const { familyProfile } = await import('/core/family-profile.js');
  const most = !!familyProfile(deviceFamily(pj.device)).maximumChoice;
  const opt = select([['fast', 'Fast'], ['area', 'Area'], ['speed', 'Speed'], ...(most ? [['maximum', 'Maximum']] : [])], most && maximumOf(pj.impl) ? 'maximum' : synthGoal(pj.impl));
  const map = familyProfile(deviceFamily(pj.device)).mapChoice ? select([['nextpnr', 'nextpnr'], ['silinx', 'Silinx']], s6MapOf(pj.impl)) : null;
  // a 7-series' Place & Route (#3825): one seed, or the best Fmax of 3 seeds
  const seeds = familyProfile(deviceFamily(pj.device)).seedsChoice ? select([['1', 'One seed'], ['3', 'Best of 3 seeds (router2)']], String(xc7SeedsOf(pj.impl))) : null;
  const r = await dialog({
    title: 'Process Properties - Synthesis / Implementation / Bitstream', width: 520,
    body: h('div', { class: 'form-grid' },
      ...field('Optimization:', opt),
      ...field('FPGA Start-Up Clock:', clk),
      ...(map ? field('Map (Spartan-6):', map) : []),
      ...(seeds ? field('Place & Route (7-series):', seeds) : []),
      // what each Optimization does (#282, #2470)
      h('div', { class: 'effort-hint', style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } },
        'Fast: one mapping and one placement, the quickest build. Area: the smallest circuit, the mappings for speed tried too. Speed: the fastest circuit, every mapping for speed and several placements tried. ISE gets Speed / Normal, Area / High and Speed / High.'),
      ...(most ? [h('div', { class: 'maximum-hint', style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } },
        'Maximum: Speed with up to 40 placements, for five minutes at most, the fastest kept; about 2 % faster than Speed.')] : []),
      h('div', { style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } }, 'Use JTAG Clock when programming over JTAG (iMPACT, xc3sprog, djtgcfg); CCLK when booting from the PROM/flash.')),
  });
  if (!r) return;
  pj = await currentProject();   // (#2281)
  if (pj?.name !== pj0.name) return;
  // (a place and route engine saved by an earlier version, #2136: nextpnr, the one engine since #2137)
  const { engine, s6Map, xc7Seeds, maximum, ...impl } = pj.impl, max = opt.value === 'maximum';
  pj.impl = { ...impl, ...GOAL_IMPL[max ? 'speed' : opt.value], ...(max && { maximum: true }), startupClk: clk.value, ...((map ? map.value : s6Map) === 'silinx' ? { s6Map: 'silinx' } : {}),
    ...(xc7SeedsOf({ xc7Seeds: seeds ? +seeds.value : xc7Seeds }) === 3 ? { xc7Seeds: 3 } : {}) };
  await app.saveProjectJson();
}

// ------------------------------------------------------------------ toolchain
// (Toolchain Settings: web/js/toolchain-dialog.js, #6800, loaded on first use: the start-up's module budget)
export const toolchainDialog = (...a) => import('./toolchain-dialog.js').then(m => m.toolchainDialog(...a));

export const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
// a link from GitHub's release object (#1444: an answer of api.github.com, kept in localStorage): only to GitHub's own
// origins (web/js/release-url.js), any other URL shown as its text
const releaseLink = (href, text) => (safeReleaseUrl(href) ? link(href, text) : h('span', {}, text));

// ------------------------------------------------------------------ About
// (web/js/about-dialog.js, #8890, loaded on first use: the start-up's budget, the open-source components' list with it)
export const aboutDialog = (...a) => import('./about-dialog.js').then(m => m.aboutDialog(...a));

// the usage counter of the published site (About: Usage counts)
export const GOATCOUNTER_URL = 'https://www.goatcounter.com';

// ------------------------------------------------------------------ Tell us who you are
// the users who want to say so (school, course, role): a GitHub Discussions thread, nothing collected
export const WHO_URL = `https://github.com/${REPOSITORY}/discussions/151`;   // "Who is using Silinx?"
export function whoAreYou() {
  return dialog({
    title: 'Tell Us Who You Are', width: 480,
    body: h('div', {},
      h('p', {}, 'Silinx is free and asks for nothing. If you use it, in a course, a school or on your own, we would like to know: it helps to decide what to improve.'),
      h('p', {}, 'Say hello on GitHub Discussions (a GitHub account is needed): your school or course, your role (teacher, student…), the boards you use. Only what you write there is seen.'),
      h('p', {}, link(WHO_URL, 'Who is using Silinx? (GitHub Discussions)'))),
    buttons: [{ label: 'OK', primary: true, value: true }],
  });
}

// ------------------------------------------------------------------ Check for updates
const REPO = REPOSITORY;

/** Help ▸ Check for Updates…: the running version vs the latest release on GitHub. */
// What changed between the running version and `latest`: the CHANGELOG.md of that release (newest
// first); without it, the "What's new" part of the release text. Never fails (null).
async function whatsNew(latest, rel) {
  const { changesSince, parseChangelog } = await import('/core/changelog.js');
  try {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 4000);   // never hold the dialog long
    const r = await fetch(`https://raw.githubusercontent.com/${REPO}/v${latest}/CHANGELOG.md`, { cache: 'no-store', signal: ctl.signal }).finally(() => clearTimeout(timer));
    if (r.ok) { const secs = changesSince(await r.text(), VERSION, latest); if (secs.length) return secs; }
  } catch { /* offline / no changelog in that release */ }
  const m = /## What's new in (\S+)\s*\n([\s\S]*?)(?=\n## |\n\*\*Silinx\b|$)/.exec(rel?.body || '');
  return m ? parseChangelog(`## ${m[1]}\n${m[2]}`) : null;
}

// a changelog section as DOM (bullets, **bold**, *italic*, `code`; text only, never HTML)
function changesNode(sections) {
  const inline = (text) => {
    const out = [];
    const re = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`/g;
    let at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) out.push(text.slice(at, m.index));
      out.push(m[1] != null ? h('b', {}, m[1]) : m[2] != null ? h('i', {}, m[2]) : h('code', {}, m[3]));
      at = re.lastIndex;
    }
    if (at < text.length) out.push(text.slice(at));
    return out;
  };
  const box = h('div', { class: 'whats-new', style: { maxHeight: '260px', overflow: 'auto', border: '1px solid var(--frame-light)', padding: '4px 10px', margin: '6px 0' } });
  for (const s of sections) {
    box.append(h('div', { style: { fontWeight: 'bold', marginTop: '6px' } }, `${PRODUCT} ${s.version}`));
    const items = [];
    for (const line of s.body.split('\n')) {
      if (/^\s*-\s+/.test(line)) items.push(line.replace(/^\s*-\s+/, ''));
      else if (line.trim() && items.length) items[items.length - 1] += ` ${line.trim()}`;
    }
    box.append(h('ul', { style: { margin: '2px 0 4px 18px', padding: 0 } }, ...items.map(it => h('li', {}, ...inline(it)))));
  }
  return box;
}

// The published site (the stable edition and dev/) serves what its last build made, described by
// version.json next to the page (scripts/build-standalone.mjs --site). There the question is whether
// the site serves another page than the one open (a reload gets it), not GitHub's latest release: a
// release is published minutes before the site is rebuilt from it, and dev/ is built from main (#198).
// null: not on such a site (the application, a downloaded Silinx.html): GitHub's releases.
async function siteVersion() {
  if (!/^https?:$/.test(globalThis.location?.protocol || '')) return null;
  try {
    const r = await fetch(new URL('version.json', location.href), { cache: 'no-store' });
    if (!r.ok) return null;
    const v = await r.json();
    return typeof v?.version === 'string' ? v : null;
  } catch { return null; }
}
const servedLabel = v => versionLabel(v.build, v.version);
const sameBuild = v => servedLabel(v) === VERSION_LABEL;

// Silinx's latest release on GitHub (core/silinx-release.js, loaded when the check runs: its own, not a package's, #7537)
const latestRelease = async () => (await import('/core/silinx-release.js')).latestSilinxRelease(REPO);

// the start-up check's last answer (GitHub allows 60 unauthenticated requests an hour per address:
// a page reloaded many times would use them up), kept an hour, a failure ten minutes
const UPDATE_CACHE = prefKey('silinx.updateCheck');
const cachedRelease = () => {
  try {
    const c = JSON.parse(localStorage.getItem(UPDATE_CACHE) || 'null');
    if (c && Date.now() - c.at < (c.rel ? 3600e3 : 600e3) && c.at <= Date.now()) return c;
  } catch { /* no storage */ }
  return null;
};
const cacheRelease = (rel, kept = { at: Date.now() }) => { try { localStorage.setItem(UPDATE_CACHE, JSON.stringify({ ...kept, rel })); } catch { /* no storage */ } };
// what changed in the start-up check's release, kept with it for its hour (none found, too): About's "at most once an
// hour" is of raw.githubusercontent.com as well (#11358)
async function keptNews(latest, rel) {
  const c = cachedRelease();
  if (c && c.news !== undefined) return c.news;
  const news = await whatsNew(latest, rel);
  if (c?.rel) cacheRelease(c.rel, { at: c.at, news });
  return news;
}

// the setting Help ▸ Check for Updates at Start-up (#488): on unless turned off, kept in localStorage;
// Help ▸ Check for Updates… always works by hand
const UPDATE_ON_START = prefKey('silinx.updateCheckOnStart');
/** Whether the start-up check for updates is on (the default). */
export function updateCheckEnabled() {
  try { return localStorage.getItem(UPDATE_ON_START) !== 'off'; } catch { return true; }
}
export function setUpdateCheckEnabled(on) {
  try { localStorage.setItem(UPDATE_ON_START, on ? 'on' : 'off'); } catch { /* storage unavailable */ }
}

/**
 * At start-up: check the latest release on GitHub (at most once an hour); a newer version opens the
 * update dialog, otherwise one line in the console (no network / GitHub error: nothing shown). With the
 * setting off, nothing leaves: one line in the console says so.
 */
export async function checkUpdatesOnStart() {
  if (!updateCheckEnabled()) { appLog('Check for updates at start-up is off (Help menu); Help > Check for Updates… checks now.', 'info'); return null; }
  // on the site: the page open against the one it serves now
  const served = await siteVersion();
  if (served) {
    if (!sameBuild(served)) return checkUpdatesDialog({ served });
    appLog(`${PRODUCT} ${VERSION_LABEL} is the version this site serves.`, 'info');
    return null;
  }
  let rel;
  const cached = cachedRelease();
  if (cached) {
    if (!cached.rel) return null;
    rel = cached.rel;
  } else {
    try { rel = await latestRelease(); } catch { cacheRelease(null); return null; }
    cacheRelease({ tag_name: rel.tag_name, name: rel.name, html_url: rel.html_url, published_at: rel.published_at,
      assets: (rel.assets || []).map(({ name, browser_download_url, size }) => ({ name, browser_download_url, size })) });
  }
  const latest = String(rel.tag_name || rel.name || '').replace(/^v/i, '');
  if (!latest) return null;
  if (compareVersions(latest, VERSION) > 0) return checkUpdatesDialog({ rel });
  appLog(`${PRODUCT} ${VERSION} is up to date (latest release on GitHub: ${latest}).`, 'info');
  return null;
}

export async function checkUpdatesDialog({ rel: known = null, served = undefined } = {}) {
  const body = h('div', {}, h('p', {}, `Running ${PRODUCT} ${VERSION_LABEL}. Checking for a newer version…`));
  // the dialog at once, filled in when the answer comes (opened after it, the site's version.json or
  // GitHub's release, it came over whatever was done meanwhile: #441); on the site, Reload is added
  // when it serves another page
  let ui = null;
  // (Refresh: checked again, the dialog opened anew with the answer of now, #2013)
  const done = dialog({ title: 'Check for Updates', width: 520, body, buttons: [{ label: 'Refresh', value: 'refresh' }, { label: 'OK', primary: true, value: true }], onOpen: x => { ui = x; } })
    .then(v => { if (v === 'reload') location.reload(); if (v === 'refresh') return checkUpdatesDialog(); return v; });
  // on the site: a newer page served (reload), or this one is the site's
  if (served === undefined && !known) served = await siteVersion();
  if (served) {
    const fresh = sameBuild(served);
    body.replaceChildren(...[
      fresh ? h('p', {}, h('b', {}, `${PRODUCT} ${VERSION_LABEL} is up to date.`)) : h('p', {}, h('b', {}, `This site now serves ${PRODUCT} ${servedLabel(served)}.`)),
      fresh ? h('p', {}, 'It is the version this site serves.') : h('p', {}, `This page is ${VERSION_LABEL}: reload the page to get the new version (your projects are kept).`),
      BUILD ? h('p', { class: 'hint' }, 'This is the development edition, built from the latest code (main): it is updated after every change, before the releases.') : null,
      h('p', {}, 'Releases: ', link(`https://github.com/${REPO}/releases`, `github.com/${REPO}/releases`))].filter(Boolean));
    if (!fresh) ui.dlg.querySelector('.dlg-buttons').prepend(h('button', { class: 'btn', onclick: () => ui.close('reload') }, 'Reload'));
    return done;
  }
  let rel = known;
  try {
    rel ||= await latestRelease();
  } catch (e) {
    body.replaceChildren(h('p', {}, `Running ${PRODUCT} ${VERSION}.`),
      h('p', { style: { color: 'var(--error-fg-2)' } }, `Could not check for updates: ${e.message || e}.`),
      h('p', {}, 'Releases: ', link(`https://github.com/${REPO}/releases`, `github.com/${REPO}/releases`)));
    return done;
  }
  const latest = String(rel.tag_name || rel.name || '').replace(/^v/i, '');
  const cmp = compareVersions(latest, VERSION);
  const when = rel.published_at ? new Date(rel.published_at).toLocaleDateString() : '';
  const assets = (rel.assets || []).map((a) => h('li', {}, releaseLink(a.browser_download_url, a.name), ` (${Math.max(1, Math.round(a.size / 1024))} KB)`));
  if (cmp > 0) {
    const news = await (known ? keptNews : whatsNew)(latest, rel);   // (known: the start-up check's; by hand, asked now)
    body.replaceChildren(...[
      h('p', {}, h('b', {}, `A new version is available: ${PRODUCT} ${latest}`), when ? ` (released ${when})` : ''),
      h('p', {}, `You are running ${VERSION}.`),
      news?.length ? h('div', {}, h('b', {}, "What's new:"), changesNode(news)) : null,
      h('p', {}, 'Release notes and downloads: ', releaseLink(rel.html_url, rel.name || `v${latest}`)),
      assets.length ? h('ul', { style: { margin: '4px 0 8px 18px', padding: 0 } }, ...assets) : null,
      h('p', { class: 'hint' }, 'To update: download silinx-<version>.zip and replace your Silinx folder (your projects in the workspace are kept), or download the new Silinx.html for the standalone edition.')].filter(Boolean));
  } else {
    body.replaceChildren(...[
      h('p', {}, h('b', {}, `${PRODUCT} ${VERSION} is up to date.`)),
      h('p', {}, `Latest release on GitHub: ${latest}${when ? ` (${when})` : ''} — `, releaseLink(rel.html_url, 'release notes')),
      cmp < 0 ? h('p', { class: 'hint' }, 'You are running a development version newer than the latest release.') : null].filter(Boolean));
  }
  return done;
}

export function shortcutsDialog() {
  const rows = [['Ctrl/Cmd+K', 'Command palette: search commands and files'], ['Ctrl+Space', 'Auto-complete'], ['Ctrl/Cmd+/', 'Toggle comment'], ['Ctrl+F / Ctrl+H', 'Find / Replace'], ['Ctrl+G', 'Go to line'], ['F12 or Ctrl/Cmd+Click', 'Go to definition'], ['F2', 'Rename symbol'], ['Ctrl/Cmd+.', 'Quick fix of an error'], ['Ctrl+Q', 'Fold block'], ['Alt+Shift+← / →', 'Move the focused document tab left / right (or drag it)'], ['Double-click process', 'Run process'], ['Double-click instance (schematic)', 'Push into instance'], ['F1 (schematic)', 'Symbol Info of the selected symbol'], ['R / Del (circuit)', 'Turn / delete the selected part'], ['Esc (circuit)', 'End the wire, stop Try it, or back to Select'], ['Esc (state diagram, ASM chart, Petri net)', 'Back to the arrow (an add tool stays on for every click until then)']];
  return dialog({
    title: 'Keyboard Shortcuts', width: 440,
    body: h('table', { class: 'grid' }, ...rows.map(([k, v]) => h('tr', {}, h('td', { style: { fontFamily: 'var(--mono)' } }, k), h('td', {}, v)))),
    buttons: [{ label: 'OK', primary: true, value: true }],
  });
}

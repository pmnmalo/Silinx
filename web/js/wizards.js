// Wizards and dialogs modelled on ISE (New Project Wizard, New Source, properties...).
import { boardOptions, devicePicker, noFlowWarning } from './device-picker.js';
import { constraintsForDevice } from './constraints-format.js';
import { api } from './api.js';
import { PRODUCT, PRODUCT_FULL, VERSION, VERSION_LABEL, BUILD, REPOSITORY, compareVersions, versionLabel } from '/core/version.js';
import { icons } from './icons.js';
import { h, dialog, confirmDlg, toast } from './ui.js';
import { S, app } from './app.js';
import { appLog, commandError } from './console.js';   // (the application's lines, under every filter, #4729)
import { THIRD_PARTY } from '/core/third-party.js';
import { systemsOn } from '/core/build-channel.js';
import { drawnHdlPath, isView } from '/core/view-hdl.js';
import { assignImported, importSourceFile, importSourcePath } from '/core/import-source.js';
import { importAcceptOf, importRefusal } from '/core/source-types.js';
import { reservedNameDiags } from './processes.js';
import { countEvent, siteCounts } from './analytics.js';
import { confirmDeviceChange } from './device-change.js';
import { boardTop } from './board-top.js';
import { SYSTEM_NOTE, kindFields, openNewSystem, syncTemplates } from './project-kind-ui.js';
import { kindStep } from './project-kind-step.js';
import { addProcessorBoards, processorFields, processorSummary, createProcessorProject } from './processor-new.js';
import { deviceLabel } from '/packages/silinx-fpga/src/parts.js';
import { DESIGN_KIND, DESIGN_ONLY_LABEL, isDesignOnly, isSystemProject } from '/core/project-kind.js';
import { placeLines, placeText } from '/core/project-place.js';
import { designOnly, refusedHere } from './design-only.js';
import { byLastUsed } from './project-store.js';
import { currentProject, opened } from './project.js';
import { prefKey } from './prefs.js';
import { safeReleaseUrl } from './release-url.js';
import { NAME_RE } from '/core/ident.js';
import { projectNameError, projectNameFrom, sameProject } from '/core/project-name.js';
import { DEFAULT_LANGUAGE, LANGUAGES, SOURCE_LANGUAGES, asSourceChoice, fileStandard, hdlOf, sourceLanguageIn, hdlLanguageOf, languageName, languageOf, setLanguage } from '/core/preferred-language.js';
import { silinxFolderError, silinxFolderSkips } from '/core/project-folder.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';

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
// a new source's Language (#6801): the four choices (core SOURCE_LANGUAGES), at `choice` (or a language given as before:
// asSourceChoice); the HDL a choice writes; what an HDL file (`path`, its HDL `lang`) is in (a wizard's module again)
export const languageSelect = choice => select(SOURCE_LANGUAGES, asSourceChoice(S.project, choice ?? ''));
export const hdlOfChoice = choice => hdlOf(sourceLanguageIn(S.project, asSourceChoice(S.project, choice ?? '')));
export const languageNow = (path, lang) => (lang === 'verilog' ? 'verilog' : `vhdl-${fileStandard(S.project, path)}`);

// Multi-page wizard driver. pages: [{ title, render() -> Node, validate?() -> string|null, noNext?() -> true: Next > disabled }],
// or a function returning the pages now (they may change with a choice on a page: New Source's type). The steps on
// the side and the buttons follow the pages now on every render; bind(refresh) hands the page that changes them a
// way to show the change at once.
// extra: a button before < Back on the pages it is shown on, closing the wizard with its value
// ({ label, value, shown(page), disabled?(), validate?() -> string|null }; New Source's Wizard, #958)
// back: < Back on the first page closes the wizard and calls it (a wizard opened by New Source goes back to it,
// #2082); start: the page shown first; finish: () -> string|null, Finish's last check (#4747: what the wizard makes,
// made; its error in the wizard, beside its fields, never a second box after it closed); className: the dialog's
// class (New Project's: one height for its pages, #6143)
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
      side.replaceChildren(h('div', { class: 'logo' }, 'Silinx'), ...ps.map((q, i) => h('div', { class: `step${i === idx ? ' cur' : ''}` }, q.title)));
      if (!ctl) return;
      const k = extra ? 1 : 0;
      if (extra) { const b = ctl.buttons[0].el; b.style.display = extra.shown(p) ? '' : 'none'; b.disabled = !!extra.disabled?.(); }
      ctl.buttons[k].el.disabled = idx === 0 && !back;
      ctl.buttons[k + 1].el.textContent = idx === ps.length - 1 ? finishLabel : 'Next >';
      ctl.buttons[k + 1].el.disabled = !!p.noNext?.();
    };
    const render = () => {
      const p = now()[idx];
      main.innerHTML = '';
      main.append(h('h3', {}, p.title), p.node ||= p.render());
      p.onShow?.();
      refresh();
      err.textContent = '';
    };
    bind?.(refresh);
    const next = async () => {
      const msg = await now()[idx].validate?.();
      if (msg) { err.textContent = msg; return false; }
      if (idx === now().length - 1) {
        let fail = null;
        try { fail = await finish?.(); } catch (e) { fail = e.message; }
        if (fail) { err.textContent = fail; return false; }
        return true;
      }
      idx++; render();
      return false;
    };
    dialog({
      title, width, body, className,
      buttons: [
        ...(extra ? [{ label: extra.label, value: extra.value, validate: async () => { const msg = await extra.validate?.(); err.textContent = msg || ''; return !msg; } }] : []),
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
// too, the server still has the old project in the workspace .trash folder.
export async function replaceProjectWith(pname, fn) {
  const old = sameProject(await api.projects(), pname)?.name, exists = !!old;
  const wasOpen = !!old && S.project?.name === old;
  let backup = null;
  if (exists) {
    try { backup = { zip: (await api.exportZip(old, 'silinx')).blob }; } catch { /* no snapshot: the server keeps the old project in .trash */ }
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
      if (wasOpen) { try { await app.openProject(old); app.showLeftPage('design'); } catch { /* it is in the project list */ } }
    } else if (exists && !deletesProjects()) appLog(`The previous project '${old}' is in the workspace .trash folder.`, 'info');
    throw e;
  }
}

async function removeExistingProject(name) {
  const pname = sameProject(await api.projects(), name)?.name;
  if (!pname) return;
  if (S.project?.name === pname) await app.closeProject();
  await api.deleteProject(pname);
  appLog(`Project '${pname}' replaced${deletesProjects() ? '' : ' (the old one is in the workspace .trash folder)'}.`, 'info');
}

// the synthesis tools of a project (Silinx: the Silinx toolchain's whole flow, no ISE; XST: Xilinx ISE)
const SYNTH_TOOLS = [['silinx', 'Silinx (VHDL/Verilog; no ISE needed)'], ['xst', 'XST (VHDL/Verilog; Xilinx ISE)']];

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
  syncTemplates(tplSel, 'board');   // (the Board mode's first: no System example, #4702)
  // the project's kind, asked first (#5041, #3780): with no FPGA (a design and simulation project: no board, no device, no
  // HDL), with an FPGA, or a System (not yet); an example's an FPGA project (Start from not shown with no FPGA)
  const kinds = kindStep('fpga', () => syncKind());
  const tplField = field('Start from:', tplSel);
  const boardSel = select(boardOptions(db), '');
  // (the processor boards, a Board project's alone, #5756: web/js/processor-new.js)
  addProcessorBoards(boardSel);
  const proc = processorFields(boardSel);
  const dp = devicePicker(db, st.device);
  boardSel.addEventListener('change', () => {
    syncKind();
    const b = db.boards.find(x => x.id === boardSel.value);
    st.device = b ? { ...b.device } : { ...DEFAULT_DEVICE };
    dp.set(st.device);
    dp.disable(!!b);
  });
  // the synthesis tool: the device's first, not asked (#6143: Silinx, or on the Artix-7 AMD Vivado; Design Properties
  // changes it), its simulator SSim
  const synthSel = select(SYNTH_TOOLS, 'silinx');
  dp.lockSynth(synthSel, null);   // (the device's first: Silinx, or on the Artix-7 AMD Vivado, #3146)
  const langSel = select(LANGUAGES, DEFAULT_LANGUAGE);   // (VHDL-93, VHDL-2008 or Verilog: the VHDL standard the project's, #6147)
  // (an example's own, #6270: clock's and pong's Verilog, the field showing it; OK waits for it; a language the user
  // chose while it was looked up kept, #6404)
  let langLookup = Promise.resolve();
  const langFromTemplate = () => {
    const v = tplSel.value, was = langSel.value;
    if (v !== 'empty') langLookup = api.exampleFiles(v).then(ex => { if (tplSel.value === v && langSel.value === was && ex?.project) langSel.value = languageOf(ex.project); }).catch(() => {});
  };
  const isDesign = () => kinds.design();   // (from a Circuit example too, #5757)
  const fpgaList = [boardSel, dp.famSel, dp.partSel, dp.pkgSel, dp.spdSel, langSel];
  const fpgaFields = kindFields(() => isDesign() || kinds.system(), fpgaList);
  const syncKind = () => {
    // (each mode its examples, #4702, #5757: a Circuit project's the drawings-only ones; a Board project's its Board Type's, #5874)
    syncTemplates(tplSel, kinds.design() ? 'circuit' : kinds.system() ? 'system' : 'board', kinds.boardType());
    nameFromTemplate();   // (another mode's examples: Empty project chosen again, the example's name gone)
    fpgaFields();
    systemNote.style.display = kinds.system() ? '' : 'none';
    syncHint();
    proc.sync(fpgaList, kinds.boardType(), tplSel.value !== 'empty');
  };
  const systemNote = h('div', { class: 'hint system-note', style: { display: 'none' } }, SYSTEM_NOTE);
  // (the settings' lead: the Board mode's, a design and simulation project and a System have no device to choose)
  const settingsHint = h('div', { class: 'hint wiz-section' }, 'Select the device and design flow for the project.');
  const syncHint = () => { settingsHint.style.display = isDesign() || kinds.system() ? 'none' : ''; };
  // the name from Start from (#6175): an empty name, or the one the example chosen before gave, becomes the example's
  // name (empty again for Empty project); a name typed is the user's, never changed
  let fromTemplate = template !== 'empty' ? template : '';
  const nameFromTemplate = () => {
    const now = tplSel.value !== 'empty' ? tplSel.value : '';
    if (!name.value.trim() || name.value.trim() === fromTemplate) name.value = now;
    fromTemplate = now;
  };
  tplSel.addEventListener('change', () => { nameFromTemplate(); syncKind(); langFromTemplate(); });
  langFromTemplate();   // (an example's Python is its own, on the same page now)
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
    onShow: () => syncKind(),
  };
  const summary = h('div');
  const p3 = {
    title: 'Project Summary',
    render: () => summary,
    onShow: () => {
      summary.innerHTML = '';
      const b = db.boards.find(x => x.id === boardSel.value);
      if (proc.chosen()) { summary.append(h('pre', { class: 'code-box' }, processorSummary(name.value.trim(), proc.chosen(), proc.runtimeSel.value, tplSel.value))); return; }
      if (kinds.system()) {
        summary.append(h('pre', { class: 'code-box' }, `Project Navigator will create a new project with the following specifications.\n\n` +
          `Project:\n  Project Name: ${name.value.trim()}\n  Template:     ${tplSel.value}\n  Mode:         System\n\n` +
          `Flow:\n  Top-Level Source: its System (FPGA and microcontroller nodes)\n  Simulator:        Simulate Bench`));
        return;
      }
      if (isDesign()) {
        summary.append(h('pre', { class: 'code-box' }, `Project Navigator will create a new project with the following specifications.\n\n` +
          `Project:\n  Project Name: ${name.value.trim()}\n  Template:     ${tplSel.value}\n  Mode:         Circuit`));   // (no Simulator: SSim not asked, #6176)
        return;
      }
      summary.append(h('pre', { class: 'code-box' },
        `Project Navigator will create a new project with the following specifications.\n\n` +
        `Project:\n  Project Name: ${name.value.trim()}\n  Template:     ${tplSel.value}\n  Mode:         Board\n\n` +
        `Device:\n  Board:        ${b ? b.name : 'None Specified'}\n  Family:       ${dp.familyName()}\n  Device:       ${dp.value().part.toUpperCase()}\n  Package:      ${dp.value().package.toUpperCase()}\n  Speed:        ${dp.value().speed}\n\n` +
        // (no Synthesis Tool nor Simulator: not asked, the device's tool and SSim, Design Properties' to change, #6176)
        `Flow:\n  Preferred Language: ${languageName(langSel.value)}`));
    },
  };
  // (an example asked for: an FPGA project, its kind's page passed)
  const ok = await wizard('New Project Wizard', [kinds.page, p1, p3], { width: 800, className: 'new-project-wizard', start: template !== 'empty' ? 1 : 0 });
  if (!ok) return;
  try {
    if (st.replace) await removeExistingProject(name.value.trim());
    if (proc.chosen()) { await createProcessorProject(name.value.trim(), proc.chosen(), proc.runtimeSel.value, tplSel.value); countEvent('new-project'); app.showLeftPage('design'); toast(`Project ${name.value.trim()} created`, 'ok'); return; }
    // (an empty project of its mode, #5786: its top added with New Source, as any module)
    const design = isDesign(), asSystem = kinds.system();
    await langLookup;
    const pj = await api.createProject(asSystem ? { name: name.value.trim(), template: tplSel.value, kind: kinds.kind() } : design ? { name: name.value.trim(), template: tplSel.value, kind: DESIGN_KIND } : {
      name: name.value.trim(), template: tplSel.value,
      device: dp.value(),
      board: boardSel.value || (tplSel.value !== 'empty' ? undefined : null),
    });
    countEvent('new-project');
    if (!asSystem) setLanguage(pj, design ? DEFAULT_LANGUAGE : langSel.value);   // (a System's nodes have their own, #6270)
    if (!design && !asSystem) pj.synthTool = synthSel.value;
    await api.saveProject(pj.name, pj);
    await app.openProject(pj.name);
    if (noFlowWarning(pj.device)) appLog(noFlowWarning(pj.device), 'warn');
    if (api.standalone && tplSel.value !== 'empty' && !asSystem) await app.boardUcf();   // (the chosen board's pins, as the server's, #2430)
    app.showLeftPage('design');
    // (an example's circuit first, #6786: its bench, or a circuit of its own; with none, its Design Summary; an empty
    // System's, its System, #4702)
    const first = tplSel.value !== 'empty' && (await import('/core/first-document.js')).firstDocument((await api.project(pj.name)).fileTree || [], { top: pj.top, circuitProject: isDesignOnly(pj) });
    if (first) await app.openFile(first);
    else if (asSystem) await openNewSystem(pj.name);   // (its System, its top, #4702)
    toast(`Project ${pj.name} created`, 'ok');
  } catch (e) { commandError('New Project', e.message); }
}

// a date as the lists show it: 2026-10-24 15:07, local time
const dateText = ms => { const d = new Date(ms), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };

export async function openProjectDialog() {
  // the projects by when they were last changed or opened, the newest first, that date last (#1156); no Top column (its
  // top module said little, #4314)
  const list = byLastUsed(await api.projects(), opened());
  const tbl = h('table', { class: 'grid open-project-list' }, h('tr', {}, h('th', {}, 'Project'), h('th', {}, 'Device'), h('th', {}, 'Board'), h('th', {}, 'Stored In'), h('th', {}, 'Last Used')));
  const rows = [];
  for (const p of list) {
    // (a design project's: no device, its kind for a board, #3891)
    const design = isDesignOnly(p);
    const tr = h('tr', { 'data-project': p.name }, h('td', { 'data-no-i18n': '' }, p.name),   // (its name: not translated, 'clock' not 'relógio', #4705)
      // (a damaged one, its silinx.json unreadable: said in its row, why in its tip; opened, the console says it, #4755)
      p.damaged ? h('td', { class: 'pj-damaged', colspan: 2, title: p.damaged }, 'Damaged: silinx.json cannot be read')
        : h('td', {}, p.device && !design ? `${p.device.part}${p.device.speed}-${p.device.package}` : ''), p.damaged ? null : h('td', {}, design ? DESIGN_ONLY_LABEL : p.board || ''),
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
  if (r) { await app.openProject(r); app.showLeftPage('design'); }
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
  if (owned && (filesState.diskTree || filesState.fileTree || []).includes(owned)) await api.deleteFile(S.project.name, owned);
}
// a module of that name defined in another file than `path` (the file being replaced may define it)
export const moduleElsewhere = (name, path) => designState.modules.find(m => m.name.toLowerCase() === String(name).toLowerCase() && m.file !== path
  && designState.hdlToSch?.[m.file] !== path);   // (the synchronized HDL of a schematic / chart being replaced)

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
  const at = (await import('./design-system.js')).newSourcePlace('src', node);
  const device = at?.kind ?? (designOnly() ? 'design' : 'fpga'), part = at ? at.device : S.project?.device;   // (an FPGA's family's constraints only, #6096)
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
  const at = (await import('./design-system.js')).newSourcePlace('src', node);
  const device = at?.kind ?? (designOnly() ? 'design' : 'fpga'), part = at ? at.device : S.project?.device;
  // (a Zynq's PS row's: its program's files into its ps/, #6100)
  const Z = ps ? await import('/core/zynq-ps.js') : null;
  const role = { value: typeof first === 'string' ? first : 'design' };
  const written = [];
  const tree = [...filesState.fileTree];
  for (const f of files) {
    // through the import gate (#2830): a file it refuses is not added, said in the console; a drawing named with a
    // reserved word refused (#679) (core/import-source.js)
    const why = ps ? Z.psImportRefusal(f.name) : !refusedHere(importSourcePath(f.name, role.value, at?.node)) && importRefusal(device, f.name, part);   // (an HDL file in a design project: refusedHere's, below)
    if (why) { commandError(title, why); continue; }
    const c = importSourceFile(f.name, new Uint8Array(await f.arrayBuffer()), role.value, at?.node, { ps });
    if (c.refused === 'gate') { appLog(`WARNING: ${c.message}`, 'warn'); continue; }
    if (c.refused) { await commandError(title, c.message); continue; }
    if (refusedHere(c.path)) continue;   // (an HDL file in a design and simulation project, #3780: the console says why)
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
  await app.reloadProject();
  appLog(`Added ${written.length} source file(s).`, 'ok');
  for (const d of reservedNameDiags().filter(d => written.includes(d.file))) appLog(`WARNING:${d.tool} - "${d.file}" Line ${d.line}: ${d.message}`, 'warn');
}

export async function sourceProperties(path) {
  const f = S.project.files.find(x => x.path === path);
  const { setSourceLanguage, setFileLanguage, sourceLanguageChoice } = await import('./drawings-lang.js');
  const own = await sourceLanguageChoice(path);
  if (!f && !own) return;
  // (a design and simulation project: no language, its HDL hidden, #3780; the four choices, #6801: a VHDL file written
  // by hand its standard alone, Verilog shown, not chosen)
  const lang = own && !designOnly() && select(SOURCE_LANGUAGES, own.choice);
  if (lang && own.vhdlOnly) Object.assign(lang.querySelector('option[value="verilog"]'), { disabled: true, title: 'A VHDL file written by hand: its VHDL standard only' });
  const shown = (designOnly() && designState.hdlToSch?.[path]) || path;   // (a design project's drawn module: its drawing, #3891)
  const r = await dialog({
    title: `Source Properties - ${shown}`, width: 440,
    body: h('div', { class: 'form-grid' }, ...field('File:', h('span', {}, shown)), ...(designOnly() ? [] : field('Language:', lang || h('span', {}, f.lang)))),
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
  // (one dialog for every mode, #5443: a System as the top, #4702, its name and its mode only, its nodes having their boards)
  const sysTop = isSystemProject(pj) && !pj.top;
  const boardSel = select(boardOptions(db), pj.board || '');
  // (the project's mode, New Project's three, #6182: another one changed as Change Mode… does, core/mode-change.js)
  const buttons = [{ label: 'OK', value: true, primary: true }, { label: 'Cancel', value: null }];
  const mode = await (await import('./mode-change-ui.js')).modeField(pj, boardSel, () => { if (buttons[0].el) buttons[0].el.disabled = mode.refused(); });
  const from = mode.mode();
  const dp = devicePicker(db, pj.device);
  dp.disable(!!pj.board);
  const lang = select(LANGUAGES, languageOf(pj));   // (#6147)
  // a project from before the setting follows Toolchain Settings
  const synth = select(SYNTH_TOOLS, pj.synthTool || (S.toolchain?.config?.mode === 'silinx' ? 'silinx' : 'xst'));
  dp.lockSynth(synth, pj.synthTool);
  // (a Board project's fields; another mode chosen: none, but Circuit → Board's board, the one it takes)
  const fields = [boardSel, dp.famSel, dp.partSel, dp.pkgSel, dp.spdSel, synth, lang];
  const showFields = () => {
    const to = mode.mode(), all = to === 'board' && from === 'board' && !sysTop, board = to === 'board' && from === 'circuit';
    for (const el of fields) for (const x of [el, el.previousElementSibling]) if (x) x.style.display = all || (board && el === boardSel) ? '' : 'none';
  };
  // (what the mode chosen does, or why it cannot: OK disabled then, #5041, #6182)
  const syncMode = () => { showFields(); return mode.update(); };
  mode.select.addEventListener('change', syncMode);
  boardSel.addEventListener('change', () => {
    const b = db.boards.find(x => x.id === boardSel.value);
    if (b) dp.set(b.device);
    dp.disable(!!b);
    if (mode.changed()) syncMode();
  });
  const r = await dialog({
    title: 'Design Properties', width: 520, buttons,
    body: h('div', { class: 'form-grid' },
      ...field('Name:', h('span', { 'data-no-i18n': '' }, pj.name)),
      ...mode.rows, sysTop ? h('div', { class: 'hint', style: { gridColumn: '1 / -1' } }, SYSTEM_NOTE) : null,
      ...field('Evaluation Development Board:', boardSel),
      ...field('Family:', dp.famSel),
      ...field('Device:', dp.partSel), ...field('Package:', dp.pkgSel), ...field('Speed:', dp.spdSel),
      // (no Top Module row: Set as Top Module chooses it, #4105; no Top-Level Source Type, #5786)
      ...field('Synthesis Tool:', synth),
      ...field('Preferred Language:', lang)),
    onOpen: () => syncMode(),
  });
  if (!r) return;
  // (the choices applied to the project as it is now: a reload while the dialog was open replaced it, #2281)
  pj = await currentProject();
  if (pj?.name !== pj0.name) return;
  // another mode: Change Mode…'s plan done (#6182), the other fields not applied; a Circuit project's or a System's: no
  // field of their own
  if (mode.changed()) return mode.apply();
  if (from !== 'board' || sysTop) return;
  // a new device: the design checked against it first, the user told (#796)
  const next = dp.value();
  if ((next.part !== pj.device.part || next.package !== pj.device.package) && !await confirmDeviceChange(pj, next, db)) return;
  const oldBoard = pj.board, oldDev = `${pj.device.part}-${pj.device.package}`, oldLang = languageOf(pj), oldHdl = hdlLanguageOf(pj);
  pj.board = boardSel.value || null;
  pj.device = dp.value();
  setLanguage(pj, lang.value);
  pj.synthTool = synth.value;
  constraintsForDevice(pj, filesState.fileTree, app.log);
  await app.saveProjectJson();
  // every drawing in the new language, its HDL file made again in it (#1477)
  // (VHDL-93 to VHDL-2008 or back: the same HDL, the badges' standard alone, #6147)
  if (lang.value !== oldLang) {
    const n = hdlLanguageOf(pj) !== oldHdl ? (await (await import('./drawings-lang.js')).drawingsInLanguage(hdlLanguageOf(pj))).length : 0;
    appLog(`Preferred Language: ${languageName(lang.value)}${n ? ` (${n} drawing(s) now in it, their HDL made again in it)` : ''}.`, 'info');
  }
  await app.reloadProject();
  appLog(`Device set to ${deviceLabel(pj.device)}${pj.board ? ` (board ${pj.board})` : ''}.`, 'info');
  if (noFlowWarning(pj.device)) appLog(noFlowWarning(pj.device), 'warn');
  const changed = pj.board !== oldBoard || `${pj.device.part}-${pj.device.package}` !== oldDev;
  const board = app.projectBoard();
  // another board: its clock and its inputs' levels as the defaults of the top's generics (#3710)
  if (pj.board !== oldBoard && board && await boardTop(pj, board, app.log)) await app.reloadProject();
  if (changed && board && pj.top && await confirmDlg('Update Constraints',
    `The target changed to the ${board.name}.\nPin locations (LOC) in the constraints file are board specific.\n\nRegenerate ${pj.constraints || 'the UCF'} from the ${board.name} pin table? (ports are matched by name: clk, led, sw, btn, seg, an…)`)) {
    await app.regenerateUcf(board);
  } else if (changed && !board && filesState.fileTree.includes(pj.constraints)) {
    appLog(`WARNING: check the pin locations in ${pj.constraints} — they must exist on the ${pj.device.package.toUpperCase()} package.`, 'warn');
  }
}

export async function implProperties() {
  const pj0 = S.project;
  let pj = pj0;
  pj.impl ||= {};
  // the Optimization (#2470): Fast, Area or Speed, kept as ISE's Optimization Goal and Effort (GOAL_IMPL)
  const { synthGoal, GOAL_IMPL } = await import('/packages/silinx-fpga/src/index.js');
  const opt = select([['fast', 'Fast'], ['area', 'Area'], ['speed', 'Speed']], synthGoal(pj.impl));
  const clk = select([['JtagClk', 'JTAG Clock'], ['CCLK', 'CCLK'], ['UserClk', 'User Clock']], pj.impl.startupClk || 'JtagClk');
  // a Spartan-6's Map (#3138): nextpnr's packer, the default since its parity (#3139, #3140), or Silinx's
  const { deviceFamily, s6MapOf, xc7SeedsOf } = await import('/packages/silinx-fpga/src/parts.js');
  const { familyProfile } = await import('/core/family-profile.js');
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
      h('div', { style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } }, 'Use JTAG Clock when programming over JTAG (iMPACT, xc3sprog, djtgcfg); CCLK when booting from the PROM/flash.')),
  });
  if (!r) return;
  pj = await currentProject();   // (#2281)
  if (pj?.name !== pj0.name) return;
  // (a place and route engine saved by an earlier version, #2136: nextpnr, the one engine since #2137)
  const { engine, s6Map, xc7Seeds, ...impl } = pj.impl;
  pj.impl = { ...impl, ...GOAL_IMPL[opt.value], startupClk: clk.value, ...((map ? map.value : s6Map) === 'silinx' ? { s6Map: 'silinx' } : {}),
    ...(xc7SeedsOf({ xc7Seeds: seeds ? +seeds.value : xc7Seeds }) === 3 ? { xc7Seeds: 3 } : {}) };
  await app.saveProjectJson();
}

// ------------------------------------------------------------------ toolchain
export async function toolchainDialog() {
  // the dialog at once, filled in when the detection answers (it runs the programmers for their versions:
  // seconds on a slow machine, and the dialog opened after it came over whatever was done meanwhile, the
  // menu bar's next menu: #495); Save once it is filled in
  const body = h('div', { class: 'tc-detecting' }, h('p', {}, 'Detecting the toolchain (Xilinx ISE, the device programmers)…'));
  const save = { label: 'Save', primary: true, value: true, disabled: true };
  const answer = dialog({ title: 'Toolchain Settings', width: 640, body, buttons: [save, { label: 'Cancel', value: null }] });
  let tc;
  const pjName = S.project?.name || null;
  try { tc = await api.toolchain(pjName); } catch (e) {
    body.replaceChildren(h('div', { class: 'msg msg-error' }, h('div', { class: 'msg-icon' }, '✖'), h('div', { class: 'msg-text' }, e.message)));
    body.classList.remove('tc-detecting');
    return answer;
  }
  const cfg = JSON.parse(JSON.stringify(tc.config));
  const ISE_OPTS = [['local', 'Local (Xilinx ISE installed locally)'], ['docker', 'Docker image with Xilinx ISE'], ['ssh', 'Remote host with Xilinx ISE via SSH']];
  const mode = select([['silinx', 'Silinx toolchain (no ISE)'], ...ISE_OPTS], cfg.mode);   // (the Silinx toolchain first, #1347)
  const inputs = {
    'local.settings': h('input', { type: 'text', value: cfg.local.settings || '', placeholder: 'auto-detect (…/14.7/ISE_DS/settings64.sh)' }),
    'docker.image': h('input', { type: 'text', value: cfg.docker.image || '', placeholder: 'e.g. my-ise:14.7' }),
    'docker.settings': h('input', { type: 'text', value: cfg.docker.settings || '' }),
    'ssh.host': h('input', { type: 'text', value: cfg.ssh.host || '' }),
    'ssh.user': h('input', { type: 'text', value: cfg.ssh.user || '' }),
    'ssh.port': h('input', { type: 'text', value: String(cfg.ssh.port || 22) }),
    'ssh.remoteDir': h('input', { type: 'text', value: cfg.ssh.remoteDir || '' }),
    'ssh.settings': h('input', { type: 'text', value: cfg.ssh.settings || '' }),
    'ssh.image': h('input', { type: 'text', value: cfg.ssh.image || '', placeholder: 'none: ISE installed on the host' }),
    'programmer.tool': select([['', 'Board default'], 'impact', 'djtgcfg', 'adepttool', 'xc3sprog', 'openFPGALoader'], cfg.programmer.tool || ''),
    'programmer.cable': h('input', { type: 'text', value: cfg.programmer.cable || '', placeholder: 'board default' }),
  };
  const groups = {
    local: ['local.settings'], docker: ['docker.image', 'docker.settings'], ssh: ['ssh.host', 'ssh.user', 'ssh.port', 'ssh.remoteDir', 'ssh.image', 'ssh.settings'],
  };
  const labels = {
    'local.settings': 'ISE settings64.sh:', 'docker.image': 'Docker image:', 'docker.settings': 'settings64.sh in image:',
    'ssh.host': 'Host:', 'ssh.user': 'User:', 'ssh.port': 'Port:', 'ssh.remoteDir': 'Remote build dir:', 'ssh.image': 'Docker image on the remote host:', 'ssh.settings': 'Remote settings64.sh:',
    'programmer.tool': 'Programmer tool:', 'programmer.cable': 'Cable:',
  };
  const modeBox = h('div', { class: 'form-grid' });
  // the Silinx toolchain and the project's device: available, or why not
  const os = tc.open;
  const openBox = h('div', { class: `msg open-status ${os?.available ? '' : 'msg-warn'}`, style: { marginBottom: '10px' } }, h('div', { class: 'msg-icon' }, os?.available ? '✓' : '!'),
    h('div', { class: 'msg-text' }, h('b', {}, os ? `Silinx toolchain for ${os.part || S.project?.device?.part || 'this device'}: ${os.available ? 'available' : 'not available'}` : 'Silinx toolchain: open a project to see whether its device is supported'),
      os ? h('div', {}, os.reason) : null,
      h('div', { style: { color: 'var(--grey-3)', marginTop: '4px' } }, 'Supported now: the Spartan-3E XC3S100E, XC3S250E (Basys2), XC3S500E and XC3S1200E (Nexys2).')));
  const renderMode = () => {
    modeBox.innerHTML = '';
    const open = mode.value === 'silinx';
    // open mode: no ISE (the supported devices' descriptions ship with Silinx); the ISE modes' settings are kept
    for (const k of open ? [] : groups[mode.value]) modeBox.append(h('label', {}, labels[k]), inputs[k]);
    openBox.style.display = open ? '' : 'none';
  };
  mode.addEventListener('change', renderMode);
  renderMode();
  const st = tc.ise;
  const progRows = Object.entries(tc.programmers).map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', { html: v.found ? icons.ok : icons.err }), h('td', {}, v.found ? `${v.path}${v.version ? ` (${v.version})` : ''}` : 'not found')));
  body.replaceChildren(
    h('div', { class: `msg ${st.available ? '' : 'msg-warn'}`, style: { marginBottom: '10px' } }, h('div', { class: 'msg-icon' }, st.available ? '✓' : '!'),
      h('div', { class: 'msg-text' }, h('b', {}, st.mode === 'silinx' ? 'Silinx toolchain (no ISE): selected' : `Xilinx ISE 14.7: ${st.available ? 'available' : 'not available'}`), `\n${st.reason}\n\n`, h('span', { style: { color: 'var(--grey-3)' } }, st.help),
        st.available ? null : h('div', { style: { marginTop: '8px' } }, h('b', {}, 'Easiest setup on any OS: '), 'build the private Docker image with the Silinx kit (docker/ise/README.md): ',
          h('code', {}, 'docker/ise/build-ise-image.sh --installer <Xilinx_ISE_DS_Lin_14.7_1015_1.tar> --license <Xilinx.lic>'), ' (Windows: build-ise-image.ps1). It configures Silinx automatically.'))),
    h('div', { class: 'form-grid' }, h('label', {}, 'Execution mode:'), mode),
    h('div', { style: { margin: '6px 0 10px' } }, modeBox),
    openBox,
    h('div', { style: { fontWeight: 'bold', margin: '8px 0 4px' } }, 'Device programmers'),
    h('table', { class: 'grid' }, h('tr', {}, h('th', {}, 'Tool'), h('th', {}, ''), h('th', {}, 'Location')), ...progRows),
    h('div', { class: 'form-grid', style: { marginTop: '8px' } }, h('label', {}, labels['programmer.tool']), inputs['programmer.tool'], h('label', {}, labels['programmer.cable']), inputs['programmer.cable']),
    h('div', { style: { color: 'var(--grey-5)', marginTop: '8px' } }, `Settings file: ${tc.configPath}`));
  body.classList.remove('tc-detecting');
  save.el.disabled = false;
  if (!await answer) return;
  const out = { mode: mode.value, local: {}, docker: {}, ssh: {}, programmer: {}, open: { iseMode: cfg.open?.iseMode || 'docker' } };
  for (const [k, el] of Object.entries(inputs)) {
    const [g, f] = k.split('.');
    out[g][f] = f === 'port' ? (+el.value || 22) : el.value.trim();
  }
  try {
    S.toolchain = await api.saveToolchain(out);
    appLog(`Toolchain settings saved (${S.toolchain.ise.mode}: ${S.toolchain.ise.reason}).`, S.toolchain.ise.available ? 'ok' : 'warn');
    app.renderProcesses();
  } catch (e) { commandError('Toolchain Settings', e.message); }
}

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
// a link from GitHub's release object (#1444: an answer of api.github.com, kept in localStorage): only to GitHub's own
// origins (web/js/release-url.js), any other URL shown as its text
const releaseLink = (href, text) => (safeReleaseUrl(href) ? link(href, text) : h('span', {}, text));

// the open-source components shipped with Silinx (core/third-party.js, generated), collapsible;
// the standalone edition embeds only some of them
function componentsNode() {
  const list = THIRD_PARTY.filter(c => !api.standalone || c.standalone);
  const tbl = h('table', { class: 'grid about-components', style: { fontSize: '11px' } },
    h('tr', {}, h('th', {}, 'Component'), h('th', {}, 'Version'), h('th', {}, 'Licence')),
    ...list.map(c => h('tr', { 'data-no-i18n': '' }, h('td', {}, link(c.url, c.name)), h('td', {}, c.version), h('td', {}, c.license))));   // names: not translated
  return h('details', { class: 'about-oss', style: { margin: '6px 0' } },
    h('summary', {}, `Open-source components (${list.length})`),
    h('div', { class: 'hint', style: { margin: '4px 0' } }, 'Each keeps its own licence; the full texts are in ', h('span', { 'data-no-i18n': '' }, link(`https://github.com/${REPOSITORY}/blob/main/THIRD-PARTY-NOTICES.md`, 'THIRD-PARTY-NOTICES.md')), '. elkjs (EPL-2.0) source code: ', link('https://github.com/kieler/elkjs', 'github.com/kieler/elkjs'), '.'),
    h('div', { style: { maxHeight: '160px', overflow: 'auto' } }, tbl));
}

// About's paragraphs (#6329): what Silinx is, the Systems' clause only where systemsOn() (core/build-channel.js), each a
// text node of its own (translated one by one, web/js/i18n-general.js)
const ABOUT_LAB = 'A digital and embedded systems lab for teaching, from logic gates on a breadboard to a design on a real board: VHDL and Verilog projects, or design and simulation projects with no FPGA; schematics, FSM and ASM charts, truth tables and Karnaugh maps, Petri nets and breadboard circuits, each tried live and making its HDL; module and test bench wizards; simulation with waveforms; a board emulator; FPGA builds with the Silinx toolchain (Spartan-3E, Spartan-6, iCE40, ECP5, Gowin, GateMate, 7-series and Zynq) or, optionally, with Xilinx ISE 14.7, AMD Vivado and Intel Quartus; processor boards: Arduino, Raspberry Pi Pico, ESP32, PIC24 and the Zynq\'s Cortex-A9;';
const ABOUT_SYSTEMS = ' systems of several boards linked, simulated and emulated together;';
const ABOUT_PROGRAM = ' the board programmed from the browser over USB too.';
const ABOUT_TOOLS = 'Synthesis, place & route and bitstream generation use the Silinx toolchain (Yosys, nextpnr and Silinx\'s bitstream writers; icepack, ecppack and gmpack for the iCE40, ECP5 and GateMate), or, if installed, Xilinx ISE 14.7, AMD Vivado or Intel Quartus. Xilinx, ISE, ISim, iMPACT, Spartan and Vivado are trademarks of AMD; Quartus is Intel\'s; Silinx is an independent project, not affiliated with or endorsed by AMD or Intel.';
const aboutText = () => [ABOUT_LAB, ...(systemsOn() ? [ABOUT_SYSTEMS] : []), ABOUT_PROGRAM];

export function aboutDialog() {
  return dialog({
    title: `About ${PRODUCT}`, width: 520,
    body: h('div', { style: { display: 'flex', gap: '16px' } },
      h('div', { style: { width: '64px', height: '64px', background: '#c4161c', color: '#fff', font: 'bold 40px Arial', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px' } }, 'S'),
      h('div', {}, h('div', { style: { fontSize: '16px', fontWeight: 'bold' } }, PRODUCT_FULL), h('div', {}, `Version ${VERSION}`),
        // what Silinx is (#6329, as the README and the user's guide say it, #6131); Systems only where the build has them
        h('p', {}, ...aboutText()),
        h('p', { style: { fontStyle: 'italic' } }, 'Silinx was developed for educational purposes, specifically to support the teaching of Digital Systems, because AMD/Xilinx discontinued support for Xilinx ISE a long time ago.'),
        h('table', { class: 'about-info', style: { borderSpacing: '0 3px', margin: '6px 0 10px' } },
          h('tr', {}, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Project:'),
            h('td', {}, link(`https://github.com/${REPOSITORY}`, `github.com/${REPOSITORY}`))),
          h('tr', {}, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Developers:'),
            h('td', {}, h('div', {}, 'Pedro Maló — ', link('https://github.com/pmnmalo', 'github.com/pmnmalo')),
              h('div', { style: { color: 'var(--grey-4)' } }, 'developed with Claude (Anthropic)'))),
          // whether this copy counts its use (only the published site does, with GoatCounter)
          h('tr', { class: 'about-counts' }, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Usage counts:'),
            h('td', {}, ...(siteCounts()
              ? ['This page counts its visits and what is used (a new project, a simulation, a bitstream…) with ', gcLink(), ': no cookies, no personal data, never the content of a project.']
              : ['None: this copy sends nothing.', ' Only the site (pmnmalo.github.io/Silinx) counts its visits, with ', gcLink(), ' (no cookies, no personal data).']))),
          // what the start-up check for updates reaches (#488), and where it is turned off
          h('tr', { class: 'about-updates' }, h('td', { style: { paddingRight: '10px', verticalAlign: 'top', fontWeight: 'bold' } }, 'Update check:'),
            h('td', {}, updateCheckEnabled()
              ? 'At start-up, the latest release is asked of GitHub (api.github.com and raw.githubusercontent.com, at most once an hour): the version only, nothing about you or your projects; the published site asks only itself. Help > Check for Updates at Start-up turns it off.'
              : 'Off: nothing is asked at start-up. Help > Check for Updates… checks by hand; Help > Check for Updates at Start-up turns it on again.'))),
        h('p', {}, `Copyright 2026 Pedro Maló. Free software under the GNU Affero General Public License v3.0 (`, link(`https://github.com/${REPOSITORY}/blob/main/LICENSE`, 'LICENSE'), ', with an additional permission for elkjs: ', link(`https://github.com/${REPOSITORY}/blob/main/NOTICE`, 'NOTICE'), ').'),
        h('p', { class: 'hint' }, 'This program comes with ABSOLUTELY NO WARRANTY. Source code: ', link(`https://github.com/${REPOSITORY}`, `github.com/${REPOSITORY}`), '.'),
        h('p', { class: 'hint' }, 'Using Silinx in a course? ', link(WHO_URL, 'Tell us who you are'), '.'),
        componentsNode(),
        h('p', { style: { color: 'var(--grey-4)' } }, ABOUT_TOOLS))),
    buttons: [{ label: 'OK', primary: true, value: true }],
  });
}

// the usage counter of the published site (About: Usage counts)
export const GOATCOUNTER_URL = 'https://www.goatcounter.com';
const gcLink = () => { const a = link(GOATCOUNTER_URL, 'GoatCounter'); a.dataset.noI18n = ''; return a; };   // a name: never translated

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

async function latestRelease() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!r.ok) throw new Error(r.status === 403 ? 'GitHub rate limit reached, try again later' : `GitHub answered ${r.status}`);
  return r.json();
}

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
const cacheRelease = rel => { try { localStorage.setItem(UPDATE_CACHE, JSON.stringify({ at: Date.now(), rel })); } catch { /* no storage */ } };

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
    const news = await whatsNew(latest, rel);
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

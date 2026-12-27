// The menus and the toolbar (#405: out of app.js): the menu bar's menus and their commands, the toolbar, the command
// palette, printing the document in front, and exporting or importing a project as a zip file.
import { api } from './api.js';
import { icons, icon } from './icons.js';
import { h, toast, runUserAction } from './ui.js';
import * as wiz from './wizards.js';
import { setLanguage, getLanguage, LOCALES } from './i18n.js';
import { notationMenu } from './notation.js';
import { symbolsMenu } from './symbol-standard.js';
import { lintEnabled, setLintEnabled } from './diaghelp.js';
import { INTERFACES, INTERFACE_NAMES, getInterface, setInterface, getTheme, setTheme, menuCommands } from './silinx.js';
import { openPalette } from './palette.js';
import { openFindInProject } from './find-project.js';
import { developmentMenu } from './devmenu.js';
import { S, activateDoc, app, canCopyAny, canDeleteAny, canPasteAny, closeDoc, copyAny, cutAny, deleteAny, docEditor, history, openFile,
  openFpgaView, openImpact, openPinPlanner, openSummary, pasteAny, projectRedo, projectUndo, redoAny, redoesProject, setView,
  undoAny, undoesProject } from './app.js';
import { appLog, commandError, log } from './console.js';
import { openProject, closeProject, recent, clearRecent, storageMenuItems } from './project.js';
import { runImpl, stopProcesses } from './implement.js';
import { setViewAsTop, topOfView, viewSel } from './drawings.js';
import { checkSyntax, projectTool, runProcess, saveAll } from './processes.js';
import { hasTask } from './tool-descriptors.js';
import { flowOnly, noFlowReason } from './design-only.js';
import { flowTop, noDevice } from '/core/project-devices.js';
import { addFromFolderDialog, selectedDevice, setTop, unsetTop } from './design.js';
import { benchDrawingOf, devicesInFolders, isDeviceTop, systemTop } from './design-bench.js';
import { openSchematic, runSimulation } from './viewers.js';
import { hasGit, hookGitStatus, openFromRepositoryDialog, gitMenuItems } from './git.js';
import { besideItems, splitState, toggleSplit } from './split-view.js';
import { openFocused } from './doc-focus.js';   // (a file opened from the palette takes the keyboard, #5300)
import { downloadBlob } from './download.js';
import { runState } from './state-run.js';
import { filesState } from './state-files.js';
import { panes } from './state-panes.js';
import { twinPlace } from './place-modules.js';
import { docsState } from './state-docs.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
// (share-how.js's canShare: Share Project… for an open project, that module loaded on its first use, #8258)
const canShare = () => !!S.project;
// the selected row's device when another has a module of its name (#11301), else null
const selPlace = () => twinPlace(panes.sel?.module, panes.sel?.file);

// (Print: the document in front, whichever it is, #1509; its modules, print-doc.js and print-view.js, loaded on the first
// print, not at start-up, #6389)
/** Something to print: a document in front. */
export const printable = () => !!docsState.active;
/** Print the document in front. */
export const printActive = () => import('./print-doc.js').then(m => m.printActive());

const $ = id => document.getElementById(id);

// the menus' entries the header's Settings shares (#1314): the language, the interface, the theme (both interfaces, #2676),
// the skin (web/js/skin-pref.js, #6347),
// the update check at start-up (#488: off, the app asks GitHub nothing until Check for Updates… is used)
// (View ▸ Skin's module loaded after start-up, out of app.js's static closure (headroom), #6347: the menus, built when they open,
// show it once it is there, as web/js/skins.js has it at start-up too)
let skinMenu = null;
import('./skin-pref.js').then(m => { skinMenu = m.skinMenu; }).catch(e => console.error(e));
const skinItems = () => (skinMenu ? [skinMenu()] : []);
const languageMenu = () => ({ label: 'Language', submenu: Object.entries(LOCALES).map(([id, l]) => ({ label: l.name, checked: getLanguage() === id, action: () => setLanguage(id) })) });
// (once there are two interfaces to choose from: none since the ISE style one was retired, #6331)
const interfaceMenu = () => (INTERFACES.length > 1 ? [{ label: 'Interface', submenu: INTERFACES.map((id) =>
  ({ label: INTERFACE_NAMES[id].label, checked: getInterface() === id, action: () => setInterface(id) })) }] : []);
const themeMenu = () => ({ label: 'Theme', submenu: [
  { label: 'System', checked: getTheme() === 'system', action: () => setTheme('system') },
  { label: 'Light', checked: getTheme() === 'light', action: () => setTheme('light') },
  { label: 'Dark', checked: getTheme() === 'dark', action: () => setTheme('dark') },
] });
const updateAtStartItem = () => ({ label: 'Check for Updates at Start-up', checked: wiz.updateCheckEnabled(), action: () => { wiz.setUpdateCheckEnabled(!wiz.updateCheckEnabled()); toast(wiz.updateCheckEnabled() ? 'Check for updates at start-up on: the latest release is asked of GitHub when the app starts' : 'Check for updates at start-up off: Help > Check for Updates… checks by hand'); } });
// Help & Feedback (#6938): where a bug, a feature, a question, feedback or a security problem goes (core/feedback.js's
// channels, each its title and '…'), a dialog saying so before its GitHub page opens (loaded on first use, #5093)
const FEEDBACK_MENU = [['bug', 'Report a Bug…'], ['feature', 'Request a Feature…'], ['question', 'Ask a Question…'], ['feedback', 'Send Feedback…'], '-', ['security', 'Report a Security Problem…']];
const feedbackItems = () => FEEDBACK_MENU.map(e => (e === '-' ? e : { label: e[1], action: () => import('./feedback-dialog.js').then(m => m.feedbackDialog(e[0])) }));
// Settings ▸ Device Languages… (#7192): the language each kind of device takes when added (loaded on first use, #5093)
// Help ▸ Pen and Touch Test… (#1054): what the screen reports of its pointers, in every build since #9160 (the Development
// menu's before; loaded on first use)
const pointerTestItem = () => ({ label: 'Pen and Touch Test…', action: () => import('./devmenu-pointer.js').then(m => m.pointerTestDialog()) });
const deviceLanguagesItem = () => ({ label: 'Device Languages…', action: () => import('./device-languages.js').then(m => m.deviceLanguagesDialog()) });
/** The header's Settings menu (the Silinx interface, #1314). */
export const settingsItems = () => [
  { label: 'About Silinx', icon: icon('help'), action: () => wiz.aboutDialog() },
  '-',
  ...interfaceMenu(), languageMenu(), themeMenu(), ...skinItems(), notationMenu(), symbolsMenu(), deviceLanguagesItem(),
  '-',
  // (a design project's: no toolchain, #3891; any project's, #8129; the browser edition's none: the Silinx toolchain its only
  // one, nothing to set, About says what it implements, #8556)
  ...(api.standalone ? [] : [{ label: 'Toolchain Settings…', icon: icon('gear'), action: () => wiz.toolchainDialog() }, '-']),
  { label: 'Check for Updates…', action: () => wiz.checkUpdatesDialog() },
  updateAtStartItem(),
  '-',
  { label: 'Keyboard Shortcuts', action: () => wiz.shortcutsDialog() },
  pointerTestItem(),
  { label: 'Tell Us Who You Are…', action: () => wiz.whoAreYou() },
  { label: 'Help & Feedback', submenu: feedbackItems() },
  // a development build's Development menu (#707), the menu bar gone (#1321)
  ...((dev) => (dev ? ['-', { label: dev.label, submenu: dev.items() }] : []))(developmentMenu()),
].filter(Boolean);

export function setupMenus() {
  const hasPj = () => !S.project;
  hookGitStatus();   // (git, the server editions: the Design pane's marks, #3195)
  // the menus' definitions (no menu bar since the ISE style interface's retirement, #6411): the command palette, the
  // header's Settings, the MCP's parity and the tests read them
  panes.menus = [
    { label: 'File', items: () => [
      { label: 'New Project…', icon: icon('newProject'), action: () => wiz.newProjectWizard() },
      { label: 'Open Project…', icon: icon('open'), action: () => wiz.openProjectDialog() },
      '-',
      // (the software, Silinx or Xilinx ISE, chosen in the window, #3703)
      { label: 'Import Project…', action: () => import('./project-zip-dialogs.js').then(m => m.importProjectDialog()) },
      { label: 'Export Project (.zip)…', action: () => import('./project-zip-dialogs.js').then(m => m.exportProjectDialog()), disabled: hasPj },
      // (a copy, #2826, or live, #3181: chosen in its window, #3698)
      { label: 'Share Project…', action: () => import('./share-how.js').then(m => m.shareDialog()), disabled: () => !canShare() },
      hasGit() ? { label: 'Open from GitHub Repository…', action: () => openFromRepositoryDialog() } : null,   // (a GitHub repository, a Classroom assignment's: #3195; after Share Project…, #3323)
      { label: 'Short Links…', action: () => import('./short-links.js').then(m => m.shortLinksDialog()) },   // (the short links' gists, #3635)
      '-',
      ...(api.standalone ? storageMenuItems() : []),
      // git (#3195): the project's commit, push, pull; a repository made
      ...(hasGit() ? [...gitMenuItems().map(it => (it === '-' ? it : { ...it, disabled: hasPj() || it.disabled })), '-'] : []),
      { label: 'Rename Project…', action: () => import('./project-rename.js').then(m => m.renameProjectDialog()), disabled: hasPj },   // (#4641)
      { label: 'Close Project', action: () => closeProject(), disabled: hasPj },
      '-',
      { label: 'Print…', action: () => printActive(), shortcut: 'Ctrl+P', disabled: () => !printable() },
      '-',
      { label: 'Recent Projects', submenu: [
        ...recent().map(r => ({ label: r, raw: true, command: 'Open Project', action: () => openProject(r) })),   // (a name: not translated, #4705)
        recent().length ? '-' : null,
        { label: 'Clear Recent Projects', action: () => clearRecent(), disabled: !recent().length },
      ].filter(Boolean) },
    ].filter(Boolean) },
    { label: 'Edit', items: () => [
      // one Undo: the last removal from the project when that was the last action, else the editor's undo
      undoesProject()
        ? { label: `Undo ${history.undoLabel()}`, icon: icon('undo'), action: () => projectUndo(), shortcut: 'Ctrl+Z' }
        : { label: 'Undo', icon: icon('undo'), action: () => undoAny(), shortcut: 'Ctrl+Z', disabled: () => !docEditor(docsState.active) },
      redoesProject()
        ? { label: `Redo ${history.redoLabel()}`, icon: icon('redo'), action: () => projectRedo(), shortcut: 'Ctrl+Y' }
        : { label: 'Redo', icon: icon('redo'), action: () => redoAny(), shortcut: 'Ctrl+Y', disabled: () => !docEditor(docsState.active) },
      '-',
      // the active editor's selection (#677): text, schematic, the other drawings
      { label: 'Cut', icon: icon('cut'), action: () => cutAny(), shortcut: 'Ctrl+X', disabled: () => !canCopyAny() || !canDeleteAny() },
      { label: 'Copy', icon: icon('copy'), action: () => copyAny(), shortcut: 'Ctrl+C', disabled: () => !canCopyAny() },
      { label: 'Paste', icon: icon('paste'), action: () => pasteAny(), shortcut: 'Ctrl+V', disabled: () => !canPasteAny() },
      { label: 'Delete', icon: icon('remove'), action: () => deleteAny(), shortcut: 'Del', disabled: () => !canDeleteAny() },
      '-',
      { label: 'Find…', icon: icon('find'), action: () => docsState.active?.editor?.exec('findPersistent'), shortcut: 'Ctrl+F', disabled: () => !docsState.active?.editor },
      { label: 'Replace…', action: () => docsState.active?.editor?.exec('replace'), disabled: () => !docsState.active?.editor },
      { label: 'Find in Project…', icon: icon('find'), action: () => openFindInProject(), shortcut: 'Ctrl+Shift+F', disabled: () => !S.project },   // (#1430)
      { label: 'Go to Line…', action: () => docsState.active?.editor?.exec('jumpToLine'), shortcut: 'Ctrl+G', disabled: () => !docsState.active?.editor },
      '-',
      { label: 'Design Checks (Lint Warnings)', checked: lintEnabled(), action: () => { setLintEnabled(!lintEnabled()); toast(lintEnabled() ? 'Design checks on: Check Syntax and the editor show the lint warnings' : 'Design checks off: only errors are shown'); for (const d of docsState.docs) d.liveCheck?.(); } },
    ] },
    { label: 'View', items: () => [
      { label: noDevice(S.project) ? 'Design' : 'Implementation', checked: designState.view === 'impl', action: () => setView('impl') },   // (a design project's: no implementation, #3891)
      { label: 'Simulation', checked: designState.view === 'sim', action: () => setView('sim') },
      '-',
      // (a design and simulation project, #3780: no flow, no board, no HDL: their items left out, web/js/design-only.js)
      ...flowOnly({ label: 'Design Summary', icon: icon('summary'), action: () => (devicesInFolders() ? import('./menu-device.js').then(m => m.deviceSummary()) : openSummary()), disabled: hasPj }),
      '-',
      // (two documents side by side, each side with its tabs, #1619, #1652)
      { label: 'Split Editor', checked: splitState().on, action: () => toggleSplit() },
      // (the document in front's related views, as its tab's menu, #2834)
      ...besideItems(docsState.active),
      '-',
      languageMenu(), ...interfaceMenu(), themeMenu(), ...skinItems(), notationMenu(), symbolsMenu(), deviceLanguagesItem(),
      '-',
      { label: 'Command Palette…', action: () => showPalette(), shortcut: 'Ctrl+K' },
    ].filter(Boolean) },
    { label: 'Project', items: () => [
      // (New Source… and Import Source… in one, #6417: web/js/new-source.js)
      { label: 'Add Source…', action: () => wiz.newSourceWizard(), disabled: hasPj },
      // the project folder's files not in the project (the Silinx interface's Files page has it too, #1214, #2450)
      { label: 'Add to Project…', action: () => addFromFolderDialog(), disabled: hasPj },
      // (the selected source or file copied, #5862)
      { label: 'Duplicate…', action: () => import('./design-duplicate.js').then(m => m.duplicateDialog(panes.sel?.file)), disabled: () => !S.project || !panes.sel?.file },
      // (another person's copy of the project merged into it, and undone, #4206)
      { label: 'Merge Contribution…', action: () => import('./merge-dialog.js').then(m => m.mergeContributionDialog()), disabled: hasPj },
      { label: 'Undo Merge', action: () => import('./merge-dialog.js').then(m => m.undoMerge()), disabled: hasPj },
      // (the project's versions, #5740)
      { label: 'Save Version…', action: () => import('./versions.js').then(m => m.saveVersionDialog()), disabled: hasPj },
      { label: 'Versions…', action: () => import('./versions.js').then(m => m.versionsDialog()), disabled: hasPj },
      '-',
      // the implementation top (the Simulation view has none: Simulate runs the selected module)
      // (the selected module the top: Unset as Top Module, #1220)
      // (a device's top in a multi-device project, #7533)
      designState.view === 'sim' ? null : ((S.project?.top && (panes.sel?.module || (viewSel() && topOfView(viewSel()))) === S.project.top) || isDeviceTop(panes.sel?.module || (viewSel() && topOfView(viewSel())), panes.sel?.file || viewSel() || null, selectedDevice())
        ? { label: 'Unset as Top Module', action: () => unsetTop(panes.sel?.module || topOfView(viewSel()), panes.sel?.file || viewSel() || null, selectedDevice()) }
        : { label: 'Set as Top Module', action: () => (panes.sel?.module ? setTop(panes.sel.module, false, selectedDevice(), panes.sel.file) : viewSel() && setViewAsTop(viewSel(), selectedDevice())), disabled: () => !panes.sel?.module && !viewSel() }),
      { label: 'Design Properties…', action: () => wiz.projectProperties(), disabled: hasPj },
      // (the project's name, #6808)
      { label: 'Project Properties…', action: () => import('./project-properties.js').then(m => m.projectPropertiesDialog()), disabled: hasPj },
      '-',
      // (step-by-step tutorials on the project, each step checked on it, #3179)
      { label: 'Guided Labs…', icon: icon('help'), action: async () => (await import('./lab-view.js')).guidedLabsDialog(), disabled: hasPj },
      // (an exercise graded by its tests, a student's visible ones run on the project, #3192)
      { label: 'Exercise…', icon: icon('run'), action: async () => (await import('./exercise-view.js')).exerciseDialog(), disabled: hasPj },
    ] },
    { label: 'Process', items: () => [
      ...flowOnly({ label: 'Implement Top Module', icon: icon('run'), action: () => flowTop(S.project) && runImpl(flowTop(S.project), ['synth', 'translate', 'map', 'par', 'bitgen']), disabled: () => !flowTop(S.project) || procState.busy || !toolHas('impl') }),
      { label: 'Stop', icon: icon('stop'), action: () => stopProcesses(), disabled: () => !runState.currentJob },
      { label: 'Run', action: () => panes.selProc && runProcess(panes.selProc), disabled: () => !panes.selProc?.run },
      { label: 'Check Syntax', action: () => panes.sel?.module && checkSyntax(panes.sel.module, designState.view === 'sim', { device: selPlace() }), disabled: () => !panes.sel?.module },
      { label: 'Simulate Behavioral Model', icon: icon('wave'), action: () => panes.sel?.module && runSimulation(panes.sel.module, undefined, { device: selPlace() }), disabled: () => !panes.sel?.module },
    ] },
    { label: 'Tools', items: () => [
      { label: 'ASM State Machine Editor…', icon: icon('asm'), action: () => wiz.newSourceWizard({ type: 'asm' }), disabled: hasPj },
      { label: 'Boolean Algebra / Karnaugh Map…', icon: icon('algebra'), action: () => wiz.newSourceWizard({ type: 'tt' }), disabled: hasPj },
      { label: 'FSM State Diagram Editor…', icon: icon('fsm'), action: () => wiz.newSourceWizard({ type: 'fsm' }), disabled: hasPj },
      { label: 'Petri Net Editor…', icon: icon('petri'), action: () => wiz.newSourceWizard({ type: 'petri' }), disabled: hasPj },
      ...flowOnly({ label: 'I/O Pin Planning', icon: icon('pins'), action: () => openPinPlanner(panes.sel?.module), disabled: hasPj },
        { label: 'iMPACT (Configure Target Device)', icon: icon('impact'), action: () => openImpact() }),
      // (Board Emulator gone with Emulate, #8051 phase 5b: the device's Try it, its row's and the toolbar's)
      // (a project with no device's: its RTL schematic (#7892), no FPGA view nor toolchain, #3891)
      { label: 'RTL Schematic', icon: icon('schematic'), action: () => panes.sel?.module && openSchematic(panes.sel.module, { device: selPlace() }), disabled: () => !panes.sel?.module },
      ...flowOnly({ label: 'Implemented Design (FPGA View)', icon: icon('chip'), action: () => openFpgaView(), disabled: () => !flowTop(S.project) }),
      ...(api.standalone ? [] : ['-', { label: 'Toolchain Settings…', icon: icon('gear'), action: () => wiz.toolchainDialog() }]),   // (#8556)
    ] },
    { label: 'Window', items: () => [
      ...docsState.docs.map(d => ({ label: d.title, checked: d === docsState.active, action: () => activateDoc(d) })),
      docsState.docs.length ? '-' : null,
      { label: 'Close All Documents', action: () => [...docsState.docs].forEach(closeDoc), disabled: () => !docsState.docs.length },
    ].filter(Boolean) },
    { label: 'Help', items: () => [
      { label: 'About Silinx', icon: icon('help'), action: () => wiz.aboutDialog() },
      { label: 'Keyboard Shortcuts', action: () => wiz.shortcutsDialog() },
      pointerTestItem(),
      '-',
      { label: 'Check for Updates…', action: () => wiz.checkUpdatesDialog() },
      // the start-up check (#488): off, the app asks GitHub nothing until Check for Updates… is used
      updateAtStartItem(),
      '-',
      { label: 'Tell Us Who You Are…', action: () => wiz.whoAreYou() },
      '-',
      ...feedbackItems(),
    ] },
    // a development build's changes since the last release (#707)
    developmentMenu(),
  ].filter(Boolean);
}

export function setupToolbar() {
  const tb = $('toolbar');
  const btn = (ico, title, fn, enabled = () => true) => {
    const b = h('button', { class: 'tb-btn', title, 'data-cmd': ico, html: icons[ico], onclick: () => enabled() && runUserAction(title, fn) });
    // (Cut / Copy / Paste pressed leave the focus where it is: in the editor or the text field whose selection they take)
    if (['cut', 'copy', 'paste'].includes(ico)) b.addEventListener('mousedown', e => e.preventDefault());
    b.dataset.enabled = '1';
    b._enabled = enabled;
    return b;
  };
  tb.append(
    btn('newProject', 'New Project', () => wiz.newProjectWizard()),
    btn('open', 'Open Project', () => wiz.openProjectDialog()),
    // as File ▸ Import Project… and Export Project (.zip)… (#8840: in place of Share Project's button, #3716, which File ▸ Share
    // Project… keeps)
    btn('importProject', 'Import Project', () => import('./project-zip-dialogs.js').then(m => m.importProjectDialog())),
    btn('exportProject', 'Export Project', () => import('./project-zip-dialogs.js').then(m => m.exportProjectDialog()), () => !!S.project),
    btn('closeProject', 'Close Project', () => closeProject(), () => !!S.project),   // as File ▸ Close Project (#2027)
    btn('print', 'Print', () => printActive(), printable),   // as File ▸ Print… (#1251)
    h('div', { class: 'tb-sep' }),
    btn('undo', 'Undo', () => undoAny(), () => undoesProject() || !!docEditor(docsState.active)),   // as Edit ▸ Undo (enabled as it is, #1192)
    btn('redo', 'Redo', () => redoAny(), () => redoesProject() || !!docEditor(docsState.active)),   // as Edit ▸ Redo
    h('div', { class: 'tb-sep' }),
    // as Edit ▸ Cut / Copy / Paste (#677), enabled as they are
    btn('cut', 'Cut', () => cutAny(), () => canCopyAny() && canDeleteAny()),
    btn('copy', 'Copy', () => copyAny(), canCopyAny),
    btn('paste', 'Paste', () => pasteAny(), canPasteAny),
    btn('find', 'Find in Project', () => openFindInProject(), () => !!S.project),   // (every source of the project, #1430; an editor's own Find in its bar)
    h('div', { class: 'tb-sep' }),
    btn('run', 'Implement Top Module', () => flowTop(S.project) && !procState.busy && runImpl(flowTop(S.project), ['synth', 'translate', 'map', 'par', 'bitgen'])),
    btn('stop', 'Stop the running process', () => stopProcesses()),
    btn('wave', 'Simulate Behavioral Model', () => panes.sel?.module && runSimulation(panes.sel.module, undefined, { device: selPlace() })),
    // the project's Try it (#8051 phase 5b; Emulate Behavioral Model before, #5114): its device on its board, a bench of several
    // devices' whole bench
    btn('board', 'Try it', () => tryProject(), canTry),
    btn('impact', 'Configure Target Device (iMPACT)', () => openImpact()),
    h('div', { class: 'tb-sep' }),
    ...(api.standalone ? [] : [btn('gear', 'Toolchain Settings', () => wiz.toolchainDialog())]),   // (#8556)
    btn('help', 'About', () => wiz.aboutDialog()),
  );
  // the Silinx interface: the main steps of the design flow as labelled buttons
  const step = (ico, label, title, fn, enabled, key = label.toLowerCase()) => {
    const b = h('button', { class: 'm-step', title, 'data-step': key, onclick: () => enabled() && fn() }, h('span', { class: 'ico-inline', html: icons[ico] }), h('span', {}, label));
    b._enabled = enabled;
    return b;
  };
  const mod = () => panes.sel?.module || (designState.view === 'sim' ? null : S.project?.top);
  // only Implement waits for a running implementation (one ISE build at a time); checking,
  // simulating, emulating and programming run in the browser or independently of it
  tb.append(h('div', { class: 'm-steps', role: 'group', 'aria-label': 'Design flow' },
    step('mCheck', 'Check', 'Check Syntax of the selected module', () => checkSyntax(mod(), designState.view === 'sim', { device: selPlace() }), () => !!S.project && !!mod()),
    // (a project with no device and no module selected: its bench's circuit simulated, #8129)
    step('mWave', 'Simulate', 'Simulate Behavioral Model of the selected module', () => (mod() ? runSimulation(mod(), undefined, { device: selPlace() }) : runBench()), () => !!S.project && (!!mod() || noDevice(S.project))),
    step('mBolt', 'Implement', 'Implement Top Module', () => runImpl(flowTop(S.project), ['synth', 'translate', 'map', 'par', 'bitgen']), () => !!flowTop(S.project) && !procState.busy && toolHas('impl') && !noDevice(S.project)),
    step('mBoard', 'Try it', 'Try it: the design on its board', () => tryProject(), canTry, 'try'),   // (the Emulate task's step before #8051)
    step('mUpload', 'Program', 'Configure Target Device (iMPACT)', () => openImpact(), () => !S.project || !!projectTool().program),
  ));
  refreshSteps();
}

// the project's tool has this task (an experimental family's no Implement, nothing to program: #3142)
const toolHas = task => !S.project || hasTask(projectTool(), task);
// the project's Try it (web/js/try-it.js): a device with its top module, or a bench of several devices; a bench with no
// device, its circuit run on its drawing (#8129: a project started as a Circuit tries its bench)
const runBench = async () => (await import('./circuit-try-bench.js')).runCircuitBench();
const tryProject = async () => (noDevice(S.project) ? runBench() : (await import('./try-it.js')).tryProject());
const canTry = () => !!S.project && (noDevice(S.project) || !!flowTop(S.project) || !!systemTop());

// the steps of an FPGA's flow (their reason said while the bench holds no device, #8129)
const FLOW_STEPS = ['implement', 'program'];
// enable / disable the labelled buttons of the Silinx toolbar (cheap: run on clicks and changes)
// a label written only when its English text changes (#4764): written again, the translator would translate it again
function setText(el, key, text, write = t => { el[key] = t; }) {
  if (el.dataset[`en${key}`] === text) return;
  el.dataset[`en${key}`] = text;
  write(text);
}
export function refreshSteps() {
  for (const b of document.querySelectorAll('#toolbar .m-step')) {
    b.disabled = !b._enabled();
    // (every step shown whatever the bench holds, #8129: Implement and Program, an FPGA's, disabled with the reason while
    // it holds no device; before, hidden, #3780)
    const why = FLOW_STEPS.includes(b.dataset.step) && b.disabled ? noFlowReason() : null;
    if (b.dataset.step === 'check') setText(b, 'title', 'Check Syntax of the selected module');
    else if (b.dataset.step === 'implement') setText(b, 'title', why || 'Implement Top Module');
    else if (b.dataset.step === 'program') setText(b, 'title', why || 'Configure Target Device (iMPACT)');
  }
  for (const b of document.querySelectorAll('#toolbar .tb-btn:is([data-cmd=cut], [data-cmd=copy], [data-cmd=paste], [data-cmd=undo], [data-cmd=redo], [data-cmd=print], [data-cmd=exportProject], [data-cmd=closeProject], [data-cmd=board])')) b.disabled = !b._enabled();
}

// Command palette: every enabled menu command and every project file (the bench's drawings too, which have no HDL file,
// #8219); `query` (the message centre's command line) put in its input once it is open, after the bench's drawings are listed
export async function showPalette(query) {
  const onBench = S.project ? await benchDrawingOf() : null, drawn = onBench ? (filesState.fileTree || []).filter(onBench) : [];
  const files = S.project ? [...new Set([...S.project.files.map(f => f.path), ...drawn])].sort().map(path => ({ path, open: () => openFocused(() => openFile(path)) })) : [];
  const done = openPalette({ commands: menuCommands(panes.menus), files });
  const q = query && document.querySelector('.pal-input');
  if (q) { q.value = query; q.dispatchEvent(new Event('input', { bubbles: true })); }
  return done;
}

// kind 'xilinx': a Xilinx ISE 14.7 project (.xise + sources, opens in ISE);
// kind 'silinx': the whole Silinx project (silinx.json + every file, ASM charts and schematics included)
// (Export Project (.zip)…'s, the kind chosen in its window: project-zip-dialogs.js, #3703)
export async function exportProjectZip(kind = 'xilinx') {
  if (!await saveAll()) return;
  // (the drawings' HDL files as their drawings make them, #5872: the copy given out in sync)
  await (await import('./drawing-check.js')).checkProjectDrawings();
  const title = 'Export Project';
  try {
    // (a copy given out: its origin, #4205; a back-up of the project, #4971)
    const { blob, filename, warnings = [] } = await api.exportZip(S.project.name, kind, { copy: true, backup: true });
    downloadBlob(filename, blob);
    appLog(kind === 'silinx'   // (in the interface's language, #5254)
      ? `Exported ${filename}: the whole Silinx project (silinx.json + all project files, ${Math.round(blob.size / 1024)} KB).`
      : `Exported ${filename}: Xilinx ISE project ${S.project.name}.xise + its sources (${Math.round(blob.size / 1024)} KB).`, 'ok');
    for (const w of warnings) log(`WARNING: ${w}`, 'warn');
  } catch (e) { commandError(title, e.message); }
}

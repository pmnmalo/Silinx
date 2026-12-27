// web/js/app.js split by concern (#405): each part moved out lives in its own module only, and
// what app.js imports from it is what the module exports (read as text: the modules need a page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { changing, commandsEnded } from '../web/js/project-gate.js';

const read = f => fs.readFileSync(new URL(`../web/js/${f}`, import.meta.url), 'utf8');
const app = read('app.js');
// (a name a module re-exports, `export { … }`, from a module split out of it later, counts too)
const exportsOf = code => new Set([...code.matchAll(/^export (?:async )?(?:function|const|let) (\w+)/gm)].map(m => m[1])
  .concat([...code.matchAll(/^export \{([^}]*)\}/gm)].flatMap(m => m[1].split(',').map(s => s.trim()).filter(Boolean))));
const importedFrom = (code, mod) => {
  const m = new RegExp(`^import \\{([^}]*)\\} from '\\./${mod.replace('.', '\\.')}';`, 'm').exec(code);
  return m ? m[1].split(',').map(s => s.trim()).filter(Boolean) : null;
};
const definedIn = (code, name) => new RegExp(`^(?:export )?(?:async )?function ${name}\\(|^(?:export )?(?:let|const) ${name}\\b`, 'm').test(code);

// the modules split out of a part later (#405): a part's functions are defined in it or in them
// (Print: print-doc.js, #1509; the netlist models and the Silinx Technology Schematic: netlist-sources.js, #9683)
const SPLIT = { 'drawings.js': ['drawings-tt.js', 'drawings-circ.js'], 'menus.js': ['print-doc.js'], 'viewers.js': ['netlist-sources.js'] };
const readPart = mod => [mod, ...(SPLIT[mod] || [])].map(read).join('\n');

// the modules taken out of app.js and the functions each one owns
const PARTS = {
  'console.js': ['log', 'logLine', 'showConsolePage', 'setDiagnostics', 'renderDiagnostics', 'clearConsole',
    'consoleMessage', 'renderDiagnosticsSoon', 'diagFixes', 'applyDiagFix', 'lastConsoleDiag'],
  'project.js': ['resetProjectState', 'blockedByRun', 'lifecycle', 'inOrder', 'openProject', 'closeProject', 'openProjectNow',
    'closeProjectNow', 'reloadProject', 'reloadProjectNow', 'updateTitle', 'rememberRecent', 'recent', 'clearRecent',
    'renderStartPage', 'storageBox', 'storageMenuItems', 'storageLine', 'switchStorage',
    'openWorkspaceFolder', 'reopenWorkspaceFolder', 'useBrowserStorage', 'copyBrowserProjects'],
  'implement.js': ['STEP_PROC', 'RANK', 'worst', 'applyReportWarnings', 'stepTracker', 'ucfDiagnostics', 'checkUcfFile',
    'checkConstraints', 'regenerateUcf', 'runImpl', 'runImplInner', 'FLOW_UP_TO',
    'generateSimModel', 'postParTiming', 'textPowerReport', 'backAnnotatePins', 'readBuildFile', 'showTextDoc', 'stopProcesses'],
  'drawings.js': ['openAsm', 'staleHdl', 'freshHdl', 'syncDrawingHdl', 'drawingEditor', 'asmFromHdlFile',
    'convertToAsm', 'asmContextMenu', 'openTt', 'ttModel',
    'ttFromHdl', 'pickModule', 'moduleTable', 'loadTtFromModule', 'ttSchematicDoc', 'openTtSchematic', 'ttSchT', 'refreshTtSchematic', 'ttContextMenu',
    'openFsm', 'fsmModel', 'fsmDir', 'freeName',
    'fsmFromHdlFile', 'convertToFsm', 'fsmToAsmChart', 'asmToFsmDiagram', 'fsmTruthTables', 'openPetri',
    'petriContextMenu', 'circuitModules', 'refreshModuleParts', 'openCircuit', 'circuitContextMenu', 'fsmContextMenu', 'schModules', 'openSch', 'isAsm', 'isTt', 'isFsm',
    'isPn', 'viewNoun', 'viewTitle', 'viewIcon', 'viewKind', 'viewContextMenu', 'openView', 'viewBadge',
    'drawingCommands', 'adoptDrawnHdl', 'writeDrawnHdl', 'linkOpenEditor', 'clashTip',
    'drawnHdlClashes', 'clashItem', 'resolveHdlClash', 'syncBanner', 'refreshSyncBanner',
    'topUcfPorts', 'refreshOpenEditor',
    'convertToSchematic', 'drawingsAsBase', 'setViewAsTop', 'viewSel', 'topOfView', 'schContextMenu'],
  'processes.js': ['SUMMARY_PROC', 'openMode',
    'processDefs', 'selectionProcesses', 'renderProcesses', 'ISE_PROCS', 'runProcess',
    'setStatus', 'markStale', 'diagsFor', 'saveAll', 'checkSyntax', 'checkSyntaxInner',
    'hdlDiagnostics', 'checkFileSyntax', 'SIM_MODEL_NAMES', 'STATUS_FILE',
    'sourcesFingerprint', 'synthFingerprint', 'loadUcfText', 'saveImplStatus', 'restoreImplStatus'],
  'design.js': ['renderHierarchy', 'clashBadge', 'viewOfModule', 'treeItem', 'selectRow', 'markSelRow', 'treeKeys',
    'select', 'testBench', 'inView', 'moduleContextMenu', 'fileContextMenu', 'projectContextMenu', 'setTop',
    'projectSaves', 'saveProjectJson', 'serialOp', 'removeFile', 'removeModule'],
  'menus.js': ['setupMenus', 'setupToolbar', 'refreshSteps', 'showPalette', 'printActive', 'exportProjectZip'],
  'viewers.js': ['netlistSources', 'SIM_MODEL_THEN', 'offerSimModel', 'isPrimitive', 'openTechSchematic',
    'openSilinxTechSchematic', 'openSchematic', 'readDataFiles', 'runSimulation', 'runSimulationInner',
    'saveStimTestbench', 'confirmElabErrors'],   // (openEmulator gone with the Board Emulator, #8051)
  'rename.js': ['renameSymbolIn', 'extOf', 'dirOf', 'renameDialog', 'renameSource'],
  // Edit ▸ Cut / Copy / Paste / Delete, the open documents, a text file's document (moved as they were, #10853)
  'edit-clip.js': ['textClip', 'fieldClip', 'focusedField', 'clipEditor', 'canCopyAny', 'canPasteAny', 'canDeleteAny', 'cutAny', 'copyAny', 'pasteAny', 'deleteAny'],
  'documents.js': ['docPath', 'docTab', 'findDoc', 'openDoc', 'activateDoc', 'setDirty', 'flushDoc', 'closeDoc', 'closeDocByPath'],
  'text-doc.js': ['recheckFile', 'primTemplatesMenu', 'openFile'],
  // where the user was (#160, #163; moved as it was, #2886)
  'view-state.js': ['VIEW_KEY', 'inProject', 'REOPEN', 'reopenable', 'reopenKey', 'closeAllDocs', 'saveViewState', 'savedViewState', 'restoreViewState'],
  // the implemented design's documents (moved as they were, #4765)
  'impl-views.js': ['hierarchyEntities', 'openFpgaView', 'syncFpgaView', 'selectHierarchyPath', 'openSummary', 'refreshSummary', 'openPinPlanner', 'openImpact'],
};
// every module out of app.js, the ones split out of a part included
const MODULES = [...Object.keys(PARTS), ...Object.values(SPLIT).flat()];

test('#405 app.js split: each moved function is defined in its module only', () => {
  for (const [mod, names] of Object.entries(PARTS)) {
    const code = readPart(mod);
    for (const name of names) {
      assert.ok(definedIn(code, name), `${name} in ${mod}`);
      assert.ok(!definedIn(app, name), `${name} not in app.js any more`);
    }
  }
});

test('#405 app.js split: what app.js imports from a module is exported by it, and what the module imports from app.js is exported there', () => {
  // (edit-clip.js: given on by app.js, not used in it, and using nothing of it; rename.js: used by text-doc.js, not by app.js)
  for (const mod of Object.keys(PARTS).filter(m => m !== 'edit-clip.js')) {
    const code = read(mod), user = mod === 'rename.js' ? 'text-doc.js' : 'app.js', names = importedFrom(read(user), mod);
    assert.ok(names?.length, `${user} imports from ${mod}`);
    const exported = exportsOf(code);
    for (const name of names) assert.ok(exported.has(name), `${mod} exports ${name}`);
    const fromApp = importedFrom(code, 'app.js'), appExports = new Set([...exportsOf(app), 'S', 'app']);
    assert.ok(fromApp?.includes('S'), `${mod} imports S from app.js`);
    for (const name of fromApp) assert.ok(appExports.has(name), `app.js exports ${name} (for ${mod})`);
  }
  // the names other modules use on the app object are still there
  for (const name of ['log', 'logLine', 'setDiagnostics']) assert.match(app, new RegExp(`export const app = \\{[^}]*\\b${name}\\b`));
  for (const name of ['openProject', 'closeProject', 'reloadProject', 'stepTracker', 'regenerateUcf']) assert.match(app, new RegExp(`export const app = \\{[^}]*\\b${name}\\b`));
});

test('#405 app.js split: the helpers fail on a part missing from a module', () => {
  assert.equal(definedIn('function other() {}', 'log'), false);
  assert.equal(definedIn('export async function log(x) {}', 'log'), true);
  assert.equal(importedFrom("import { a } from './x.js';", 'console.js'), null);
  assert.deepEqual(importedFrom("import { a, b } from './console.js';", 'console.js'), ['a', 'b']);
});

// #375: open, close and reload stay in call order, each waiting for the one before it, a failed one included: project.js's
// own queues run (its functions' text, the module needing a page) with openings, closings and reloads of the test's.
// The commands that change the open project are waited for by the page's own gate (web/js/project-gate.js, #9938): `command`
// is one under way, `limit` how long it is waited for.
function queuesOf(code, { command = null, limit = 30000 } = {}) {
  const part = (from, to) => { const i = code.indexOf(from), k = code.indexOf(to, i); assert.ok(i >= 0 && k > i, `${from} … ${to}`); return code.slice(i, k); };
  const text = `${part('let lifecycle =', '\nasync function openProjectNow(')}\n${part('export function reloadProject(', '\n// The project once')}`.replace(/^export /gm, '');
  const ran = [], ends = [];
  // (one that lasts until the test ends it, well or not)
  const step = (what) => new Promise((ok, no) => { ran.push(`${what} starts`); ends.push((e) => { ran.push(`${what} ends`); if (e) no(e); else ok(what); }); });
  // (an opening and a closing leave the open project first, as project.js's do)
  const left = async (what) => { if (await q.readyToLeave()) return step(what); ran.push(`${what} refused`); return null; };
  let over; const ended = new Promise((r) => { over = r; });
  const given = {
    S: { project: { name: 'open' } }, filesState: {}, viewOpening: () => {}, viewLeaving: () => {}, blockedByRun: () => false, closeAllDocs: async () => true, projectSaved: async () => {}, projectLeft: () => {},
    closeGate: () => { ran.push('gate closed'); return () => { ran.push('gate opened'); }; },
    history: { changing: () => command, ended: () => ended }, changing, commandsEnded: (h, o) => commandsEnded(h, { ...o, limit }),
    commandInfo: () => {}, commandError: (name) => { ran.push(`${name} not finished`); },
    openProjectNow: (name) => left(`open ${name}`), closeProjectNow: () => left('close'), reloadProjectNow: (render) => step(`reload ${render}`),
  };
  const q = new Function(...Object.keys(given), `${text}\nreturn { openProject, closeProject, reloadProject, projectSettled, projectRequested, readyToLeave };`)(...Object.values(given));
  return { ...q, ran, end: async (e) => { ends.shift()?.(e); await settled(); }, endCommand: async () => { command = null; over(); await settled(); } };
}
const settled = () => new Promise((r) => setTimeout(r, 20));
async function openCloseOpen(code) {
  const q = queuesOf(code), said = [];
  const calls = [q.openProject('A'), q.closeProject(), q.openProject('B'), q.projectSettled()].map((p, i) => p.then(() => said.push(i), (e) => said.push(`${i}: ${e.message}`)));
  await settled();
  const first = [...q.ran];
  await q.end(new Error('A cannot be read'));
  await q.end();
  await q.end();
  await Promise.all(calls);
  return { first, ran: q.ran, said };
}
async function twoReloads(code) {
  const q = queuesOf(code), said = [];
  const calls = [q.reloadProject('one'), q.reloadProject('two')].map((p, i) => p.then(() => said.push(i), (e) => said.push(`${i}: ${e.message}`)));
  await settled();
  const first = [...q.ran];
  await q.end(new Error('not read'));
  await q.end();
  await Promise.all(calls);
  return { first, ran: q.ran, said };
}
const LIFECYCLE = {
  first: ['gate closed', 'gate closed', 'open A starts'],
  ran: ['gate closed', 'gate closed', 'open A starts', 'open A ends', 'gate opened', 'close starts', 'close ends', 'open B starts', 'open B ends', 'gate opened'],
  said: ['0: A cannot be read', 1, 2, 3],
};
const RELOADS = { first: ['reload one starts'], ran: ['reload one starts', 'reload one ends', 'reload two starts', 'reload two ends'], said: ['0: not read', 1] };
test('#405 project.js: open / close / reload keep their call order, a failed one stopping none (the queues of #375)', async () => {
  const code = read('project.js');
  assert.deepEqual(await openCloseOpen(code), LIFECYCLE);
  assert.deepEqual(await twoReloads(code), RELOADS);
  // (a project asked for noted at once, the start-up's not: it does not reopen the last one over it, #2492)
  const q = queuesOf(code), asked = [q.projectRequested()];
  q.openProject('A', { startup: true }); asked.push(q.projectRequested());
  q.openProject('B'); asked.push(q.projectRequested());
  assert.deepEqual(asked, [false, false, true]);
  // every document closed through app.js (its view state kept as it was), never by project.js itself
  // (in the one place both leave the project by, its commands ended first, #9938)
  assert.equal((code.match(/closeAllDocs\(\)/g) || []).length, 1);
  assert.match(code, /if \(!await commandsDone\(\)\) return false;\n    if \(!await closeAllDocs\(\)\) return false;/);
  assert.equal((code.match(/if \(!await readyToLeave\(\)\) return;/g) || []).length, 2);
  assert.doesNotMatch(code, /keepView|closeDoc\(/);
});

test('#9938 #375 a command still changing the project: open / close wait for it, then keep their order; one that never ends leaves none, and stops no other call', async () => {
  const code = read('project.js');
  const q = queuesOf(code, { command: 'Add Source' });
  const calls = [q.openProject('A'), q.closeProject(), q.openProject('B')];
  await settled();
  assert.deepEqual(q.ran, [], 'nothing before the command ends');
  await q.endCommand();
  assert.deepEqual(q.ran, ['gate closed', 'open A starts']);
  await q.end(new Error('A cannot be read'));
  await q.end();
  await q.end();
  assert.deepEqual((await Promise.allSettled(calls)).map((r) => r.status), ['rejected', 'fulfilled', 'fulfilled']);
  assert.deepEqual(q.ran, ['gate closed', 'open A starts', 'open A ends', 'gate opened', 'close starts', 'close ends', 'gate closed', 'open B starts', 'open B ends', 'gate opened']);
  const never = queuesOf(code, { command: 'Add Source', limit: 5 });
  await Promise.all([never.openProject('A'), never.closeProject(), never.projectSettled()]);
  assert.deepEqual(never.ran, ['Add Source not finished', 'Add Source not finished', 'close refused']);
});

test('#375 the queues\' test fails on a queue that lets one overtake, or that a failed one stops', async () => {
  const code = read('project.js');
  const but = (from, to) => { assert.equal(code.split(from).length, 2, from); return code.replace(from, () => to); };
  // (none waits for the one before it)
  const loose = await openCloseOpen(but('const run = lifecycle.then(fn, fn);', 'const run = Promise.resolve().then(fn);'));
  assert.deepEqual(loose.first, ['gate closed', 'gate closed', 'open A starts', 'close starts', 'open B starts']);
  const both = await twoReloads(but('(filesState.reloadChain || Promise.resolve()).then(run, run)', 'Promise.resolve().then(run)'));
  assert.deepEqual(both.first, ['reload one starts', 'reload two starts']);
  // (a failed one stops the next)
  const stopped = await openCloseOpen(but('const run = lifecycle.then(fn, fn);\n  lifecycle = run.catch(() => {});', 'const run = lifecycle.then(fn);\n  lifecycle = run;'));
  assert.deepEqual(stopped.ran, ['gate closed', 'gate closed', 'open A starts', 'open A ends', 'gate opened']);
  const cut = await twoReloads(but('.then(run, run)', '.then(run)'));
  assert.deepEqual(cut.ran, ['reload one starts', 'reload one ends']);
});

// The modules import app.js and app.js imports them (a cycle): a module's top level reads nothing app.js
// defines, or it would read it before app.js has run: its top-level constants are literals or functions.
test('#405 app.js split: a module\'s top-level constants use nothing imported from app.js', () => {
  for (const mod of MODULES) {
    const code = read(mod), fromApp = importedFrom(code, 'app.js');
    for (const m of code.matchAll(/^(?:export )?(?:const|let) (\w+) = ([^\n]*(?:\n {2}[^\n]*)*)/gm)) {
      if (/^(?:async )?(?:\([^)]*\)|\w+) =>/.test(m[2])) continue;   // a function: run later
      // the functions inside it (an object's run: () => …) run later too
      const now = m[2].replace(/'[^']*'|"[^"]*"|`[^`]*`/g, "''").replace(/(?:\([^()]*\)|\w+) => (?:\{[^{}]*\}|[^,}\n]*)/g, '');
      for (const name of fromApp) assert.doesNotMatch(now, new RegExp(`\\b${name}\\b`), `${mod}: ${m[1]} reads ${name}`);
    }
  }
});

test('#405 implement.js: the implementation processes, Check Constraints and Stop left app.js', () => {
  const code = read('implement.js');
  for (const s of ['=== SILINX STEP', 'pin location(s) chosen by the tools', 'api.cancelJob(runState.currentJob)'])
    assert.ok(code.includes(s) && !app.includes(s), s);
  // the processes panel's runners (processes.js since the fifth part) still reach them
  for (const name of ['runImpl', 'checkUcfFile', 'stopProcesses']) assert.match(read('processes.js'), new RegExp(`\\b${name}\\(`), name);
});

test('#405 drawings.js: the drawings\' editors and their HDL synchronization left app.js', () => {
  const code = readPart('drawings.js');
  for (const s of ["import('./asm-editor.js')", "import('./truthtable.js')", "import('./fsm-editor.js')", "import('./petri-editor.js')"])
    assert.ok(code.includes(s) && !app.includes(s), s);
  // the names other modules took from app.js come from drawings.js now
  assert.deepEqual(importedFrom(read('project.js'), 'drawings.js'), ['drawingsAsBase', 'adoptDrawnHdl', 'drawnHdlClashes']);
  assert.deepEqual(importedFrom(read('implement.js'), 'drawings.js'), ['refreshOpenEditor', 'topUcfPorts', 'ucfPort']);
  for (const name of ['openTt', 'openFsm', 'openPetri', 'openSch', 'openAsm']) assert.match(app, new RegExp(`export const app = \\{[^}]*\\b${name}\\b`));
});

// every name a module imports from app.js or a module split out of it is exported there (a name that moved
// with a later part is imported from its new module)
test('#405 app.js split: the imports among app.js and its modules name what the other module exports', () => {
  const mods = ['app.js', ...MODULES];
  for (const mod of mods) {
    const code = read(mod);
    for (const other of mods) {
      if (other === mod) continue;
      const names = importedFrom(code, other) || [];
      const exported = new Set([...exportsOf(read(other)), ...(other === 'app.js' ? ['S', 'app'] : [])]);
      for (const name of names) assert.ok(exported.has(name), `${mod} imports ${name} from ${other}, which does not export it`);
    }
  }
});

test('#405 processes.js: the Processes panel, Check Syntax and the processes\' status left app.js', () => {
  const code = read('processes.js');
  for (const s of ["'build/silinx-status.json'", "'Design Summary/Reports'", 'Behavioral Check Syntax']) assert.ok(code.includes(s) && !app.includes(s), s);
  for (const name of ['renderProcesses', 'restoreImplStatus']) assert.ok(importedFrom(read('project.js'), 'processes.js').includes(name), name);
  assert.match(app, /export const app = \{[^}]*\brenderProcesses\b/);
});

// app.js's own one-letter helper ($ = getElementById) is not imported: a module that calls it defines its own
test('#405 app.js split: a module calling $() defines it', () => {
  for (const mod of MODULES) {
    const code = read(mod);
    if (/(?:^|[^\w.$])\$\(/m.test(code)) assert.match(code, /^const \$ = id => document\.getElementById\(id\);$/m, mod);
  }
});

test('#405 design.js: the Design pane, its context menus, Set as Top Module and the project\'s saves left app.js', () => {
  const code = read('design.js');
  for (const s of ["$('hier')", 'let projectSaves = Promise.resolve()']) assert.ok(code.includes(s) && !app.includes(s), s);
  for (const name of ['renderHierarchy', 'saveProjectJson', 'setTop']) assert.match(app, new RegExp(`export const app = \\{[^}]*\\b${name}\\b`), name);
});

test('#405 menus.js: the menu bar, the toolbar, the command palette, printing and the project zip left app.js', () => {
  const code = read('menus.js');
  for (const s of ['function setupMenus(', 'function exportProjectZip(']) assert.ok(code.includes(s) && !app.includes(s), s);
  // app.js's boot still sets them up
  for (const name of ['setupMenus', 'setupToolbar']) assert.match(app, new RegExp(`\\b${name}\\(\\)`), name);
});

test('#405 viewers.js: the RTL and technology schematics and ISim left app.js (the Board Emulator gone, #8051)', () => {
  const code = read('viewers.js');
  assert.ok(!code.includes("import('./emulator.js')"));
  assert.ok(code.includes("import('./isim.js')") && !app.includes("import('./isim.js')"));
  // (the netlist models and the Silinx Technology Schematic on their first use, never at the start-up, #9683)
  assert.equal(code.split("import('./netlist-sources.js')").length, 3);
  assert.equal(importedFrom(code, 'netlist-sources.js'), null);
  for (const name of ['runSimulation']) assert.match(app, new RegExp(`export const app = \\{[^}]*\\b${name}\\b`), name);
});

test('#405 rename.js: Rename Symbol and renaming a source left app.js', () => {
  const code = read('rename.js');
  for (const s of ['renameSymbolAtCursor(', 'renameModule(']) assert.ok(code.includes(s) && !app.includes(s), s);   // (a module's: core/rename-module.js, #4731)
  assert.ok(importedFrom(read('design-menus.js'), 'rename.js').includes('renameDialog'));   // (the Design pane's menus, #7198)
});

// A module uses no name of app.js's world (app.js's and the modules' top-level names, what they import) without
// importing or defining it: the first runs of the UI tests caught such a name only once its code ran. `t` is a
// local name of several functions (a truth table, a text), not i18n's t, which none of the modules uses; `inProject`
// a local Set of app.js's Files page, not view-state.js's helper (#2886).
const LOCAL_NAMES = new Set(['t', 'inProject']);
const imported = code => new Set([...code.matchAll(/^import (?:\{([^}]*)\}|\* as ([\w$]+)|([\w$]+)) from/gm)]
  .flatMap(m => (m[1] ? m[1].split(',').map(x => x.trim().split(' as ').pop().trim()).filter(Boolean) : [m[2] || m[3]])));
const topNames = code => new Set([...code.matchAll(/^(?:export )?(?:async )?(?:function\*? |const |let |var |class )([\w$]+)/gm)].map(m => m[1]));
// (nor what a module only gives on, `export { … } from`)
const codeOnly = code => code.replace(/^import [^;]*;\n/gm, '').replace(/^export \{[^}]*\} from [^;]*;\n/gm, '').replace(/\/\/[^\n]*/g, '')
  .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''").replace(/\$\{/g, ' {').replaceAll('...', ' ');
// ($ only as a call: a regular expression's end of line is not one)
const usesName = (body, n) => (n === '$' ? /(?<![\w$.])\$\(/.test(body)
  : new RegExp(`(?<![\\w$.])${n}(?![\\w$])(?!\\s*:(?!:))`).test(body));

test('#405 app.js split: every name of app.js\'s world a module uses is imported or defined there', () => {
  const mods = ['app.js', ...MODULES];
  const known = new Set(mods.flatMap(m => { const c = read(m); return [...topNames(c), ...imported(c)]; }));
  for (const mod of mods) {
    const code = read(mod), have = new Set([...topNames(code), ...imported(code)]), body = codeOnly(code);
    const missing = [...known].filter(n => !have.has(n) && !LOCAL_NAMES.has(n) && usesName(body, n));
    assert.deepEqual(missing, [], `${mod} uses names it neither imports nor defines`);
  }
  // the check finds one, a spread and a namespace's member included
  assert.equal(usesName(codeOnly('const a = [...primitiveSources(x)];'), 'primitiveSources'), true);
  assert.equal(usesName(codeOnly('wiz.newSourceWizard();'), 'wiz'), true);
  assert.equal(usesName(codeOnly("x = { icon: 'wave' }; y = `${a}`; // log(z)"), 'icon'), false);
  assert.equal(usesName(codeOnly('x = `${a}`; y = /a$/;'), '$'), false);
  assert.equal(usesName(codeOnly("$('hier').focus();"), '$'), true);
});

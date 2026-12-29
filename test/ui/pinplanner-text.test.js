// UI (#5642): the constraints in the process trees are I/O Pin Planning alone, no User Constraints folder, no Edit
// Constraints (Text) nor Check Constraints: its views Table | Board | Text (Table first), the Text view the constraints
// file in the text editor (its edits read into the table, the table's written into it, saved); its Check, just before
// Clear All, Check Constraints, its lines the console's as the process's were. Opened on the Design page from wherever it
// is (#8085: Implement's tree, its device's menu; Emulate's until its task went, #8051). In Portuguese; the warnings
// asserted.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { runRowItem } from './row-menu.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input sw, output led);\n  assign led = sw;\nendmodule\n';
const UCF = 'NET "led" LOC = "M5" ;\n';
const WARN = 'WARNING:ConstraintSystem - "basys2/constraints/top.ucf" Line 1: 1 port bit(s) of \'top\' have no LOC: sw';
const D = '.doc:not([hidden])';

// the Console's lines from the last `header` on (the blank ones left out)
const linesFrom = (page, header) => page.eval((hd) => {
  const ls = [...document.querySelectorAll('#console-log .ln')];
  let i = ls.length - 1;
  while (i >= 0 && !ls[i].textContent.includes(hd)) i--;
  return ls.slice(i).filter((l) => l.textContent.trim()).map((l) => l.textContent.trim());
}, header);
// I/O Pin Planning's toolbar: its views (the one pressed), its tools shown; the views shown
const planner = (page) => page.eval((d) => {
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const bar = document.querySelector(`${d} .pp-bar`);
  return {
    views: [...bar.querySelectorAll('.pp-view')].map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`),
    tools: [...bar.querySelectorAll('.asm-group button:not(.pp-view)')].filter(shown).map((b) => b.textContent.trim()).filter((t) => !t.startsWith('☰')),
    shown: ['.pp-table', '.pp-board', '.pp-text'].filter((s) => shown(document.querySelector(`${d} ${s}`))),
  };
}, D);
const tableLoc = (page, net) => page.eval((d, n) => [...document.querySelectorAll(`${d} .pp-table tr`)].find((r) => r.cells[0]?.textContent === n)?.cells[3].querySelector('input').value, D, net);
const text = (page) => page.eval((d) => window.Silinx.active.pinText()?.getValue() ?? document.querySelector(`${d} .pp-text .cm-content`)?.textContent, D);
const noWarnings = (page) => assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
async function openPins(page) {
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  await page.waitFor((d) => window.Silinx.active?.id === 'pins' && document.querySelectorAll(`${d} .pp-table tr`).length > 1, [D], { what: 'I/O Pin Planning' });
}

uiTest('#5642 Implement: I/O Pin Planning alone in the tree; its Table, Board and Text views; Check before Clear All, its console lines; the text and the table each other\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PinText', top: 'top', board: 'basys2', constraints: 'basys2/constraints/top.ucf', files: { 'basys2/src/top.v': TOP, 'basys2/constraints/top.ucf': UCF } });
  await page.openProject('PinText');
  await page.showMessages();
  await page.setView('impl');
  await page.treeRow('#hier', 'top');
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'I/O Pin Planning'), [], { what: 'Implement\'s processes' });
  // the tree: I/O Pin Planning at the top level, no User Constraints, Edit Constraints (Text) nor Check Constraints
  const tree = await page.eval(() => {
    const ls = [...document.querySelectorAll('#procs .lbl')].map((e) => e.textContent);
    const li = [...document.querySelectorAll('#procs li')].find((x) => x.querySelector(':scope > .row .lbl')?.textContent === 'I/O Pin Planning');
    return { gone: ls.filter((l) => /^(User Constraints|Edit Constraints \(Text\)|Check Constraints)$/.test(l)), top: !li.parentElement.closest('li') };
  });
  assert.deepEqual(tree, { gone: [], top: true });
  await openPins(page);
  // Table first; Check just before Clear All
  assert.deepEqual(await planner(page), { views: ['Table*', 'Board', 'Text'], tools: ['Auto-assign from Board', 'Check', 'Clear All'], shown: ['.pp-table'] });
  // Check: Check Constraints, its lines the console's
  await page.click(`${D} .pp-check`);
  await page.waitConsole(/Process "Check Constraints" completed successfully with 1 warning\(s\)/);
  assert.deepEqual(await linesFrom(page, 'Started : "Check Constraints"'),
    ['Started : "Check Constraints" of basys2/constraints/top.ucf.', WARN, 'Process "Check Constraints" completed successfully with 1 warning(s)']);
  // Text: the UCF as it is in the file, in the text editor, its status line the one shown
  await page.click(`${D} .pp-view[data-view=text]`);
  await page.waitFor((d) => document.querySelector(`${d} .pp-text .cm-content`), [D], { what: 'the Text view' });
  assert.deepEqual(await planner(page), { views: ['Table', 'Board', 'Text*'], tools: ['Auto-assign from Board', 'Check', 'Clear All'], shown: ['.pp-text'] });
  assert.equal(await text(page), UCF);
  // (one status line, the editor's: the line and the column)
  assert.equal(await page.eval((d) => [...document.querySelectorAll(`${d} .doc-status`)].filter((e) => e.getClientRects().length).length, D), 1);
  assert.ok(await page.eval((d) => document.querySelector(`${d} .pp-status`)?.closest('.doc-status').hidden, D), 'the table\'s hidden');
  // a line typed: the table has it, the file too once saved; Check: no warning now
  await page.eval(() => { const ed = window.Silinx.active.pinText(); ed.focus(); ed.setCursor({ line: 1, ch: 0 }); });
  await page.type('NET "sw" LOC = "P11" ;\n');
  assert.ok(await page.eval(() => window.Silinx.active.pinPlanner.canUndo()), 'the Text view\'s Undo: its editor\'s');
  await page.click(`${D} .pp-view[data-view=table]`);
  assert.deepEqual([await tableLoc(page, 'sw'), await tableLoc(page, 'led')], ['P11', 'M5']);
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.equal(await page.eval(async () => (await import('/js/api.js')).api.readFile('PinText', 'basys2/constraints/top.ucf')), `${UCF}NET "sw" LOC = "P11" ;\n`, 'the text as typed');
  await page.click(`${D} .pp-check`);
  await page.waitFor(() => /Started : "Check Constraints"[^]*Started : "Check Constraints"[^]*Process "Check Constraints" completed successfully\s*$/.test(window.__console()), [], { what: 'Check again' });
  assert.deepEqual(await linesFrom(page, 'Started : "Check Constraints"'), ['Started : "Check Constraints" of basys2/constraints/top.ucf.', 'Process "Check Constraints" completed successfully']);
  // a pin changed in the table: the text written from the table
  await page.fill(`${D} .pp-table tr:nth-child(3) td:nth-child(4) input`, 'G12');
  await page.click(`${D} .pp-view[data-view=text]`);
  await page.waitFor(() => /NET "led"\s+LOC = "G12"/.test(window.Silinx.active.pinText().getValue()), [], { what: 'the table\'s text' });
  // (#10539: a file whose pins have no I/O standard: none given to the pin changed)
  assert.match(await text(page), /NET "led"\s+LOC = "G12" ;\n/);
  assert.match(await text(page), /NET "sw"\s+LOC = "P11" ;\n/);
  // Board: its view, the text's and the table's hidden
  await page.click(`${D} .pp-view[data-view=board]`);
  await page.waitFor((d) => document.querySelector(`${d} .pp-board svg`), [D], { what: 'the board drawn' });
  assert.deepEqual((await planner(page)).shown, ['.pp-board']);
  // in Portuguese: the views, the tools, the tree
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .pp-view[data-view=text]`)?.textContent === 'Texto', [D], { what: 'Portuguese' });
  assert.deepEqual(await planner(page), { views: ['Tabela', 'Placa*', 'Texto'], tools: ['Atribuir Automaticamente pela Placa', 'Verificar', 'Limpar Tudo'], shown: ['.pp-board'] });
  assert.deepEqual(await page.eval((d) => [...document.querySelectorAll(`${d} .pp-view[data-view=text], ${d} .pp-check`)].map((b) => b.title), D),
    ['O ficheiro de restrições em texto', 'Verificar o ficheiro de restrições: a sintaxe, os portos do módulo de topo, os pinos da placa (Verificar Restrições)']);
  assert.ok(await page.eval(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'Planeamento de Pinos de E/S')));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  noWarnings(page);
});

async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
}
const where = (page) => page.eval(() => ({ task: document.documentElement.dataset.task, active: window.Silinx.active?.id,
  tab: [...document.querySelectorAll('#doc-tabs > .tab')].some((t) => t.getClientRects().length && /I\/O Pin Planning/.test(t.textContent)) }));

uiTest('#5642 #5878 #8085 #8051 Tasks ▸ Implement: I/O Pin Planning (its tree\'s, its device\'s menu\'s) opens on the Design page; its Text view there', E, async (page) => {
  await makeProject(env, { name: 'PinEmu', top: 'top', board: 'basys2', constraints: 'basys2/constraints/top.ucf', files: { 'basys2/src/top.v': TOP, 'basys2/constraints/top.ucf': UCF } });
  await page.setViewport(1680, 1050);
  await tasksInterface(page);
  await page.openProject('PinEmu');
  // (Emulate's tree, its [I/O Pins] tag, gone with its task, #8051)
  assert.deepEqual(await page.eval(() => [!!document.querySelector('#task-switch .task-btn[data-task="emu"]'), [...document.querySelectorAll('.row-tag[data-tag=pins]')].filter((b) => !b.closest('#hier')).length]), [false, 0]);   // (the Design pane's top's own, #8302)
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'I/O Pin Planning' && e.getClientRects().length), [], { what: 'Implement\'s processes' });
  // its tree's: on the Design page (#8085)
  await page.treeRow('#procs', 'I/O Pin Planning', { dbl: true, exact: true });
  await page.waitFor((d) => window.Silinx.active?.id === 'pins' && document.querySelectorAll(`${d} .pp-table tr`).length > 1, [D], { what: 'I/O Pin Planning' });
  assert.deepEqual(await where(page), { task: 'edit', active: 'pins', tab: true });
  // its Text view there
  await page.click(`${D} .pp-view[data-view=text]`);
  await page.waitFor(() => window.Silinx.active.pinText()?.getValue() === 'NET "led" LOC = "M5" ;\n', [], { what: 'the Text view' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  // Design's Implementation tab (#8388: the Implement task, where it was hidden, before), the Design Summary opened (not
  // by the tab, #8927); its device's menu's I/O Pin Planning brings I/O Pin Planning forward again
  await page.implementation();
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary' });
  await runRowItem(page, '#procs', 'Basys2', 'I/O Pin Planning');
  await page.waitFor(() => window.Silinx.active?.id === 'pins' && document.documentElement.dataset.task === 'edit', [], { what: 'on the Design page' });
  assert.deepEqual(await where(page), { task: 'edit', active: 'pins', tab: true });
  noWarnings(page);
});

uiTest('#10805 #10806 a pin changed in the table: its line alone, the comments kept, Undo the text as it was; a UCF that cannot be read never written over, said with its line, in Portuguese too', E, async (page) => {
  const FILE = 'basys2/constraints/top.ucf', MINE = '# my board\nNET "led" LOC = "M5" ; # the first LED\n# the switches\nNET "sw" LOC = "P11" ;\n';
  const BAD = '# my board\nNET "led" LOC = "M5"\nNET "sw" LOC = "P11" ;\n';
  const disk = (name) => page.eval(async (n, f) => (await import('/js/api.js')).api.readFile(n, f), name, FILE);
  const make = (name, ucf) => makeProject(env, { name, top: 'top', board: 'basys2', constraints: FILE, files: { 'basys2/src/top.v': TOP, [FILE]: ucf } });
  const openIn = async (name) => {
    await page.openProject(name);
    await page.showMessages();
    await page.setView('impl');
    await page.treeRow('#hier', 'top');
    await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent === 'I/O Pin Planning'), [], { what: 'Implement\'s processes' });
    await openPins(page);
  };
  await make('PinKept', MINE);
  await make('PinBad', BAD);
  await openIn('PinKept');
  await page.fill(`${D} .pp-table tr:nth-child(3) td:nth-child(4) input`, 'G12');
  await page.waitFor((d) => [...document.querySelectorAll(`${d} .pp-table tr`)].find((r) => r.cells[0]?.textContent === 'led')?.cells[3].querySelector('input').value === 'G12', [D], { what: 'the pin' });
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved' });
  assert.equal(await disk('PinKept'), MINE.replace('"M5"', '"G12"'));
  await page.eval(() => window.Silinx.active.pinPlanner.undo());
  await page.waitFor(() => !window.Silinx.active.dirty, [], { what: 'saved again' });
  assert.equal(await tableLoc(page, 'led'), 'M5');
  assert.equal(await disk('PinKept'), MINE);
  noWarnings(page);
  // a ';' missing: the change taken back, the file as it was
  await openIn('PinBad');
  const why = 'line 2: missing \';\' after LOC = "M5" (before \'NET\')';
  await page.waitFor((w) => window.__console().includes(`cannot parse basys2/constraints/top.ucf: ${w}`), [why], { what: 'the file\'s error' });
  await page.fill(`${D} .pp-table tr:nth-child(2) td:nth-child(4) input`, 'P11');
  await page.waitFor((w) => window.__console().includes(`I/O Pin Planning: basys2/constraints/top.ucf not changed: ${w}`), [why], { what: 'the change refused' });
  assert.equal(await tableLoc(page, 'sw'), '');
  assert.equal(await page.eval(() => !!window.Silinx.active.dirty), false);
  assert.equal(await disk('PinBad'), BAD);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => window.__console().includes('não foi alterado: linha 2: falta um \';\' depois de LOC = "M5" (antes de \'NET\')'), [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
});

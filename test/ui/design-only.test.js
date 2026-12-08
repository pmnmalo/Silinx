// UI: a project with no device (#3780, core/project-kind.js, web/js/design-only.js): New Project's Circuit start (no board,
// no device; a drawing its top); the Design pane and the Files tab with its HDL (#7892, which retired #3891's rule), the
// menus, the toolbars, the process tree and the tasks without the flow; an HDL file opened and added as any project's;
// New Source's drawings and HDL, with a Language; Source Properties' Language.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { addTopDrawing, projectSettled } from './top-doc.js';
import { setupUi, uiTest, makeProject, writeWs, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');

// what the interface shows of the open project: the Design pane's rows and badges, the Files tab, the menus, the toolbars, the tasks
const shown = page => page.eval(() => {
  const S = window.SilinxApp.S;
  const items = m => S.menus.find(x => x.label === m).items().filter(x => x && x !== '-').map(x => x.label);
  const visible = el => !el.hidden && getComputedStyle(el).display !== 'none';
  return {
    rows: [...document.querySelectorAll('#hier .row')].map(r => [r.querySelector('.lbl')?.textContent, [...r.querySelectorAll('.badge')].map(b => b.textContent)]),
    files: [...document.querySelectorAll('#files-page tr[data-file]')].map(r => r.dataset.file),
    process: items('Process'), tools: items('Tools'), view: items('View'),
    steps: [...document.querySelectorAll('#toolbar .m-step')].filter(b => !b.hidden).map(b => b.dataset.step),
    buttons: [...document.querySelectorAll('#toolbar .tb-btn:is([data-cmd=run], [data-cmd=impact])')].filter(b => !b.hidden).map(b => b.dataset.cmd),
    tasks: [...new Set([...document.querySelectorAll('.task-btn')].filter(visible).map(b => b.dataset.task))],
    kind: document.documentElement.dataset.projectKind || null,
  };
});
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));

uiTest('#3780 New Project: Design and simulation only, no board, no device, its HDL shown (#7892); the flow left out', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  // (its kind first, #5041: Digital Logic, #5133; then its name and its examples, #5757: no Project Mode field)
  await page.click('.dlg-overlay .kind-card[data-kind=design] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Drawn');
  // (its examples, #5757; the settings on the same page, #6143: none, no board nor HDL; no Top-Level Source Type since #5786)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter(l => l.style.display !== 'none').map(l => l.textContent)), ['Name:', 'Location:', 'Example:']);
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent);
  assert.match(summary, /\n {2}Start with: {3}Circuit$/);   // (its mode, #5754; its last line, no Simulator since #6176)
  assert.doesNotMatch(summary, /Device|Board|Language|Synthesis|Simulator/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  // (an empty project of its mode, #5786; its top added as New Source adds a schematic)
  await page.waitFor(() => window.Silinx.project?.name === 'Drawn', [], { what: 'project Drawn open' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.top, window.Silinx.project.files]), ['', []]);
  await addTopDrawing(env, page, 'Drawn', 'sch');
  await page.openProject('Drawn');
  await page.waitFor(() => window.Silinx.project?.name === 'Drawn' && window.Silinx.project.top === 'top' && document.querySelector('#hier .row.top-mod'), [], { what: 'project Drawn open, its top' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.profile, pj.board, pj.constraints, pj.top], ['logic', null, null, 'top']);   // (its profile, #5907)
  const s = await shown(page);
  // (the project's row its bench, its modules under it, no Design row, #6834)
  assert.deepEqual(s.rows.slice(0, 2), [['Drawn', ['Circuit']], ['top', ['Schematic', 'VHDL-93']]]);   // (its HDL's badge, #7892)
  assert.ok(s.files.includes('src/top.sch.json') && s.files.includes('src/top.vhd') && !s.files.some(f => /\.ucf$/.test(f)), String(s.files));
  assert.ok(s.process.includes('Check Syntax') && !s.process.includes('Implement Top Module') && !s.process.includes('Check Design'), String(s.process));
  for (const absent of ['I/O Pin Planning', 'iMPACT (Configure Target Device)', 'Board Emulator', 'Implemented Design (FPGA View)']) assert.ok(!s.tools.includes(absent), absent);
  assert.ok(!s.view.includes('Design Summary'), String(s.view));
  assert.deepEqual([s.steps, s.buttons, s.kind], [['check', 'simulate'], [], 'design']);
  assert.deepEqual(s.tasks, ['edit', 'sim']);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7074 a top drawing added through the API while the project is still opening (the wizard\'s): once its opening is done, no "Not made" warning', E, async (page) => {
  await makeProject(env, { name: 'Opening', kind: 'design', files: {} });
  // (opened as the wizard opens it, not awaited: S.project is the project as its opening starts, its drawings' check after)
  await page.eval(() => { window.SilinxApp.openProject('Opening'); });
  await page.waitFor(() => window.Silinx.project?.name === 'Opening', [], { what: 'project Opening open' });
  await projectSettled(page);
  assert.match(await page.consoleText(), /Project "Opening" opened \(no device on its bench\)\./);
  await addTopDrawing(env, page, 'Opening', 'fsm');
  await page.openProject('Opening');
  await page.waitFor(() => window.Silinx.hdlToSch?.['src/top.vhd'] === 'src/top.fsm.json' && document.querySelector('#hier .row.top-mod'), [], { what: 'its top drawing' });
  await projectSettled(page);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7892 a project with no device: its HDL opened and added as any project\'s, New Source\'s drawings and HDL with a Language', E, async (page) => {
  await makeProject(env, { name: 'DrawnFsm', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnFsm');
  await page.waitFor(() => window.Silinx.hdlToSch?.['src/traffic.vhd'] === 'src/traffic.fsm.json', [], { what: 'the drawing\'s HDL' });
  assert.deepEqual((await shown(page)).rows.find(r => r[0] === 'traffic'), ['traffic', ['FSM', 'Schematic', 'VHDL-93']]);
  // its HDL file opened (a message's link, a search's result): the HDL file
  await page.eval(async () => (await import('/js/app.js')).openFile('src/traffic.vhd', 3));
  await page.waitFor(() => window.Silinx.docs.some(d => d.path === 'src/traffic.vhd'), [], { what: 'the HDL document' });
  // an HDL file of the project folder added: in the project
  await writeWs(env, 'DrawnFsm', 'src/extra.vhd', 'entity extra is end;\narchitecture a of extra is begin end;\n');
  await page.eval(async () => (await import('/js/app.js')).addToProject('src/extra.vhd'));
  await page.waitFor(() => window.Silinx.project.files.some(f => f.path === 'src/extra.vhd'), [], { what: 'src/extra.vhd added' });
  // New Source: the drawings, the labs and the HDL
  page.eval(async () => (await import('/js/new-source.js')).newSourceWizard()).catch(() => {});
  await page.waitDialog('Add Source');
  const types = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map(e => e.lastChild.textContent));
  assert.deepEqual(types, ['Boolean Algebra', 'Digital Electronic Circuit', 'Module (HDL)', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Test Bench', 'Guided Lab']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // Source Properties of the drawing: its file and its language
  page.eval(async () => (await import('/js/wizards.js')).sourceProperties('src/traffic.fsm.json')).catch(() => {});
  await page.waitDialog('Source Properties');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].map(l => l.textContent)), ['File:', 'Language:']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7892 regression: a single device\'s board deleted from its bench: the flow hidden at once (its profile still FPGA); placed again, back; no warnings', E, async (page) => {
  await makeProject(env, { name: 'OffBench', template: 'blinky-fpga' });
  await page.openProject('OffBench');
  await page.waitFor(() => window.Silinx.project?.name === 'OffBench' && document.querySelector('#hier .row.top-mod'), [], { what: 'OffBench open' });
  let s = await shown(page);
  assert.deepEqual([s.steps.includes('implement'), s.buttons, s.kind], [true, ['run', 'impact'], null]);
  const board = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'OffBench', 'bench.circ.json'), 'utf8')).parts.find(p => p.type === 'fpga-basys2');
  // its row's Delete, its sources leaving the project (asked)
  await page.leftTab('design');
  await page.treeRow('#hier', 'Basys2', { right: true, exact: true });   // (its row named by its board)
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Delete' });
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question' });
  await page.click('.dlg-overlay button', { text: 'Delete' });
  await page.waitFor(() => document.documentElement.dataset.projectKind === 'design', [], { what: 'no device on its bench' });
  s = await shown(page);
  // (its profile still FPGA: the old rule asked it and kept the flow)
  assert.deepEqual([s.steps.includes('implement'), s.buttons, await page.eval(() => [window.Silinx.project.profile, window.Silinx.project.onBench])], [false, [], ['fpga', []]]);
  assert.ok(!s.process.includes('Implement Top Module'), JSON.stringify(s.process));
  // placed again in the Circuit editor: the flow back
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => { const d = window.SilinxApp.findDoc('circ:bench.circ.json'); return !d?.dirty && d?.circuitEditor && !d.circuitEditor.getModel().parts.some(p => p.type === 'fpga-basys2'); }, [], { what: 'the bench without its board' });
  await page.eval(async (b) => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, b] }, { mine: true });
    await (await import('/js/app.js')).flushDoc(d);
  }, board);
  await page.waitFor(() => !document.documentElement.dataset.projectKind && [...document.querySelectorAll('#toolbar .m-step')].some(b => b.dataset.step === 'implement' && !b.hidden), [], { what: 'the flow back' });
  assert.deepEqual(await warnings(page), []);
});

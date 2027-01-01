// UI: a project with no device (#3780, core/project-devices.js, web/js/design-only.js): New Project's Circuit start (no board,
// no device; a drawing its top); the Design pane and the Files tab with its HDL (#7892, which retired #3891's rule; a drawing
// of the bench with no HDL file nor language badge, #8219), the menus, the toolbars, the process tree and the tasks without
// the flow; an HDL file added as any project's; New Source's drawings and HDL, with a Language; Source Properties' Language.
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
  const all = m => S.menus.find(x => x.label === m).items().filter(x => x && x !== '-');
  const items = m => all(m).map(x => x.label);
  const off = x => (typeof x.disabled === 'function' ? x.disabled() : !!x.disabled);
  const visible = el => !el.hidden && getComputedStyle(el).display !== 'none';
  return {
    rows: [...document.querySelectorAll('#hier .row')].map(r => [r.querySelector('.lbl')?.textContent, [...r.querySelectorAll('.badge')].map(b => b.textContent)]),
    files: [...document.querySelectorAll('#files-page tr[data-file]')].map(r => r.dataset.file),
    process: items('Process'), tools: items('Tools'), view: items('View'),
    steps: [...document.querySelectorAll('#toolbar .m-step')].filter(b => !b.hidden).map(b => b.dataset.step),
    stepsOff: [...document.querySelectorAll('#toolbar .m-step')].filter(b => b.disabled).map(b => [b.dataset.step, b.title]),
    menuOff: ['Process', 'Tools', 'View'].flatMap(m => all(m).filter(x => off(x) && x.title).map(x => [x.label, x.title])),
    buttons: [...document.querySelectorAll('#toolbar .tb-btn:is([data-cmd=run], [data-cmd=impact])')].filter(b => !b.hidden).map(b => b.dataset.cmd),
    tasks: [...new Set([...document.querySelectorAll('.task-btn')].filter(visible).map(b => b.dataset.task))],
    implTab: !document.getElementById('task-procs-tab')?.hidden,
    noDevice: document.documentElement.dataset.noDevice != null,
  };
});
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));

uiTest('#3780 New Project: Design and simulation only, no board, no device, its drawing with no HDL file (#8219); the flow shown, disabled with the reason (#8129)', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  // (its start first, #5041: Digital Logic, #5133; then its name and its examples, #5757: no Project Mode field)
  await page.click('.dlg-overlay .kind-card[data-start=circuit] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Drawn');
  // (its examples, #5757; the settings on the same page, #6143: none, no board nor HDL; no Top-Level Source Type since #5786)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter(l => l.style.display !== 'none').map(l => l.textContent)), ['Name:', 'Location:', 'Example:']);
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent);
  assert.match(summary, /\n {2}Start with: {3}Circuit\n {2}Circuit Type: Digital$/);   // (its mode, #5754; its last line, no Simulator since #6176)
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
  assert.deepEqual([pj.onBench, pj.board, pj.constraints, pj.top], [[], null, null, 'top']);   // (no device on its bench, #7925 A3)
  const s = await shown(page);
  // (the project's row its bench, its modules under it, no Design row, #6834)
  assert.deepEqual(s.rows.slice(0, 2), [['Drawn', ['Circuit']], ['top', ['Schematic']]]);   // (a module of the bench: no HDL file, no language badge, #8219)
  assert.ok(s.files.includes('src/top.sch.json') && !s.files.some(f => /\.(vhd|v|ucf)$/.test(f)), String(s.files));
  // (the flow's items shown, disabled with the reason, #8129: before, left out)
  assert.ok(s.process.includes('Check Syntax') && s.process.includes('Implement Top Module') && !s.process.includes('Check Design'), String(s.process));
  for (const tool of ['I/O Pin Planning', 'iMPACT (Configure Target Device)', 'Implemented Design (FPGA View)', 'Toolchain Settings…']) assert.ok(s.tools.includes(tool), tool);
  const why = 'Place an FPGA on the bench to implement or program it';
  assert.deepEqual(s.menuOff, [['Implement Top Module', why], ['I/O Pin Planning', why], ['iMPACT (Configure Target Device)', why], ['Implemented Design (FPGA View)', why], ['Design Summary', why]]);
  // (every step of the toolbar shown, #8129: Simulate and Try it enabled, Implement and Program disabled with the reason)
  assert.deepEqual([s.steps, s.stepsOff, s.buttons, s.noDevice], [['check', 'simulate', 'implement', 'try', 'program'], [['implement', why], ['program', why]], ['run', 'impact'], true]);
  assert.deepEqual([s.tasks, s.implTab], [['edit', 'sim', 'impl', 'collab'], true]);   // (every task, #8129; Implement and Collaborate Design's tabs, #8388)
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7074 a top drawing added through the API while the project is still opening (the wizard\'s): once its opening is done, no "Not made" warning', E, async (page) => {
  await makeProject(env, { name: 'Opening', start: 'circuit', files: {} });
  // (opened as the wizard opens it, not awaited: S.project is the project as its opening starts, its drawings' check after)
  await page.eval(() => { window.SilinxApp.openProject('Opening'); });
  await page.waitFor(() => window.Silinx.project?.name === 'Opening', [], { what: 'project Opening open' });
  await projectSettled(page);
  assert.match(await page.consoleText(), /Project "Opening" opened \(no device on its bench\)\./);
  await addTopDrawing(env, page, 'Opening', 'fsm');
  await page.openProject('Opening');
  await page.waitFor(() => window.Silinx.fileTree.includes('src/top.fsm.json') && document.querySelector('#hier .row.top-mod'), [], { what: 'its top drawing' });
  await projectSettled(page);
  assert.deepEqual(await warnings(page), []);
  assert.ok(!(await page.eval(() => window.Silinx.fileTree)).includes('src/top.vhd'), 'no HDL file: a module of the bench (#8219)');
});

uiTest('#7892 a project with no device: its drawing with no HDL file (#8219), an HDL file added as any project\'s, New Source\'s drawings and HDL with a Language; HLS\'s C, register maps and memory files (#8132), in Portuguese too', E, async (page) => {
  await makeProject(env, { name: 'DrawnFsm', start: 'circuit', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnFsm');
  await page.waitFor(() => document.querySelector('#hier .row.top-mod'), [], { what: 'the drawing\'s row' });
  await projectSettled(page);
  // (a module of the bench: its drawing, no HDL file nor language badge, #8219)
  assert.deepEqual((await shown(page)).rows.find(r => r[0] === 'traffic'), ['traffic', ['FSM', 'Schematic']]);
  assert.ok(!(await page.eval(() => window.Silinx.fileTree)).includes('src/traffic.vhd'));
  // an HDL file of the project folder added: in the project
  await writeWs(env, 'DrawnFsm', 'src/extra.vhd', 'entity extra is end;\narchitecture a of extra is begin end;\n');
  await page.eval(async () => (await import('/js/app.js')).addToProject('src/extra.vhd'));
  await page.waitFor(() => window.Silinx.project.files.some(f => f.path === 'src/extra.vhd'), [], { what: 'src/extra.vhd added' });
  // New Source: the drawings, the labs and the HDL
  page.eval(async () => (await import('/js/new-source.js')).newSourceWizard()).catch(() => {});
  await page.waitDialog('Add Source');
  const types = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map(e => e.lastChild.textContent));
  // (Silinx HLS's C and C++, register maps and memory files the bench's too, #8132: left out before)
  assert.deepEqual(types, ['Boolean Algebra', 'Digital Electronic Circuit', 'Module (HDL)', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Register Map', 'Test Bench', 'Memory Initialization File (.mem)', 'Guided Lab', 'C Function (HLS)', 'C++ Function (HLS)']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    page.eval(async () => (await import('/js/new-source.js')).newSourceWizard()).catch(() => {});
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .src-types .st'), [], { what: 'Add Source in Portuguese' });
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map(e => e.lastChild.textContent)), ['Álgebra Booleana', 'Circuito Eletrónico Digital',
      'Módulo (HDL)', 'Esquemático', 'Máquina de Estados Finitos (FSM)', 'Máquina de Estados Algorítmica (ASM)', 'Rede de Petri', 'Mapa de Registos', 'Bancada de Teste',
      'Ficheiro de Inicialização de Memória (.mem)', 'Laboratório Guiado', 'Função C (HLS)', 'Função C++ (HLS)']);
    await page.eval(() => document.querySelector('.dlg-overlay .dlg-buttons button:last-child')?.click());
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  // Source Properties of the drawing: its file and its language
  page.eval(async () => (await import('/js/wizards.js')).sourceProperties('src/traffic.fsm.json')).catch(() => {});
  await page.waitDialog('Source Properties');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].map(l => l.textContent)), ['File:', 'Language:']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), []);
});

uiTest('#7892 regression: a single device\'s board deleted from its bench: the flow off at once (its profile still FPGA), shown disabled (#8129); placed again, back; no warnings', E, async (page) => {
  await makeProject(env, { name: 'OffBench', template: 'blinky-fpga' });
  await page.openProject('OffBench');
  await page.waitFor(() => window.Silinx.project?.name === 'OffBench' && document.querySelector('#hier .row.top-mod'), [], { what: 'OffBench open' });
  let s = await shown(page);
  assert.deepEqual([s.steps.includes('implement'), s.buttons, s.noDevice], [true, ['run', 'impact'], false]);
  const board = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'OffBench', 'bench.circ.json'), 'utf8')).parts.find(p => p.type === 'fpga-basys2');
  // its row's Delete, its sources leaving the project (asked)
  await page.leftTab('design');
  await page.treeRow('#hier', 'Basys2', { right: true, exact: true });   // (its row named by its board)
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Delete' });
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question' });
  await page.click('.dlg-overlay button', { text: 'Delete' });
  await page.waitFor(() => document.documentElement.dataset.noDevice != null, [], { what: 'no device on its bench' });
  s = await shown(page);
  // (no device on its bench: no flow, whatever it was, #7925 A3)
  assert.deepEqual([s.steps.includes('implement'), s.stepsOff.map(x => x[0]), s.buttons, await page.eval(() => window.Silinx.project.onBench)], [true, ['check', 'implement', 'program'], ['run', 'impact'], []]);
  assert.ok(s.menuOff.some(x => x[0] === 'Implement Top Module'), JSON.stringify(s.menuOff));
  // placed again in the Circuit editor: the flow back
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => { const d = window.SilinxApp.findDoc('circ:bench.circ.json'); return !d?.dirty && d?.circuitEditor && !d.circuitEditor.getModel().parts.some(p => p.type === 'fpga-basys2'); }, [], { what: 'the bench without its board' });
  await page.eval(async (b) => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, b] }, { mine: true });
    await (await import('/js/app.js')).flushDoc(d);
  }, board);
  await page.waitFor(() => document.documentElement.dataset.noDevice == null && [...document.querySelectorAll('#toolbar .m-step')].some(b => b.dataset.step === 'implement' && !b.disabled), [], { what: 'the flow back' });
  assert.deepEqual(await warnings(page), []);
});

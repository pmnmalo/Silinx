// UI: a design and simulation project (#3780, core/project-kind.js, web/js/design-only.js): New Project's Project Mode (no
// board, no device, no language; a drawing its top); the Design pane and the Files tab without HDL, the menus, the
// toolbars, the process tree and the tasks without the flow; an HDL file opened (its drawing instead) or added (refused,
// the MCP server's message); New Source's drawings only; Design Properties both ways (a board makes it an FPGA project, its
// HDL and flow back; the reverse refused with HDL sources of the user's own); in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { addTopDrawing } from './top-doc.js';
import { setupUi, uiTest, makeProject, writeWs, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const FSM = fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8');
const HDL = p => `ERROR: ${p}: a design and simulation project has drawings only: choose a board in Design Properties to add HDL sources`;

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

uiTest('#3780 New Project: Design and simulation only, no board, no device, no HDL; the flow left out', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  // (its kind first, #5041: Digital Logic, #5133; then its name and its examples, #5757: no Project Mode field)
  await page.click('.dlg-overlay .kind-card[data-kind=design] input');
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Drawn');
  // (its examples, #5757; the settings on the same page, #6143: none, no board nor HDL; no Top-Level Source Type since #5786)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].filter(l => l.style.display !== 'none').map(l => l.textContent)), ['Name:', 'Location:', 'Start from:']);
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  const summary = await page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent);
  assert.match(summary, /\n {2}Mode: {9}Circuit$/);   // (its mode, #5754; its last line, no Simulator since #6176)
  assert.doesNotMatch(summary, /Device|Board|Language|Synthesis|Simulator/);
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  // (an empty project of its mode, #5786; its top added as New Source adds a schematic)
  await page.waitFor(() => window.Silinx.project?.name === 'Drawn', [], { what: 'project Drawn open' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.top, window.Silinx.project.files]), ['', []]);
  await addTopDrawing(env, 'Drawn', 'sch');
  await page.openProject('Drawn');
  await page.waitFor(() => window.Silinx.project?.name === 'Drawn' && window.Silinx.project.top === 'top' && document.querySelector('#hier .row.top-mod'), [], { what: 'project Drawn open, its top' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.profile, pj.board, pj.constraints, pj.top], ['logic', null, null, 'top']);   // (its profile, #5907)
  const s = await shown(page);
  // (the project's row its bench, its modules under it, no Design row, #6834)
  assert.deepEqual(s.rows.slice(0, 2), [['Drawn', ['Circuit']], ['top', ['Schematic']]]);
  assert.ok(s.files.includes('src/top.sch.json') && !s.files.some(f => /\.(vhdl?|v|ucf)$/.test(f)), String(s.files));
  assert.ok(s.process.includes('Check Design') && !s.process.includes('Implement Top Module') && !s.process.includes('Check Syntax'), String(s.process));
  for (const absent of ['I/O Pin Planning', 'iMPACT (Configure Target Device)', 'Board Emulator', 'Implemented Design (FPGA View)']) assert.ok(!s.tools.includes(absent), absent);
  assert.ok(!s.view.includes('Design Summary'), String(s.view));
  assert.deepEqual([s.steps, s.buttons, s.kind], [['check', 'simulate'], [], 'design']);
  assert.deepEqual(s.tasks, ['edit', 'sim']);
  assert.deepEqual(await warnings(page), []);
});

uiTest('#3780 a design project: its HDL opened is its drawing, an HDL file added refused, New Source\'s drawings only, no language', E, async (page) => {
  await makeProject(env, { name: 'DrawnFsm', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnFsm');
  await page.waitFor(() => window.Silinx.hdlToSch?.['src/traffic.vhd'] === 'src/traffic.fsm.json', [], { what: 'the drawing\'s HDL' });
  assert.deepEqual((await shown(page)).rows.find(r => r[0] === 'traffic'), ['traffic', ['FSM', 'Schematic']]);
  // its HDL file opened (a message's link, a search's result): the state diagram instead
  await page.eval(async () => (await import('/js/app.js')).openFile('src/traffic.vhd', 3));
  await page.waitFor(() => window.Silinx.active?.id === 'fsm:src/traffic.fsm.json', [], { what: 'the state diagram open' });
  assert.ok(!(await page.eval(() => window.Silinx.docs.some(d => /\.vhd$/.test(d.path || '')))), 'no HDL document');
  // an HDL file of the project folder added: refused, the MCP server's message
  await writeWs(env, 'DrawnFsm', 'src/extra.vhd', 'entity extra is end;\n');
  const added = await page.eval(async () => (await import('/js/app.js')).addToProject('src/extra.vhd'));
  assert.equal(added, false);
  await page.waitConsole(/src\/extra\.vhd: a design and simulation project has drawings only/);
  assert.ok((await warnings(page)).includes(HDL('src/extra.vhd')), String(await warnings(page)));
  assert.ok(!(await page.eval(() => window.Silinx.project.files.some(f => f.path === 'src/extra.vhd'))));
  // New Source: the drawings and the labs; no Language field
  page.eval(async () => (await import('/js/new-source.js')).newSourceWizard()).catch(() => {});
  await page.waitDialog('Add Source');
  const types = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map(e => e.lastChild.textContent));
  assert.deepEqual(types, ['Boolean Algebra', 'Digital Electronic Circuit', 'Schematic', 'Finite State Machine (FSM)', 'Algorithmic State Machine (ASM)', 'Petri Net', 'Guided Lab']);
  await page.dialogButton('Next >');
  const labels = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].map(l => l.textContent));
  assert.deepEqual(labels, ['Source type:', 'File name:', 'Location:']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // Source Properties of the drawing: its file, no language
  page.eval(async () => (await import('/js/wizards.js')).sourceProperties('src/traffic.fsm.json')).catch(() => {});
  await page.waitDialog('Source Properties');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > label')].map(l => l.textContent)), ['File:']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});

uiTest('#3780 #6182 Design Properties: its Project Mode makes a design project a Board project, and back; an FPGA project\'s HDL of its own said lost going down', E, async (page) => {
  await makeProject(env, { name: 'DrawnBoth', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnBoth');
  await page.waitFor(() => window.Silinx.modules.some(m => m.name === 'traffic'), [], { what: 'its module' });
  // (its Project Mode, New Project's three, #6182; its board list: no "no FPGA" entry there, #4103)
  const dialogFields = () => page.eval(() => {
    const labels = [...document.querySelectorAll('.dlg-overlay .form-grid > label')];
    const sel = t => labels.find(l => l.textContent === t).nextElementSibling;
    const n = document.querySelector('.dlg-overlay .mode-note'), ok = document.querySelector('.dlg-overlay .dlg-buttons .btn.primary');
    return { mode: sel('Project Mode:').value, modes: [...sel('Project Mode:').options].map(o => o.textContent), board: sel('Evaluation Development Board:').value,
      boards: [...sel('Evaluation Development Board:').options].map(o => o.value).filter(v => v === 'design' || v === ''), shown: labels.filter(l => l.style.display !== 'none').map(l => l.textContent),
      note: n.style.display === 'none' ? null : n.textContent, ok: !ok.disabled };
  });
  const choose = (field, v) => page.eval((f, b) => { const s = [...document.querySelectorAll('.dlg-overlay .form-grid > label')].find(l => l.textContent === f).nextElementSibling; s.value = b; s.dispatchEvent(new Event('change')); }, field, v);
  const settled = () => page.waitFor(() => !document.querySelector('.dlg-overlay .mode-note')?.dataset.busy, [], { what: 'the note' });
  const pick = async v => { if (v === 'circuit') await choose('Project Mode:', 'circuit'); else { await choose('Project Mode:', 'board'); await choose('Evaluation Development Board:', v); } await settled(); };
  await page.menu('Project', 'Project Properties…');   // (the project's mode, #6808)
  await page.waitDialog('Project Properties');
  await settled();
  assert.deepEqual(await dialogFields(), { mode: 'circuit', modes: ['Circuit', 'Board', 'System'], board: '', boards: [''], shown: ['Name:', 'Project Mode:'], note: null, ok: true });
  await pick('basys2');
  assert.deepEqual([(await dialogFields()).shown, (await dialogFields()).note], [['Name:', 'Project Mode:', 'Evaluation Development Board:'], 'Nothing is lost:its board basys2its board placed on its bench bench/bench.circ.jsonits constraints file constraints/top.ucf, to be written']);
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.profile === 'fpga' && window.Silinx.project.board === 'basys2' && !document.documentElement.dataset.projectKind, [], { what: 'a Board project' });
  await page.waitConsole(/DrawnBoth: Board now \(nothing lost\)\./);
  let s = await shown(page);
  assert.deepEqual(s.rows.find(r => r[0] === 'traffic'), ['traffic', ['FSM', 'Schematic', 'VHDL-93']]);
  assert.ok(s.process.includes('Implement Top Module') && s.steps.includes('implement') && s.kind === null, JSON.stringify(s));
  assert.equal((await page.eval(() => window.Silinx.project.constraints)), 'constraints/top.ucf');
  // and back: its sources all drawings, what it loses said and warned
  await page.menu('Project', 'Project Properties…');   // (the project's mode, #6808)
  await page.waitDialog('Project Properties');
  await settled();
  await pick('circuit');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project.profile === 'logic' && document.documentElement.dataset.projectKind === 'design', [], { what: 'a design project again' });
  s = await shown(page);
  assert.deepEqual([s.rows.find(r => r[0] === 'traffic'), s.steps], [['traffic', ['FSM', 'Schematic']], ['check', 'simulate']]);
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.constraints]), [null, null]);
  // (its board's part off its bench too, #6834)
  const lost = ['its board, basys2', 'its constraints file constraints/top.ucf (it stays on the disk)', 'its implementation, emulation and programming', 'its board\'s part on its bench bench/bench.circ.json (F1), and its wires\' ends there'];
  // (its lines said once the project is opened again by the change: waited for, #6225)
  await page.waitConsole(/^WARNING: lost: its board's part on its bench bench\/bench\.circ\.json \(F1\), and its wires' ends there$/m);
  assert.deepEqual(await warnings(page), lost.map(l => `WARNING: lost: ${l}`));
  // an FPGA project with an HDL source of its own: going down says it leaves the project (it stays on the disk), as
  // Change Mode… says it; cancelled
  await makeProject(env, { name: 'OwnHdl', board: 'basys2', files: { 'src/top.v': 'module top(input a, output b);\n  assign b = a;\nendmodule\n' }, top: 'top' });
  await page.openProject('OwnHdl');
  await page.menu('Project', 'Project Properties…');   // (the project's mode, #6808)
  await page.waitDialog('Project Properties');
  await settled();
  await pick('circuit');
  assert.deepEqual([(await dialogFields()).note, (await dialogFields()).ok], ['Going down loses (nothing is deleted from the disk):its board, basys2its constraints file constraints/top.ucf (it stays on the disk)' +
    'its HDL and C sources no drawing makes leave the project (they stay on the disk): src/top.vits implementation, emulation and programming' +
    'its board\'s part on its bench bench/bench.circ.json (F1), and its wires\' ends there', true]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(await warnings(page), lost.map(l => `WARNING: lost: ${l}`));
  assert.equal(await page.eval(() => window.Silinx.project.profile), 'fpga');
});

uiTest('#3780 in Portuguese: the refusal of an HDL file (New Project\'s kind in Portuguese: test/ui/project-kind-step.test.js)', E, async (page) => {
  await makeProject(env, { name: 'DrawnPt', kind: 'design', files: { 'src/traffic.fsm.json': FSM }, top: 'traffic' });
  await page.openProject('DrawnPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await writeWs(env, 'DrawnPt', 'src/extra.vhd', 'entity extra is end;\n');
    await page.eval(async () => (await import('/js/app.js')).addToProject('src/extra.vhd'));
    await page.waitConsole(/ERROR: src\/extra\.vhd: um projeto só de desenho e simulação tem apenas desenhos: escolha uma placa nas Propriedades do Desenho para acrescentar fontes HDL/);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

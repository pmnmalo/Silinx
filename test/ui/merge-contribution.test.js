// UI: Project ▸ Merge Contribution… and Undo Merge (#4206, web/js/merge-dialog.js), in both interfaces: a teacher's
// project given out (Export Project as Silinx), a student's copy imported and changed, given back; the teacher's
// project changed meanwhile (the same transition of the state diagram, another file). The window lists the files that
// differ with what the merge does, the transition's conflict with Mine / Theirs (Merge refused until it is chosen); the
// merge's lines in the console (nothing in the window after it closes), the files as merged, the project untrusted;
// Compare from the window and back through the console; Undo Merge putting the project back; and in Portuguese. A text
// file both changed (#4214): apart, merged by its lines; the same lines, Merge Lines… opening the merge view, its
// choice, then the merge (no conflict marker). A register map both changed (#10555), theirs moved, said. Its one Contribution: row (#8841, Import Project…'s chooser): a folder and a
// .zip chosen, a folder and a .zip dropped, each merged the same, no warning; another software's project, none, or a
// file that is no .zip refused in the window and the console, Compare disabled; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, waitDownload, readWs, writeWs } from './harness.js';
import { FILE, exportZip, openImport, setFolder, menuItems, chooseItem, dropFolder, dropFile, filesOf } from './zip-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const FSM = 'basys2/src/traffic.fsm.json';
async function editFsm(project, fn) { const m = JSON.parse(await readWs(env, project, FSM)); fn(m); await writeWs(env, project, FSM, `${JSON.stringify(m, null, 2)}\n`); }
const lines = async (page, from) => (await page.consoleText()).slice(from).split('\n').map((l) => l.trim()).filter(Boolean);

uiTest('#4206 Merge Contribution…: the files that differ and what is done with each, a conflict chosen, merged, compared, undone; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Teacher', template: 'traffic-fpga', board: 'basys2' });
  await page.openProject('Teacher');
  await exportZip(page, 'silinx');
  const copy = path.join(env.tmp, 'teacher-copy.zip');
  await fs.copyFile(await waitDownload(page, 'Teacher-silinx.zip'), copy);
  await openImport(page);
  await page.setFiles(FILE, [copy]);
  await page.fill('.dlg-overlay input[type=text]', 'Ana');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Ana' && document.querySelector('#hier .row'), [], { what: 'the copy open', timeout: 30000 });   // (an import, slow on CI, #4438)
  // Ana's work: the first transition's condition, the seven-segment decoder (Verilog)
  await editFsm('Ana', (m) => { m.transitions[0].cond = 'night and req'; });
  await writeWs(env, 'Ana', 'basys2/src/sevenseg.v', `${await readWs(env, 'Ana', 'basys2/src/sevenseg.v')}// ana\n`);
  await page.openProject('Ana');
  await exportZip(page, 'silinx');
  const back = path.join(env.tmp, 'ana-work.zip');
  await fs.copyFile(await waitDownload(page, 'Ana-silinx.zip'), back);
  // the teacher meanwhile: the same transition, the timer (VHDL)
  await editFsm('Teacher', (m) => { m.transitions[0].cond = 'night or req'; });
  const timer = `${await readWs(env, 'Teacher', 'basys2/src/timer.vhd')}-- teacher\n`;
  await writeWs(env, 'Teacher', 'basys2/src/timer.vhd', timer);
  await page.openProject('Teacher');
  const before = { fsm: await readWs(env, 'Teacher', FSM), seven: await readWs(env, 'Teacher', 'basys2/src/sevenseg.v') };
  const start = (await page.consoleText()).length;
  await page.menu('Project', 'Merge Contribution…');
  await page.waitDialog('Merge Contribution');
  await page.setFiles(FILE, [back]);
  await page.dialogButton('Compare');
  await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
  const rows = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-file')].map((r) => [r.dataset.path, r.querySelector('.merge-state').textContent]));
  // (its HDL file made again on each side from its state diagram as the project opened, #5872: made again from the merged one, #6083)
  assert.deepEqual(rows, [['basys2/src/sevenseg.v', 'Changed there: taken'], ['basys2/src/timer.vhd', 'Changed here: kept'], [FSM, 'Changed on both sides: choose'], ['basys2/src/traffic.vhd', 'Made again from its drawing']]);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .merge-summary').textContent), 'Through their common ancestor: 4 file(s) differ, 1 conflict(s) to choose.');
  // Merge refused until the conflict is chosen
  await page.dialogButton('Merge');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .merge-error').textContent), 'Choose Mine or Theirs for 1 conflict(s) more.');
  // Compare: the window closed, the comparison open; the console's line opens it again
  await page.eval(() => document.querySelector(`.dlg-overlay .merge-file[data-path="basys2/src/traffic.fsm.json"] .merge-compare`).click());
  await page.waitFor(() => /^diff:basys2\/src\/traffic\.fsm\.json:/.test(window.Silinx.active?.id || '') && !document.querySelector('.dlg-overlay'), [], { what: 'the comparison open' });
  await page.waitConsole(/Merge Contribution: basys2\/src\/traffic\.fsm\.json compared with ana-work\.zip\./);
  await page.eval(() => [...document.querySelectorAll('#console-log .ln .ln-action')].pop().click());
  await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison again' });
  await page.click('.dlg-overlay .merge-object[data-id="transitions/t1"] .merge-theirs input');
  await page.dialogButton('Merge');
  await page.waitNoDialog();
  await page.waitConsole(/^Merged ana-work\.zip into 'Teacher' \(three-way, through the ancestor the contribution carries\): 2 file\(s\) written, 1 HDL file\(s\) made again from their drawings\. Undo Merge$/m);
  const said = await lines(page, start);
  assert.deepEqual(said.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.ok(said.some((l) => /^Project "Teacher" had a contribution merged into it \(Merge Contribution\)/.test(l)), said.join('\n'));
  assert.equal(JSON.parse(await readWs(env, 'Teacher', FSM)).transitions[0].cond, 'night and req');
  assert.match(await readWs(env, 'Teacher', 'basys2/src/sevenseg.v'), /\/\/ ana\n$/);
  assert.equal(await readWs(env, 'Teacher', 'basys2/src/timer.vhd'), timer);
  // (the project read again after the merge's lines: waited for, #4257's CI)
  await page.waitFor(() => [window.Silinx.project?.trusted, window.Silinx.project?.madeBy].join() === 'false,merge', [], { what: 'the project untrusted by the merge' })
    .catch(async (e) => { assert.equal(await page.eval(() => [window.Silinx.project.trusted, window.Silinx.project.madeBy].join()), 'false,merge', e.message); throw e; });
  // Undo Merge: the project as it was
  await page.menu('Project', 'Undo Merge');
  await page.waitConsole(/^Undid the last merge of 'Teacher': 3 file\(s\) put back, 0 removed\.$/m);
  assert.deepEqual({ fsm: await readWs(env, 'Teacher', FSM), seven: await readWs(env, 'Teacher', 'basys2/src/sevenseg.v') }, before);
  await page.menu('Project', 'Undo Merge');
  await page.waitConsole(/^ERROR: Undo Merge: project 'Teacher': no merge to undo$/m);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Projeto', 'Juntar Contribuição…');
    await page.waitDialog('Juntar Contribuição');
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay').innerText), /Contribuição:/);
    await page.setFiles(FILE, [back]);
    await page.dialogButton('Comparar');
    await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'a comparação' });
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .merge-summary').textContent), 'Através do antepassado comum: 4 ficheiro(s) diferem, 1 conflito(s) a escolher.');
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .merge-file[data-path="basys2/src/sevenseg.v"] .merge-state').textContent), 'Alterado lá: aceite');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
});

uiTest('#4214 Merge Contribution…: a text file merged by its lines, the same lines in the merge view (Merge Lines…); in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Prof', template: 'traffic-fpga', board: 'basys2' });
  await page.openProject('Prof');
  await exportZip(page, 'silinx');
  const copy = path.join(env.tmp, 'prof-copy.zip');
  await fs.copyFile(await waitDownload(page, 'Prof-silinx.zip'), copy);
  await openImport(page);
  await page.setFiles(FILE, [copy]);
  await page.fill('.dlg-overlay input[type=text]', 'Rui');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Rui' && document.querySelector('#hier .row'), [], { what: 'the copy open', timeout: 30000 });   // (an import, slow on CI, #4438)
  // Rui: the timer's CARS_S (the teacher's too) and its first line (the teacher's not), the decoder's last line
  const T = await readWs(env, 'Rui', 'basys2/src/timer.vhd'), V = await readWs(env, 'Rui', 'basys2/src/sevenseg.v');
  await writeWs(env, 'Rui', 'basys2/src/timer.vhd', `-- rui\n${T.replace('CARS_S   : integer := 5;', 'CARS_S   : integer := 6;')}`);
  await writeWs(env, 'Rui', 'basys2/src/sevenseg.v', `${V}// rui\n`);
  await page.openProject('Rui');
  await exportZip(page, 'silinx');
  const back = path.join(env.tmp, 'rui-work.zip');
  await fs.copyFile(await waitDownload(page, 'Rui-silinx.zip'), back);
  await writeWs(env, 'Prof', 'basys2/src/timer.vhd', T.replace('CARS_S   : integer := 5;', 'CARS_S   : integer := 8;'));
  await writeWs(env, 'Prof', 'basys2/src/sevenseg.v', `// prof\n${V}`);
  await page.openProject('Prof');
  const start = (await page.consoleText()).length;
  await page.menu('Project', 'Merge Contribution…');
  await page.waitDialog('Merge Contribution');
  await page.setFiles(FILE, [back]);
  await page.dialogButton('Compare');
  await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
  const rows = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-file')].map((r) => [r.dataset.path, r.querySelector('td:nth-child(2)').textContent.replace(/\s+/g, ' ').trim()]));
  assert.deepEqual(rows, [['basys2/src/sevenseg.v', 'Changed on both sides: merged by its lines'], ['basys2/src/timer.vhd', 'Changed on both sides: choose 1 conflict(s) of lines Merge Lines… Mine Theirs']]);
  await page.dialogButton('Merge');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .merge-error').textContent), 'Choose Mine or Theirs for 1 conflict(s) more.');
  // Merge Lines…: the window closed, the merge view open; its choice, then the merge
  await page.click('.dlg-overlay .merge-file[data-path="basys2/src/timer.vhd"] .merge-lines');
  const v = await page.waitFor(() => !document.querySelector('.dlg-overlay') && document.querySelector('.merge-view .merge-choice') && {
    bar: [...document.querySelectorAll('.merge-bar button')].map((b) => b.textContent), heads: [...document.querySelectorAll('.merge-sides th')].map((x) => x.textContent),
  }, [], { what: 'the merge view' });
  assert.deepEqual(v, { bar: ['Previous Conflict', 'Next Conflict', 'Merge', 'Cancel'], heads: ['Common Ancestor', 'Mine (this project)', 'Theirs (the contribution)'] });
  await page.click('.merge-choice[data-id=h1] .merge-pick-theirs');
  await page.click('.merge-bar [data-cmd=apply]');
  await page.waitConsole(/^Merged rui-work\.zip into 'Prof' \(three-way, through the ancestor the contribution carries\): 2 file\(s\) written\. Undo Merge$/m);
  assert.equal(await readWs(env, 'Prof', 'basys2/src/timer.vhd'), `-- rui\n${T.replace('CARS_S   : integer := 5;', 'CARS_S   : integer := 6;')}`);
  assert.equal(await readWs(env, 'Prof', 'basys2/src/sevenseg.v'), `// prof\n${V}// rui\n`);
  const lines = (await page.consoleText()).slice(start);
  assert.doesNotMatch(lines, /WARNING/);
  // in Portuguese: the rows' states and the button
  await page.menu('Project', 'Undo Merge');
  await page.waitConsole(/^Undid the last merge of 'Prof': 2 file\(s\) put back, 0 removed\.$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Projeto', 'Juntar Contribuição…');
    await page.waitDialog('Juntar Contribuição');
    await page.setFiles(FILE, [back]);
    await page.dialogButton('Comparar');
    await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'a comparação' });
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-file')].map((r) => r.querySelector('td:nth-child(2)').textContent.replace(/\s+/g, ' ').trim())),
      ['Alterado dos dois lados: juntado pelas suas linhas', 'Alterado dos dois lados: escolha 1 conflito(s) de linhas Juntar Linhas… O meu O deles']);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
}, { timeout: 150000 });

// the window's grid: its labels, and the Contribution: row's text (Choose… and what was chosen)
const rowsOf = (page) => page.eval(() => {
  const grid = document.querySelector('.dlg-overlay .form-grid');
  return [...grid.querySelectorAll(':scope > label')].map((l) => l.textContent).concat(grid.querySelector('[data-field=project]').innerText.replace(/\s+/g, ' ').trim());
});
const picked = (page, text) => page.waitFor((t) => document.querySelector('.dlg-overlay .chooser-picked')?.innerText.replace(/\s+/g, ' ').trim() === t, [text], { what: `'${text}' chosen` });
const found = (page, text) => page.waitFor((t) => document.querySelector('.dlg-overlay .merge-found')?.textContent === t, [text], { what: `'${text}'` });
const compareOff = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].find((b) => /^Compar(e|ar)$/.test(b.textContent)).disabled);
const openMerge = async (page) => { await page.menu('Project', 'Merge Contribution…'); await page.waitDialog('Merge Contribution'); };

uiTest('#8841 Merge Contribution…: one Contribution: row, a folder or a .zip chosen or dropped, each merged; no Silinx project refused; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Tutor', template: 'traffic-fpga', board: 'basys2' });
  await page.openProject('Tutor');
  await exportZip(page, 'silinx');
  const given = path.join(env.tmp, 'tutor-given.zip');
  await fs.copyFile(await waitDownload(page, 'Tutor-silinx.zip'), given);
  await openImport(page);
  await page.setFiles(FILE, [given]);
  await page.fill('.dlg-overlay input[type=text]', 'Eva');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'Eva' && document.querySelector('#hier .row'), [], { what: 'the copy open', timeout: 30000 });
  // Eva's work: the first transition's condition; given back as her .zip and as her folder
  await editFsm('Eva', (m) => { m.transitions[0].cond = 'night and req'; });
  await page.openProject('Eva');
  await exportZip(page, 'silinx');
  const zip = path.join(env.tmp, 'eva-work.zip');
  await fs.copyFile(await waitDownload(page, 'Eva-silinx.zip'), zip);
  const zip64 = (await fs.readFile(zip)).toString('base64');
  const dir = path.join(env.tmp, 'eva-folder');
  await fs.cp(path.join(env.server.workspace, 'Eva'), dir, { recursive: true });
  await fs.rm(path.join(dir, 'build'), { recursive: true, force: true });
  const files = await filesOf(dir);
  await page.openProject('Tutor');
  const before = await readWs(env, 'Tutor', FSM);

  // the rows: Contribution: (Choose…, nothing chosen); Choose…'s menu, each item its picker; Compare disabled
  await openMerge(page);
  assert.deepEqual(await rowsOf(page), ['Contribution:', 'Choose… No folder or file chosen']);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .dlg-body .hint').textContent), 'Merge another person\'s copy of this project into it: its folder, or a .zip of it (File ▸ Export Project (.zip)…, Silinx): choose it, or drop it on the Contribution row. What only one side changed is taken; for what both changed, you choose.');
  assert.equal(await compareOff(page), true, 'Compare disabled: nothing chosen');
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip file…']);
  assert.deepEqual(await chooseItem(page, 'Folder…'), ['folder']);
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip file…']);
  assert.deepEqual(await chooseItem(page, '.zip file…'), ['file']);
  assert.deepEqual(await page.eval((s) => [document.querySelector(s).accept, document.querySelector(s).multiple], FILE), ['.zip', false]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();

  // each way of giving the contribution: what was chosen and its project said, compared, merged (its line, no warning), undone
  const merged = [];
  const mergeIt = async (choose, shown, label) => {
    await openMerge(page);
    await choose();
    await picked(page, shown);
    await found(page, 'Silinx project: silinx.json');
    const start = (await page.consoleText()).length;
    await page.dialogButton('Compare');
    await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
    merged.push(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-file')].map((r) => [r.dataset.path, r.querySelector('.merge-state').textContent])));
    await page.dialogButton('Merge');
    await page.waitNoDialog();
    await saidAfter(start, `^Merged ${label.replace(/[.'()]/g, '\\$&')} into 'Tutor' \\(three-way[^)]*\\): .+\\. Undo Merge$`);
    const ls = await lines(page, start);
    assert.deepEqual(ls.filter((l) => /^(WARNING|ERROR)/.test(l)), [], `${label}: no warnings`);
    assert.equal(JSON.parse(await readWs(env, 'Tutor', FSM)).transitions[0].cond, 'night and req');
    merged.push(ls.find((l) => l.startsWith('Merged ')).replace(label, '<label>'));
    const undo = (await page.consoleText()).length;
    await page.menu('Project', 'Undo Merge');
    await saidAfter(undo, '^Undid the last merge of \'Tutor\': \\d+ file\\(s\\) put back, 0 removed\\.$');
    assert.equal(await readWs(env, 'Tutor', FSM), before);
  };
  // (a line of the console written after `start`: the same merge's line said again each time)
  const saidAfter = (start, src) => page.waitFor((st, s) => new RegExp(s, 'm').test(window.__console().slice(st)), [start, src], { what: `console /${src}/` });
  await mergeIt(() => setFolder(page, dir), `eva-folder — ${files.length} file(s)`, 'the folder \'eva-folder\'');
  await mergeIt(() => page.setFiles(FILE, [zip]), 'eva-work.zip', 'eva-work.zip');
  await mergeIt(() => dropFolder(page, 'eva-dropped', files), `eva-dropped — ${files.length} file(s)`, 'the folder \'eva-dropped\'');
  await mergeIt(() => dropFile(page, 'eva-work.zip', zip64), 'eva-work.zip', 'eva-work.zip');
  // (the same comparison and the same merge, whichever way it was given: three-way, the folder taken from the
  // workspace carrying no ancestor of its own, through the project's snapshot of its origin, the .zip through its own)
  for (let i = 2; i < merged.length; i += 2) assert.deepEqual(merged[i], merged[0]);
  assert.deepEqual(merged[0].map(([p]) => p), [FSM, 'basys2/src/traffic.vhd']);
  const FOLDER_LINE = "Merged <label> into 'Tutor' (three-way, through the project's snapshot of the contribution's origin): 2 file(s) written. Undo Merge";
  const ZIP_LINE = "Merged <label> into 'Tutor' (three-way, through the ancestor the contribution carries): 2 file(s) written. Undo Merge";
  assert.deepEqual([merged[1], merged[3], merged[5], merged[7]], [FOLDER_LINE, ZIP_LINE, FOLDER_LINE, ZIP_LINE]);

  // no Silinx project: an ISE project's folder, a folder with none, a file that is no .zip; refused, said, Compare disabled
  const from = (await page.consoleText()).length;
  const errors = async () => (await lines(page, from)).filter((l) => /^(WARNING|ERROR)/.test(l));
  const ISE = 'the contribution is a Xilinx ISE project: only a Silinx project (its .zip or its folder) is merged', NONE = 'the contribution has no silinx.json: it is no Silinx project', TXT = 'notes.txt: not a .zip (choose the contribution\'s folder or its .zip)';
  await openMerge(page);
  await dropFolder(page, 'ise-lab', [['traffic.xise', btoa('<?xml version="1.0"?><project/>')], ['top.vhd', btoa('-- top\n')]]);
  await found(page, ISE);
  assert.equal(await compareOff(page), true);
  await dropFolder(page, 'loose', [['top.vhd', btoa('-- top\n')]]);
  await found(page, NONE);
  assert.equal(await compareOff(page), true);
  await dropFile(page, 'notes.txt', btoa('notes\n'));
  await picked(page, 'notes.txt');
  await found(page, TXT);
  assert.equal(await compareOff(page), true);
  assert.deepEqual(await errors(), [ISE, NONE, TXT].map((m) => `ERROR: Merge Contribution: ${m}`));
  // (a Silinx project chosen again: Compare enabled)
  await dropFolder(page, 'eva-dropped', files);
  await found(page, 'Silinx project: silinx.json');
  assert.equal(await compareOff(page), false);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();

  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Projeto', 'Juntar Contribuição…');
    await page.waitDialog('Juntar Contribuição');
    assert.deepEqual(await rowsOf(page), ['Contribuição:', 'Escolher… Nenhuma pasta ou ficheiro escolhido']);
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .dlg-body .hint').textContent), /^Junte a este projeto a cópia de outra pessoa: .*: escolha-a, ou largue-a na linha Contribuição\. /);
    assert.deepEqual(await menuItems(page), ['Pasta…', 'Ficheiro .zip…']);
    await page.key('Escape');
    await dropFolder(page, 'eva-dropped', files);
    await picked(page, `eva-dropped — ${files.length} ficheiro(s)`);
    await found(page, 'Projeto Silinx: silinx.json');
    await dropFolder(page, 'ise-lab', [['traffic.xise', btoa('<?xml version="1.0"?><project/>')]]);
    await found(page, 'a contribuição é um projeto Xilinx ISE: só um projeto Silinx (o seu .zip ou a sua pasta) é juntado');
    await dropFolder(page, 'loose', [['top.vhd', btoa('-- top\n')]]);
    await found(page, 'a contribuição não tem silinx.json: não é um projeto Silinx');
    await dropFile(page, 'notes.txt', btoa('notes\n'));
    await found(page, 'notes.txt: não é um .zip (escolha a pasta da contribuição ou o seu .zip)');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#10555 Merge Contribution…: a register map both changed, by its registers: theirs moved to the next free address, a warning in the console, in Portuguese too; one both changed asked', E, async (page) => {
  const MAP = 'zybo/cnt_regs.regs.json';
  const edit = async (p, fn) => { const m = JSON.parse(await readWs(env, p, MAP)); fn(m); await writeWs(env, p, MAP, `${JSON.stringify(m, null, 2)}\n`); };
  const add = (name, width) => (m) => { m.registers.push({ name, addr: 0x10, width: 32, access: 'rw', reset: 0 }); if (width) m.registers[0].width = width; };
  await makeProject(env, { name: 'Regs', template: 'regs-zynq' });
  await page.openProject('Regs');
  await exportZip(page, 'silinx');
  const copy = path.join(env.tmp, 'regs-copy.zip');
  await fs.copyFile(await waitDownload(page, 'Regs-silinx.zip'), copy);
  await openImport(page);
  await page.setFiles(FILE, [copy]);
  await page.fill('.dlg-overlay input[type=text]', 'RegsRui');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'RegsRui' && document.querySelector('#hier .row'), [], { what: 'the copy open', timeout: 30000 });
  await edit('RegsRui', add('rui', 7));
  await page.openProject('RegsRui');
  await exportZip(page, 'silinx');
  const back = path.join(env.tmp, 'regs-rui.zip');
  await fs.copyFile(await waitDownload(page, 'RegsRui-silinx.zip'), back);
  await edit('Regs', add('anna'));
  await page.openProject('Regs');
  const SAID = `${MAP}: rui: 0x10 → 0x14: its address was taken here; a program that uses it by its number has to follow.`;
  const start = (await page.consoleText()).length;
  await page.menu('Project', 'Merge Contribution…');
  await page.waitDialog('Merge Contribution');
  await page.setFiles(FILE, [back]);
  await page.dialogButton('Compare');
  await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'the comparison' });
  assert.equal(await page.eval((p) => document.querySelector(`.dlg-overlay .merge-file[data-path="${p}"] .merge-state`).textContent, MAP), 'Changed on both sides: merged by its objects');
  await page.dialogButton('Merge');
  await page.waitNoDialog();
  await page.waitConsole(/^Merged regs-rui\.zip into 'Regs'/m);
  assert.deepEqual((await lines(page, start)).filter((l) => /^(WARNING|ERROR)/.test(l)), [`WARNING: Merge Contribution: ${SAID}`]);
  assert.deepEqual(JSON.parse(await readWs(env, 'Regs', MAP)).registers.slice(-2).map((r) => [r.name, r.addr]), [['anna', 0x10], ['rui', 0x14]]);
  // the same register changed on both sides since: asked, by its name; and the move said in Portuguese
  await edit('Regs', (m) => { m.registers[0].width = 5; });
  await page.openProject('Regs');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Projeto', 'Juntar Contribuição…');
    await page.waitDialog('Juntar Contribuição');
    await page.setFiles(FILE, [back]);
    await page.dialogButton('Comparar');
    await page.waitFor(() => document.querySelector('.dlg-overlay .merge-files'), [], { what: 'a comparação' });
    const name = JSON.parse(await readWs(env, 'Regs', MAP)).registers[0].name;
    assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .merge-object')].map((o) => o.dataset.id)), [`registers/${name}`]);
    await page.click(`.dlg-overlay .merge-object[data-id="registers/${name}"] .merge-theirs input`);
    await page.dialogButton('Juntar');
    await page.waitNoDialog();
    // (the first merge's line too, drawn again in Portuguese)
    await page.waitFor(() => (document.querySelector('#console-log').textContent.match(/Juntar Contribuição: zybo\/cnt_regs\.regs\.json: rui: 0x10 → 0x14: o seu endereço já estava ocupado aqui; um programa que o use pelo número tem de o acompanhar\./g) || []).length === 2, [], { what: 'the move said again, in Portuguese' });
    assert.equal(JSON.parse(await readWs(env, 'Regs', MAP)).registers[0].width, 7);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// UI: the bench decides what the project is (#6906's phase 1, core/bench-shape.js, web/js/bench-shape-ui.js): a board
// placed on a circuit's bench makes the project its single device, its folder named, no file moved (#7925 A3), the console
// saying so; a device taken off changes not
// what the project is, no file deleted (its folder's sources out of the project, asked first, #7588).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const problems = async (page) => (await lines(page)).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l));
async function openBench(page, name) {
  await page.openProject(name);
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-key="project"]'), [], { what: 'the project\'s row' });
  await page.eval(() => document.querySelector('#hier .row[data-key="project"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
}
const types = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));
const files = async (name) => (await env.server.api('GET', `/api/projects/${name}`)).fileTree;

uiTest('#6906 a board placed on a circuit\'s bench: the project its single device, its board the board placed, the console says it', E, async (page) => {
  await makeProject(env, { name: 'ShapeC', start: 'circuit' });
  await openBench(page, 'ShapeC');
  assert.deepEqual(await types(page), ['supply', 'breadboard-full']);   // (a new Circuit project's bench: a full breadboard and its supply, bb1580d66)
  await page.eval(async () => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.setModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga' }] });
    const app = await import('/js/app.js');
    app.setDirty(d, true);
    setTimeout(() => app.flushDoc(d));   // (its save goes on after: the project opened again)
  });
  await page.waitFor(() => window.Silinx.project?.board === 'basys2', [], { what: 'the project its board' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === 'ShapeC: on its bench now: Digilent Basys2 (basys2).'), [], { what: 'the console\'s line' });
  const l = await lines(page), at = l.indexOf('ShapeC: on its bench now: Digilent Basys2 (basys2).');
  assert.deepEqual(l.slice(at, at + 2), ['ShapeC: on its bench now: Digilent Basys2 (basys2).', 'its folder basys2/, its constraints file basys2/constraints/top.ucf; no top module yet: the bench\'s own modules stay where they are (a module\'s Move to moves one into it)']);   // (its device's folder, #7342, #7925 A3)
  assert.deepEqual(await problems(page), []);
});

uiTest('#6906 #7588 #7925 a single device taken off the bench: asked first, no type of project kept (its board none), its sources out, no file deleted; one Undo; placed again: back', E, async (page) => {
  await makeProject(env, { name: 'ShapeB', template: 'blinky-fpga' });
  await openBench(page, 'ShapeB');
  const pj = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ShapeB', 'silinx.json'), 'utf8'));
  const listed = () => pj().files.map((f) => f.path).sort(), SRC = listed();
  // (its top its part's, #7191; silinx.json's once it is off the bench)
  const top = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'ShapeB', 'bench.circ.json'), 'utf8')).parts.find((p) => p.type === 'fpga-basys2')?.module ?? pj().top;
  assert.equal(top(), 'top');
  assert.ok(SRC.length && SRC.every((f) => f.startsWith('basys2/')), SRC.join(', '));
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'F1' }));
  await page.click(`${ED} svg`);
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'F1' }));
  await page.key('Delete');
  // (asked, naming its sources)
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question' });
  assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), /^basys2: its sources basys2\/.+ leave the project; its folder basys2\/ stays on the disk and in the Files view \(.+\)\.\n\nDelete basys2\? One Undo brings it back\.$/);
  await page.click('.dlg-overlay button', { text: 'Delete' });
  const until = async (f, what) => { for (let t0 = Date.now(); Date.now() - t0 < 15000; await new Promise((r) => setTimeout(r, 100))) if (f()) return; assert.fail(`timed out waiting for ${what}`); };
  await until(() => !listed().length, 'its sources out');
  // (no project type, #7925: its bench holds no device, so no board nor top; silinx.json never names them, format 6)
  assert.deepEqual([pj().board, top(), pj().simTop], [undefined, undefined, '']);
  await page.waitFor(() => window.Silinx.active?.circuitEditor && !window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.id === 'F1'), [], { what: 'its board off the bench' });
  assert.equal(await page.eval(() => window.Silinx.project.board ?? null), null);
  const f = await files('ShapeB');
  assert.ok(f.includes('basys2/src/top.vhd') && f.includes('basys2/constraints/top.ucf'), f.join(', '));
  assert.ok(!(await lines(page)).some((l) => / now\b/.test(l)));
  // one Undo: its board, its sources and its top back
  await page.menu('Edit', 'Undo Delete basys2');
  await until(() => listed().length === SRC.length && top() === 'top', 'undone');
  // its row's Delete in the Design pane; placed again (its default label fpga: its board's folder): its sources back, its
  // top found
  await page.leftTab('design');
  await page.treeRow('#hier', 'Basys2', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Delete' });
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question again' });
  await page.click('.dlg-overlay button', { text: 'Delete' });
  await until(() => !listed().length, 'deleted again');
  await page.waitFor(() => { const d = window.SilinxApp.findDoc('circ:bench.circ.json'); return !d?.dirty && d?.circuitEditor && !d.circuitEditor.getModel().parts.some((p) => p.id === 'F1'); }, [], { what: 'the bench shown as written' });
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }] }, { mine: true });
    await (await import('/js/app.js')).flushDoc(d);
  });
  await until(() => listed().length === SRC.length && top() === 'top', 'its sources and its top back');
  await page.waitConsole(/^basys2: its folder's sources basys2\/.+ back in the project, top its top module\.$/m);
  // in Portuguese: the question, from its row's Apagar; Cancelar: nothing done
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.leftTab('design');
    await page.treeRow('#hier', 'Basys2', { right: true, exact: true });
    await page.waitForSelector('body > .menu-popup');
    await page.click('body > .menu-popup .mi', { text: 'Apagar' });
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'a pergunta' });
    assert.match(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), /^basys2: as suas fontes basys2\/.+ saem do projeto; a sua pasta basys2\/ fica no disco e na vista Ficheiros .+\n\nApagar basys2\? Um Anular trá-lo de volta\.$/);
    await page.click('.dlg-overlay button', { text: 'Cancelar' });
    assert.equal(listed().length, SRC.length);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
});

// (#7536) the change one command: one Undo takes the board off the bench, its files back in src/, the circuit project as it
// was, no "Changed since" question, the console naming it; Redo makes it again
const bench = async (name) => JSON.parse(fs.readFileSync(path.join(env.server.workspace, name, 'bench.circ.json'), 'utf8'));
uiTest('#7536 a board placed on a circuit\'s bench, then Undo: one step, the circuit as it was, no question; Redo', E, async (page) => {
  await makeProject(env, { name: 'ShapeU', template: 'traffic-circuit' });
  await openBench(page, 'ShapeU');
  const before = { files: (await files('ShapeU')).filter((f) => !f.startsWith('build/')).sort(), pj: await page.eval(() => [window.Silinx.project.board ?? null, (window.Silinx.project.onBench ?? []).length]) };
  await page.eval(async () => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.setModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga' }] });
    const app = await import('/js/app.js');
    app.setDirty(d, true);
    setTimeout(() => app.flushDoc(d));
  });
  await page.waitFor(() => window.Silinx.project?.board === 'basys2', [], { what: 'the project its board' });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent === 'ShapeU: on its bench now: Digilent Basys2 (basys2).'), [], { what: 'the console\'s line' });
  // (no file moved, #7925 A3; its drawings the FPGA's now, at the root of a single device: their HDL made, #8219)
  const hdl = ['src/crossing.vhd', 'src/lamps.vhd', 'src/traffic.vhd'];
  await page.waitFor(async (h) => h.every((f) => window.Silinx.fileTree.includes(f)), [hdl], { what: 'their HDL' });
  assert.deepEqual((await files('ShapeU')).filter((f) => !f.startsWith('build/')).sort(), [...before.files, ...hdl].sort());
  // one Undo: named as the change, no question, the project and its files as they were, the board off the bench
  await page.waitFor(() => !window.SilinxApp.findDoc?.('circ:bench.circ.json')?.dirty, [], { what: 'the bench saved' });
  await page.menu('Edit', 'Undo Place Device');
  await page.waitConsole(/^Undo: Place Device\.$/m);
  assert.equal(await page.dialogCount(), 0, 'no "Changed since" question');
  await page.waitFor(() => !window.Silinx.project?.board, [], { what: 'the circuit project again' });
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board ?? null, (window.Silinx.project.onBench ?? []).length]), before.pj);
  assert.deepEqual((await files('ShapeU')).filter((f) => !f.startsWith('build/')).sort(), before.files);
  assert.ok(!(await bench('ShapeU')).parts?.some((p) => p.id === 'F1'), 'the board off the bench');
  // Redo: the single device again
  await page.menu('Edit', 'Redo Place Device');
  await page.waitFor(() => window.Silinx.project?.board === 'basys2', [], { what: 'redone' });
  assert.ok((await files('ShapeU')).includes('src/traffic.fsm.json'));
  assert.deepEqual(await problems(page), []);
});

// (#9396) a bench whose change cannot be planned (a chip the devices' database has not, a project of another Silinx's): not
// written, said; an unsaved document as a bench changed meanwhile is (#9296): a process does not start, closing asks
uiTest('#9396 a bench save refused because its change cannot be planned: not written, still to save, a process does not start, closing asks; the chip taken off, saved', E, async (page) => {
  await makeProject(env, { name: 'ShapeN', start: 'circuit' });
  await openBench(page, 'ShapeN');
  const file = path.join(env.server.workspace, 'ShapeN', 'bench.circ.json'), was = fs.readFileSync(file, 'utf8'), onDisk = await files('ShapeN');
  const REFUSED = 'ERROR: bench.circ.json: chip:xc3s9999e-cp132: no device of the database in that package';
  const STOPPED = 'ERROR: bench.circ.json could not be saved: stopped, so as not to use the older file on disk';
  const dirty = () => page.eval(() => window.Silinx.active?.dirty);
  const refused = async (what) => {
    assert.equal(fs.readFileSync(file, 'utf8'), was, `${what}: not written`);
    assert.equal(await dirty(), true, `${what}: still to save`);
  };
  await page.eval(async () => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.setModel({ ...m, parts: [...m.parts, { id: 'U9', type: 'chip:xc3s9999e-cp132', x: 0, y: 40, label: 'chip' }] });
    (await import('/js/app.js')).setDirty(d, true);
  });
  // what saves before it goes on: stopped, said
  assert.equal(await page.eval(() => window.SilinxApp.saveAll()), false);
  await refused('Save All');
  const said = await problems(page);
  assert.deepEqual([...new Set(said)], [REFUSED, STOPPED]);
  assert.equal(said.filter((l) => l === STOPPED).length, 1);
  // a process: not started
  assert.equal(await page.eval(() => import('/js/bench-build-ui.js').then((m) => m.runBuildPlan())), false);
  assert.ok(!(await page.consoleText()).includes('Started : "Build Plan"'));
  await refused('Build Plan');
  // closing asks; No: still open, still to save
  await page.eval(() => { import('/js/app.js').then((m) => m.closeDoc(window.Silinx.active)); });
  await page.waitDialog('Close');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), 'bench.circ.json could not be saved. Close it and lose the unsaved changes?');
  await page.dialogButton('No');
  await page.waitNoDialog();
  await refused('Close');
  // the project as it was: no device, no folder made
  assert.deepEqual(await files('ShapeN'), onDisk);
  assert.equal(await page.eval(() => window.Silinx.project.board ?? null), null);
  // the chip taken off: saved, nothing more said
  const before = (await problems(page)).length;
  await page.eval(async () => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.setModel({ ...m, parts: m.parts.filter((p) => p.id !== 'U9') });
    (await import('/js/app.js')).setDirty(d, true);
  });
  assert.equal(await page.eval(() => window.SilinxApp.saveAll()), true);
  assert.equal(await dirty(), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).parts.map((p) => p.type), ['supply', 'breadboard-full']);
  assert.equal((await problems(page)).length, before);
});

// UI: Implement in… (#7196, the project model #7189's phase 8): a Basys2 project's bench holding a chip of its module g, its
// pins wired to the board's JA1 and JA2; the chip selected, its side panel's Implement in (the bench's devices) and
// Implement: the chip gone from the bench, its ports on B2 and A3 in the constraints file, the console's lines; in
// Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { addPart, addWire } from '../../core/circuit-edit.js';
import { modulePart } from '../../core/circuit-modules.js';
import { setModuleParts } from '../../core/circuit-parts.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const G = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity g is port (a : in std_logic; y : out std_logic); end g;\narchitecture r of g is begin y <= not a; end r;\n';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));

uiTest('#7196 Implement in…: a chip of the bench into the Basys2, its ports on its board pins\' package pins; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ImplIn', board: 'basys2', files: { 'basys2/src/g.vhd': G } });
  // (the chip on the bench, its a on JA1, its y on JA2)
  const file = path.join(env.server.workspace, 'ImplIn', 'bench.circ.json');
  setModuleParts([modulePart({ name: 'g', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'basys2/src/g.vhd').def]);
  let m = addPart(JSON.parse(fs.readFileSync(file, 'utf8')), { type: 'module:g', at: [10, 40], id: 'U1' }).model;
  m = addWire(m, { from: 'U1.1', to: 'F1.JA1' }).model;
  m = addWire(m, { from: 'U1.4', to: 'F1.JA2' }).model;
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  await page.openProject('ImplIn');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
    await page.waitFor((ed) => document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip drawn' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'U1' }));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-implement-in`), [ED], { what: 'its Implement in' });
    assert.deepEqual(await page.eval((ed) => [[...document.querySelector(`${ed} .circ-implement-in`).options].map((o) => o.value), document.querySelector(`${ed} .circ-implement-go`).textContent,
      document.querySelector(`${ed} .circ-implement`).closest('label').querySelector('span').textContent], ED), [['basys2'], 'Implementar', 'Implementar em']);
    await page.click(`${ED} .circ-implement-go`);
    await page.waitConsole(/^U1 \(g\) implementado em basys2: retirado da bancada com 2 fio\(s\); instancie g no topo de basys2 para o usar$/m);
    await page.waitConsole(/^basys2\/constraints\/top\.ucf: a on B2, y on A3$/m);
    await page.waitFor((ed) => !document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip gone' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).parts.map((p) => p.id), ['F1']);
  const ucf = fs.readFileSync(path.join(env.server.workspace, 'ImplIn', 'basys2', 'constraints', 'top.ucf'), 'utf8');
  assert.match(ucf, /NET "a"\s+LOC = "B2"/);
  assert.match(ucf, /NET "y"\s+LOC = "A3"/);
  assert.deepEqual(await problems(page), []);
});

// #9277: refused while a pin is unwired, then wired and implemented: its refusal gone from the Errors tab, another chip's kept
uiTest('#9277 Implement in… again: a chip\'s earlier refusal replaced, then cleared once it is implemented; another chip\'s kept', () => env, async (page) => {
  await makeProject(env, { name: 'ImplAgain', board: 'basys2', files: { 'basys2/src/g.vhd': G } });
  const file = path.join(env.server.workspace, 'ImplAgain', 'bench.circ.json');
  setModuleParts([modulePart({ name: 'g', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'basys2/src/g.vhd').def]);
  let m = addPart(JSON.parse(fs.readFileSync(file, 'utf8')), { type: 'module:g', at: [10, 40], id: 'U1' }).model;
  m = addPart(m, { type: 'module:g', at: [10, 80], id: 'U2' }).model;
  m = addWire(m, { from: 'U1.1', to: 'F1.JA1' }).model;
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  await page.openProject('ImplAgain');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const implement = async (id) => {
    await page.waitFor((ed, i) => document.querySelector(`${ed} [data-id=${i}]`), [ED, id], { what: 'the chip drawn' });
    // (selected and clicked at once: the bench drawn again after its file changed replaces the button under a mouse's click)
    await page.eval((ed, i) => { window.Silinx.active.circuitEditor.select({ id: i }); document.querySelector(`${ed} .circ-implement-go`).click(); }, ED, id);
  };
  const errors = (want, what) => page.waitFor((w) => JSON.stringify([...document.querySelectorAll('#console-errors .diag > span:nth-of-type(3)')].map((x) => x.textContent)) === w, [JSON.stringify(want)], { what });
  const U1 = 'Implement in: U1 (g): y reaches no pin of basys2: wire each to one of its pins first';
  const U2 = 'Implement in: U2 (g): a, y reach no pin of basys2: wire each to one of its pins first';
  await implement('U1');
  await errors([U1], 'U1 refused');
  await implement('U2');
  await errors([U1, U2], 'U2 refused too');
  await implement('U1');
  await errors([U2, U1], 'U1 refused again, listed once');
  // (its y wired, in the editor's file)
  fs.writeFileSync(file, JSON.stringify(addWire(m, { from: 'U1.4', to: 'F1.JA2' }).model, null, 2));
  // (the editor drawn again on it before the click)
  await page.waitFor((ed) => document.querySelectorAll(`${ed} [data-kind=wire]`).length === 2, [ED], { what: 'the new wire drawn' });
  await implement('U1');
  await page.waitConsole(/^U1 \(g\) implemented in basys2: removed from the bench with 2 wire\(s\)/m);
  await errors([U2], 'U1\'s refusal cleared, U2\'s kept');
  assert.equal(await page.eval(() => document.querySelectorAll('#console-warnings .diag').length), 0, 'no warnings');
});

// #7724: a bench module (the root's src/) the bench still uses (another chip of it): Move to ▸'s question; Cancel changes
// nothing; Leave a Copy: the device a copy of its own, g_basys2 in its folder, the bench keeping g and its other chip
uiTest('#7724 Implement in… of a module the bench still uses: Move to ▸\'s question (Cancel: nothing; Leave a Copy: the device\'s own copy); Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'ImplUse', board: 'basys2', files: { 'src/g.vhd': G } });
  const file = path.join(env.server.workspace, 'ImplUse', 'bench.circ.json');
  setModuleParts([modulePart({ name: 'g', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'src/g.vhd').def]);
  let m = addPart(JSON.parse(fs.readFileSync(file, 'utf8')), { type: 'module:g', at: [10, 40], id: 'U1' }).model;
  m = addPart(m, { type: 'module:g', at: [10, 80], id: 'U2' }).model;
  m = addWire(m, { from: 'U1.1', to: 'F1.JA1' }).model;
  m = addWire(m, { from: 'U1.4', to: 'F1.JA2' }).model;
  fs.writeFileSync(file, JSON.stringify(m, null, 2));
  await page.openProject('ImplUse');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const implement = async () => {
    await page.waitFor((ed) => document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip drawn' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ id: 'U1' }));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-implement-in`), [ED], { what: 'its Implement in' });
    await page.click(`${ED} .circ-implement-go`);
  };
  await implement();
  await page.waitDialog('Implement in');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), 'g is still used in the bench (U2 on the bench): leave a copy there, or move it to the Library.');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).parts.map((p) => p.id), ['F1', 'U1', 'U2'], 'nothing written');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await implement();
    await page.waitDialog('Implementar em');
    assert.equal(await page.eval(() => document.querySelector('.dlg-overlay .msg-text').textContent), 'g ainda é usado na bancada (U2 na bancada): deixe lá uma cópia, ou mova-o para a Biblioteca.');
    await page.dialogButton('Deixar uma Cópia');
    await page.waitNoDialog();
    await page.waitFor((ed) => !document.querySelector(`${ed} [data-id=U1]`), [ED], { what: 'the chip gone' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).parts.map((p) => p.id), ['F1', 'U2']);
  assert.match(fs.readFileSync(path.join(env.server.workspace, 'ImplUse', 'basys2', 'src', 'g_basys2.vhd'), 'utf8'), /entity g_basys2 is/);
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'ImplUse', 'src', 'g.vhd')), 'the bench keeps g');
  assert.deepEqual(await problems(page), []);
});

// #11718: one step of Undo and Redo, a file of the command changed since not lost without a word, a question cancelled no step
uiTest('#11718 Implement in… is one command: its Undo and its Redo; a file changed since asked about first; a question cancelled leaves no step', () => env, async (page) => {
  await makeProject(env, { name: 'ImplUndo', board: 'basys2', files: { 'src/g.vhd': G } });
  const dir = path.join(env.server.workspace, 'ImplUndo'), file = path.join(dir, 'bench.circ.json'), ucf = path.join(dir, 'basys2/constraints/top.ucf');
  setModuleParts([modulePart({ name: 'g', ports: [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }] }, 'src/g.vhd').def]);
  let m = addPart(JSON.parse(fs.readFileSync(file, 'utf8')), { type: 'module:g', at: [10, 40], id: 'U1' }).model;
  m = addPart(m, { type: 'module:g', at: [10, 80], id: 'U2' }).model;
  m = addWire(m, { from: 'U1.1', to: 'F1.JA1' }).model;
  fs.writeFileSync(file, JSON.stringify(addWire(m, { from: 'U1.4', to: 'F1.JA2' }).model, null, 2));
  await page.openProject('ImplUndo');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  const disk = () => Object.fromEntries(['bench.circ.json', 'src/g.vhd', 'basys2/src/g_basys2.vhd', 'basys2/constraints/top.ucf'].map((f) => [f, fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : null]));
  const settled = () => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
  const label = () => page.eval(() => window.SilinxApp.history.undoLabel());
  const step = (which) => page.eval((w) => { window.__step = import('/js/app.js').then((a) => a[w]()); }, which);
  const chip = (there) => page.waitFor((ed, t) => !!document.querySelector(`${ed} [data-id=U1]`) === t, [ED, there], { what: there ? 'the chip on the bench' : 'the chip gone' });
  const implement = async (button) => {
    await chip(true);
    await page.eval((ed) => { window.Silinx.active.circuitEditor.select({ id: 'U1' }); document.querySelector(`${ed} .circ-implement-go`).click(); }, ED);
    await page.waitDialog('Implement in');
    await page.dialogButton(button);
    await page.waitNoDialog();
    await settled();
  };
  await settled();
  const was = disk(), none = await label();
  await implement('Cancel');
  assert.deepEqual([disk(), await label()], [was, none], 'cancelled: nothing, no step');
  await implement('Leave a Copy');
  await chip(false);
  await settled();   // (the bench is shown again before the command ends)
  const now = disk();
  assert.ok(now['basys2/src/g_basys2.vhd'] && /LOC = "B2"/.test(now['basys2/constraints/top.ucf']));
  assert.equal(await label(), 'Implement in');
  await step('undoAny');
  await chip(true);
  await settled();
  assert.deepEqual(disk(), was);
  await step('redoAny');
  await chip(false);
  await settled();
  assert.deepEqual(disk(), now);
  // (the constraints file written by another program since: Undo asks, Cancel leaves everything as it is)
  fs.writeFileSync(ucf, `${now['basys2/constraints/top.ucf']}# mine\n`);
  const mine = disk();
  await step('undoAny');
  await page.waitFor(() => /top\.ucf/.test(document.querySelector('.dlg-overlay')?.textContent ?? ''), [], { what: 'the question, naming the file' });
  await page.dialogButton('No');
  await page.waitNoDialog();
  await settled();
  assert.deepEqual([disk(), await label()], [mine, 'Implement in']);
  assert.deepEqual(await problems(page), []);
}, { timeout: 120000 });

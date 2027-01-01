// UI (#12210, regression): a source made from a row's [Add] leaves one Undo step, "Add Source", as the menu's command does,
// whatever its type and its row: every type a device takes, a type's wizard, Import Files, and the bench's, the
// Library's, a Zynq's PS's and a processor board's rows. Its Undo leaves the project's files as they were, its Redo makes
// them again. A version of the project is kept before the command, as the menu's. Before, none of it from a row.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { importFiles, pickSourceType } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const TOP = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is port (a : in std_logic; y : out std_logic); end top;\narchitecture rtl of top is begin y <= a; end rtl;\n';
// the project's files on the disk, each with its text
const disk = (name) => {
  const root = path.join(env.server.workspace, name);
  return Object.fromEntries(fs.readdirSync(root, { recursive: true }).map(String).filter((f) => !/^(build|\.)/.test(f) && f !== 'silinx.json' && fs.statSync(path.join(root, f)).isFile())
    .sort().map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
};
const key = (k) => `#hier .row[data-key="${k}"] .row-tag[data-tag=add]`;
const clickAdd = async (page, sel) => { await page.leftTab('design'); await page.waitFor((s) => document.querySelector(s), [sel], { what: `the row's [Add]: ${sel}` }); await page.click(sel); await page.waitDialog('Add Source'); };
const types = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .src-types .st')].map((e) => e.lastChild.textContent.trim()));
// the dialog's pages to their end: Next > until Finish is there
async function finish(page) {
  for (let i = 0; i < 8; i++) {
    const last = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent.trim() === 'Finish' && !b.disabled && !b.hidden));
    await page.dialogButton(last ? 'Finish' : 'Next >');
    if (last) break;
  }
  await page.waitNoDialog();
}
const undoLabels = (page) => page.eval(() => { const m = window.SilinxApp.S.menus.find((x) => x.label === 'Edit'); return (typeof m.items === 'function' ? m.items() : m.items).filter((x) => x && /^(Undo|Redo)/.test(x.label || '')).map((x) => x.label); });
const count = (page, re) => page.eval((r) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(r).test(l.textContent)).length, re);
// `make` runs the command to its end: one step, whose Undo leaves the files as they were and whose Redo makes them again
async function oneStep(page, name, what, make) {
  const was = disk(name);
  await make();
  await page.waitFor(() => !window.Silinx.actions, [], { what: `${what}: the command ended` });
  await page.waitFor(() => { const m = window.SilinxApp.S.menus.find((x) => x.label === 'Edit'); return (typeof m.items === 'function' ? m.items() : m.items).some((x) => x?.label === 'Undo Add Source'); }, [], { what: `${what}: Undo Add Source` });
  const made = disk(name);
  assert.notDeepEqual(Object.keys(made), Object.keys(was), `${what}: a file made`);
  for (const [cmd, wanted] of [['Undo', was], ['Redo', made], ['Undo', was]]) {
    const n = await count(page, `^${cmd}: Add Source\\.$`);
    await page.menu('Edit', `${cmd} Add Source`);
    await page.waitFor((r, k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(r).test(l.textContent)).length > k, [`^${cmd}: Add Source\\.$`, n], { what: `${what}: ${cmd}` });
    assert.deepEqual(disk(name), wanted, `${what}: ${cmd}`);
  }
  assert.ok(!(await undoLabels(page)).includes('Undo Add Source'), `${what}: one step only`);
}
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#12210 a device\'s row\'s [Add]: one Undo step for every source type, a wizard and Import Files', E, async (page) => {
  await makeProject(env, { name: 'AddUndo', board: 'basys2', top: 'top', files: { 'basys2/src/top.vhd': TOP } });
  await page.openProject('AddUndo');
  await page.leftTab('design');
  await clickAdd(page, key('device'));
  const only = /^(Clock Manager|Block Memory|XADC)/, all = (await types(page)).filter((t) => !only.test(t));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.ok(all.includes('Module (HDL)') && all.includes('Test Bench') && all.includes('Schematic') && all.length >= 10, all.join(', '));
  for (const [i, type] of all.entries()) {
    await oneStep(page, 'AddUndo', type, async () => {
      await clickAdd(page, key('device'));
      await pickSourceType(page, type);
      await page.fill('.dlg-overlay .add-source-name input[type=text]', `made${i}`);
      await finish(page);
    });
  }
  await oneStep(page, 'AddUndo', 'the FSM wizard', async () => {
    await clickAdd(page, key('device'));
    await pickSourceType(page, 'Finite State Machine (FSM)');
    await page.fill('.dlg-overlay .add-source-name input[type=text]', 'wized');
    await page.dialogButton('Wizard >');
    await finish(page);
  });
  const file = path.join(os.tmpdir(), `silinx-${process.pid}-imported.vhd`);
  fs.writeFileSync(file, TOP.replaceAll('top', 'imported'));
  try {
    await oneStep(page, 'AddUndo', 'Import Files', async () => { await importFiles(page, [file], { open: () => clickAdd(page, key('device')) }); await page.waitNoDialog(); });
  } finally { fs.rmSync(file, { force: true }); }
  assert.deepEqual(await problems(page), []);
});

uiTest('#12210 the bench\'s, the Library\'s, a processor board\'s and a Zynq\'s PS\'s rows: the same step', E, async (page) => {
  const from = (sel, type, file) => async () => {
    await clickAdd(page, sel);
    await pickSourceType(page, type);
    await page.fill('.dlg-overlay .add-source-name input[type=text]', file);
    await finish(page);
  };
  await makeProject(env, { name: 'AddRows', board: 'zybo-z7', top: 'top', files: { 'zybo_z7/src/top.vhd': TOP, 'lib/common.vhd': TOP.replaceAll('top', 'common'), 'zybo_z7/ps/main.c': 'int main(void) { for (;;) ; }\n' } });
  await page.openProject('AddRows');
  await page.leftTab('design');
  await oneStep(page, 'AddRows', 'the bench', from(key('project'), 'Finite State Machine (FSM)', 'onbench'));
  await oneStep(page, 'AddRows', 'the Library', from(key('library'), 'Module (HDL)', 'inlib'));
  await oneStep(page, 'AddRows', 'the PS', from(key('ps:'), 'PS Program (Zynq)', 'second'));
  await makeProject(env, { name: 'AddUno', template: 'blinky-arduino' });
  await page.openProject('AddUno');
  await page.leftTab('design');
  const uno = await page.waitFor(() => [...document.querySelectorAll('#hier .row')].find((r) => r.dataset.key !== 'project' && r.querySelector('.row-tag[data-tag=add]'))?.dataset.key, [], { what: 'the processor board\'s row' });
  await oneStep(page, 'AddUno', 'a processor board', from(key(uno), 'C Source', 'pins'));
  assert.deepEqual(await problems(page), []);
});

uiTest('#12210 a version of the project kept before a row\'s [Add], as before the menu\'s', E, async (page) => {
  await makeProject(env, { name: 'AddVersion', board: 'basys2', top: 'top', files: { 'basys2/src/top.vhd': TOP } });
  await page.openProject('AddVersion');
  await page.leftTab('design');
  const kept = async () => (await page.eval(async () => (await import('/js/api.js')).api.listVersions(window.SilinxApp.S.project.name))).versions.filter((v) => v.reason === 'before-import').length;
  const n = await kept();
  await clickAdd(page, key('device'));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.equal(await kept(), n + 1);
});

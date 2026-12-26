// UI: a constraints file per device and top module (#8302, core/top-constraints.js). Set as Top Module switches the
// device's constraints file to its new top's: a new project's top.ucf, named after no module, renamed after its first top,
// said in the console; another top, its own file (none yet: its I/O Pin Planning makes it), the first kept. Remove and
// Delete File of a module deletes its constraints file too, into the workspace's .trash, said (the maintainer's decision of
// 2026-12-13); Remove from Project leaves it. The console's lines in Portuguese too. A bench or settings that cannot be
// written: the constraints file its old name again, or what could not be put back said (#10942).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const HDL = (n) => `entity ${n} is port (clk : in bit; led : out bit); end;\narchitecture a of ${n} is begin led <= clk; end;\n`;
const UCF = 'NET "clk" LOC = "B8" ;\n';
// (a file written behind the interface's back: the project read again, as after I/O Pin Planning's)
const put = async (page, name, f) => { await env.server.api('PUT', `/api/projects/${encodeURIComponent(name)}/file?path=${encodeURIComponent(f)}`, UCF); await page.eval(async () => { await (await import('/js/project.js')).reloadProject(); }); };
const setTop = (page, mod) => page.eval(async (m) => (await import('/js/design.js')).setTop(m, false), mod);
const project = (name) => env.server.api('GET', `/api/projects/${encodeURIComponent(name)}`);
const ucfs = async (name) => (await project(name)).fileTree.filter((f) => f.endsWith('.ucf')).sort();
const lines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));
const inTrash = (pj, f) => {
  const trash = path.join(env.server.workspace, '.trash');
  return fs.existsSync(trash) && fs.readdirSync(trash).filter((d) => d.startsWith(`${pj}-`)).some((d) => fs.existsSync(path.join(trash, d, f)));
};
// the module `mod` removed by its row's Remove, its question answered `button`
async function remove(page, mod, button) {
  await page.treeRow('#hier', mod, { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: button.startsWith('Remov') && /[ãç]|Apagar|Projeto/.test(button) ? 'Remover' : 'Remove' });
  await page.dialogButton(button);
  await page.waitNoDialog();
  await page.waitFor((m) => ![...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent === m), [mod], { what: `${mod} out of the Design pane` });
}

async function made(page, name) {
  await makeProject(env, { name, board: 'basys2', files: { 'basys2/src/a.vhd': HDL('a'), 'basys2/src/b.vhd': HDL('b'), 'basys2/src/c.vhd': HDL('c'), 'basys2/constraints/top.ucf': UCF } });
  await page.openProject(name);
  await page.waitFor(() => ['a', 'b', 'c'].every((m) => window.Silinx.modules?.some((x) => x.name === m)), [], { what: 'the modules' });
}

uiTest('#8302 Set as Top Module: the device\'s constraints file its top\'s, a new project\'s renamed after its first top; Remove and Delete File deletes a module\'s, Remove from Project leaves it', E, async (page) => {
  await made(page, 'TC');
  assert.equal((await project('TC')).constraints, 'basys2/constraints/top.ucf');
  await setTop(page, 'a');
  await page.waitConsole(/^Set as Top Module: basys2: its constraints file /m);
  assert.deepEqual(await lines(page, /constraints file/), ['Set as Top Module: basys2: its constraints file basys2/constraints/top.ucf renamed basys2/constraints/a.ucf, its top a\'s (a constraints file per top module, #8302).']);
  assert.deepEqual([(await project('TC')).top, (await project('TC')).constraints, await ucfs('TC')], ['a', 'basys2/constraints/a.ucf', ['basys2/constraints/a.ucf']]);
  assert.equal(fs.readFileSync(path.join(env.server.workspace, 'TC', 'basys2/constraints/a.ucf'), 'utf8'), UCF);
  // (another top: its own file, none yet; a's kept, no line)
  await setTop(page, 'b');
  await page.waitConsole(/^Top-level module set to 'b'\.$/m);
  assert.deepEqual([(await project('TC')).top, (await project('TC')).constraints, await ucfs('TC')], ['b', 'basys2/constraints/b.ucf', ['basys2/constraints/a.ucf']]);
  assert.equal((await lines(page, /constraints file/)).length, 1);
  // Remove and Delete File: c's file with it, into the .trash, said; Remove from Project: b's left
  for (const m of ['b', 'c']) await put(page, 'TC', `basys2/constraints/${m}.ucf`);
  await remove(page, 'c', 'Remove and Delete File');
  await page.waitConsole(/^Deleted its constraints file /m);
  assert.deepEqual(await lines(page, /^Deleted /), ['Deleted its constraints file basys2/constraints/c.ucf (moved to the workspace\'s .trash folder).']);
  assert.deepEqual(await ucfs('TC'), ['basys2/constraints/a.ucf', 'basys2/constraints/b.ucf']);
  assert.ok(inTrash('TC', 'basys2/constraints/c.ucf'));
  await remove(page, 'b', 'Remove from Project');
  assert.deepEqual(await ucfs('TC'), ['basys2/constraints/a.ucf', 'basys2/constraints/b.ucf']);
  assert.deepEqual(await lines(page, /^(WARNING|ERROR)\b/), []);
});

uiTest('#8302 in Portuguese: the rename and the deletion said in the console', E, async (page) => {
  await made(page, 'TC_pt');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  try {
    await setTop(page, 'a');
    await page.waitConsole(/^Definir como Módulo de Topo: basys2: o seu ficheiro de restrições /m);
    assert.deepEqual(await lines(page, /ficheiro de restrições/), ['Definir como Módulo de Topo: basys2: o seu ficheiro de restrições basys2/constraints/top.ucf renomeado basys2/constraints/a.ucf, o do seu topo a (um ficheiro de restrições por módulo de topo, #8302).']);
    await put(page, 'TC_pt', 'basys2/constraints/c.ucf');
    await remove(page, 'c', 'Remover e Apagar Ficheiro');
    await page.waitConsole(/^Apagado o seu ficheiro de restrições /m);
    assert.deepEqual(await lines(page, /^Apagado o seu/), ['Apagado o seu ficheiro de restrições basys2/constraints/c.ucf (movido para a pasta .trash da área de trabalho).']);
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
});

// Rename… of module `mod` (its file `file`) to `to`, as the dialog does
async function rename(page, file, mod, to) {
  page.eval(async (f, m) => (await import('/js/rename.js')).renameDialog(f, m), file, mod).catch(() => {});
  await page.waitDialog('Rename');
  await page.eval((t) => { const i = document.querySelector('.dlg-overlay .form-grid input'); i.value = t; i.dispatchEvent(new Event('input')); }, to);
  await page.dialogButton('Rename');
  await page.waitNoDialog();
}

uiTest('#8302 Rename of a module: its constraints file renamed with it, the device\'s following; the top\'s [I/O Pins] its file\'s', E, async (page) => {
  await made(page, 'TR');
  await setTop(page, 'a');
  await page.waitConsole(/^Set as Top Module: basys2: its constraints file /m);
  await rename(page, 'basys2/src/a.vhd', 'a', 'alpha');
  await page.waitConsole(/^Rename: module 'a' renamed to 'alpha'/m);
  assert.ok((await lines(page, /^Rename: /))[0].includes('basys2/constraints/a.ucf → basys2/constraints/alpha.ucf'), (await lines(page, /^Rename: /)).join('\n'));
  assert.deepEqual([(await project('TR')).top, (await project('TR')).constraints, await ucfs('TR')], ['alpha', 'basys2/constraints/alpha.ucf', ['basys2/constraints/alpha.ucf']]);
  assert.equal(fs.readFileSync(path.join(env.server.workspace, 'TR', 'basys2/constraints/alpha.ucf'), 'utf8'), UCF);
  await page.waitFor(() => window.Silinx.project.constraints === 'basys2/constraints/alpha.ucf', [], { what: 'the page\'s project' });
  assert.deepEqual(await lines(page, /^(WARNING|ERROR)\b/), []);
});

// Set as Top Module of `mod` with the page's api[`refused`] failing, and the rename back too (`back` false): the console's errors
const refusedTop = (page, mod, refused, back = true) => page.eval(async (m, k, b) => {
  const { api } = await import('/js/api.js');
  const real = api[k], rename = api.renameFile;
  let renames = 0;
  api[k] = async () => { throw new Error('the disk is full'); };
  api.renameFile = (...a) => { if (renames++ && !b) throw new Error('the disk is full'); return rename(...a); };
  try { await (await import('/js/design.js')).setTop(m, false); } finally { api[k] = real; api.renameFile = rename; }
}, mod, refused, back);

uiTest('#10942 Set as Top Module whose settings cannot be written: the constraints file its old name again, the top as it was, said', E, async (page) => {
  await made(page, 'TB');
  const was = [(await project('TB')).top ?? '', (await project('TB')).constraints, await ucfs('TB')];
  await refusedTop(page, 'a', 'saveProject');
  assert.deepEqual(await lines(page, /^(WARNING|ERROR)\b/), ['ERROR: Set as Top Module: the disk is full', 'ERROR: Set as Top Module: Nothing was changed: what was done before the error was taken back.']);
  assert.deepEqual([(await project('TB')).top ?? '', (await project('TB')).constraints, await ucfs('TB')], was);
  assert.deepEqual(await page.eval(() => [window.Silinx.project.top ?? '', window.Silinx.project.constraints]), was.slice(0, 2));
  // (tried again: done)
  await setTop(page, 'a');
  assert.deepEqual([(await project('TB')).top, (await project('TB')).constraints, await ucfs('TB')], ['a', 'basys2/constraints/a.ucf', ['basys2/constraints/a.ucf']]);
});

uiTest('#10942 the same of a device on a bench of two; what could not be put back said', E, async (page) => {
  await made(page, 'TD');
  const m = JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'TD', 'bench.circ.json'), 'utf8')), b = m.parts.find((p) => p.label === 'basys2');
  m.parts.push({ ...b, id: `${b.id}9`, label: 'other', x: b.x + 80, constraints: 'other/constraints/top.ucf' });
  await env.server.api('PUT', '/api/projects/TD/file?path=bench.circ.json', JSON.stringify(m, null, 2));
  await page.openProject('TD');
  await page.waitFor(() => ['a', 'b', 'c'].every((x) => window.Silinx.modules?.some((y) => y.name === x)), [], { what: 'the modules' });
  const bench = async () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'TD', 'bench.circ.json'), 'utf8')).parts.map((p) => [p.label, p.module || null, p.constraints]);
  const was = [await bench(), await ucfs('TD')];
  assert.equal(was[0].length, 2);
  await refusedTop(page, 'a', 'writeFile');
  assert.deepEqual(await lines(page, /^(WARNING|ERROR)\b/), ['ERROR: Set as Top Module: the disk is full', 'ERROR: Set as Top Module: Nothing was changed: what was done before the error was taken back.']);
  assert.deepEqual([await bench(), await ucfs('TD')], was);
  await refusedTop(page, 'a', 'writeFile', false);
  assert.deepEqual((await lines(page, /^(WARNING|ERROR)\b/)).slice(2), ['ERROR: Set as Top Module: the disk is full',
    'ERROR: Set as Top Module: What was done before the error could not all be taken back: basys2/constraints/a.ucf → basys2/constraints/top.ucf (the disk is full).']);
  assert.deepEqual([await bench(), await ucfs('TD')], [was[0], ['basys2/constraints/a.ucf']]);
});

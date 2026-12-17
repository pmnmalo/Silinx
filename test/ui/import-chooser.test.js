// UI: Import Project…'s one Project: row (#8837): one Choose… button, its menu the folder's picker (Folder…) or the
// file's (.zip file…; Xilinx ISE's .zip / .xise file(s)…), what was chosen shown beside it and the project's name made
// from it; the row a drop target for a folder (read through its entries) or a .zip. A folder and a .zip chosen, a folder
// and a .zip dropped, each imported, no warning; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject, waitDownload } from './harness.js';
import { FILE, exportZip, openImport, setFolder } from './zip-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ROW = '.dlg-overlay [data-field=project]';
// the window's second grid: its labels, and the Project: row's text (Choose… and what was chosen)
const rows = (page) => page.eval(() => {
  const grid = document.querySelectorAll('.dlg-overlay .form-grid')[1];
  return [...grid.querySelectorAll(':scope > label')].map((l) => l.textContent).concat(grid.querySelector('[data-field=project]').innerText.replace(/\s+/g, ' ').trim());
});
const picked = (page, text) => page.waitFor((t) => document.querySelector('.dlg-overlay .chooser-picked')?.innerText.replace(/\s+/g, ' ').trim() === t, [text], { what: `'${text}' chosen` });
const nameIs = (page, n) => page.waitFor((v) => document.querySelector('.dlg-overlay input[type=text]').value === v, [n], { what: `the name ${n}` });
const hint = (page) => page.eval(() => document.querySelector('.dlg-overlay .form-grid + .hint').textContent);

// Choose…'s menu: its items' labels, the one named clicked (the inputs' click() recorded, no picker opened)
async function menuItems(page) {
  await page.click('.dlg-overlay [data-field=choose]');
  await page.waitFor(() => document.querySelector('.menu-popup .mi'), [], { what: 'Choose…\'s menu' });
  return page.eval(() => [...document.querySelectorAll('.menu-popup .mi .lbl')].map((l) => l.textContent));
}
async function chooseItem(page, label) {
  await page.eval((l) => {
    window.__opened = [];
    window.__click ??= HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { window.__opened.push(this.dataset.field); };
    [...document.querySelectorAll('.menu-popup .mi')].find((r) => r.querySelector('.lbl').textContent === l).click();
  }, label);
  try { return await page.waitFor(() => window.__opened.length && window.__opened, [], { what: `${label}'s picker` }); }
  finally { await page.eval(() => { HTMLInputElement.prototype.click = window.__click; }); }
}

// a drop on the Project: row: a folder (its files, [path, base64], as entries) or a file (through a DataTransfer)
const dropFolder = (page, name, files) => page.eval((name, files) => {
  const file = (n, b64) => ({ isFile: true, isDirectory: false, name: n, file: (ok) => ok(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], n)) });
  const dir = (n) => ({ isFile: false, isDirectory: true, name: n, kids: [], createReader() { let done = false; return { readEntries: (ok) => { ok(done ? [] : this.kids); done = true; } }; } });
  const root = dir(name);
  for (const [p, b64] of files) {
    const parts = p.split('/');
    let d = root;
    for (const part of parts.slice(0, -1)) d = d.kids.find((k) => k.name === part) || (d.kids.push(dir(part)), d.kids.at(-1));
    d.kids.push(file(parts.at(-1), b64));
  }
  const ev = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [], items: [{ kind: 'file', webkitGetAsEntry: () => root }] } });
  document.querySelector('.dlg-overlay [data-field=project]').dispatchEvent(ev);
}, name, files);
const dropFile = (page, name, b64) => page.eval((name, b64) => {
  const dt = new DataTransfer();
  dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name));
  document.querySelector('.dlg-overlay [data-field=project]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, name, b64);

async function filesOf(dir, rel = '') {
  const out = [];
  for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await filesOf(dir, p));
    else out.push([p, (await fs.readFile(path.join(dir, p))).toString('base64')]);
  }
  return out;
}

// Import pressed: the project open, its lines in the console (`folder`: the folder's line first), no warning
async function imported(page, pname, folder) {
  const before = (await page.consoleText()).split('\n').length;
  await page.dialogButton('Import');
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), [pname], { what: `${pname} open`, timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(new RegExp(`Imported Silinx project '${pname}' \\(\\d+ source file\\(s\\)(, \\d+ other file\\(s\\))?\\)\\.`));
  const lines = (await page.consoleText()).split('\n').slice(before - 1);
  if (folder) assert.ok(lines.some((l) => l.includes(`Importing folder '${folder.name}': ${folder.count} file(s).`)), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warnings');
  const got = await env.server.api('GET', `/api/projects/${pname}`);
  assert.deepEqual([got.fileTree, got.top, got.board], [src.fileTree, src.top, src.board]);
}
let src;

uiTest('#8837 Import Project…: one Project: row, a folder or a .zip chosen or dropped, the name made from it; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ChooseSrc', template: 'gates-fpga', board: 'basys2' });
  src = await env.server.api('GET', '/api/projects/ChooseSrc');
  const dir = path.join(env.tmp, 'gates-folder');
  await fs.cp(path.join(env.server.workspace, 'ChooseSrc'), dir, { recursive: true });
  await fs.rm(path.join(dir, 'build'), { recursive: true, force: true });
  const files = await filesOf(dir);
  const zip = path.join(env.tmp, 'gates-lab.zip');
  await exportZip(page, 'silinx');
  await fs.copyFile(await waitDownload(page, 'ChooseSrc-silinx.zip'), zip);
  const zip64 = (await fs.readFile(zip)).toString('base64');

  // the rows: Project: (Choose…, nothing chosen) and the name; Choose…'s menu, each item its picker
  await openImport(page, 'silinx');
  assert.deepEqual(await rows(page), ['Project:', 'Project name:', 'Choose… No folder or file chosen']);
  assert.equal(await hint(page), 'Import a whole Silinx project from its folder (the folder with the silinx.json file), or from a .zip of that folder (e.g. one exported with File ▸ Export Project (.zip)…): choose either, or drop it on the Project row. Its build folder (build) and hidden files are not imported.');
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip file…']);
  assert.deepEqual(await chooseItem(page, 'Folder…'), ['folder']);
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip file…']);
  assert.deepEqual(await chooseItem(page, '.zip file…'), ['file']);
  assert.deepEqual(await page.eval((s) => [document.querySelector(s).accept, document.querySelector(s).multiple], FILE), ['.zip', false]);
  // (Xilinx ISE's: a .zip, or a .xise with its sources)
  await page.click('.dlg-overlay input[data-field=software-xilinx]');
  assert.match(await hint(page), /^Import an ISE project from its folder \(the folder with the \.xise file\), from a \.zip of that folder .*, or from its \.xise with its sources: choose either, or drop it on the Project row\. /);
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip / .xise file(s)…']);
  assert.deepEqual(await chooseItem(page, '.zip / .xise file(s)…'), ['file']);
  assert.equal(await page.eval((s) => document.querySelector(s).multiple, FILE), true);
  await page.click('.dlg-overlay input[data-field=software-silinx]');

  // a folder chosen: its name and count shown, the name made from it; then the .zip: the folder's choice replaced
  await setFolder(page, dir);
  await page.waitFor(() => document.querySelector('.dlg-overlay input[data-field=folder]').files.length > 0, [], { what: 'the folder\'s files' });
  const count = await page.eval(() => document.querySelector('.dlg-overlay input[data-field=folder]').files.length);
  await picked(page, `gates-folder — ${count} file(s)`);
  await nameIs(page, 'gates-folder');
  await page.setFiles(FILE, [zip]);
  await picked(page, 'gates-lab.zip');
  await nameIs(page, 'gates-folder');   // (a name there kept)
  await page.fill('.dlg-overlay input[type=text]', '');
  await page.setFiles(FILE, [zip]);
  await nameIs(page, 'gates-lab');
  await imported(page, 'gates-lab');

  // a folder chosen, imported
  await openImport(page, 'silinx');
  await setFolder(page, dir);
  await picked(page, `gates-folder — ${count} file(s)`);
  await page.fill('.dlg-overlay input[type=text]', 'Picked');
  await imported(page, 'Picked', { name: 'gates-folder', count: files.length });

  // a folder dropped: its files read, as the picker's
  await openImport(page, 'silinx');
  await dropFolder(page, 'dropped-lab', files);
  await picked(page, `dropped-lab — ${files.length} file(s)`);
  await nameIs(page, 'dropped-lab');
  await imported(page, 'dropped-lab', { name: 'dropped-lab', count: files.length });

  // a .zip dropped
  await openImport(page, 'silinx');
  await dropFile(page, 'zip-lab.zip', zip64);
  await picked(page, 'zip-lab.zip');
  await nameIs(page, 'zip-lab');
  await imported(page, 'zip-lab');

  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Importar Projeto…');
    await page.waitDialog('Importar Projeto');
    await page.click('.dlg-overlay input[data-field=software-silinx]');
    assert.deepEqual(await rows(page), ['Projeto:', 'Nome do projeto:', 'Escolher… Nenhuma pasta ou ficheiro escolhido']);
    assert.equal(await hint(page), 'Importe um projeto Silinx completo a partir da sua pasta (a pasta com o ficheiro silinx.json), ou de um .zip dessa pasta (p. ex. um exportado com Ficheiro ▸ Exportar Projeto (.zip)…): escolha um deles, ou largue-o na linha Projeto. A sua pasta de compilação (build) e os ficheiros ocultos não são importados.');
    assert.deepEqual(await menuItems(page), ['Pasta…', 'Ficheiro .zip…']);
    await page.click('.dlg-overlay input[data-field=software-xilinx]');
    assert.deepEqual(await menuItems(page), ['Pasta…', 'Ficheiro(s) .zip / .xise…']);
    await page.key('Escape');
    assert.match(await hint(page), /^Importe um projeto ISE a partir da sua pasta .*: escolha um deles, ou largue-o na linha Projeto\. /);
    await dropFolder(page, 'dropped-lab', files);
    await picked(page, `dropped-lab — ${files.length} ficheiro(s)`);
    await page.waitFor(() => document.querySelector('.dlg-overlay input[data-field=software-silinx]').checked, [], { what: 'Silinx preselected' });
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

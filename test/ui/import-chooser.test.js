// UI: Import Project…'s one Project: row (#8837): one Choose… button, its menu the folder's picker (Folder…) or the
// files' (.zip / .xise file(s)…), what was chosen shown beside it and the project's name made from it; the row a drop
// target for a folder (read through its entries) or a .zip. No Software: row: the format found and said (a silinx.json
// taken over a .xise, and said), a project Silinx does not read (AMD Vivado's), two ISE projects side by side refused, in
// the console too, Import disabled. A folder and a .zip chosen, a folder and a .zip dropped, each imported, no warning;
// in Portuguese.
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
// the window's grid: its labels, and the Project: row's text (Choose… and what was chosen)
const rows = (page) => page.eval(() => {
  const grid = document.querySelector('.dlg-overlay .form-grid');
  return [...grid.querySelectorAll(':scope > label')].map((l) => l.textContent).concat(grid.querySelector('[data-field=project]').innerText.replace(/\s+/g, ' ').trim());
});
const picked = (page, text) => page.waitFor((t) => document.querySelector('.dlg-overlay .chooser-picked')?.innerText.replace(/\s+/g, ' ').trim() === t, [text], { what: `'${text}' chosen` });
const nameIs = (page, n) => page.waitFor((v) => document.querySelector('.dlg-overlay input[type=text]').value === v, [n], { what: `the name ${n}` });
const hint = (page) => page.eval(() => document.querySelector('.dlg-overlay .dlg-body .hint').textContent);
const info = (page, text) => page.waitFor((t) => [...document.querySelectorAll('.dlg-overlay .dlg-body .hint')].at(-1).textContent === t, [text], { what: `'${text}'` });
const importOff = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].find((b) => /^Import(ar)?$/.test(b.textContent)).disabled);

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
  const dir = (n) => ({ isFile: false, isDirectory: true, name: n, kids: [], createReader() { let done = false; return { readEntries: (ok) => { const batch = done ? [] : this.kids; done = true; ok(batch); } }; } });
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
  await page.openProject('ChooseSrc');
  const dir = path.join(env.tmp, 'gates-folder');
  await fs.cp(path.join(env.server.workspace, 'ChooseSrc'), dir, { recursive: true });
  await fs.rm(path.join(dir, 'build'), { recursive: true, force: true });
  const files = await filesOf(dir);
  const zip = path.join(env.tmp, 'gates-lab.zip');
  await exportZip(page, 'silinx');
  await fs.copyFile(await waitDownload(page, 'ChooseSrc-silinx.zip'), zip);
  const zip64 = (await fs.readFile(zip)).toString('base64');

  // the rows: Project: (Choose…, nothing chosen) and the name; Choose…'s menu, each item its picker
  await openImport(page);
  assert.deepEqual(await rows(page), ['Project:', 'Project name:', 'Choose… No folder or file chosen']);
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay [data-field^=software-]').length), 0, 'no Software: row');
  assert.equal(await hint(page), 'Import a Silinx project (the folder with its silinx.json, or a .zip of it, e.g. one exported with File ▸ Export Project (.zip)…) or a Xilinx ISE project (the folder with its .xise, a .zip of it, or the .xise with its sources): choose it, or drop it on the Project row. Its format is found in its files. Build folders, ISE output files and hidden files are not imported.');
  assert.equal(await importOff(page), true, 'Import disabled: nothing chosen');
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip / .xise file(s)…']);
  assert.deepEqual(await chooseItem(page, 'Folder…'), ['folder']);
  assert.deepEqual(await menuItems(page), ['Folder…', '.zip / .xise file(s)…']);
  assert.deepEqual(await chooseItem(page, '.zip / .xise file(s)…'), ['file']);
  assert.deepEqual(await page.eval((s) => [document.querySelector(s).accept, document.querySelector(s).multiple], FILE), ['.zip,.xise,.v,.vhd,.vhdl,.ucf,.pcf,.lpf,.cst', true]);

  // a folder chosen: its name and count shown, the name made from it; then the .zip: the folder's choice replaced
  await setFolder(page, dir);
  await page.waitFor(() => document.querySelector('.dlg-overlay input[data-field=folder]').files.length > 0, [], { what: 'the folder\'s files' });
  const count = await page.eval(() => document.querySelector('.dlg-overlay input[data-field=folder]').files.length);
  await picked(page, `gates-folder — ${count} file(s)`);
  await info(page, 'Silinx project: silinx.json');
  await nameIs(page, 'gates-folder');
  await page.setFiles(FILE, [zip]);
  await picked(page, 'gates-lab.zip');
  await info(page, 'Silinx project: silinx.json');
  await nameIs(page, 'gates-folder');   // (a name there kept)
  await page.fill('.dlg-overlay input[type=text]', '');
  await page.setFiles(FILE, [zip]);
  await nameIs(page, 'gates-lab');
  await imported(page, 'gates-lab');

  // a folder chosen, imported
  await openImport(page);
  await setFolder(page, dir);
  await picked(page, `gates-folder — ${count} file(s)`);
  await page.fill('.dlg-overlay input[type=text]', 'Picked');
  await imported(page, 'Picked', { name: 'gates-folder', count: files.length });

  // a folder dropped: its files read, as the picker's
  await openImport(page);
  await dropFolder(page, 'dropped-lab', files);
  await picked(page, `dropped-lab — ${files.length} file(s)`);
  await info(page, 'Silinx project: silinx.json');
  await nameIs(page, 'dropped-lab');
  await imported(page, 'dropped-lab', { name: 'dropped-lab', count: files.length });

  // a .zip dropped
  await openImport(page);
  await dropFile(page, 'zip-lab.zip', zip64);
  await picked(page, 'zip-lab.zip');
  await info(page, 'Silinx project: silinx.json');
  await nameIs(page, 'zip-lab');
  await imported(page, 'zip-lab');

  // a .xise beside the silinx.json: the Silinx project taken, and said; imported as it
  const xise = ['traffic.xise', Buffer.from('<?xml version="1.0"?><project/>').toString('base64')];
  await openImport(page);
  await dropFolder(page, 'both-lab', [...files, xise]);
  await info(page, 'Silinx project: silinx.json (silinx.json taken over traffic.xise)');
  await imported(page, 'both-lab', { name: 'both-lab', count: files.length + 1 });
  // an AMD Vivado project, two ISE projects side by side: refused, in the console too, Import disabled
  const errors = async () => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  const VIVADO = 'Silinx does not read or write an AMD Vivado project (.xpr) yet.', TWO = '2 Xilinx ISE projects side by side (a.xise, b.xise): choose one, its .xise with its sources, or a folder that holds only it.';
  await openImport(page);
  await dropFolder(page, 'viv', [['v.xpr', btoa('<Project/>')], ['top.v', btoa('module top; endmodule\n')]]);
  await info(page, VIVADO);
  assert.equal(await importOff(page), true);
  await dropFolder(page, 'two', [['a.xise', xise[1]], ['b.xise', xise[1]]]);
  await info(page, TWO);
  assert.equal(await importOff(page), true);
  assert.deepEqual(await errors(), [`ERROR: Import Project: ${VIVADO}`, `ERROR: Import Project: ${TWO}`]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();

  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Importar Projeto…');
    await page.waitDialog('Importar Projeto');
    assert.deepEqual(await rows(page), ['Projeto:', 'Nome do projeto:', 'Escolher… Nenhuma pasta ou ficheiro escolhido']);
    assert.match(await hint(page), /^Importe um projeto Silinx \(a pasta com o seu silinx\.json.*: escolha-o, ou largue-o na linha Projeto\. O seu formato é reconhecido pelos seus ficheiros\. /);
    assert.deepEqual(await menuItems(page), ['Pasta…', 'Ficheiro(s) .zip / .xise…']);
    await page.key('Escape');
    await dropFolder(page, 'dropped-lab', files);
    await picked(page, `dropped-lab — ${files.length} ficheiro(s)`);
    await info(page, 'Projeto Silinx: silinx.json');
    await dropFolder(page, 'both-lab', [...files, xise]);
    await info(page, 'Projeto Silinx: silinx.json (silinx.json escolhido em vez de traffic.xise)');
    await dropFolder(page, 'two', [['a.xise', xise[1]], ['b.xise', xise[1]]]);
    await info(page, '2 projetos Xilinx ISE lado a lado (a.xise, b.xise): escolha um, o seu .xise com as suas fontes, ou uma pasta só com ele.');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// UI: Import Project…, a Silinx project from its folder (#3965): the project's folder or file in one Project: row, then
// the project's name; the folder's format found and said (#8837), the folder imported as the .zip of the same project (its
// build folder and hidden files left out, no warning); a folder of no project refused; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { FOLDER, openImport, setFolder } from './zip-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the window's fields: their labels, the fields shown (the Project: row's chooser, #8837)
const rows = (page) => page.eval(() => {
  const grid = document.querySelector('.dlg-overlay .form-grid');
  return [...grid.querySelectorAll(':scope > label')].filter((l) => !l.hidden).map((l) => l.textContent)
    .concat([...grid.querySelectorAll(':scope > *:not(label)')].filter((i) => !i.hidden).map((i) => i.dataset.field || i.type));
});
const info = (page, text) => page.waitFor((t) => [...document.querySelectorAll('.dlg-overlay .dlg-body .hint')].at(-1).textContent === t, [text], { what: `'${text}'` });
const hint = (page) => page.eval(() => document.querySelector('.dlg-overlay .dlg-body .hint').textContent);
const HINT = 'Import a Silinx project (the folder with its silinx.json, or a .zip of it, e.g. one exported with File ▸ Export Project (.zip)…) or a Xilinx ISE project (the folder with its .xise, a .zip of it, or the .xise with its sources): choose it, or drop it on the Project row. Its format is found in its files. Build folders, ISE output files and hidden files are not imported.';
const NONE = 'No project found: Silinx looks for silinx.json (Silinx), a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus).';

uiTest('#3965 #8837 Import Project…: a Silinx project from its folder, its format found; a folder of no project refused; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'FolderSrc', template: 'gates-fpga', board: 'basys2' });
  const src = await env.server.api('GET', '/api/projects/FolderSrc');
  // the project's folder on the disk, with Silinx's outputs and hidden files besides
  const dir = path.join(env.tmp, 'gates-folder');
  await fs.cp(path.join(env.server.workspace, 'FolderSrc'), dir, { recursive: true });
  await fs.mkdir(path.join(dir, 'build'), { recursive: true });
  await fs.writeFile(path.join(dir, 'build', 'top.bit'), 'bits');
  await fs.writeFile(path.join(dir, '.DS_Store'), 'x');
  // (the files the browser's picker gives: its files, silinx.json, build/top.bit and .DS_Store; WebKit's leaves the
  // hidden ones out itself)
  const taken = src.fileTree.length + 1;
  let count;
  const none = path.join(env.tmp, 'no-project');
  await fs.mkdir(none, { recursive: true });
  await fs.writeFile(path.join(none, 'notes.txt'), 'notes\n');

  await openImport(page);
  assert.deepEqual(await rows(page), ['Project:', 'Project name:', 'project', 'text']);
  assert.equal(await hint(page), HINT);
  // the Silinx project's folder: found and said, the name its folder's; a folder of no project, refused
  await setFolder(page, dir);
  // (Chrome reads the folder after the change event: its files in a moment)
  await page.waitFor((s) => document.querySelector(s).files.length > 0, [FOLDER], { what: 'the folder\'s files' });
  count = await page.eval((s) => document.querySelector(s).files.length, FOLDER);
  assert.ok(count === taken + 2 || count === taken + 1, `${count} file(s) picked`);
  await info(page, 'Silinx project: silinx.json');
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay input[type=text]').value), 'gates-folder', 'name suggested from the folder');
  await setFolder(page, none);
  await info(page, NONE);
  await setFolder(page, dir);
  await info(page, 'Silinx project: silinx.json');
  await page.fill('.dlg-overlay input[type=text]', 'FromFolder');
  await page.dialogButton('Import');
  await page.waitFor(() => window.Silinx.project?.name === 'FromFolder' && document.querySelector('#hier .row'), [], { what: 'the imported project open', timeout: 30000 });   // (an import, slow on CI, #4462)
  await page.waitConsole(/Imported Silinx project 'FromFolder' \(\d+ source file\(s\)(, \d+ other file\(s\))?\)\./);
  const text = await page.consoleText();
  assert.ok(text.includes(`Importing folder 'gates-folder': ${taken} file(s), ${count - taken} build/hidden file(s) skipped.`), text);
  // (the folder of no project: its refusal, the one error)
  assert.deepEqual(text.split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), [`ERROR: Import Project: ${NONE}`]);
  const got = await env.server.api('GET', '/api/projects/FromFolder');
  assert.deepEqual([got.fileTree, got.top, got.board], [src.fileTree, src.top, src.board]);

  // in Portuguese
  await openImport(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitDialog('Importar Projeto');
    assert.deepEqual(await rows(page), ['Projeto:', 'Nome do projeto:', 'project', 'text']);
    assert.equal(await hint(page), 'Importe um projeto Silinx (a pasta com o seu silinx.json, ou um .zip dela, p. ex. um exportado com Ficheiro ▸ Exportar Projeto (.zip)…) ou um projeto Xilinx ISE (a pasta com o seu .xise, um .zip dela, ou o .xise com as suas fontes): escolha-o, ou largue-o na linha Projeto. O seu formato é reconhecido pelos seus ficheiros. As pastas de compilação, os ficheiros gerados pelo ISE e os ficheiros ocultos não são importados.');
    await setFolder(page, none);
    await info(page, 'Nenhum projeto encontrado: o Silinx procura um silinx.json (Silinx), um .xise (Xilinx ISE), um .xpr (AMD Vivado), um .qpf ou .qsf (Intel Quartus).');
    await setFolder(page, dir);
    await info(page, 'Projeto Silinx: silinx.json');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

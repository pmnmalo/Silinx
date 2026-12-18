// UI: the application's Open Project changes its workspace folder (#8876, web/js/open-project-place.js,
// web/js/server-folder-picker.js): Workspace Folder's Change Folder…, a folder of the server's disk picked in its folder
// browser (Up, a folder's row, a path typed and gone to with Enter, Enter again choosing it), the open project closed
// first, the folder kept in config.json, the table listing the new folder's projects; a folder the server refuses (the
// home folder itself) said in the console (an ERROR line); in Portuguese; no warnings. The server keeps its folder in config.json here
// (test/ui/serve.js, SILINX_UI_CHOSEN_WORKSPACE): with SILINX_WORKSPACE there is no Change Folder… (open-project-place.test.js).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => {
  process.env.SILINX_UI_CHOSEN_WORKSPACE = '1';
  try { env = await setupUi(); } finally { delete process.env.SILINX_UI_CHOSEN_WORKSPACE; }
});
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
const place = (page) => page.eval(() => { const b = document.querySelector('.dlg-overlay .open-project-place'); return b && { texts: [...b.children].map((e) => e.textContent), buttons: [...b.querySelectorAll('button')].map((e) => e.textContent) }; });
const listed = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay table.grid tr')].slice(1).map((r) => r.children[0]?.textContent));
const picker = (page) => page.eval(() => {
  const d = document.querySelector('.server-folder-picker');
  return d && { path: d.querySelector('.sfp-path').value, rows: [...d.querySelectorAll('.sfp-row, .sfp-empty')].map((r) => r.textContent),
    bar: [...d.querySelectorAll('.sfp-bar button')].map((b) => b.textContent), buttons: [...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent) };
});
// (the folder listed, not only typed in the field)
const atFolder = (page, p) => page.waitFor((x) => document.querySelector('.server-folder-picker .sfp-list')?.dataset.path === x, [p], { what: `the folder browser at ${p}` });
const consoleLines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));

uiTest('#8876 the application\'s Open Project: Change Folder…, a folder of the server\'s disk picked, the open project closed, the new folder\'s projects listed', E, async (page) => {
  const tmp = fs.realpathSync(env.tmp), ws = fs.realpathSync(env.server.workspace), home = path.join(tmp, 'home'), other = path.join(home, 'Other');
  fs.mkdirSync(other);
  await makeProject(env, { name: 'WsFirst', template: 'gates-fpga' });
  await page.openProject('WsFirst');   // (the start-up's lines cleared: a computer with no programmer warns of it, #6940)
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .open-project-place .opp-choose'), [], { what: 'Change Folder…' });
  assert.deepEqual(await place(page), { texts: [`Workspace Folder:${ws}Change Folder…`, 'The projects are kept in the workspace folder on the disk.'], buttons: ['Change Folder…'] });
  assert.deepEqual(await listed(page), ['WsFirst']);
  // the folder browser: at the workspace folder; Up, then a folder's row
  await page.click('.dlg-overlay .opp-choose');
  await page.waitDialog('Change Workspace Folder');
  await atFolder(page, ws);
  assert.deepEqual((await picker(page)).bar.concat((await picker(page)).buttons), ['Up', 'Home', 'Choose This Folder', 'Cancel']);
  assert.deepEqual((await picker(page)).rows, ['📁 WsFirst']);
  await page.click('.server-folder-picker .sfp-up');
  await atFolder(page, tmp);
  assert.ok((await picker(page)).rows.includes('📁 home') && (await picker(page)).rows.includes('📁 workspace'), JSON.stringify(await picker(page)));
  await page.click('.server-folder-picker .sfp-row', { text: '📁 home' });
  await atFolder(page, home);
  assert.deepEqual((await picker(page)).rows, ['📁 Other']);
  // (the home folder itself: refused by the server, said in the console; the folder kept)
  await page.dialogButton('Choose This Folder');
  await page.waitConsole(/is the home folder itself/);
  assert.deepEqual(await consoleLines(page, /home folder/), [`ERROR: Change Workspace Folder: '${home}' is the home folder itself: choose a folder inside it`]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.server.configDir, 'config.json'), 'utf8')).workspace, ws, 'unchanged');
  // a path typed: Enter goes to it, Enter again chooses it
  await page.waitDialog('Open Project');
  await page.click('.dlg-overlay .opp-choose');
  await page.waitDialog('Change Workspace Folder');
  await atFolder(page, ws);
  await page.fill('.server-folder-picker .sfp-path', other);
  await page.key('Enter');
  await atFolder(page, other);
  assert.deepEqual((await picker(page)).rows, ['No folders in it.']);
  await page.key('Enter');
  await page.waitConsole(/Projects are now kept in the folder '.*Other' on the disk\./);
  assert.ok((await page.consoleText()).includes(`Projects are now kept in the folder '${other}' on the disk.`));
  assert.equal(await page.eval(() => window.SilinxApp.S.project), null, 'the open project closed');
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.server.configDir, 'config.json'), 'utf8')).workspace, other, 'kept in config.json');
  await page.waitFor((o) => document.querySelector('.dlg-overlay .open-project-place .opp-folder')?.textContent === o, [other], { what: 'the new folder' });
  assert.deepEqual(await listed(page), [], 'the new folder\'s projects');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // (a project made now is the new folder's)
  await makeProject(env, { name: 'WsSecond', template: 'gates-fpga' });
  assert.ok(fs.existsSync(path.join(other, 'WsSecond', 'silinx.json')));
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay table.grid tr').length > 1, [], { what: 'the list' });
  assert.deepEqual(await listed(page), ['WsSecond']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await noWarnings(page);
});

uiTest('#8876 Change Folder… and its folder browser in Portuguese', E, async (page) => {
  const home = path.join(fs.realpathSync(env.tmp), 'home'), other = path.join(home, 'Other');
  // (a project opened first: the start-up's lines cleared, as open-project-place.test.js does; a computer with no
  // programmer warns of it at start-up, #6940)
  await makeProject(env, { name: 'WsPt', template: 'gates-fpga' });
  await page.openProject('WsPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('File', 'Open Project…');
    await page.waitDialog('Abrir Projeto');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .open-project-place .opp-choose'), [], { what: 'Mudar de Pasta…' });
    assert.deepEqual(await place(page), { texts: [`Pasta de Trabalho:${other}Mudar de Pasta…`, 'Os projetos ficam na pasta de trabalho no disco.'], buttons: ['Mudar de Pasta…'] });
    await page.click('.dlg-overlay .opp-choose');
    await page.waitDialog('Mudar a Pasta de Trabalho');
    await atFolder(page, other);
    assert.deepEqual(await picker(page), { path: other, rows: ['📁 WsPt', '📁 WsSecond'], bar: ['Acima', 'Início'], buttons: ['Escolher Esta Pasta', 'Cancelar'] });
    assert.equal(await page.eval(() => document.querySelector('.server-folder-picker .hint').textContent), 'Os projetos ficam como pastas na pasta escolhida.');
    await page.click('.server-folder-picker .sfp-home');
    await atFolder(page, home);
    await page.dialogButton('Escolher Esta Pasta');
    await page.waitConsole(/é a própria pasta pessoal/);
    assert.deepEqual(await consoleLines(page, /pasta pessoal/), [`ERROR: Mudar a Pasta de Trabalho: '${home}' é a própria pasta pessoal: escolha uma pasta dentro dela`]);
    await page.waitDialog('Abrir Projeto');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await noWarnings(page);
});

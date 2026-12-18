// UI: the application's Start page changes its workspace folder (#8876, web/js/server-folder-picker.js; in Open Project
// before #8918): Where Projects Are Kept's Change Folder…, a folder of the server's disk picked in its folder browser (Up,
// a folder's row, a path typed and gone to with Enter, Enter again choosing it), the folder kept in config.json, the box
// showing it and Open Project listing its projects, the open project closed first; a folder the server refuses (the home folder itself) said in the
// console (an ERROR line); Open Project with no Change Folder…; in Portuguese; no warnings. The server keeps its folder in
// config.json here (test/ui/serve.js, SILINX_UI_CHOSEN_WORKSPACE): with SILINX_WORKSPACE there is no Change Folder…
// (test/ui/projects.test.js).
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
// the Start page's Where Projects Are Kept (#8918)
const box = (page) => page.eval(() => { const b = document.querySelector('#start-page .start-storage'); return b && { entries: [...b.querySelectorAll('.entry')].map((e) => e.textContent), links: [...b.querySelectorAll('a')].map((e) => e.textContent) }; });
// (the Start tab, the project left open: Change Folder… closes it first)
const toStart = async (page) => {
  await page.leftTab('start');
  await page.waitFor(() => !document.querySelector('.left-page[data-page=start]').hidden && !!document.querySelector('#start-page .start-change-folder a'), [], { what: 'the Start page\'s Change Folder…' });
};
const listed = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay table.grid tr')].slice(1).map((r) => r.children[0]?.textContent));
const picker = (page) => page.eval(() => {
  const d = document.querySelector('.server-folder-picker');
  return d && { path: d.querySelector('.sfp-path').value, rows: [...d.querySelectorAll('.sfp-row, .sfp-empty')].map((r) => r.textContent),
    bar: [...d.querySelectorAll('.sfp-bar button')].map((b) => b.textContent), buttons: [...d.querySelectorAll('.dlg-buttons .btn')].map((b) => b.textContent) };
});
// (the folder listed, not only typed in the field)
const atFolder = (page, p) => page.waitFor((x) => document.querySelector('.server-folder-picker .sfp-list')?.dataset.path === x, [p], { what: `the folder browser at ${p}` });
const consoleLines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));

uiTest('#8876 #8918 the application\'s Start page: Change Folder…, a folder of the server\'s disk picked, the new folder\'s projects listed; Open Project without it', E, async (page) => {
  const tmp = fs.realpathSync(env.tmp), ws = fs.realpathSync(env.server.workspace), home = path.join(tmp, 'home'), other = path.join(home, 'Other');
  fs.mkdirSync(other);
  await makeProject(env, { name: 'WsFirst', template: 'gates-fpga' });
  await page.openProject('WsFirst');   // (the start-up's lines cleared: a computer with no programmer warns of it, #6940)
  await toStart(page);
  assert.deepEqual(await box(page), { entries: ['In the workspace folder on the disk:', ws, 'Change Folder…'], links: ['Change Folder…'] });
  // (Open Project: no place of its own, #8918)
  await page.menu('File', 'Open Project…');
  await page.waitDialog('Open Project');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay table.grid tr').length > 1, [], { what: 'the list' });
  assert.deepEqual(await page.eval(() => [!!document.querySelector('.dlg-overlay .open-project-place'), document.querySelectorAll('.dlg-overlay .dlg-body button').length]), [false, 0]);
  assert.deepEqual(await listed(page), ['WsFirst']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the folder browser: at the workspace folder; Up, then a folder's row
  await page.click('#start-page .start-change-folder a');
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
  assert.deepEqual((await box(page)).entries[1], ws);
  // (the open project closed first, before the server's answer, as any change of the storage closes it)
  assert.equal(await page.eval(() => window.SilinxApp.S.project), null);
  // a path typed: Enter goes to it, Enter again chooses it (the project opened again: closed by the change)
  await page.waitNoDialog();
  await page.openProject('WsFirst');
  await toStart(page);
  await page.click('#start-page .start-change-folder a');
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
  // (the box shows the new folder, no recent project of the old one)
  await page.waitFor((o) => document.querySelector('#start-page .start-storage .start-folder')?.textContent === o, [other], { what: 'the new folder' });
  assert.equal(await page.eval(() => document.querySelector('#start-page .entry[data-recent="WsFirst"]')), null);
  // (a project made now is the new folder's, Open Project lists it)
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

uiTest('#8876 #8918 the Start page\'s Change Folder… and its folder browser in Portuguese', E, async (page) => {
  const home = path.join(fs.realpathSync(env.tmp), 'home'), other = path.join(home, 'Other');
  // (a project opened first: the start-up's lines cleared; a computer with no programmer warns of it at start-up, #6940)
  await makeProject(env, { name: 'WsPt', template: 'gates-fpga' });
  await page.openProject('WsPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await toStart(page);
    await page.waitFor(() => document.querySelector('#start-page .start-storage h3')?.textContent === 'Onde Ficam os Projetos', [], { what: 'Portuguese' });
    assert.deepEqual(await box(page), { entries: ['Na pasta de trabalho no disco:', other, 'Mudar de Pasta…'], links: ['Mudar de Pasta…'] });
    await page.click('#start-page .start-change-folder a');
    await page.waitDialog('Mudar a Pasta de Trabalho');
    await atFolder(page, other);
    assert.deepEqual(await picker(page), { path: other, rows: ['📁 WsPt', '📁 WsSecond'], bar: ['Acima', 'Início'], buttons: ['Escolher Esta Pasta', 'Cancelar'] });
    assert.equal(await page.eval(() => document.querySelector('.server-folder-picker .hint').textContent), 'Os projetos ficam como pastas na pasta escolhida.');
    await page.click('.server-folder-picker .sfp-home');
    await atFolder(page, home);
    await page.dialogButton('Escolher Esta Pasta');
    await page.waitConsole(/é a própria pasta pessoal/);
    assert.deepEqual(await consoleLines(page, /pasta pessoal/), [`ERROR: Mudar a Pasta de Trabalho: '${home}' é a própria pasta pessoal: escolha uma pasta dentro dela`]);
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  await noWarnings(page);
});

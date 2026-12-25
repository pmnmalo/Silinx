// UI (#8840): navigation and the hierarchy. The main toolbar's project buttons, New Project, Open Project, Import Project,
// Export Project, Close Project, then Print (no Share Project button: File ▸ Share Project…), Export and Close off with no
// project; the Start page's Project Commands ending with Close Project, off with no project; the document brought to the
// front choosing the side panel's tab (web/js/tasks.js pageOfDoc): a design source Design, a test bench Simulation, the Design
// Summary Implementation, and Design again; none from the Files tab; no Start tab with a project (#8871, #8874). In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input [3:0] sw, output [3:0] led);\n  assign led = sw;\nendmodule\n';
const TB = 'module tb_top;\n  reg [3:0] sw = 0; wire [3:0] led;\n  top uut(.sw(sw), .led(led));\n  initial #100 $finish;\nendmodule\n';

// the main toolbar's buttons up to its first separator: { cmd, title, disabled }
const projectButtons = (page) => page.eval(() => {
  const out = [];
  for (const el of document.getElementById('toolbar').children) {
    if (el.classList.contains('tb-sep')) break;
    if (el.classList.contains('tb-btn') && el.getClientRects().length) out.push({ cmd: el.dataset.cmd, title: el.title, disabled: el.disabled });
  }
  return out;
});
// the Start page's Project Commands: their labels, the ones off (no project)
const startCommands = (page) => page.eval(() => {
  const box = [...document.querySelectorAll('#start-page .start-box')].find((b) => b.querySelector('h3')?.textContent && b.querySelector('.entry'));
  const off = !document.getElementById('start-page').hasAttribute('data-project');
  return [...box.querySelectorAll('.entry')].map((e) => `${e.querySelector('a').textContent}${off && e.classList.contains('start-export') ? ' (off)' : ''}`);
});
const leftPage = (page) => page.eval(() => document.getElementById('left')?.dataset.page);
async function front(page, fn, page2, what) {
  await page.eval(fn);
  await page.waitFor((p) => document.getElementById('left')?.dataset.page === p, [page2], { what });
}
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
}

uiTest('#8840 #8874 the main toolbar\'s project buttons (Import, Export, no Share), off with no project; the Start page with no Export nor Close Project; in Portuguese', E, async (page) => {
  await page.eval(() => window.SilinxApp.closeProject?.());
  await page.waitFor(() => !window.Silinx.project && document.querySelector('#toolbar .tb-btn[data-cmd=exportProject]')?.disabled, [], { what: 'no project' });
  const NONE = [
    { cmd: 'newProject', title: 'New Project', disabled: false }, { cmd: 'open', title: 'Open Project', disabled: false },
    { cmd: 'importProject', title: 'Import Project', disabled: false }, { cmd: 'exportProject', title: 'Export Project', disabled: true },
    { cmd: 'closeProject', title: 'Close Project', disabled: true }, { cmd: 'print', title: 'Print', disabled: true },
  ];
  assert.deepEqual(await projectButtons(page), NONE);
  assert.equal(await page.eval(() => document.querySelector('#toolbar .tb-btn[data-cmd=share]')), null, 'no Share Project button');
  await page.leftTab('start');
  assert.deepEqual(await startCommands(page), ['New Project…', 'Open Project…', 'Import Project…']);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#toolbar .tb-btn[data-cmd=importProject]')?.title === 'Importar Projeto', [], { what: 'Portuguese' });
  assert.deepEqual((await projectButtons(page)).map((b) => b.title), ['Novo Projeto', 'Abrir Projeto', 'Importar Projeto', 'Exportar Projeto', 'Fechar Projeto', 'Imprimir']);
  await page.eval(async () => { window.SilinxApp.showLeftPage('start'); await window.SilinxApp.renderStartPage(); });
  assert.deepEqual(await startCommands(page), ['Novo Projeto…', 'Abrir Projeto…', 'Importar Projeto…']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // a project open: Export and Close on, the toolbar's Close Project closes it
  await makeProject(env, { name: 'NavOn', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP } });
  await page.openProject('NavOn');
  await page.waitFor(() => !document.querySelector('#toolbar .tb-btn[data-cmd=exportProject]').disabled && !document.querySelector('#toolbar .tb-btn[data-cmd=closeProject]').disabled, [], { what: 'Export and Close on' });
  // (no Start tab with a project open, #8874: Close Project the toolbar's and the File menu's; the Start page back)
  assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab[data-page=start]').getClientRects().length), 0);
  await page.click('#toolbar .tb-btn[data-cmd=closeProject]');
  await page.waitFor(() => !window.Silinx.project && !document.querySelector('.left-page[data-page=start]').hidden, [], { what: 'the project closed, the Start page back' });
  await noWarnings(page);
});

uiTest('#8840 the document brought to the front chooses the tab: a design source Design, the test bench Simulation, the Design Summary Implementation; none from Files', E, async (page) => {
  await makeProject(env, { name: 'NavTabs', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP, 'sim/tb_top.v': TB }, roles: { 'sim/tb_top.v': 'sim' } });
  await page.openProject('NavTabs');
  await page.showSide();
  const open = (p) => page.eval((x) => window.SilinxApp.openFile(x), p);
  const activate = (id) => page.eval((x) => window.SilinxApp.activateDoc(window.Silinx.docs.find((d) => d.id === x)), id);
  await open('basys2/src/top.v');
  assert.equal(await leftPage(page), 'design');
  await open('sim/tb_top.v');
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'sim', [], { what: 'the test bench: Simulation' });
  await front(page, () => window.SilinxApp.openSummary(), 'impl', 'the Design Summary: Implementation');
  const ids = await page.eval(() => window.Silinx.docs.map((d) => d.id));
  const top = ids.find((id) => /src\/top\.v$/.test(id)), tb = ids.find((id) => /tb_top\.v$/.test(id));
  assert.ok(top && tb, JSON.stringify(ids));
  await activate(top);
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'design', [], { what: 'the design source: Design' });
  await activate(tb);
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'sim', [], { what: 'the test bench again: Simulation' });
  // on the Files tab the tab stays, whatever comes to the front
  await page.leftTab('files');
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'files', [], { what: 'Files' });
  await activate(top);
  await activate(ids.find((id) => /^summary/.test(id)));
  await activate(tb);
  assert.equal(await leftPage(page), 'files');
  await noWarnings(page);
});

// #8871, #8874: with a project open there is no Start tab (#8874): the Start page asked for gives the Design page, and
// a document's tab chosen from there brings its own tab forward, as from Design, Simulation or Implementation
uiTest('#8871 #8874 a project open: the Start page asked for is the Design page; the document brought to the front chooses the tab: a design source Design, a test bench Simulation, the Design Summary Implementation', E, async (page) => {
  await makeProject(env, { name: 'NavStart', board: 'basys2', top: 'top', files: { 'basys2/src/top.v': TOP, 'sim/tb_top.v': TB }, roles: { 'sim/tb_top.v': 'sim' } });
  await page.openProject('NavStart');
  await page.showSide();
  const open = (p) => page.eval((x) => window.SilinxApp.openFile(x), p);
  const activate = (id) => page.eval((x) => window.SilinxApp.activateDoc(window.Silinx.docs.find((d) => d.id === x)), id);
  await open('basys2/src/top.v');
  await open('sim/tb_top.v');
  await front(page, () => window.SilinxApp.openSummary(), 'impl', 'the Design Summary: Implementation');
  const ids = await page.eval(() => window.Silinx.docs.map((d) => d.id));
  const top = ids.find((id) => /src\/top\.v$/.test(id)), tb = ids.find((id) => /tb_top\.v$/.test(id)), sum = ids.find((id) => /^summary/.test(id));
  assert.ok(top && tb && sum, JSON.stringify(ids));
  const start = async () => {
    assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab[data-page=start]').getClientRects().length), 0, 'no Start tab');
    await page.eval(() => window.SilinxApp.showLeftPage('start'));
    assert.equal(await leftPage(page), 'design', 'the Start page asked for: the Design page');
  };
  await start();
  await activate(top);
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'design', [], { what: 'the design source: Design' });
  await start();
  await activate(tb);
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'sim', [], { what: 'the test bench: Simulation' });
  await start();
  await activate(sum);
  await page.waitFor(() => document.getElementById('left')?.dataset.page === 'impl', [], { what: 'the Design Summary: Implementation' });
  await noWarnings(page);
});

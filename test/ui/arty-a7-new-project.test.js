// UI: the Digilent Arty A7 in the New Project wizard (#6635): among the boards, marked experimental as the 7-series'; chosen,
// its -35's XC7A35T in its CSG324; its -100 the XC7A100T, the board kept; the project made on it, its constraints an XDC;
// in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the wizard's fields by their labels (English or Portuguese): the board and the device; board, part: a value to choose first
const fields = (page, { board = null, part = null, L }) => page.eval((board, part, L) => {
  const sel = l => [...document.querySelectorAll('.dlg-overlay label')].find(x => x.textContent === l)?.nextElementSibling;
  const set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change')); };
  if (board) set(sel(L.board), board);
  if (part) set(sel(L.device), part);
  return { boards: [...sel(L.board).options].map(o => o.textContent), board: sel(L.board).value, part: sel(L.device).value, pkg: sel(L.pkg).value, speed: sel(L.speed).value };
}, board, part, L);
const EN = { board: 'Evaluation Development Board:', device: 'Device:', pkg: 'Package:', speed: 'Speed:' };
const PT = { board: 'Placa de Desenvolvimento:', device: 'Dispositivo:', pkg: 'Encapsulamento:', speed: 'Velocidade:' };

uiTest('#6635 New Project: the Arty A7 among the boards, experimental; its -35 (XC7A35T, CSG324), its -100 (XC7A100T); the project its board\'s, its constraints an XDC', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'ArtyA7New');
  const a = await fields(page, { board: 'arty-a7', L: EN });
  // (after the Nexys A7, before the Arty S7: the 7-series' Digilent boards, and TUL's PYNQ-Z2, #4692)
  assert.deepEqual(a.boards.filter(b => /^(Digilent|TUL) .*experimental/.test(b)), ['Digilent Basys 3 (experimental)', 'Digilent Nexys A7 (experimental)', 'Digilent Arty A7 (experimental)', 'Digilent Cmod A7 (experimental)', 'Digilent Arty S7 (experimental)', 'Digilent Zybo Z7 (experimental)', 'Digilent Arty Z7 (experimental)', 'Digilent PYNQ-Z1 (experimental)', 'TUL PYNQ-Z2 (experimental)', 'Digilent Cora Z7 (experimental)']);
  assert.deepEqual([a.board, a.part, a.pkg, a.speed], ['arty-a7', 'xc7a35t', 'csg324', '-1']);
  // its -100: the XC7A100T, the board kept
  const c = await fields(page, { part: 'xc7a100t', L: EN });
  assert.deepEqual([c.board, c.part, c.pkg], ['arty-a7', 'xc7a100t', 'csg324']);
  await page.dialogButton('Next >');
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Project Summary');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'ArtyA7New', [], { what: 'project ArtyA7New open' });
  const pj = await page.eval(() => window.Silinx.project);
  assert.deepEqual([pj.board, pj.device, pj.constraints], ['arty-a7', { family: 'artix7', part: 'xc7a100t', package: 'csg324', speed: '-1' }, 'arty_a7/constraints/top.xdc']);
  assert.deepEqual((await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l)), []);
});

uiTest('#6635 in Portuguese: the Arty A7 in the New Project wizard, marked experimental, its XC7A35T', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.menu('Ficheiro', 'Novo Projeto…');
    await page.waitDialog('Assistente de Novo Projeto');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto');
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'ArtyA7Pt');
    const a = await fields(page, { board: 'arty-a7', L: PT });
    assert.ok(a.boards.includes('Digilent Arty A7 (experimental)'), String(a.boards));
    assert.deepEqual([a.part, a.pkg], ['xc7a35t', 'csg324']);
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'the summary' });
    await page.dialogButton('Concluir');
    await page.waitNoDialog();
    await page.waitFor(() => window.Silinx.project?.name === 'ArtyA7Pt', [], { what: 'project ArtyA7Pt open' });
    assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.device.part]), ['arty-a7', 'xc7a35t']);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

// UI (#6678): the System editor removed, a System document of before (.sys.json) that its project's migration onto a
// bench refused (its FPGA node's board, an Arty S7, has no bench part) opens as a text file: its Design row (the
// System's, `lab [System]`) and its menu's Open, the HDL/text editor on its text, the console's one line saying why it
// is not a bench (the migration's reason), in Portuguese too; opened again, no second line. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BLINK = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity blink is port (sw : in std_logic; led : out std_logic); end blink;\narchitecture r of blink is begin led <= sw; end r;\n';
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'lab', nodes: [{ id: 'fpga', kind: 'fpga', module: 'blink', board: 'gatemate-evb-vga', interfaces: [], x: 0, y: 0 }], links: [] }, null, 2);
const LINE = 'WARNING: lab.sys.json: opened as a text file, not migrated onto a bench: fpga: its board gatemate-evb-vga has no part to place on the bench';
const PT = 'WARNING: lab.sys.json: aberto como ficheiro de texto, não migrado para uma bancada: fpga: a sua placa gatemate-evb-vga não tem peça para pôr na bancada';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l)));

uiTest('#6678 a System document its migration refused: its Design row opens it as a text file, the console says why; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysDocFile', files: { 'fpga/blink.vhd': BLINK, 'lab.sys.json': SYS } });
  const pj = await env.server.api('GET', '/api/projects/SysDocFile');
  delete pj.fileTree;
  await env.server.api('PUT', '/api/projects/SysDocFile', { ...pj, profile: 'system', board: null, constraints: null, top: null });
  await page.openProject('SysDocFile');
  await page.leftTab('design');
  // its System's row, as before the bench (the document kept: the migration refused)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [], { what: 'the System row' });
  await page.treeRow('#hier', 'lab', { exact: true, right: true });
  await page.waitForSelector('body > .menu-popup');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim())), ['Implement Bench', 'Open', 'Check Bench', 'Emulate Bench']);
  await page.click('body > .menu-popup .mi', { text: 'Open' });
  await page.waitFor(() => window.Silinx.active?.id === 'file:lab.sys.json' && window.Silinx.active.editor, [], { what: 'the text editor' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), SYS);
  await page.waitFor((l) => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.trim() === l), [LINE], { what: 'its line' });
  assert.deepEqual(await lines(page), [LINE]);
  // in Portuguese: its line drawn again
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((l) => [...document.querySelectorAll('#console-log .ln')].some((x) => x.textContent.trim() === l), [PT], { what: 'its line in Portuguese' });
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // opened again: its document in front, no second line
  await page.eval(() => window.SilinxApp.openFile('lab.sys.json'));
  assert.deepEqual(await lines(page), [LINE]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 120000 });

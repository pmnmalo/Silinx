// UI (#6678, #7925): the System editor removed, a System document of before (.sys.json) that its project's migration onto a
// bench refused (its FPGA node's board, an Arty S7, has no bench part) is a file of the project, nothing run from it (no
// System's row in the Design pane, the migration its only reader); opened from the Files view, the HDL/text editor on its
// text, the console's one line saying why it is not a bench (the migration's reason), in Portuguese too; opened again, no
// second line. No other warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BLINK = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity blink is port (sw : in std_logic; led : out std_logic); end blink;\narchitecture r of blink is begin led <= sw; end r;\n';
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'lab', nodes: [{ id: 'fpga', kind: 'fpga', module: 'blink', board: 'old-board', interfaces: [], x: 0, y: 0 }], links: [] }, null, 2);
const LINE = 'WARNING: lab.sys.json: opened as a text file, not migrated onto a bench: fpga: its board old-board has no part to place on the bench';
const PT = 'WARNING: lab.sys.json: aberto como ficheiro de texto, não migrado para uma bancada: fpga: a sua placa old-board não tem peça para pôr na bancada';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter((l) => /^(WARNING|AVISO|ERROR|ERRO)/.test(l)));

uiTest('#6678 a System document its migration refused: a file, no System run from it; opened from the Files view as a text file, the console says why; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysDocFile', files: { 'fpga/blink.vhd': BLINK, 'lab.sys.json': SYS } });
  oldSystemProject(env, 'SysDocFile');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('SysDocFile');
  await page.leftTab('design');
  // (no System read from it, #7925: no System's row, no Check Bench)
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'blink'), [], { what: 'the design' });
  assert.deepEqual(await page.eval(() => [[...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System'), [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'lab')]), [false, false]);
  // its row of the Files view: its menu's Open
  await page.leftTab('files');
  const i = await page.waitFor(() => { const r = [...document.querySelectorAll('#files-page tr')].findIndex((tr) => tr.cells[0]?.textContent === 'lab.sys.json'); return r >= 0 ? r + 1 : 0; }, [], { what: 'its row' }) - 1;
  await page.rightClick('#files-page tr', { index: i });
  await page.waitForSelector('body > .menu-popup');
  // (its menu a file's: nothing of the bench run from it, #7925)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()).filter((t) => /Bench|Try it/.test(t))), []);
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

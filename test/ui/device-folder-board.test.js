// UI (#7410, the maintainer's decision, 2026-12-05): a single device's folder renamed with its board. traffic-fpga in its
// basys2/ given the Nexys2 in Design Properties: its folder nexys2/, said in the console, its drawings' links and its bench's
// device following, the project checking as before; one Undo brings basys2/ and the Basys2 back, no empty nexys2/ left on disk (#7411). In Portuguese, its line.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const roots = (name) => fs.readdirSync(path.join(env.server.workspace, name)).filter((f) => !f.startsWith('.')).sort();
const read = (name, f) => fs.readFileSync(path.join(env.server.workspace, name, f), 'utf8');
// the board chosen in Design Properties, its OK, Update Constraints declined
async function chooseBoard(page, board, { pt = false } = {}) {
  await page.menu(pt ? 'Projeto' : 'Project', pt ? 'Propriedades do Desenho…' : 'Design Properties…');
  await page.waitDialog(pt ? 'Propriedades do Desenho' : 'Design Properties');
  await page.eval((b) => {
    const sel = [...document.querySelectorAll('.dlg-overlay select')].find((s) => [...s.options].some((o) => o.value === b));
    sel.value = b; sel.dispatchEvent(new Event('change'));
  }, board);
  await page.dialogButton('OK');
  await page.waitDialog(pt ? 'Atualizar Restrições' : 'Update Constraints');
  await page.dialogButton(pt ? 'Não' : 'No');
  await page.waitNoDialog();
}

uiTest('#7410 Design Properties: basys2/ renamed nexys2/ with its board, its links and bench following; one Undo back; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Fold7410', template: 'traffic-fpga' });
  await page.openProject('Fold7410');
  await page.waitFor(() => (window.Silinx.project.constraints || '').startsWith('basys2/'), [], { what: 'its device\'s folder' });
  assert.ok(roots('Fold7410').includes('basys2'));
  await chooseBoard(page, 'nexys2');
  await page.waitConsole(/^Its device's folder basys2\/ renamed nexys2\/ with its board\.$/m);
  assert.deepEqual(roots('Fold7410').filter((f) => /^(basys2|nexys2)$/.test(f)), ['nexys2']);
  assert.equal(JSON.parse(read('Fold7410', 'nexys2/src/traffic.fsm.json')).generatedFile, 'nexys2/src/traffic.vhd');
  const dev = JSON.parse(read('Fold7410', 'bench.circ.json')).parts.find((p) => /^fpga-/.test(p.type));
  assert.deepEqual([dev.type, dev.label], ['fpga-nexys2', 'nexys2']);
  assert.deepEqual(await page.eval(() => [window.Silinx.project.board, window.Silinx.project.constraints.split('/')[0]]), ['nexys2', 'nexys2']);
  const said = (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual(said, []);
  // one Undo: the board and the folder of before
  await page.menu('Edit', 'Undo Design Properties');
  await page.waitFor(() => window.Silinx.project.board === 'basys2', [], { what: 'the Basys2 back' });
  await page.waitFor(() => (window.Silinx.project.constraints || '').startsWith('basys2/'), [], { what: 'basys2/ back' });
  assert.deepEqual(await page.eval(async () => [...new Set((await import('/js/state-files.js')).filesState.fileTree.map((f) => f.split('/')[0]))].filter((f) => /^(basys2|nexys2)$/.test(f))), ['basys2']);
  // (on disk too: no empty folder of nexys2/ left, #7411)
  assert.deepEqual(roots('Fold7410').filter((f) => /^(basys2|nexys2)$/.test(f)), ['basys2']);
  // in Portuguese: its line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await chooseBoard(page, 'nexys2', { pt: true });
    await page.waitConsole(/^A pasta do seu dispositivo, basys2\/, mudou de nome para nexys2\/ com a sua placa\.$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

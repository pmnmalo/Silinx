// UI (#10099, #10667): the Pano Logic G1, the one FPGA board with no drawing: New Project makes an example on it, the bench
// draws its chip alone, I/O Pin Planning opens with its Board view disabled, its tip saying why, in Portuguese too. The
// board's missing parts are the only warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor', PP = '.doc:not([hidden]) .pin-planner';

uiTest('#10099 New Project on the Pano Logic G1: its chip on the bench; I/O Pin Planning without the Board view, its reason in both languages', E, async (page) => {
  await page.setViewport(1440, 900);
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Pano');
  await page.fill('.dlg-overlay .wiz-main select', 'gates-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'panologic-g1', { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-canvas [data-id=U1]`).length === 1, [ED], { what: 'the chip on the bench' });
  assert.match(await page.eval((ed) => document.querySelector(`${ed} .circ-canvas [data-id=U1]`).textContent, ED), /xc3s1600e/i);
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} .circ-board-art`).length, ED), 0, 'no board drawn');
  await page.menu('Tools', 'I/O Pin Planning');
  await page.waitFor((p) => window.Silinx.active?.id === 'pins' && !!document.querySelector(`${p} .pp-table tr`), [PP], { what: 'the planner' });
  const views = () => page.eval((p) => [...document.querySelectorAll(`${p} .pp-bar .pp-view`)].map((b) => [b.dataset.view, b.disabled, b.dataset.view === 'board' ? b.title : '']), PP);
  assert.deepEqual(await views(), [['table', false, ''], ['board', true, 'Silinx has no drawing of this board yet'], ['text', false, '']]);
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('pt')));
  await page.waitFor(() => document.documentElement.lang === 'pt');
  assert.equal((await views())[1][2], 'O Silinx ainda não tem um desenho desta placa');
  await page.eval(() => import('/js/i18n.js').then((m) => m.setLanguage('en')));
  const said = (await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l));
  assert.deepEqual(said.filter((l) => !/the Pano Logic G1 has no part for /.test(l)), []);
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 180000 });

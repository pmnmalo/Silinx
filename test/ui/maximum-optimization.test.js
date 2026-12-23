// UI: Optimization Maximum in Process Properties (#9522): the fourth choice of an iCE40 project (the ECP5's and the Gowin's
// too), with what it does; saved over Speed's properties (impl.maximum), shown again, dropped by Speed; translated in
// Portuguese; a Spartan-3E project has the three alone.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = 'module top(input clk, output reg led);\n  always @(posedge clk) led <= ~led;\nendmodule\n';

// Implement Design's Process Properties: its fields (a label, or a select's options and value)
async function props(page, proc = 'Implement Design', item = 'Process Properties…') {
  await page.treeRow('#procs', proc, { right: true, exact: true });
  await page.click('body > .menu-popup .mi', { text: item });
  await page.waitForSelector('.dlg-overlay select');
  return page.eval(() => [...document.querySelectorAll('.dlg-overlay .form-grid > *')].map((e) => e.tagName === 'SELECT' ? `${[...e.options].map((o) => o.text).join('|')} = ${e.value}` : e.textContent.trim()).filter(Boolean));
}
// the implementation's processes shown (the Silinx interface's task, or ISE's view)
async function implView(page) {
  if (await page.eval(() => !!document.querySelector('#task-procs-tab:not([hidden])'))) await page.implementation();
  else await page.setView('impl');
}
const hint = (page) => page.eval(() => document.querySelector('.dlg-overlay .maximum-hint')?.textContent ?? null);
const choose = (page, v) => page.eval((x) => {
  const s = document.querySelector('.dlg-overlay .form-grid select');
  s.value = x; s.dispatchEvent(new Event('change', { bubbles: true }));
}, v);

uiTest('#9522 Process Properties: Optimization Maximum on an iCE40, saved, shown again, dropped; Portuguese; none on a Spartan-3E', E, async (page) => {
  await makeProject(env, { name: 'MaxOpt', template: 'blinky-fpga', board: 'icebreaker' });
  await page.openProject('MaxOpt');
  await implView(page);
  assert.equal((await props(page))[1], 'Fast|Area|Speed|Maximum = fast');
  assert.equal(await hint(page), 'Maximum: Speed with up to 40 placements, for five minutes at most, the fastest kept; about 2 % faster than Speed.');
  await choose(page, 'maximum');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(async () => { const i = (await (await fetch('/api/projects/MaxOpt')).json()).impl; return i.maximum === true && i.optMode === 'Speed' && i.optLevel === 2; }, [], { what: 'Maximum saved' });
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('pt');
  try {
    assert.equal((await props(page, 'Implementar Projeto', 'Propriedades do Processo…'))[1], 'Rápido|Área|Velocidade|Máximo = maximum');
    assert.equal(await hint(page), 'Máximo: Velocidade com até 40 colocações, durante cinco minutos no máximo, ficando a mais rápida; cerca de 2 % mais rápido do que Velocidade.');
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await setLang('en'); }
  await props(page);
  await choose(page, 'speed');
  await page.dialogButton('OK');
  await page.waitNoDialog();
  await page.waitFor(async () => { const i = (await (await fetch('/api/projects/MaxOpt')).json()).impl; return !('maximum' in i) && i.optLevel === 2; }, [], { what: 'Maximum dropped' });

  await makeProject(env, { name: 'MaxNone', template: 'blinky-fpga', board: 'basys2' });
  await page.openProject('MaxNone');
  await implView(page);
  assert.equal((await props(page))[1], 'Fast|Area|Speed = fast');
  assert.equal(await hint(page), null);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
});

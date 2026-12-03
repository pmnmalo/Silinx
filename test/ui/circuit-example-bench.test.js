// UI: New Project's Start with Circuit from an example (#7044): the project opens on its bench, gates-circuit's its
// 74xx gate ICs, switches and LED alone; lock-circuit's (in Portuguese) its top module a chip on a breadboard with its
// clocks, buttons, switches and LEDs; each part drawn in the Circuit editor; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

// a Circuit project made from the example `ex` through New Project, its buttons' labels `t`
async function fromExample(page, name, ex, t) {
  await page.menu(t.file, t.newProject);
  await page.waitDialog(t.wizard);
  await page.click('.dlg-overlay .kind-card[data-kind=design] input');
  await page.dialogButton(t.next);
  await page.waitFor((h) => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === h, [t.create]);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.fill('.dlg-overlay .wiz-main select', ex, { index: 0 });
  await page.dialogButton(t.next);
  await page.dialogButton(t.finish);
  await page.waitNoDialog();
  await page.waitFor((n) => window.Silinx.project?.name === n && window.Silinx.active?.id?.endsWith('bench/bench.circ.json'), [name], { what: `${name} open on its bench` });
  const m = JSON.parse(await env.server.api('GET', `/api/projects/${name}/file?path=bench%2Fbench.circ.json`));
  // (every part drawn in the editor: the module's chip among them)
  await page.waitFor((n) => document.querySelectorAll('.doc.active [data-part], .doc:not([hidden]) [data-part]').length >= n, [m.parts.length - 1], { what: 'its parts drawn' });
  return m;
}
const EN = { file: 'File', newProject: 'New Project…', wizard: 'New Project Wizard', next: 'Next >', create: 'Create New Project', finish: 'Finish' };
const PT = { file: 'Ficheiro', newProject: 'Novo Projeto…', wizard: 'Assistente de Novo Projeto', next: 'Seguinte >', create: 'Criar Novo Projeto', finish: 'Concluir' };
const of = (m, type) => m.parts.filter((p) => p.type === type).map((p) => p.label);

uiTest('#7044 a Circuit project from an example: gates-circuit\'s ICs alone, lock-circuit\'s module as a chip on a breadboard, its ports on switches, buttons and LEDs', E, async (page) => {
  const g = await fromExample(page, 'GatesC', 'gates-circuit', EN);
  assert.deepEqual(['7404', '7410', '7420'].map((t) => of(g, t).length), [1, 2, 1]);
  assert.equal(g.parts.filter((p) => /^module:/.test(p.type)).length, 0, 'a circuit alone');
  assert.deepEqual(of(g, 'logic-switch'), ['sw[0]', 'sw[1]', 'sw[2]', 'sw[3]']);
  assert.deepEqual(of(g, 'led'), ['prime']);
  try {
    await lang(page, 'pt');
    const l = await fromExample(page, 'LockC', 'lock-circuit', PT);
    assert.deepEqual(of(l, 'module:safe'), ['safe']);
    assert.deepEqual(of(l, 'clock'), ['clk', 'tick']);
    assert.deepEqual(of(l, 'button'), ['rst', 'enter', 'clear']);
    assert.equal(of(l, 'led').length, 9);
  } finally {
    await lang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR|AVISO|ERRO/);
});

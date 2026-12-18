// UI: the Circuit editor's Templates… (#7056): its toolbar's button opens Insert Template, the Digital Electronic Circuit
// Wizard's setups and their parameters; a full breadboard and its supply, then a counter with its display, inserted
// below what the circuit holds, each part its own id, undone as one edit; in English and in Portuguese (Modelos…,
// Inserir Modelo). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { circuitTemplate } from '../../core/circuit-templates.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
// a template inserted through the dialog: its id, its parameters by their fields' classes, its labels `t`
async function insert(page, id, params, t) {
  await page.click('.doc.active .circ-templates-btn, .circ-templates-btn');
  await page.waitDialog(t.dialog);
  await page.fill('.dlg-overlay select.tp-template', id);
  for (const [k, v] of Object.entries(params)) await page.fill(`.dlg-overlay .tp-${k}`, v);
  await page.dialogButton(t.insert);
  await page.waitNoDialog();
}

uiTest('#7056 Templates…: a full breadboard and its supply, a counter with its display, inserted below, undone; English and Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Tpl', start: 'circuit', files: { 'src/lab.circ.json': JSON.stringify(circuitTemplate('boards', { n: 1, size: 'half' }, { name: 'lab' }), null, 2) } });
  await page.openProject('Tpl');
  await page.eval(async () => (await import('/js/drawings.js')).openCircuit('src/lab.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the circuit editor' });
  const btn = await page.eval(() => { const b = document.querySelector('.circ-templates-btn'); return [b.textContent.trim(), b.title]; });
  assert.deepEqual(btn, ['Templates…', 'Insert a typical setup: a breadboard and its supply, switches and LEDs, a display, a counter…']);
  const was = await model(page);
  await insert(page, 'boards', { size: 'full' }, { dialog: 'Insert Template', insert: 'Insert' });
  let m = await model(page);
  const added = m.parts.filter((p) => !was.parts.some((q) => q.id === p.id));
  assert.deepEqual(added.map((p) => p.type), ['supply', 'breadboard-full']);
  assert.ok(added.every((p) => p.y > Math.max(...was.parts.map((q) => q.y))), 'below');
  // (undone as one edit)
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  assert.equal((await model(page)).parts.length, was.parts.length);
  try {
    await lang(page, 'pt');
    assert.equal(await page.eval(() => document.querySelector('.circ-templates-btn').textContent.trim()), 'Modelos…');
    await insert(page, 'counter', {}, { dialog: 'Inserir Modelo', insert: 'Inserir' });
    m = await model(page);
    assert.deepEqual(['7490', '7447', 'seg7-ca', 'clock'].map((t) => m.parts.filter((p) => p.type === t).length), [1, 1, 1, 1]);
    assert.equal(new Set(m.parts.map((p) => p.id)).size, m.parts.length, 'every id its own');
  } finally {
    await lang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});

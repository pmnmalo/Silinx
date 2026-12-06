// UI (#7593, the maintainer's): the bench's row, the project's in the Design pane, names no file: its bench's file is its
// tip, as a module's row's (#7576). In a multi-device project too it has its [Add Source], as the devices' and the
// Library's rows: Add Source at the bench, its Location the bench's place (the root's src/, #7592). In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// the project's row: its label, its meta, its tip and its tags
const projectRow = (page) => page.eval(() => {
  const r = document.querySelector('#hier .row[data-key="project"]');
  return r && { label: r.querySelector('.lbl').textContent, meta: r.querySelector('.meta')?.textContent ?? null, tip: r.title, tags: [...r.querySelectorAll('.row-tag')].map((t) => [t.textContent, t.title]) };
});

uiTest('#7593 the bench\'s row: no file name, its file its tip; its [Add Source] at the bench, in a multi-device project too; Portuguese', E, async (page) => {
  // (a multi-device project: an Uno and a Basys2 on its bench)
  await makeProject(env, { name: 'BenchRow', template: 'uart-avr' });
  await page.openProject('BenchRow');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project its bench', timeout: 30000 });
  assert.deepEqual(await projectRow(page), { label: 'BenchRow', meta: null, tip: 'bench.circ.json', tags: [['Add', 'Add Source…']] });
  // its [Add Source]: New Source at the bench, its Location the root's src/
  await page.eval(() => document.querySelector('#hier .row[data-key="project"] .row-tag[data-tag=add]').click());
  await page.waitDialog('Add Source');
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid select'), [], { what: 'the File Name and Location page' });
  assert.deepEqual(await page.eval(() => { const s = document.querySelector('.dlg-overlay .form-grid select'); return [s.value, s.selectedOptions[0].parentElement.label]; }), ['src', 'Bench']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // (a single device project's: the same)
  await makeProject(env, { name: 'BenchOne', board: 'basys2' });
  await page.openProject('BenchOne');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'its project its bench' });
  assert.deepEqual(await projectRow(page), { label: 'BenchOne', meta: null, tip: 'bench.circ.json', tags: [['Add', 'Add Source…']] });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-key="project"] .row-tag')?.textContent !== 'Add', [], { what: 'its tag in Portuguese' });
    const pt = await projectRow(page);
    assert.deepEqual([pt.meta, pt.tip, pt.tags], [null, 'bench.circ.json', [['Adicionar', 'Adicionar Fonte…']]]);
    await page.eval(() => document.querySelector('#hier .row[data-key="project"] .row-tag[data-tag=add]').click());
    await page.waitDialog('Adicionar Fonte');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid select'), [], { what: 'its page' });
    assert.deepEqual(await page.eval(() => { const s = document.querySelector('.dlg-overlay .form-grid select'); return [s.value, s.selectedOptions[0].parentElement.label]; }), ['src', 'Bancada']);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

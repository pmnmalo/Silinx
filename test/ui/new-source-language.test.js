// UI (#7483, #7592): New Source asks no Language any more (#7592, the maintainer's): a device's source takes its device's
// (else the project's Preferred Language, its VHDL standard), the bench's and a Library source none of their own (a module
// there takes its device's when it is part of one); its Location, the list of the project's places, at the place of the row
// whose Add Source opened it: the device's src/, the bench's root src/, the Library's lib/. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the row `key`'s Add Source, New Source's File Name and Location page: its fields' labels and the Location chosen; cancelled
async function page1(page, key, { next = 'Next >', cancel = 'Cancel' } = {}) {
  await page.eval((k) => document.querySelector(`#hier .row[data-key="${k}"] .row-tag[data-tag=add]`).click(), key);
  await page.waitDialog();
  await page.dialogButton(next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid'), [], { what: 'the File Name and Location page' });
  const r = await page.eval(() => {
    const g = document.querySelector('.dlg-overlay .form-grid');
    return { labels: [...g.querySelectorAll('label, .lbl, span')].map((x) => x.textContent.trim()).filter((t) => /:$/.test(t)), location: g.querySelector('select').value };
  });
  await page.dialogButton(cancel);
  await page.waitNoDialog();
  return r;
}

uiTest('#7483 #7592 New Source: no Language for a device\'s, the bench\'s or a Library source; the Location the row\'s place; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NsLang', board: 'basys2', top: '' });
  await page.openProject('NsLang');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .row-tag[data-tag=add]'), [], { what: 'the device\'s Add Source' });
  const NO_LANG = ['Source type:', 'File name:', 'Location:'];
  assert.deepEqual(await page1(page, 'device'), { labels: NO_LANG, location: 'basys2/src' });
  assert.deepEqual(await page1(page, 'project'), { labels: NO_LANG, location: 'src' });
  // (a Library source: its Add Source's place lib/)
  // (not waited for: the wizard's promise is its dialog's)
  await page.eval(async () => { (await import('/js/wizards.js')).newSourceWizard({ node: 'lib' }); });
  await page.waitDialog();
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid'), [], { what: 'its page' });
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .form-grid select').value, document.querySelectorAll('.dlg-overlay .form-grid select').length]), ['lib', 1]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const PT = ['Tipo de fonte:', 'Nome do ficheiro:', 'Localização:'];
    assert.deepEqual(await page1(page, 'device', { next: 'Seguinte >', cancel: 'Cancelar' }), { labels: PT, location: 'basys2/src' });
    assert.deepEqual(await page1(page, 'project', { next: 'Seguinte >', cancel: 'Cancelar' }), { labels: PT, location: 'src' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

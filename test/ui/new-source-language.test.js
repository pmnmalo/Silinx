// UI (#7483): New Source's Language only for a device's source, its device's languages (an FPGA's: the project's
// Preferred Language, VHDL-93, VHDL-2008, Verilog); none for the bench's (the project's row's Add Source, the root's src/)
// nor for a Library source (lib/): a module there takes its device's language when it is part of one. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the row `key`'s Add Source, New Source's File Name and Location page: its fields' labels and its Language's choices; cancelled
async function page1(page, key, { next = 'Next >', cancel = 'Cancel' } = {}) {
  await page.eval((k) => document.querySelector(`#hier .row[data-key="${k}"] .row-tag[data-tag=add]`).click(), key);
  await page.waitDialog();
  await page.dialogButton(next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid'), [], { what: 'the File Name and Location page' });
  const r = await page.eval(() => {
    const g = document.querySelector('.dlg-overlay .form-grid');
    return { labels: [...g.querySelectorAll('label, .lbl, span')].map((x) => x.textContent.trim()).filter((t) => /:$/.test(t)), choices: [...g.querySelectorAll('select option')].map((o) => o.textContent) };
  });
  await page.dialogButton(cancel);
  await page.waitNoDialog();
  return r;
}

uiTest('#7483 New Source: a device\'s source its Language, its device\'s; the bench\'s and a Library source none; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NsLang', board: 'basys2', top: '' });
  await page.openProject('NsLang');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .row-tag[data-tag=add]'), [], { what: 'the device\'s Add Source' });
  const dev = await page1(page, 'device');
  assert.ok(dev.labels.includes('Language:'), dev.labels.join(', '));
  assert.equal(dev.choices.length, 4, dev.choices.join(', '));
  const bench = await page1(page, 'project');
  assert.ok(!bench.labels.includes('Language:'), bench.labels.join(', '));
  assert.deepEqual(bench.choices, []);
  // (a Library source: its Add Source's place lib/, no Language either)
  // (not waited for: the wizard's promise is its dialog's)
  await page.eval(async () => { (await import('/js/wizards.js')).newSourceWizard({ node: 'lib' }); });
  await page.waitDialog();
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .form-grid'), [], { what: 'its page' });
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .form-grid').querySelectorAll('input')[1].value, !!document.querySelector('.dlg-overlay .form-grid select')]), ['lib', false]);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    const pt = await page1(page, 'device', { next: 'Seguinte >', cancel: 'Cancelar' });
    assert.ok(pt.labels.includes('Linguagem:'), pt.labels.join(', '));
    const ptBench = await page1(page, 'project', { next: 'Seguinte >', cancel: 'Cancelar' });
    assert.ok(!ptBench.labels.includes('Linguagem:'), ptBench.labels.join(', '));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

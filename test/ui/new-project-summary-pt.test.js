// UI: New Project's last page in Portuguese (#9399): its summary, a <pre>, translated line by line, its columns kept; back in
// English, the summary as it was written.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const setLang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const lines = (page) => page.eval(() => document.querySelector('.dlg-overlay .wiz-main pre').textContent.split('\n'));

uiTest('#9399 New Project\'s summary in Portuguese, every line, in its columns; in English again as it was', E, async (page) => {
  try {
    await setLang(page, 'pt');
    await page.menu('Ficheiro', 'Novo Projeto…');
    await page.waitDialog('Assistente de Novo Projeto');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Criar Novo Projeto');
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'ResumoPt');
    await page.dialogButton('Seguinte >');
    await page.waitFor(() => /^O Project Navigator/.test(document.querySelector('.dlg-overlay .wiz-main pre')?.textContent ?? ''), [], { what: 'the summary in Portuguese' });
    const pt = await lines(page);
    assert.equal(pt[0], 'O Project Navigator vai criar um projeto novo com as especificações seguintes.');
    assert.ok(pt.includes('  Nome do Projeto: ResumoPt'), pt.join('\n'));
    assert.ok(pt.includes('  Começar com:     Dispositivo único'), pt.join('\n'));
    assert.deepEqual(pt.filter((l) => /\b(will|Project Name|Start with|Board|Family|Device|Package|Speed|Language)\b/.test(l)), []);
    await setLang(page, 'en');
    await page.waitFor(() => /^Project Navigator will/.test(document.querySelector('.dlg-overlay .wiz-main pre').textContent), [], { what: 'the summary in English' });
    const en = await lines(page);
    assert.equal(en.length, pt.length);
    assert.ok(en.includes('  Start with:   Single device'), en.join('\n'));
    await page.dialogButton('Cancel');
    await page.waitNoDialog();
  } finally { await setLang(page, 'en'); }
});

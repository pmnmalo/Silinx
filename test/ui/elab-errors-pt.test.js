// UI (#9788): an elaboration's error in Portuguese in the console's line, the Errors tab and the editor's tooltip, its
// English original in its help; back in English, the message as it was and no original.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const TOP = `library ieee;
use ieee.std_logic_1164.all;
entity top is
  port (a : in std_logic; y : out std_logic);
end top;
architecture rtl of top is
begin
  y <= a and nada;
end rtl;
`;

uiTest('#9788 an elaboration error in Portuguese, its English original in its help; in English as before', E, async (page) => {
  await makeProject(env, { name: 'ElabPt', files: { 'xc3s250e/src/top.vhd': TOP }, top: 'top' });
  await page.openProject('ElabPt');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/top.vhd'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:xc3s250e/src/top.vhd' && window.Silinx.active.editor);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const row = () => page.eval(() => document.querySelector('#console-errors .diag')?.textContent ?? '');
  await setLang('en');
  try {
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
    await page.waitConsole(/Process "Check Syntax" failed/);
    assert.match(await row(), /Line 8: 'nada' is not declared/);
    assert.equal(await page.eval(() => document.querySelector('#console-errors .diag-original')), null);

    // the dictionary comes with the language: the line, the entry and the tooltip drawn again
    await setLang('pt');
    await page.waitFor(() => /'nada' não está declarado/.test(document.querySelector('#console-errors .diag')?.textContent ?? ''), [], { what: 'the entry in Portuguese' });
    assert.match(await page.consoleText(), /Line 8: 'nada' não está declarado/);
    assert.equal(await page.eval(() => document.querySelector('#console-errors .diag-original').textContent), "Em inglês: 'nada' is not declared");
    const tip = await page.waitFor(() => {
      const d = window.Silinx.active.editor.diagnostics().find((x) => x.line === 8);
      return d && d.message;
    }, [], { what: 'the editor\'s marker' });
    assert.equal(tip, "'nada' is not declared", 'the message itself stays English (its quick fixes read it)');
    await page.waitForSelector('.doc:not([hidden]) .cm-lint-marker-error', { timeout: 8000 });
    await page.hover('#task-switch');
    await page.hover('.doc:not([hidden]) .cm-lint-marker-error');
    const shown = await page.waitFor(() => document.querySelector('.xl-lint-tip')?.textContent, [], { what: 'lint tooltip' });
    assert.match(shown, /'nada' não está declarado/);
    assert.match(shown, /Em inglês: 'nada' is not declared/);

    await setLang('en');
    await page.waitFor(() => /'nada' is not declared/.test(document.querySelector('#console-errors .diag')?.textContent ?? ''), [], { what: 'the entry in English again' });
    assert.equal(await page.eval(() => document.querySelector('#console-errors .diag-original')), null);
  } finally { await setLang('en'); }
});

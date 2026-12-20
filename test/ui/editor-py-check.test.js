// UI (#6479): a Python program checked as it is typed by MicroPython's own compiler (core/py-check.js, its WebAssembly
// port the local server serves): the example's clean; a slip's error marked on its line with its hint, gone when fixed;
// its toolbar's Check Syntax ("Analyzing Python file …", its lines exactly; Portuguese: Verificar Sintaxe). No error in
// the page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
const bar = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .btn')].filter((b) => !b.hidden).map((b) => b.textContent.trim()));
const marked = (page) => page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => `${d.severity}:${d.line}: ${d.message}`));
// (its header in English or, in Portuguese, translated, #9178)
const lastCheck = async (page) => { const t = await page.consoleText(); return t.slice(Math.max(t.lastIndexOf('Started : "Check Syntax'), t.lastIndexOf('Iniciado : "Verificar Sintaxe'))).split('\n').filter(Boolean).slice(1); };

uiTest('#6479 a Python program checked as typed by MicroPython\'s compiler: its error and hint marked, gone when fixed; Check Syntax; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'PyCheck', template: 'blinky-pico', files: { 'pico/bad.py': 'from machine import Pin\nwhile True\n    pass\n' } });
  await page.openProject('PyCheck');
  await page.showMessages();
  await open(page, 'pico/main.py');
  assert.deepEqual(await bar(page), ['Templates ▾', 'Try it', 'Check Syntax']);   // (its own Language Templates, #6532; its Try it, #6577)
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" (completed successfully|failed)[^\n]*$/);
  assert.deepEqual(await lastCheck(page), ['Analyzing Python file "pico/main.py"', 'Process "Check Syntax" completed successfully']);
  assert.deepEqual(await marked(page), []);
  // the slip: its error and hint marked as typed; fixed, gone
  await open(page, 'pico/bad.py');
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().length === 1, [], { what: 'the error\'s mark', timeout: 10000 });
  assert.deepEqual(await marked(page), ["error:2: SyntaxError: invalid syntax (a ':' missing at the end of the line?)"]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Verificar Sintaxe' });
    await page.waitConsole(/Processo "Verificar Sintaxe" falhou \(1 erro\(s\), 0 aviso\(s\)\)$/);   // (the process's result in Portuguese, #9178)
    assert.deepEqual(await lastCheck(page), ['Analyzing Python file "pico/bad.py"',
      'ERROR:MicroPython - "pico/bad.py" Line 2: SyntaxError: invalid syntax (a \':\' missing at the end of the line?)',
      'Processo "Verificar Sintaxe" falhou (1 erro(s), 0 aviso(s))']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await page.eval(() => { const v = window.Silinx.active.editor.view, at = v.state.doc.toString().indexOf('while True') + 10; v.dispatch({ changes: { from: at, insert: ':' }, userEvent: 'input' }); });
  await page.waitFor(() => window.Silinx.active.editor.diagnostics().length === 0, [], { what: 'the error gone', timeout: 10000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

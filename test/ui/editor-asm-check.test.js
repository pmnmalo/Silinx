// UI (#6465): an AVR's and a PIC24's assembly program checked as it is typed, by the assembler Build uses
// (core/asm-check.js): its errors and warnings marked on their lines; its toolbar's Check Syntax ("Analyzing AVR assembly
// file …", its lines exactly; Portuguese: Verificar Sintaxe); a compiler's message in the console marked on its line in
// any language's editor (an Arduino's .S, avr-gcc's). No error in the page's console.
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
const marks = (page) => page.eval(() => ['error', 'warning'].map((k) => document.querySelectorAll(`.doc:not([hidden]) .cm-lint-marker-${k}`).length));
// the editor's marked lines and their messages (createEditor's diagnostics)
const marked = (page) => page.eval(() => window.Silinx.active.editor.diagnostics().map((d) => `${d.severity}:${d.line}: ${d.message}`));
// (its header in English or, in Portuguese, translated, #9178)
const lastCheck = async (page) => { const t = await page.consoleText(); return t.slice(Math.max(t.lastIndexOf('Started : "Check Syntax'), t.lastIndexOf('Iniciado : "Verificar Sintaxe'))).split('\n').filter(Boolean).slice(1); };

const BAD = '.include "m328Pdef.inc"\nreset:\n  ldi r16, 0x20\n  rjmp nowhere\n  .db 1, 2, 3\n';

uiTest('#6465 an AVR\'s assembly checked as typed, its Check Syntax; a compiler\'s message on its line in a .S; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'AvrAsmCheck', template: 'uart-avr', files: { 'uno/bad.asm': BAD, 'uno/isr.S': '#include <avr/io.h>\n.global TIMER1_COMPA_vect\nTIMER1_COMPA_vect:\n  reti\n' } });
  await page.openProject('AvrAsmCheck');
  await page.showMessages();
  // the example's program: clean
  await open(page, 'uno/hello.asm');
  assert.deepEqual(await bar(page), ['Templates ▾', 'Try it', 'Check Syntax']);   // (its own Language Templates, #6532; its Try it, #6577)
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" (completed successfully|failed)[^\n]*$/);
  assert.deepEqual(await lastCheck(page), ['Analyzing AVR assembly file "uno/hello.asm"', 'Process "Check Syntax" completed successfully']);
  assert.deepEqual(await marks(page), [0, 0]);
  // its error and warning, marked as typed
  await open(page, 'uno/bad.asm');
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-lint-marker-error').length === 1, [], { what: 'the error\'s mark', timeout: 8000 });
  assert.deepEqual(await marks(page), [1, 1]);
  assert.deepEqual(await marked(page), ['error:4: unknown name: nowhere', 'warning:5: .db with an odd number of bytes (3): a 0 byte is added to fill its last word']);
  // fixed as typed: its error gone
  await page.eval(() => { const v = window.Silinx.active.editor.view, at = v.state.doc.toString().indexOf('nowhere'); v.dispatch({ changes: { from: at, to: at + 7, insert: 'reset' }, userEvent: 'input' }); });
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-lint-marker-error').length === 0, [], { what: 'the error gone', timeout: 8000 });
  assert.deepEqual(await marks(page), [0, 1]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Verificar Sintaxe' });
    await page.waitConsole(/Processo "Verificar Sintaxe" concluído com sucesso com 1 aviso\(s\)$/);   // (the process's result in Portuguese, #9178)
    assert.deepEqual(await lastCheck(page), ['Analyzing AVR assembly file "uno/bad.asm"',
      'WARNING:SilinxAsm - "uno/bad.asm" Line 5: .db with an odd number of bytes (3): a 0 byte is added to fill its last word',
      'Processo "Verificar Sintaxe" concluído com sucesso com 1 aviso(s)']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // an Arduino's .S: avr-gcc's (no check of Silinx's, no Check Syntax); a compiler's message in the console on its line
  await open(page, 'uno/isr.S');
  assert.deepEqual(await bar(page), []);
  await page.eval(async () => (await import('/js/console.js')).log('ERROR: uno/isr.S:4: garbage at end of line', 'err'));
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-lint-marker-error').length === 1, [], { what: 'the compiler\'s mark', timeout: 8000 });
  assert.deepEqual(await marked(page), ['error:4: garbage at end of line']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6465 a PIC24\'s assembly checked as typed: its error and its warning marked; Check Syntax', E, async (page) => {
  await makeProject(env, { name: 'PicAsmCheck', template: 'blinky-pic24', files: { 'pic/bad.s': '__reset:\n    frob W1\n' } });
  await page.openProject('PicAsmCheck');
  await page.showMessages();
  await open(page, 'pic/bad.s');
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-lint-marker-error').length === 1, [], { what: 'the error\'s mark', timeout: 8000 });
  assert.deepEqual(await marks(page), [1, 1]);
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Check Syntax' });
  await page.waitConsole(/Process "Check Syntax" failed \(1 error\(s\), 1 warning\(s\)\)$/);
  const l = await lastCheck(page);
  assert.equal(l[0], 'Analyzing PIC24 assembly file "pic/bad.s"');
  assert.match(l[1], /^ERROR:SilinxAsm - "pic\/bad\.s" Line 2: no instruction FROB/);
  assert.equal(l[2], 'WARNING:SilinxAsm - "pic/bad.s" Line 1: __reset is not .global: XC16\'s linker would not see the entry');
  // in Portuguese: Check Syntax's lines and the marks, the source statement as written (#10421)
  await page.eval(async () => { const i = await import('/js/i18n.js'); i.setLanguage('pt'); await i.lateDictionaries; });
  try {
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Verificar Sintaxe' });
    // (the run before is drawn again in Portuguese too: this one's result is the second)
    await page.waitConsole(/Processo "Verificar Sintaxe" falhou[\s\S]*Processo "Verificar Sintaxe" falhou/);
    const pt = await lastCheck(page);
    assert.match(pt[1], /^ERROR:SilinxAsm - "pic\/bad\.s" Line 2: a instrução FROB não existe: +frob W1$/);
    assert.equal(pt[2], 'WARNING:SilinxAsm - "pic/bad.s" Line 1: __reset não é .global: o linker do XC16 não veria a entrada');
    // (its entry of the Errors tab, in front)
    await page.waitFor(() => [...document.querySelectorAll('#console-body span[data-no-i18n]')].some((s) => s.offsetParent && /a instrução FROB não existe/.test(s.textContent)), [], { what: 'the entry in Portuguese', timeout: 8000 });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

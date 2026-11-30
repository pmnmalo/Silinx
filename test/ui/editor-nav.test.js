// UI (#6518): navigation in C, assembly and Python (web/js/editor-nav.js, core/source-symbols.js): Go to Definition (F12)
// in the file and in another file of the node (a sketch's header opened at its line); Go to Symbol… (Ctrl/Cmd+Shift+O,
// the ⋮ menu): the file's symbols, filtered as typed, Enter going to one, Esc closing it; Portuguese. No error in the
// page's console.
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
const cursor = (page) => page.eval(() => { const p = window.Silinx.active.editor.getCursor(); return [window.Silinx.active.path, p.line + 1]; });
const rows = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .xl-symbol')].map((r) => r.textContent.trim().replace(/\s+/g, ' ')));
const at = (page, word, n = 0) => page.eval((w, k) => { const e = window.Silinx.active.editor, t = e.getValue(); let i = -1; for (let j = 0; j <= k; j++) i = t.indexOf(w, i + 1); const v = e.view, l = v.state.doc.lineAt(i); e.setCursor({ line: l.number - 1, ch: i - l.from + 1 }); e.focus(); }, word, n);

const SKETCH = '#include "pins.h"\nint count = 0;\nvoid blink() {\n  digitalWrite(LED, HIGH);\n}\nvoid setup() {\n  pinMode(LED, OUTPUT);\n}\nvoid loop() {\n  blink();\n}\n';

uiTest('#6518 Go to Definition (F12) here and in the node\'s header; Go to Symbol… filtered, Enter, Esc; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Nav', template: 'uart-avr', files: { 'uno/nav.ino': SKETCH, 'uno/pins.h': '#ifndef PINS_H\n#define PINS_H\n#define LED 13\n#endif\n' } });
  await page.openProject('Nav');
  await open(page, 'uno/nav.ino');
  // F12 on blink(): its definition here
  await at(page, 'blink', 1);
  await page.key('F12');
  await page.waitFor(() => window.Silinx.active.editor.getCursor().line === 2, [], { what: 'blink\'s definition' });
  // F12 on LED: in pins.h, opened at its line
  await at(page, 'LED');
  await page.key('F12');
  await page.waitFor(() => window.Silinx.active?.path === 'uno/pins.h', [], { what: 'pins.h opened' });
  await page.waitFor(() => window.Silinx.active.editor.getCursor().line === 2, [], { what: 'at LED\'s line' });
  assert.deepEqual(await cursor(page), ['uno/pins.h', 3]);
  // Go to Symbol…: its keys, the file's symbols, filtered, Enter
  await open(page, 'uno/nav.ino');
  const mod = await page.eval(() => (/Mac|iPhone|iPad/.test(navigator.platform) ? 4 : 2));
  await page.eval(() => window.Silinx.active.editor.focus());
  await page.key('O', { modifiers: mod | 8 });   // (Shift's: the key's O)
  await page.waitForSelector('.doc:not([hidden]) .xl-symbols-input');
  assert.deepEqual(await rows(page), ['▪ count:2', 'ƒ blink:3', 'ƒ setup:6', 'ƒ loop:9']);
  await page.type('lo');
  assert.deepEqual(await rows(page), ['ƒ loop:9']);
  await page.key('Enter');
  await page.waitFor(() => !document.querySelector('.xl-symbols'), [], { what: 'the window closed' });
  assert.deepEqual(await cursor(page), ['uno/nav.ino', 9]);
  // from the ⋮ menu; Esc closes it; Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.click('.doc:not([hidden]) .editor-bar .tb-more-btn');
    await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .tb-more-menu button')].find((b) => /Ir para um Símbolo/.test(b.textContent)).click());
    await page.waitForSelector('.doc:not([hidden]) .xl-symbols-input');
    assert.equal(await page.eval(() => document.querySelector('.xl-symbols-input').placeholder), 'Ir para um símbolo deste ficheiro');
    await page.type('zzz');
    assert.deepEqual(await rows(page), ['Nenhum símbolo com esse nome']);
    await page.key('Escape');
    await page.waitFor(() => !document.querySelector('.xl-symbols'), [], { what: 'Esc closed it' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6518 an assembly\'s labels and a Python program\'s defs: F12 and Go to Symbol…', E, async (page) => {
  await makeProject(env, { name: 'Nav2', template: 'blinky-pico', files: { 'pico/n.py': 'LEDS = []\ndef on(n):\n    pass\nclass Light:\n    pass\non(1)\n' } });
  await page.openProject('Nav2');
  await open(page, 'pico/n.py');
  await at(page, 'on(1');
  await page.key('F12');
  await page.waitFor(() => window.Silinx.active.editor.getCursor().line === 1, [], { what: 'on\'s def' });
  await page.eval(() => window.Silinx.active.editor.exec('goToSymbol'));
  await page.waitForSelector('.doc:not([hidden]) .xl-symbols-input');
  assert.deepEqual(await rows(page), ['▪ LEDS:1', 'ƒ on:2', '◇ Light:4']);
  await page.key('Escape');
  await makeProject(env, { name: 'Nav3', template: 'uart-avr', files: { 'uno/n.asm': '.equ LED = 5\nreset:\n  rjmp main\nmain:\n  rjmp main\n' } });
  await page.openProject('Nav3');
  await open(page, 'uno/n.asm');
  await at(page, 'main');
  await page.key('F12');
  await page.waitFor(() => window.Silinx.active.editor.getCursor().line === 3, [], { what: 'main\'s label' });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

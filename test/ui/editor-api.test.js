// UI (#6507): the Arduino's, MicroPython's and CircuitPython's APIs in the editor (core/editor-api.js,
// web/js/editor-words.js): a sketch completes Serial's members after its dot, their signature beside them; a call's
// signature above it while its arguments are typed, the current argument in bold; a function's signature and help on
// hover, in Portuguese too; a MicroPython program completes a pin's methods (led = Pin(…); led.). No error in the page's
// console.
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
const atEnd = (page) => page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
const options = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .cm-tooltip-autocomplete li')].map((li) => [li.querySelector('.cm-completionLabel')?.textContent, li.querySelector('.cm-completionDetail')?.textContent ?? '']));
const signature = (page) => page.eval(() => { const s = document.querySelector('.doc:not([hidden]) .xl-signature'); return s && [s.firstChild.textContent + [...s.childNodes].slice(1, -1).map((n) => (n.nodeName === 'B' ? `[${n.textContent}]` : n.textContent)).join(''), s.querySelector('b')?.textContent]; });
async function hoverOn(page, word) {
  const at = await page.eval((w) => { const v = window.Silinx.active.editor.view, p = v.state.doc.toString().indexOf(w) + 2, c = v.coordsAtPos(p); return { x: c.left, y: (c.top + c.bottom) / 2 }; }, word);
  await page.mouse('mouseMoved', 5, 5);
  await page.mouse('mouseMoved', at.x, at.y);
}

uiTest('#6507 a sketch: Serial\'s members, a call\'s signature, a function\'s help on hover (Portuguese); a MicroPython pin\'s methods', E, async (page) => {
  await makeProject(env, { name: 'Api', template: 'uart-avr', files: { 'uno/a.ino': 'void setup() {\n  digitalWrite(13, HIGH);\n' } });
  await page.openProject('Api');
  await open(page, 'uno/a.ino');
  // Serial's members after its dot, their signatures
  await atEnd(page);
  await page.type('  Serial.pr');
  await page.waitForSelector('.doc:not([hidden]) .cm-tooltip-autocomplete li', { timeout: 8000 });
  assert.deepEqual(await options(page), [['print', 'Serial.print(value)'], ['println', 'Serial.println(value)']]);
  // a call's signature while its arguments are typed: the current one in bold
  // (the last line, Serial.pr, replaced by a call being typed: the cursor after its '(')
  await page.eval(() => { const v = window.Silinx.active.editor.view, from = v.state.doc.line(v.state.doc.lines).from; v.dispatch({ changes: { from, to: v.state.doc.length, insert: '  pinMode(' }, selection: { anchor: from + 10 } }); });
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .xl-signature'), [], { what: 'the signature' });
  assert.deepEqual(await signature(page), ['pinMode([pin], mode)', 'pin']);
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: '13, ' }, selection: { anchor: v.state.doc.length + 4 } }); });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .xl-signature b')?.textContent === 'mode', [], { what: 'the second argument in bold' });
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: 'OUTPUT);' }, selection: { anchor: v.state.doc.length + 8 } }); });
  await page.waitFor(() => !document.querySelector('.doc:not([hidden]) .xl-signature'), [], { what: 'the signature gone after the call' });
  // a function's signature and help on hover, in the interface's language
  await hoverOn(page, 'digitalWrite');
  await page.waitFor(() => document.querySelector('.xl-word-tip')?.textContent === 'digitalWrite(pin, value)\nSets an output pin HIGH or LOW.', [], { what: 'the hover', timeout: 5000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await hoverOn(page, 'HIGH');
    await page.waitFor(() => document.querySelector('.xl-word-tip')?.textContent === 'HIGH\nO nível alto de um pino (1, 5 V no Uno).', [], { what: 'the hover in Portuguese', timeout: 5000 });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // MicroPython: a pin's methods (led = Pin(…))
  await makeProject(env, { name: 'Api2', template: 'blinky-pico', files: { 'pico/a.py': 'from machine import Pin\nled = Pin(25, Pin.OUT)\n' } });
  await page.openProject('Api2');
  await open(page, 'pico/a.py');
  await page.waitFor(async () => { const { language } = await import('@codemirror/language'); return window.Silinx.active.editor.view.state.facet(language)?.name === 'python'; }, [], { what: 'the python grammar' });
  await atEnd(page);
  await page.type('led.to');
  await page.waitForSelector('.doc:not([hidden]) .cm-tooltip-autocomplete li', { timeout: 8000 });
  assert.deepEqual(await options(page), [['toggle', 'pin.toggle()']]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

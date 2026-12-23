// UI (#6488): completion and hover in the languages other than VHDL and Verilog (web/js/editor-words.js,
// core/editor-vocab.js): an AVR's assembly offers the ATmega328P's registers as typed (their kind letter, their address)
// and the file's own names; a register's address on hover; an Arduino sketch its processor's registers; a PIC24's C its
// SFRs' bit fields (LATAbits); Python its grammar's completion (print); after an assembly's instruction that takes a
// register's address, the registers before the bits (#6572). No error in the page's console.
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
// type `text` at the end of the file; the completion's options then: [label, kind letter, detail]
async function offered(page, text) {
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
  await page.type(text);
  await page.waitForSelector('.doc:not([hidden]) .cm-tooltip-autocomplete li', { timeout: 8000 });
  return page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .cm-tooltip-autocomplete li')].map((li) => [
    li.querySelector('.cm-completionLabel')?.textContent, li.querySelector('.xl-hint-kind')?.textContent ?? '', li.querySelector('.cm-completionDetail')?.textContent ?? '']));
}
const labels = (o) => o.map((x) => x[0]);

uiTest('#6488 completion and hover: an AVR\'s assembly, an Arduino sketch, a PIC24\'s C, Python', E, async (page) => {
  await makeProject(env, { name: 'Words', template: 'uart-avr', files: { 'uno/w.asm': '.include "m328Pdef.inc"\nblink_loop:\n  ldi r16, 0x20\n  out DDRB, r16\n', 'uno/w.ino': 'void setup() {\n}\n' } });
  await page.openProject('Words');
  await open(page, 'uno/w.asm');
  // as typed: the registers that start so, their kind letter and address; the file's own names
  let o = await offered(page, '\n  out DD');
  assert.ok(o.some((x) => x[0] === 'DDRB' && x[1] === 'R' && x[2] === 'I/O 0x04 · data 0x24'), JSON.stringify(o.slice(0, 8)));
  assert.ok(['DDRC', 'DDRD', 'DDB5'].every((w) => labels(o).includes(w)), JSON.stringify(labels(o).slice(0, 20)));
  // (#6572: the I/O registers first, their bits after them; at sbi's second operand the bits as before)
  assert.deepEqual(labels(o).slice(0, 3), ['DDRB', 'DDRC', 'DDRD']);
  assert.equal(o[3][1], 'b', JSON.stringify(o.slice(0, 6)));
  o = await offered(page, '\n  sbi DDRB, DD');
  assert.equal(o[0][1], 'b', JSON.stringify(o.slice(0, 4)));
  o = await offered(page, '\n  rjmp bli');
  assert.equal(o[0][0], 'blink_loop');
  // hover: DDRB's address
  const at = await page.eval(() => { const v = window.Silinx.active.editor.view, p = v.state.doc.toString().indexOf('DDRB') + 2, c = v.coordsAtPos(p); return { x: c.left, y: (c.top + c.bottom) / 2 }; });
  await page.mouse('mouseMoved', at.x, at.y);
  await page.waitFor(() => document.querySelector('.xl-word-tip')?.textContent === 'DDRB: I/O 0x04 · data 0x24', [], { what: 'the hover', timeout: 5000 });
  // an Arduino sketch: its processor's registers
  await open(page, 'uno/w.ino');
  o = await offered(page, '\nPORT');
  assert.ok(['PORTB', 'PORTC', 'PORTD'].every((w) => labels(o).includes(w)), JSON.stringify(labels(o).slice(0, 20)));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6488 completion: a PIC24\'s C its SFRs\' bit fields; Python its grammar\'s', E, async (page) => {
  await makeProject(env, { name: 'Words2', template: 'blinky-pic24', files: { 'pic/m.c': '#include <xc.h>\nint main(void) {\n', 'pic/w.s': '    nop\n' } });
  await page.openProject('Words2');
  await open(page, 'pic/m.c');
  const o = await offered(page, '  LATAb');
  assert.equal(o[0][0], 'LATAbits');
  assert.equal(o[0][2], 'SFR 0x0666');
  // its assembly: an SFR before the bits after bset (#6572)
  await open(page, 'pic/w.s');
  const s = await offered(page, '    bset T1');
  assert.deepEqual([s[0][0], s[0][1]], ['T1CON', 'R'], JSON.stringify(s.slice(0, 5)));
  await makeProject(env, { name: 'Words3', template: 'blinky-pico', files: { 'pico/w.py': 'x = 1\n' } });
  await page.openProject('Words3');
  await open(page, 'pico/w.py');
  // (its grammar loaded, its completion with it: lang-python's)
  await page.waitFor(async () => { const { language } = await import('@codemirror/language'); return window.Silinx.active.editor.view.state.facet(language)?.name === 'python'; }, [], { what: 'the python grammar' });
  const p = await offered(page, 'pri');
  assert.ok(labels(p).includes('print'), JSON.stringify(labels(p)));
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

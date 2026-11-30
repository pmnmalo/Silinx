// UI (#6532): a processor's C and assembly, Python and constraints have their Language Templates (core/source-templates.js):
// a sketch's Templates ▾ lists its own, one inserted at the cursor (its $0's place the cursor's); a PIC24's C's context
// menu its own, not Silinx HLS's; Portuguese names. No error in the page's console.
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
const popup = (page) => page.waitFor(() => { const l = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return l.length ? l : null; }, [], { what: 'the menu' });

uiTest('#6532 a sketch\'s Templates ▾: its own, one inserted at the cursor; a PIC24\'s C\'s context menu its own; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Tpl', template: 'uart-avr', files: { 'uno/t.ino': '' } });
  await page.openProject('Tpl');
  await open(page, 'uno/t.ino');
  await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Templates ▾' });
  assert.deepEqual(await popup(page), ['sketch (setup and loop)', 'blink without delay (millis)', 'button (INPUT_PULLUP)', 'interrupt (attachInterrupt)', 'serial echo']);
  await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].find((i) => i.textContent.trim() === 'sketch (setup and loop)').click());
  await page.waitFor(() => window.Silinx.active.editor.getValue().startsWith('void setup()'), [], { what: 'the template inserted' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.getValue()), 'void setup() {\n  \n}\n\nvoid loop() {\n}\n');
  assert.deepEqual(await page.eval(() => { const p = window.Silinx.active.editor.getCursor(); return [p.line, p.ch]; }), [1, 2]);
  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.click('.doc:not([hidden]) .editor-bar .btn', { text: 'Modelos ▾' });
    assert.equal((await popup(page))[1], 'piscar sem delay (millis)');
    await page.closeMenus();
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // a PIC24's C: its context menu's Language Templates its own
  await makeProject(env, { name: 'Tpl2', template: 'blinky-pic24', files: { 'pic/t.c': '#include <xc.h>\n' } });
  await page.openProject('Tpl2');
  await open(page, 'pic/t.c');
  const at = await page.eval(() => { const r = document.querySelector('.doc:not([hidden]) .cm-editor').getBoundingClientRect(); return { x: r.left + 80, y: r.top + 40 }; });
  await page.click(at, { button: 'right' });
  await popup(page);
  await page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].find((i) => i.textContent.trim().startsWith('Language Templates')).dispatchEvent(new MouseEvent('mouseenter', { bubbles: true })));
  await page.waitFor(() => [...document.querySelectorAll('.menu-popup .mi')].some((i) => i.textContent.trim() === 'Timer1 interrupt'), [], { what: 'its own templates' });
  assert.equal(await page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].some((i) => /top function|ap_uint/.test(i.textContent))), false);
  await page.closeMenus();
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

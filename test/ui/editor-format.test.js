// UI (#6536): Format Document (core/format-source.js, the MCP's format_file's): from the editor's ⋮ menu a sketch's lines
// reindented by its braces in one edit, the cursor kept on its line, one Undo giving the text back; Shift+Alt+F (by its
// key); the indentation the editor's (Tabs); Portuguese. No error in the page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const MESSY = 'void setup() {\npinMode(13, OUTPUT);   \n}\n\nvoid loop() {\n    }\n';
const NEAT = 'void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n}\n';
const text = (page) => page.eval(() => window.Silinx.active.editor.getValue());
async function fromMenu(page, label) {
  await page.click('.doc:not([hidden]) .editor-bar .tb-more-btn');
  await page.eval((l) => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .tb-more-menu button')].find((b) => b.textContent.trim() === l).click(), label);
}

uiTest('#6536 Format Document: from the ⋮ menu in one edit, undone at once; its keys; the editor\'s indentation; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'Fmt', template: 'uart-avr', files: { 'uno/m.ino': MESSY } });
  await page.openProject('Fmt');
  await page.eval((f) => window.SilinxApp.openFile(f), 'uno/m.ino');
  await page.waitFor(() => window.Silinx.active?.editor);
  await page.eval(() => window.Silinx.active.editor.setCursor({ line: 1, ch: 3 }));
  await fromMenu(page, 'Format Document');
  await page.waitFor((n) => window.Silinx.active.editor.getValue() === n, [NEAT], { what: 'formatted' });
  assert.equal(await page.eval(() => window.Silinx.active.editor.getCursor().line), 1);
  await page.eval(() => window.Silinx.active.editor.exec('undo'));
  assert.equal(await text(page), MESSY);
  // its keys
  await page.eval(() => window.Silinx.active.editor.focus());
  await page.key('F', { modifiers: 1 | 8 });   // (Shift+Alt+F)
  await page.waitFor((n) => window.Silinx.active.editor.getValue() === n, [NEAT], { what: 'formatted by its keys' });
  // the editor's indentation: Tabs
  await page.click('.doc:not([hidden]) .editor-bar .tb-more-btn');
  await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .tb-more-menu button')].find((b) => b.lastChild.textContent === 'Tabs').click());
  await fromMenu(page, 'Format Document');
  await page.waitFor(() => window.Silinx.active.editor.getValue().includes('\n\tpinMode'), [], { what: 'formatted with tabs' });
  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.click('.doc:not([hidden]) .editor-bar .tb-more-btn');
    assert.ok(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .tb-more-menu button')].some((b) => b.textContent.trim() === 'Formatar o Documento')));
    await page.click('.doc:not([hidden]) .editor-bar .tb-more-btn');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

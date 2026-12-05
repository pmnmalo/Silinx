// UI (#6426): the text editor's editing and its view (web/js/editor-view.js, editor-marks.js): Ctrl+D / Cmd+D's next
// occurrence, typed in both, the status line's selections, Esc back to one; the scrollbar's marks (the selected word's
// occurrences, an error), a click going to its line; its toolbar's ⋮ menu at its right end: Indentation (Spaces: 2, 4,
// Tabs: Tab's insert and the status line's), Show Whitespace, Indent Guides, Word Wrap; each editor's view its own, the
// last settings the next editor's; Python's 4 spaces; Portuguese. No error and no warning in the console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const VHD = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity top is\n  port (a : in std_logic; y : out std_logic);\nend top;\n\narchitecture rtl of top is\nbegin\n  y <= a;\nend rtl;\n';
const OTHER = VHD.replace(/top/g, 'other');

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
const fields = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].map((f) => f.textContent));
const text = (page) => page.eval(() => window.Silinx.active.editor.getValue());
// the ⋮ menu's entries: [label, ✓]
const menu = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .tb-more-menu > *')]
  .map((e) => (e.classList.contains('tb-menu-title') ? e.textContent : `${e.lastChild.textContent}${e.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`)));
async function choose(page, label) {
  await page.click('.doc:not([hidden]) .editor-bar .tb-more-btn');
  await page.eval((l) => [...document.querySelectorAll('.doc:not([hidden]) .editor-bar .tb-more-menu button')].find((b) => b.lastChild.textContent === l).click(), label);
}
const has = (page, sel) => page.eval((s) => !!document.querySelector(`.doc:not([hidden]) ${s}`), sel);
const marks = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .cm-scroll-mark')].map((m) => `${m.className.replace('cm-scroll-mark ', '')}:${m.dataset.line}`));

uiTest('#6426 the text editor: multiple cursors, the scrollbar\'s marks, its ⋮ menu\'s settings, each editor\'s own; Python\'s 4 spaces; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'ViewText', top: 'top', files: { 'xc3s250e/src/top.vhd': VHD, 'xc3s250e/src/other.vhd': OTHER, 'main.py': 'def f():\n    return 1\n' } });
  await page.openProject('ViewText');
  await page.showMessages();
  await page.eval(() => { for (const k of Object.keys(localStorage)) if (/editor\..*\.view$/.test(k)) localStorage.removeItem(k); });
  await open(page, 'xc3s250e/src/top.vhd');
  // its ⋮ menu, at the bar's right end, its defaults
  // (after the bar's tools, before its notices: drawn at its right end, the read-only notice its last element, #6524)
  assert.equal(await page.eval(() => { const b = document.querySelector('.doc:not([hidden]) .editor-bar'); return [...b.children].filter((e) => e.tagName === 'BUTTON').at(-1).nextElementSibling?.classList.contains('tb-more'); }), true);
  assert.deepEqual(await menu(page), ['Indentation', 'Spaces: 2 ✓', 'Spaces: 4', 'Tabs', 'Show Whitespace', 'Indent Guides ✓', 'Word Wrap', 'Format Document']);
  assert.deepEqual(await fields(page), ['Ln 1, Col 1', 'Spaces: 2', 'VHDL']);
  // Ctrl+D / Cmd+D: the next 'a'; both typed over; the status line's 2 selections; the scrollbar's marks of the word
  const mod = await page.eval(() => (/Mac|iPhone|iPad/.test(navigator.platform) ? 4 : 2));
  await page.eval(() => { const v = window.Silinx.active.editor.view, at = v.state.doc.toString().indexOf('(a ') + 1; v.dispatch({ selection: { anchor: at, head: at + 1 } }); v.focus(); });
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-scroll-mark.match').length === 2, [], { what: 'the word\'s marks' });
  assert.deepEqual(await marks(page), ['match:5', 'match:10']);
  await page.key('d', { modifiers: mod });
  await page.waitFor(() => window.Silinx.active.editor.view.state.selection.ranges.length === 2, [], { what: 'two selections' });
  assert.deepEqual(await fields(page), ['Ln 5, Col 10', '2 selections', 'Spaces: 2', 'VHDL']);
  await page.key('Escape');
  await page.waitFor(() => window.Silinx.active.editor.view.state.selection.ranges.length === 1, [], { what: 'one selection' });
  assert.deepEqual(await fields(page), ['Ln 5, Col 10', 'Spaces: 2', 'VHDL']);
  // (again, typed over in both)
  await page.eval(() => { const v = window.Silinx.active.editor.view, at = v.state.doc.toString().indexOf('(a ') + 1; v.dispatch({ selection: { anchor: at, head: at + 1 } }); v.focus(); });
  await page.key('d', { modifiers: mod });
  await page.waitFor(() => window.Silinx.active.editor.view.state.selection.ranges.length === 2, [], { what: 'two selections again' });
  await page.type('b');
  assert.equal(await text(page), VHD.replace('(a :', '(b :').replace('<= a;', '<= b;'));
  // an error: its mark, red; a click on it goes to its line
  await page.eval(() => { const v = window.Silinx.active.editor.view, at = v.state.doc.toString().indexOf('<= b;') + 4; v.dispatch({ changes: { from: at, to: at + 1 } }); });
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-scroll-mark.error').length > 0, [], { what: 'the error\'s mark', timeout: 8000 });
  const line = await page.eval(() => Number(document.querySelector('.doc:not([hidden]) .cm-scroll-mark.error').dataset.line));
  await page.eval(() => window.Silinx.active.editor.setCursor({ line: 0, ch: 0 }));
  await page.eval(() => document.querySelector('.doc:not([hidden]) .cm-scroll-mark.error').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
  assert.equal(await page.eval(() => window.Silinx.active.editor.getCursor().line + 1), line);
  await page.eval(() => window.SilinxApp && window.Silinx.active.editor.exec('undo'));
  // Indentation: Spaces: 4 (Tab's 4 spaces), Tabs (Tab's tab), the status line's
  await choose(page, 'Spaces: 4');
  assert.deepEqual((await fields(page)).slice(-2), ['Spaces: 4', 'VHDL']);
  await page.eval(() => { const e = window.Silinx.active.editor; e.setCursor({ line: 2, ch: 0 }); e.focus(); });
  await page.key('Tab');
  assert.equal((await text(page)).split('\n')[2], '    ');
  await choose(page, 'Tabs');
  assert.deepEqual((await fields(page)).slice(-2), ['Tabs', 'VHDL']);
  await page.eval(() => { const e = window.Silinx.active.editor; e.setCursor({ line: 6, ch: 0 }); e.focus(); });
  await page.key('Tab');
  assert.equal((await text(page)).split('\n')[6], '\t');
  // Show Whitespace, Indent Guides, Word Wrap
  assert.equal(await has(page, '.cm-indent-guide'), true);
  assert.equal(await has(page, '.cm-highlightSpace'), false);
  await choose(page, 'Show Whitespace');
  assert.equal(await has(page, '.cm-highlightSpace'), true);
  await choose(page, 'Indent Guides');
  assert.equal(await has(page, '.cm-indent-guide'), false);
  await choose(page, 'Word Wrap');
  assert.equal(await has(page, '.cm-content.cm-lineWrapping'), true);
  assert.deepEqual(await menu(page), ['Indentation', 'Spaces: 2', 'Spaces: 4', 'Tabs ✓', 'Show Whitespace ✓', 'Indent Guides', 'Word Wrap ✓', 'Format Document']);
  // the next VHDL editor: the last settings; changed there, the first editor's unchanged
  await open(page, 'xc3s250e/src/other.vhd');
  assert.deepEqual(await menu(page), ['Indentation', 'Spaces: 2', 'Spaces: 4', 'Tabs ✓', 'Show Whitespace ✓', 'Indent Guides', 'Word Wrap ✓', 'Format Document']);
  await choose(page, 'Word Wrap');
  assert.equal(await has(page, '.cm-content.cm-lineWrapping'), false);
  await open(page, 'xc3s250e/src/top.vhd');
  assert.equal(await has(page, '.cm-content.cm-lineWrapping'), true);
  assert.deepEqual(await menu(page), ['Indentation', 'Spaces: 2', 'Spaces: 4', 'Tabs ✓', 'Show Whitespace ✓', 'Indent Guides', 'Word Wrap ✓', 'Format Document']);
  // Python: its own language's settings, 4 spaces
  await open(page, 'main.py');
  // (and Go to Symbol…, #6518)
  assert.deepEqual(await menu(page), ['Indentation', 'Spaces: 2', 'Spaces: 4 ✓', 'Tabs', 'Show Whitespace', 'Indent Guides ✓', 'Word Wrap', 'Go to Symbol…', 'Format Document']);
  // the selected word's marks, a word with a $ (its search escaped, CodeQL #237): its whole occurrences only
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ changes: { from: v.state.doc.length, insert: '# a$b\n# a$bc xa$b\n# (a$b)\n' } }); const at = v.state.doc.toString().indexOf('a$b'); v.dispatch({ selection: { anchor: at, head: at + 3 } }); v.focus(); });
  await page.waitFor(() => document.querySelectorAll('.doc:not([hidden]) .cm-scroll-mark.match').length === 2, [], { what: 'the $ word\'s marks' });
  assert.deepEqual(await marks(page), ['match:3', 'match:5']);
  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].some((f) => f.textContent === 'Espaços: 4'), [], { what: 'Espaços: 4' });
    assert.deepEqual(await menu(page), ['Indentação', 'Espaços: 2', 'Espaços: 4 ✓', 'Tabulações', 'Mostrar os Espaços', 'Guias de Indentação ✓', 'Quebra de Linha', 'Ir para um Símbolo…', 'Formatar o Documento']);
    await open(page, 'xc3s250e/src/top.vhd');
    await page.waitFor(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].some((f) => f.textContent === 'Tabulações'), [], { what: 'Tabulações' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

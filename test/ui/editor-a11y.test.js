// UI (#6543): the text editor's highlighting colours the theme's variables (--tok-*: the light theme's, the dark one's,
// the same colours as before); its text named for a screen reader by its file and its language (Portuguese too); a file
// over 1 MB opened with no highlighting, its language still named; on a touch screen (a tablet: a coarse pointer) its
// lines taller. No error in the page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function open(page, path) {
  await page.eval((f) => window.SilinxApp.openFile(f), path);
  await page.waitFor((f) => window.Silinx.active?.id === `file:${f}` && window.Silinx.active.editor, [path], { what: path });
}
const VHD = 'library ieee;\nuse ieee.std_logic_1164.all;\nentity top is\nend top;\n';
const colour = (page) => page.eval(() => getComputedStyle(document.querySelector('.doc:not([hidden]) .cm-content .tok-keyword')).color);
const label = (page) => page.eval(() => document.querySelector('.doc:not([hidden]) .cm-content').getAttribute('aria-label'));

uiTest('#6543 the highlighting\'s colours the theme\'s; the editor named for a screen reader; a large file plain', E, async (page) => {
  const big = `int a[] = {\n${'  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,\n'.repeat(20000)}};\n`;
  await makeProject(env, { name: 'A11y', top: 'top', files: { 'xc3s250e/src/top.vhd': VHD, 'xc3s250e/src/big.c': big, 'xc3s250e/src/x.asm': 'reset:\n  rjmp reset\n' } });
  await page.openProject('A11y');
  await open(page, 'xc3s250e/src/top.vhd');
  // the light theme's and the dark one's, from their variables
  await page.waitForSelector('.doc:not([hidden]) .cm-content .tok-keyword');
  const theme = await page.eval(() => document.documentElement.dataset.theme);
  await page.eval(() => { document.documentElement.dataset.theme = 'light'; });
  assert.equal(await colour(page), 'rgb(0, 0, 255)');
  await page.eval(() => { document.documentElement.dataset.theme = 'dark'; });
  assert.equal(await colour(page), 'rgb(199, 146, 234)');
  assert.equal(await page.eval(() => getComputedStyle(document.documentElement).getPropertyValue('--tok-keyword').trim()), '#c792ea');
  await page.eval((t) => { document.documentElement.dataset.theme = t; }, theme);
  // a screen reader's name: its file and its language
  assert.equal(await label(page), 'top.vhd, VHDL');
  // (in Portuguese: its language's name the interface's)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await open(page, 'xc3s250e/src/x.asm');
    assert.equal(await label(page), 'x.asm, Assembly AVR');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // a file over 1 MB: no highlighting, its language named
  await open(page, 'xc3s250e/src/big.c');
  assert.ok(await page.eval(() => window.Silinx.active.editor.getValue().length > 1_000_000));
  assert.equal(await page.eval(() => document.querySelectorAll('.doc:not([hidden]) .cm-content [class*="tok-"]').length), 0);
  assert.equal(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status .ds-f')].at(-1).textContent), 'C');
  assert.equal(await label(page), 'big.c, C');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#6543 on a touch screen the editor\'s lines are taller (a coarse pointer)', E, async (page) => {
  await makeProject(env, { name: 'A11yT', top: 'top', files: { 'xc3s250e/src/top.vhd': VHD } });
  await page.openProject('A11yT');
  await open(page, 'xc3s250e/src/top.vhd');
  assert.equal(await page.eval(() => matchMedia('(pointer: coarse)').matches), true);
  const lh = await page.eval(() => { const s = getComputedStyle(document.querySelector('.doc:not([hidden]) .cm-scroller')); return parseFloat(s.lineHeight) / parseFloat(s.fontSize); });
  assert.ok(Math.abs(lh - 1.8) < 0.01, String(lh));
}, { tablet: 'landscape', timeout: 90000, skip: chromeOnly });

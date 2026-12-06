// UI (#7603, the maintainer's): Move to ▸ on a module's row (uart-avr: its FPGA's debounce, still instantiated there: asked
// first, a copy left for the bench; one Undo takes it back; uart_tx: the Library instead), a module's row dragged onto the
// Library's row (debounce into lib/), and onto a device's row (a menu: back into fpga, its listing dropped); in Portuguese,
// the submenu, the question and the console's line. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'MoveMods';
const has = (f) => fs.existsSync(path.join(env.server.workspace, NAME, f));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const items = (page, sel = 'body > .menu-popup') => page.eval((s) => [...document.querySelectorAll(`${s} > .mi .lbl`)].map((x) => x.textContent.trim()), sel);
// a module's row's label (its first row's)
const rowOf = (page, mod) => page.waitFor((m) => document.querySelector(`#hier .row[data-module="${m}"] .lbl`)?.textContent.trim(), [mod], { what: `${mod}'s row` });
// the module's row's Move to ▸ item `place`
async function moveTo(page, mod, place, sub = 'Move to') {
  await page.treeRow('#hier', await rowOf(page, mod), { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.eval((t) => [...document.querySelectorAll('body > .menu-popup > .mi')].find((x) => x.querySelector('.lbl')?.textContent.trim() === t).dispatchEvent(new MouseEvent('mouseenter')), sub);
  await page.waitForSelector('body > .menu-popup > .menu-popup.sub');
  const places = await items(page, 'body > .menu-popup > .menu-popup.sub');
  await page.click('body > .menu-popup > .menu-popup.sub .mi', { text: place });
  return places;
}
// the module's row dragged onto the row `key`
const drag = (page, mod, key) => page.eval((m, k) => {
  const dt = new DataTransfer(), src = document.querySelector(`#hier .row[data-module="${m}"]`), dst = document.querySelector(`#hier .row[data-key="${k}"]`);
  src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
}, mod, key);
const question = (page) => page.eval(() => document.querySelector('.dlg-overlay .msg-text')?.textContent ?? null);

uiTest('#7603 Move to ▸ a module still used: asked, a copy left; one Undo; dragged to the Library and back into its device; Portuguese', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-avr' });
  await page.openProject(NAME);
  await page.leftTab('design');
  // Move to ▸ the bench: the other places offered; asked (debounce instantiated in fpga/uart.vhd); a copy left
  assert.deepEqual(await moveTo(page, 'debounce', 'Bench'), ['uno', 'Bench']);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question' });
  assert.equal(await question(page), 'debounce is still used in fpga (fpga/uart.vhd): leave a copy there, or move it to the Library.');
  await page.click('.dlg-overlay button', { text: 'Leave a Copy' });
  await page.waitConsole(/^Move to the bench: debounce copied into the bench as debounce_bench \(src\/debounce_bench\.vhd\); fpga keeps debounce\.$/m);
  assert.ok(has('src/debounce_bench.vhd') && has('fpga/debounce.vhd'));
  // one Undo
  await page.menu('Edit', 'Undo Move to the bench');
  await page.waitConsole(/^Undo: Move to the bench\.$/m);
  for (let i = 0; i < 50 && has('src/debounce_bench.vhd'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(!has('src/debounce_bench.vhd') && has('fpga/debounce.vhd'));
  // Move to ▸ the bench, the Library instead (uart_tx, used by uart): the Library's row shown
  await moveTo(page, 'uart_tx', 'Bench');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'the question again' });
  await page.click('.dlg-overlay button', { text: 'Move to Library' });
  await page.waitConsole(/^Move to Library: uart_tx \(fpga\/uart_tx\.vhd → lib\/uart_tx\.vhd\); fpga lists it in its Modules\.$/m);
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'the Library\'s row' });
  await page.waitFor(() => !!document.querySelector('#hier .row[data-module="debounce"]'), [], { what: 'the tree again' });
  await drag(page, 'debounce', 'library');
  await page.waitConsole(/^Move to Library: debounce \(fpga\/debounce\.vhd → lib\/debounce\.vhd\); fpga lists it in its Modules\.$/m);
  assert.ok(has('lib/debounce.vhd'));
  // dragged onto its device's row: back into fpga, its listing dropped (a menu: Move to fpga, or List in Its Modules)
  const fpgaKey = await page.waitFor(() => document.querySelector('#hier .row[data-key^="node:"][data-key$=":fpga"]')?.dataset.key, [], { what: 'fpga\'s row' });
  await page.waitFor(() => !!document.querySelector('#hier .row[data-module="debounce"]'), [], { what: 'debounce\'s row' });
  await drag(page, 'debounce', fpgaKey);
  await page.waitForSelector('body > .menu-popup');
  assert.deepEqual(await items(page), ['Move to fpga', 'List in Its Modules']);
  await page.click('body > .menu-popup .mi', { text: 'Move to fpga' });
  await page.waitConsole(/^Move to fpga: debounce \(lib\/debounce\.vhd → fpga\/debounce\.vhd\); fpga no longer lists it in its Modules\.$/m);
  assert.ok(has('fpga/debounce.vhd') && !has('lib/debounce.vhd'));
  // in Portuguese: the submenu, the question, the console's line
  try {
    await lang(page, 'pt');
    assert.deepEqual(await moveTo(page, 'debounce', 'Bancada', 'Mover para'), ['uno', 'Bancada']);
    await page.waitFor(() => !!document.querySelector('.dlg-overlay .msg-text'), [], { what: 'a pergunta' });
    assert.equal(await question(page), 'debounce ainda é usado em fpga (fpga/uart.vhd): deixe lá uma cópia, ou mova-o para a Biblioteca.');
    await page.click('.dlg-overlay button', { text: 'Deixar uma Cópia' });
    await page.waitConsole(/^Mover para a bancada: debounce copiado para a bancada como debounce_bench \(src\/debounce_bench\.vhd\); fpga mantém debounce\.$/m);
  } finally {
    await lang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

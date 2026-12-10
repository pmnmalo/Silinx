// UI (#8047, the maintainer's): a module's row dragged with Option / Ctrl (the copy's +) onto another place's row asks,
// Duplicate or Make Library Module (uart-avr: fpga's debounce onto the bench's row, Cancel then Duplicate; sevenseg made a
// Library module, fpga listing it and the bench a chip of it); a Library module's only referenced, not asked; a plain
// drag still a move; in Portuguese, the question, its buttons and the console's line. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const NAME = 'CopyDrop';
const file = (f) => path.join(env.server.workspace, NAME, f);
const has = (f) => fs.existsSync(file(f));
const bench = () => JSON.parse(fs.readFileSync(file('bench.circ.json'), 'utf8')).parts;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const row = (page, mod) => page.waitFor((m) => !!document.querySelector(`#hier .row[data-module="${m}"]`), [mod], { what: `${mod}'s row` });
// the module's row dragged onto the row `key`, Option / Ctrl held (`mods`)
const drag = (page, mod, key, mods = {}) => page.eval((m, k, o) => {
  const dt = new DataTransfer(), src = document.querySelector(`#hier .row[data-module="${m}"]`), dst = document.querySelector(`#hier .row[data-key="${k}"]`);
  src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ...o }));
  dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ...o }));
}, mod, key, mods);
const asked = (page) => page.waitFor(() => (document.querySelector('.dlg-overlay .msg-text') ? {
  title: document.querySelector('.dlg-overlay .dlg-title, .dlg-overlay .dlg-head')?.textContent.trim(),
  text: document.querySelector('.dlg-overlay .msg-text').textContent,
  buttons: [...document.querySelectorAll('.dlg-overlay button')].map((b) => b.textContent.trim()).filter(Boolean),
} : null), [], { what: 'the question' });

uiTest('#8047 a module dragged with Option / Ctrl: Cancel, Duplicate, Make Library Module; a Library module referenced; Portuguese', E, async (page) => {
  await makeProject(env, { name: NAME, template: 'uart-avr' });
  await page.openProject(NAME);
  await page.leftTab('design');
  await row(page, 'debounce');
  // Option held over the bench's row: asked; Cancel does nothing
  await drag(page, 'debounce', 'project', { altKey: true });
  const q = await asked(page);
  assert.equal(q.text, 'Duplicate debounce in the bench, or make it a Library module that fpga and the bench both use?');
  assert.ok(q.title?.includes('Copy debounce to the bench'), q.title);
  assert.deepEqual(q.buttons.slice(-3), ['Duplicate', 'Make Library Module', 'Cancel']);
  const chips = bench().length;
  await page.click('.dlg-overlay button', { text: 'Cancel' });
  await page.waitFor(() => !document.querySelector('.dlg-overlay'), [], { what: 'the dialog closed' });
  assert.ok(!has('src/debounce_bench.vhd') && has('fpga/debounce.vhd'));
  assert.equal(bench().length, chips);
  // Ctrl held: Duplicate, the bench a copy of its own, fpga keeping debounce
  await drag(page, 'debounce', 'project', { ctrlKey: true });
  await asked(page);
  await page.click('.dlg-overlay button', { text: 'Duplicate' });
  await page.waitConsole(/^Move to the bench: debounce copied into the bench as debounce_bench \(src\/debounce_bench\.vhd\); fpga keeps debounce\.$/m);
  assert.ok(has('src/debounce_bench.vhd') && has('fpga/debounce.vhd'));
  // Make Library Module: sevenseg into lib/, fpga listing it, a chip of it on the bench
  await row(page, 'sevenseg');
  await drag(page, 'sevenseg', 'project', { altKey: true });
  await asked(page);
  await page.click('.dlg-overlay button', { text: 'Make Library Module' });
  await page.waitConsole(/^Move to Library: sevenseg \(fpga\/sevenseg\.vhd → lib\/sevenseg\.vhd\); fpga lists it in its Modules; sevenseg: its virtual chip (\w+) placed on the bench\.$/m);
  assert.ok(has('lib/sevenseg.vhd') && !has('fpga/sevenseg.vhd'));
  assert.deepEqual(bench().find((p) => p.label === 'fpga').modules, ['sevenseg']);
  assert.equal(bench().filter((p) => p.type === 'module:sevenseg').length, 1);
  // a Library module: not asked, the bench another chip of it; onto fpga's row, listed already
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]'), [], { what: 'the Library\'s row' });
  await row(page, 'sevenseg');
  await drag(page, 'sevenseg', 'project', { altKey: true });
  await page.waitConsole(/^sevenseg: its virtual chip \w+ placed on the bench$/m);
  assert.equal(bench().filter((p) => p.type === 'module:sevenseg').length, 2);
  const fpgaKey = await page.waitFor(() => document.querySelector('#hier .row[data-key^="node:"][data-key$=":fpga"]')?.dataset.key, [], { what: 'fpga\'s row' });
  await row(page, 'sevenseg');
  await drag(page, 'sevenseg', fpgaKey, { altKey: true });
  await page.waitConsole(/^sevenseg is in fpga's Modules already$/m);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
  // a plain drag still a move: the bench's debounce_bench into fpga
  await row(page, 'debounce_bench');
  await drag(page, 'debounce_bench', fpgaKey);
  await page.waitConsole(/^Move to fpga: debounce_bench \(src\/debounce_bench\.vhd → fpga\/debounce_bench\.vhd\)\.$/m);
  // in Portuguese: the question, its buttons, the console's line
  try {
    await lang(page, 'pt');
    await row(page, 'uart_tx');
    await drag(page, 'uart_tx', 'project', { altKey: true });
    const p = await asked(page);
    assert.equal(p.text, 'Duplicar uart_tx na bancada, ou fazê-lo um módulo da Biblioteca que fpga e a bancada usam ambos?');
    assert.ok(p.title?.includes('Copiar uart_tx para a bancada'), p.title);
    assert.deepEqual(p.buttons.slice(-3), ['Duplicar', 'Fazer Módulo da Biblioteca', 'Cancelar']);
    await page.click('.dlg-overlay button', { text: 'Fazer Módulo da Biblioteca' });
    await page.waitConsole(/^Mover para a Biblioteca: uart_tx \(fpga\/uart_tx\.vhd → lib\/uart_tx\.vhd\); fpga lista-o nos seus Módulos; uart_tx: o seu chip virtual \w+ colocado na bancada\.$/m);
  } finally {
    await lang(page, 'en');
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

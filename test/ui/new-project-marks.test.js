// UI: New Project's Example list on the board chosen (#9792): an FPGA example that shows nothing on the board alone says so
// after its name and is still offered; the mark follows the board, none with no board nor on a processor board. In English
// and in Portuguese, the warnings asserted. The rule: test/bare-board.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { EXAMPLE_ORDER } from '../../core/examples.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', cancel: 'Cancel', file: 'File', item: 'New Project…', example: 'Example:', of: n => `Example: ${n}`, mark: ' (shows nothing on this board alone)', slow: ' (no picture: its 12 MHz clock is slower than a pixel\'s)' },
  pt: { next: 'Seguinte >', cancel: 'Cancelar', file: 'Ficheiro', item: 'Novo Projeto…', example: 'Exemplo:', of: n => `Exemplo: ${n}`, mark: ' (não mostra nada só com esta placa)', slow: ' (sem imagem: o relógio de 12 MHz da placa é mais lento do que o de um píxel)' },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR|AVISO|ERRO/.test(l));
async function toPage(page, l, type = 'fpga') {
  await page.menu(l.file, l.item).catch(() => page.menu(l.file, L.en.item));
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click('.dlg-overlay .kind-card[data-start=single] input');
  if (type !== 'fpga') await page.fill('.dlg-overlay .board-type', type);
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
}
// the Example list's options offered, [value, text]; the board chosen
const offered = page => page.eval(() => [...document.querySelector('.dlg-overlay .new-project-page select[data-board]').options].filter(o => !o.hidden && !o.disabled && o.value !== 'empty').map(o => [o.value, o.textContent]));
const choose = (page, board) => page.eval(b => { const s = [...document.querySelectorAll('.dlg-overlay .new-project-page select')].find(x => [...x.options].some(o => o.value === 'basys2')); s.value = b; s.dispatchEvent(new Event('change', { bubbles: true })); }, board);
const list = (l, marked) => EXAMPLE_ORDER.map(n => [n, l.of(n) + (marked.includes(n) ? l.mark : '')]);
// (the rule is loaded with the first board: the list waited for, then read whole)
async function shows(page, l, board, marked) {
  await choose(page, board);
  const want = list(l, marked);
  await page.waitFor(w => JSON.stringify([...document.querySelector('.dlg-overlay .new-project-page select[data-board]').options].filter(o => !o.hidden && !o.disabled && o.value !== 'empty').map(o => [o.value, o.textContent])) === JSON.stringify(w), [want], { what: `the examples on ${board || 'no board'}` });
  assert.deepEqual(await offered(page), want, board);
}

const NO_UART = EXAMPLE_ORDER.filter(n => n !== 'uart-fpga');
for (const lang of ['en', 'pt']) {
  uiTest(`#9792 New Project's examples (${lang}): those that show nothing on the board alone marked, all offered; the mark follows the board`, E, async (page) => {
    const l = L[lang], language = (x) => page.eval(async v => (await import('/js/i18n.js')).setLanguage(v), x);
    if (lang === 'pt') await language('pt');
    try {
      await toPage(page, l);
      await shows(page, l, '', []);
      await shows(page, l, 'tangnano1k', EXAMPLE_ORDER);
      await shows(page, l, 'tangnano4k', EXAMPLE_ORDER.filter(n => n !== 'gates-fpga'));
      await shows(page, l, 'basys2', []);
      await shows(page, l, 'tangprimer25k', NO_UART);
      await shows(page, l, 'tangnano9k', ['vga-fpga']);
      // (the same board chosen with its VGA: the picture is there, #10891)
      await shows(page, l, 'tangnano9k-vga', []);
      // (vga-fpga on a clock slower than a pixel's: why there is no picture)
      await shows(page, { ...l, mark: l.slow }, 'crosslink-nx-evn-vga', ['vga-fpga']);
      await shows(page, l, 'tangnano9k', ['vga-fpga']);
      // (a marked one chosen as any: the project's name its own, without the mark)
      await page.eval(() => { const s = document.querySelector('.dlg-overlay .new-project-page select[data-board]'); s.value = 'vga-fpga'; s.dispatchEvent(new Event('change', { bubbles: true })); });
      assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay .new-project-page select[data-board]').value, document.querySelector('.dlg-overlay .wiz-main input[type=text]').value]), ['vga-fpga', 'vga-fpga']);
      await shows(page, l, '', []);
      await page.dialogButton(l.cancel);
      assert.deepEqual(await warnings(page), []);
    } finally { if (lang === 'pt') await language('en'); }
  });
}

uiTest('#9792 New Project on a processor board: its examples, no mark', E, async (page) => {
  await toPage(page, L.en, 'rp2040');
  const all = await offered(page);
  assert.ok(all.length > 0 && all.every(([n, text]) => text === `Example: ${n}`), JSON.stringify(all));
  await page.dialogButton('Cancel');
  assert.deepEqual(await warnings(page), []);
});

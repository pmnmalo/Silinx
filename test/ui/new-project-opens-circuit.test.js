// UI (#6786): a new project made from an example opens on its circuit (core/first-document.js): a System example's
// bench, a single device project's with a bench (an Arduino's), a Circuit example's its bench (breadboard-circuit's, since
// the FPGA example whose top was a circuit went, #8041); an FPGA example with no circuit its bench (every project's since
// #6834). In English and in Portuguese, no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const L = {
  en: { next: 'Next >', finish: 'Finish', file: 'File', item: 'New Project…' },
  pt: { next: 'Seguinte >', finish: 'Concluir', file: 'Ficheiro', item: 'Novo Projeto…' },
};
const warnings = async page => (await page.consoleText()).split('\n').filter(l => /WARNING|ERROR/.test(l));
// the tab in front: its document's id and its title
const front = page => page.eval(() => [window.Silinx.active?.id ?? null, document.querySelector('.doc-tab.active, .tab.active')?.textContent.trim() ?? null]);

// New Project of the mode `mode` (circuit, board, system; a Board's Board Type `type`), Start from `example`, named `name`, made: the tab in front
async function make(page, l, { mode, type = 'fpga', example, name }) {
  await page.menu(l.file, l.item);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project' });
  await page.click(`.dlg-overlay .kind-card[data-start=${{ board: 'single', system: 'multi' }[mode] ?? mode}] input`);
  if (type !== 'fpga') await page.fill('.dlg-overlay .board-type', type);
  await page.eval(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .new-project-page'), [], { what: 'Create New Project' });
  await page.waitFor(v => [...document.querySelectorAll('.dlg-overlay .new-project-page select')].some(s => [...s.options].some(o => o.value === v)), [example], { what: `Start from ${example}` });
  await page.eval(v => { const s = [...document.querySelectorAll('.dlg-overlay .new-project-page select')].find(x => [...x.options].some(o => o.value === v)); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, example);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  await page.dialogButton(l.next);
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main pre'), [], { what: 'Project Summary' });
  await page.dialogButton(l.finish);
  await page.waitNoDialog();
  await page.waitFor(n => window.Silinx.project?.name === n, [name], { what: 'the project' });
  // (its toast: after what it opens, web/js/wizards.js; a processor board's console line, web/js/processor-new.js)
  await page.waitFor(n => [...document.querySelectorAll('.toast')].some(t => t.textContent.includes(n)), [name], { what: 'made and opened', timeout: 30000 });
  return front(page);
}

for (const [lang, l] of Object.entries(L)) {
  uiTest(`#6786 a new project from an example opens on its circuit: a System's bench, an Arduino's bench, a Circuit example's bench; an FPGA one with no circuit its bench (${lang})`, E, async (page) => {
    if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    const sfx = lang === 'pt' ? 'Pt' : '';
    try {
      assert.deepEqual((await make(page, l, { mode: 'system', example: 'adc-pmod', name: `OpSys${sfx}` }))[0], 'circ:bench.circ.json');
      assert.deepEqual((await make(page, l, { mode: 'board', type: 'avr', example: 'clock-arduino', name: `OpUno${sfx}` }))[0], 'circ:bench.circ.json');
      // (its program open behind it)
      assert.ok(await page.eval(() => window.SilinxApp.findDoc('file:uno/clock.ino') != null));
      assert.deepEqual((await make(page, l, { mode: 'circuit', example: 'breadboard-circuit', name: `OpBb${sfx}` }))[0], 'circ:bench.circ.json');
      // (an FPGA example with no circuit: its bench, every project's since #6834, its board on it)
      const [id] = await make(page, l, { mode: 'board', example: 'blinky-fpga', name: `OpBlinky${sfx}` });
      assert.equal(id, 'circ:bench.circ.json');
    } finally {
      if (lang === 'pt') await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
    }
    assert.deepEqual(await warnings(page), []);
  });
}

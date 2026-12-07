// UI (#7658, the maintainer's): the Circuit editor's Parts panel's Chips group, every device the toolchains support in each
// of its packages (277), folded at first, its previews drawn lazily (#7616); found by a search (xc3s250e cp132); placed on
// a multi-device project's bench (uart-avr): a device of its own, its part labelled after its part (xc3s250e), its row in
// the Design pane; in Portuguese, the group. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const title = (page, name) => page.eval((ed, n) => { const t = [...document.querySelectorAll(`${ed} .circ-lib-title`)].find((x) => x.firstChild.textContent === n); return t ? [t.textContent, t.classList.contains('open')] : null; }, ED, name);

uiTest('#7658 the Parts panel\'s Chips: folded, found by a search, placed on a bench a device of its own with its Design row; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'Chips', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('Chips');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its components' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components`) && document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'its parts' });
  // the group: folded at first, its count
  await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((x) => x.firstChild.textContent === 'Chips'), [ED], { what: 'the Chips group' });
  assert.deepEqual(await title(page, 'Chips'), ['Chips (277)', false]);
  // a search: the CP132 XC3S250E, its preview lazily drawn
  await page.fill(`${ED} .circ-search`, 'xc3s250e cp132');
  await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-lib-part[data-part="chip:xc3s250e-cp132"]`), [ED], { what: 'the chip found' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="Chips"]`)].map((b) => [b.dataset.part, b.querySelector('.nm').textContent]), ED), [['chip:xc3s250e-cp132', 'XC3S250E CP132']]);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-lib-part[data-part="chip:xc3s250e-cp132"] .circ-pv-wait`), [ED], { what: 'its preview drawn' });
  // placed: a device of its own, xc3s250e
  await page.click(`${ED} .circ-lib-part[data-part="chip:xc3s250e-cp132"]`);
  const at = await page.eval((ed) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.right - 60, y: r.bottom - 60 }; }, ED);
  await page.click(at);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'chip:xc3s250e-cp132' && p.label === 'xc3s250e'), [], { what: 'the chip placed, its node xc3s250e' });
  await page.key('Escape');
  await page.eval(() => window.SilinxApp.saveAll());
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'xc3s250e'), [], { what: 'its Design row' });
  // in Portuguese: the group
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.fill(`${ED} .circ-search`, '');
    await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((x) => x.firstChild.textContent === 'Placas'), [ED], { what: 'Portuguese' });
    assert.deepEqual(await title(page, 'Chips'), ['Chips (277)', false]);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

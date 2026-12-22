// UI (#7658, the maintainer's): the Circuit editor's Parts panel's Chips group, every device the toolchains support in each
// of its packages, then the microcontrollers' (#7662), all of core/chip-parts.js's (#9487), folded at first, its previews drawn lazily (#7616); found by a search (xc3s250e cp132); placed on
// a multi-device project's bench (uart-avr): a device of its own, its part labelled after its part (xc3s250e), its row in
// the Design pane; an ATmega328P's chip, its Uno's node, its row naming its chip; in Portuguese, the group. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { CHIP_TYPES } from '../../core/chip-parts.js';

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
  assert.deepEqual(await title(page, 'Chips'), [`Chips (${CHIP_TYPES.length})`, false]);
  // opened: every chip of the list, once each, in its order (#9487); folded again
  const fold = () => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].find((x) => x.firstChild.textContent === 'Chips').click(), ED);
  await fold();
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-group="Chips"]`), [ED], { what: 'the Chips group opened' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-group="Chips"]`)].map((b) => b.dataset.part), ED), [...CHIP_TYPES]);
  assert.equal(new Set(CHIP_TYPES).size, CHIP_TYPES.length);
  await fold();
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-lib-part[data-group="Chips"]`), [ED], { what: 'the Chips group folded' });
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
  // a microcontroller's chip (#7662): its board's node, its row's meta its chip
  await page.fill(`${ED} .circ-search`, 'atmega');
  await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-lib-part[data-part="chip:atmega328p-pdip28"]`), [ED], { what: 'the ATmega328P found' });
  await page.click(`${ED} .circ-lib-part[data-part="chip:atmega328p-pdip28"]`);
  const at2 = await page.eval((ed) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + 80, y: r.bottom - 60 }; }, ED);
  await page.click(at2);
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'chip:atmega328p-pdip28' && p.label === 'atmega328p'), [], { what: 'the ATmega328P placed, its node atmega328p' });
  await page.key('Escape');
  await page.eval(() => window.SilinxApp.saveAll());
  await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.querySelector('.lbl')?.textContent.trim() === 'atmega328p' && r.querySelector('.meta')?.textContent === '(ATMEGA328P PDIP28)'), [], { what: 'its Design row, its chip' });
  // (its language badge its board's, C, not an FPGA's VHDL, #7685)
  assert.deepEqual(await page.eval(() => [...[...document.querySelectorAll('#hier .row')].find((r) => r.querySelector('.lbl')?.textContent.trim() === 'atmega328p').querySelectorAll('.badge')].map((b) => b.textContent)), ['C']);
  // in Portuguese: the group
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.fill(`${ED} .circ-search`, '');
    await page.eval((ed) => document.querySelector(`${ed} .circ-search`).dispatchEvent(new Event('input')), ED);
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((x) => x.firstChild.textContent === 'Placas'), [ED], { what: 'Portuguese' });
    assert.deepEqual(await title(page, 'Chips'), [`Chips (${CHIP_TYPES.length})`, false]);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});

// (#7680, #7825) the Chips group the bench's and its circuits' (#7716, the maintainer's: a circuit at the root, in src/ or
// in the Library may hold devices), as the Boards; a device's own circuit (its folder's, an FPGA's module, #6809) neither:
// one written into gates-fpga's device folder, as a project of before held one (#8041)
uiTest('#7680 #7825 the Chips group on the bench and its circuits, not in a device\'s circuit', () => env, async (page) => {
  const C = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [], wires: [] });
  const D = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'd', parts: [], wires: [] });
  await makeProject(env, { name: 'ChipsWhere', template: 'gates-fpga', files: { 'src/c.circ.json': C, 'basys2/src/d.circ.json': D } });
  await page.setViewport(1440, 900);
  await page.openProject('ChipsWhere');
  const groups = () => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].map((x) => x.firstChild.textContent), ED);
  // (each circuit opened, its own groups once its Parts panel is drawn for it: Inputs in every one)
  const groupsOf = async (file) => {
    await page.eval((f) => window.SilinxApp.openFile(f), file);
    await page.waitFor((f) => window.Silinx.active?.path === f, [file], { what: file });
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-lib-title`)].some((x) => x.firstChild.textContent === 'Inputs'), [ED], { what: `${file}'s parts` });
    return groups();
  };
  for (const f of ['bench.circ.json', 'src/c.circ.json']) {
    const g = await groupsOf(f);
    assert.ok(g.includes('Chips') && g.includes('Boards'), `${f}: ${g.join(', ')}`);
  }
  const g = await groupsOf('basys2/src/d.circ.json');
  assert.ok(!g.includes('Chips') && !g.includes('Boards'), g.join(', '));
});

// UI: Try it's panel on the bench's drawing (#8372; the Board Emulator's side panel until #8051 phase 6, the System
// Emulator's until #8372): its FPGA's box first (its name, its engine, its Watch, its oscilloscope), no hint line; its bar's
// ⋮ (When hidden, #8476) opened by its button, closed by Esc and by a click elsewhere; in Portuguese. (The old view's side
// panel folded to a strip, its ☰ Terminals over the boards when narrow and its Show menu went with it: Try it's panel is
// docked, sized and moved as every Try it's, web/js/try-panel.js, and on a narrow screen over the canvas.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { tryOwnOnBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .try-panel';
const menuShown = (page) => page.eval((b) => { const m = document.querySelector(`${b} .try-bar .tb-more-menu`); return !m.hidden && m.getClientRects().length > 0; }, BAR);

uiTest('#2666 Try it\'s panel: its FPGA\'s box first, no hint; its ⋮ opened and closed; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuPanels', template: 'vga-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('EmuPanels');
  const node = await tryOwnOnBench(page);
  // its FPGA's box first (its engine, its Watch, its oscilloscope: #5383, #5706)
  const sections = await page.eval((b) => [...document.querySelectorAll(`${b} .emu-box h4`)].filter((h) => h.getClientRects().length).map((h) => h.textContent), BAR);
  assert.equal(sections[0], node);
  assert.deepEqual(sections.filter((x) => x === 'Watch' || x === 'Oscilloscope'), ['Watch', 'Oscilloscope']);
  assert.equal(await page.eval((b) => !!document.querySelector(`${b} .sysemu-engine`)?.getClientRects().length, BAR), true);
  // (no hint line: the buttons' tips say how to press them, #4764)
  assert.equal(await page.eval((b) => document.querySelector(`${b} .emu-hint`), BAR), null);
  // its ⋮: opened by its button, closed by Esc and by a click elsewhere
  const more = `${BAR} .try-bar .tb-more-btn`;
  assert.equal(await menuShown(page), false);
  await page.click(more);
  assert.equal(await menuShown(page), true);
  assert.equal(await page.eval((s) => document.querySelector(s).getAttribute('aria-expanded'), more), 'true');
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(await menuShown(page), false);
  await page.click(more);
  await page.eval(() => document.querySelector('.doc:not([hidden]) .circ-canvas svg').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  assert.equal(await menuShown(page), false);
  // in Portuguese: the panel, its bar, the menu and its rows
  await page.eval(TEXTS);
  await page.click(more);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const texts = () => page.eval((b) => window.__uiTexts(document.querySelector(b)), BAR);
  await setLang('en');
  const en = await texts();
  await setLang('pt');
  const pt = await texts();
  for (const t of ['Quando oculto', 'Pausa', 'Continuar a executar', 'Motor', 'Observar', 'Osciloscópio'])
    assert.ok(pt.includes(t), `${t}: ${pt.join(' | ')}`);
  assert.deepEqual(untranslated(en, pt, [/^(vga|real \(÷1\))\b/, /^\w+<\d+>$/, /^@?[A-Z_0-9]+:? /, /^@?[A-Z_0-9]+ = /, /^@?[A-Z]{2,}\d*$/, /^@?CH\d/]), []);
  await setLang('en');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { timeout: 300000 });

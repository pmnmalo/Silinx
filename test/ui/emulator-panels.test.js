// UI: Try it laid out as the diagram editors (#2666; the Board Emulator's until #8051 phase 6): its FPGA's box (its
// engine, its Watch, its oscilloscope) and its terminals in a side panel at the boards' right (web/js/system-emu-view.js),
// folded to a strip as their Properties (side-fold.js) and over the boards on a narrow screen, shown by the toolbar's
// ☰ Terminals (#2713); what it does when hidden and the modules shown in the toolbar's menu, the three dots at its right
// (toolbar-menu.js); in Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { tryOwn, closeTry } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const EMU = '.doc:not([hidden]) .sys-emu';
const forget = (page) => page.eval(async () => {
  const { prefKey } = await import('/js/prefs.js');
  for (const k of ['silinx.sysemu.side.folded', 'silinx.sysemu.side.width', 'silinx.emulator.module.vga', 'silinx.narrow.props']) localStorage.removeItem(prefKey(k));
});
// where the side panel is, its width, its sections; the menu's rows and whether it is shown
const layout = (page) => page.eval((e) => {
  const emu = document.querySelector(e), side = emu.querySelector('.asm-side'), main = emu.querySelector('.sys-emu-main');
  const sr = side.getBoundingClientRect(), mr = main.getBoundingClientRect(), menu = emu.querySelector('.asm-toolbar .tb-more-menu');
  return {
    side: sr.left >= mr.right - 1 && sr.top < mr.bottom ? 'right' : sr.top >= mr.bottom - 1 ? 'below' : 'over', width: Math.round(sr.width),
    folded: emu.classList.contains('props-folded'), cap: side.querySelector('.asm-cap').textContent,
    sections: [...side.querySelectorAll('.emu-box h4')].filter((h) => h.getClientRects().length).map((h) => h.textContent),
    engine: !!side.querySelector('.sysemu-engine')?.getClientRects().length,
    rows: [...menu.querySelectorAll('.tb-menu-title')].map((r) => r.textContent), menuShown: !menu.hidden && menu.getClientRects().length > 0,
  };
}, EMU);

uiTest('#2666 #2713 Try it: its FPGA\'s box and terminals in a side panel at the right, folded and remembered, over the board behind ☰ Terminals when narrow; When hidden and Show in the toolbar\'s menu; in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuPanels', template: 'vga-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('EmuPanels');
  await forget(page);
  const node = await tryOwn(page);
  // the side panel at the board's right, its FPGA's box first (its engine, its Watch, its oscilloscope: #5383, #5706),
  // its terminals after it; the menu closed, its rows when hidden and the modules shown
  let L = await layout(page);
  assert.deepEqual({ ...L, sections: undefined }, { side: 'right', width: 300, folded: false, cap: 'Terminals', sections: undefined, engine: true,
    rows: ['When hidden', 'Show'], menuShown: false });
  assert.equal(L.sections[0], node);
  assert.deepEqual(L.sections.filter((s) => s === 'Watch' || s === 'Oscilloscope'), ['Watch', 'Oscilloscope']);
  // (no hint line: the buttons' tips say how to press them, #4764)
  assert.equal(await page.eval((e) => document.querySelector(`${e} .asm-side .emu-hint`), EMU), null);
  // the menu: opened by its button, closed by Esc and by a click elsewhere; its items work
  const more = `${EMU} .asm-toolbar .tb-more-btn`;
  await page.click(more);
  assert.equal((await layout(page)).menuShown, true);
  assert.equal(await page.eval((s) => document.querySelector(s).getAttribute('aria-expanded'), more), 'true');
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal((await layout(page)).menuShown, false);
  await page.click(more);
  await page.eval((e) => document.querySelector(`${e} .emu-pcb`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), EMU);
  assert.equal((await layout(page)).menuShown, false);
  await page.eval((e) => document.querySelector(`${e} [data-module-toggle="vga"]`).click(), EMU);
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-vga`).style.display, EMU), 'none', 'the VGA monitor hidden from the menu');
  await page.eval((e) => document.querySelector(`${e} [data-module-toggle="vga"]`).click(), EMU);
  // folded: a strip at the right, the boards' area wider; remembered when Try it opens again; expanded by a click on it
  const mainW = () => page.eval((e) => document.querySelector(`${e} .sys-emu-main`).clientWidth, EMU);
  const w0 = await mainW();
  await page.eval((e) => document.querySelector(`${e} .asm-side .asm-fold`).click(), EMU);
  L = await layout(page);
  assert.deepEqual([L.folded, L.width, L.side, L.sections], [true, 24, 'right', []]);
  assert.equal(await mainW(), w0 + 276);
  await closeTry(page);
  await tryOwn(page);
  assert.equal((await layout(page)).folded, true, 'remembered');
  await page.eval((e) => document.querySelector(`${e} .asm-side`).click(), EMU);
  assert.deepEqual([(await layout(page)).folded, (await layout(page)).width], [false, 300]);
  // wide: no ☰ Terminals in the toolbar
  const sideBtn = (page) => page.eval((e) => [...document.querySelectorAll(`${e} .asm-toolbar button`)].findIndex((b) => /Terminals/.test(b.textContent)), EMU);
  const k = await sideBtn(page);
  assert.ok(k >= 0, 'its ☰ Terminals');
  const btnShown = () => page.eval((e, i) => document.querySelectorAll(`${e} .asm-toolbar button`)[i].getClientRects().length > 0, EMU, k);
  const sideShown = () => page.eval((e) => document.querySelector(`${e} .asm-side`).getClientRects().length > 0, EMU);
  assert.equal(await btnShown(), false, 'no ☰ Terminals when wide');
  // narrow (a window under 1024 px wide, #2713): the side panel over the board, as the diagram editors', hidden at
  // first, shown and hidden by the toolbar's ☰ Terminals; no fold button; the boards' area the whole width
  await page.setViewport(760, 900);
  await page.waitFor((e) => document.querySelector(e).clientWidth < 1024 && innerWidth < 1024, [EMU], { what: 'a narrow Try it' });
  await page.waitFor((e, i) => document.querySelectorAll(`${e} .asm-toolbar button`)[i].getClientRects().length > 0, [EMU, k], { what: 'its ☰ Terminals' });
  assert.deepEqual([await btnShown(), await sideShown()], [true, false]);
  // (waited for: the side panel's place given back once the layout settles, a frame or more on a slow runner, #4473)
  await page.waitFor((e) => { const x = document.querySelector(e); return Math.abs(x.querySelector('.sys-emu-main').getBoundingClientRect().right - x.getBoundingClientRect().right) < 2; }, [EMU], { what: 'the boards\' area the whole width' });
  await page.eval((e, i) => document.querySelectorAll(`${e} .asm-toolbar button`)[i].click(), EMU, k);
  assert.equal(await sideShown(), true);
  assert.deepEqual(await page.eval((e, i) => {
    const x = document.querySelector(e), s = x.querySelector('.asm-side').getBoundingClientRect(), m = x.querySelector('.sys-emu-main').getBoundingClientRect();
    return { over: s.left > m.left && s.right <= m.right + 1 && s.top >= m.top - 1, pressed: x.querySelectorAll('.asm-toolbar button')[i].getAttribute('aria-pressed') };
  }, EMU, k), { over: true, pressed: 'true' });
  assert.equal(await page.eval((e) => document.querySelector(`${e} .asm-side .asm-fold`).getClientRects().length, EMU), 0);
  await page.eval((e, i) => document.querySelectorAll(`${e} .asm-toolbar button`)[i].click(), EMU, k);
  assert.equal(await sideShown(), false);
  await page.setViewport(1440, 900);
  await page.waitFor(() => innerWidth >= 1024, [], { what: 'a wide Try it' });
  await page.waitFor((e) => document.querySelector(`${e} .asm-side`).getClientRects().length > 0, [EMU], { what: 'its side panel' });
  assert.deepEqual([await btnShown(), await sideShown()], [false, true], 'wide: the panel always there');
  // in Portuguese: the panel, its fold, the menu and its rows
  await page.eval(TEXTS);
  await page.click(more);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  const texts = () => page.eval((e) => [...window.__uiTexts(document.querySelector(`${e} .asm-toolbar`)), ...window.__uiTexts(document.querySelector(`${e} .asm-side`))], EMU);
  await setLang('en');
  const en = await texts();
  await setLang('pt');
  const pt = await texts();
  for (const t of ['Terminais', '@Recolher o painel dos terminais', 'Quando oculto', 'Mostrar', 'Monitor VGA', 'Motor', 'Observar', 'Osciloscópio'])
    assert.ok(pt.includes(t), `${t}: ${pt.join(' | ')}`);
  assert.deepEqual(untranslated(en, pt, [/^(vga|real \(÷1\))\b/, /^\w+<\d+>$/, /^@?[A-Z_0-9]+:? /, /^@?[A-Z_0-9]+ = /, /^@?[A-Z]{2,}\d*$/, /^@?CH\d/]), []);
  await setLang('en');
  await forget(page);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { timeout: 300000 });

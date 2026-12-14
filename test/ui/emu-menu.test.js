// UI: Try it's ⋮ menu (#2846; #8051 phase 6b: the Board Emulator's test moved to Try it; its bar's on the bench's drawing
// since #8372, #8476) holds menu items, as every viewer's ⋮ menu (toolbar-menu.js): no <select>, its choice (When hidden;
// the old view's Show gone with it) a section title and checkable items, a ✓ on the current option, the items of the Boolean algebra's
// menu in class and look; ↑ / ↓ / Home / End move among the items, Enter chooses, Esc closes; in Portuguese too. (Its FPGA's
// engine is its side panel's: test/ui/try-engine.test.js, test/ui/system-emu-fpga.test.js's phase 3b.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { TEXTS, untranslated } from './i18n-check.js';
import { tryOwnOnBench, BENCH_DOC } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const COUNTER = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity cnt is
  port (clk : in std_logic;
        sw  : in std_logic_vector(7 downto 0);
        led : out std_logic_vector(7 downto 0));
end cnt;
architecture rtl of cnt is
  signal q : unsigned(27 downto 0) := (others => '0');
begin
  process (clk) begin
    if rising_edge(clk) then q <= q + 1; end if;
  end process;
  led <= std_logic_vector(q(27 downto 20)) xor sw;
end rtl;
`;
const OPS = JSON.stringify({ version: 1, name: 'ops', inputs: ['a', 'b'], outputs: ['f'], table: { f: '0110' }, exprs: {}, notes: '', form: 'sop', lang: 'vhdl' }, null, 2);

const DOC = '.doc:not([hidden])';
const MENU = `${DOC} .try-panel .try-bar .tb-more-menu`;
// the menu's entries: a title (its text) or an item ([its text, ✓, disabled, role])
const entries = (page) => page.eval((m) => [...document.querySelector(m).children].map((e) => e.matches('.tb-menu-title') ? e.textContent
  : [e.lastChild.textContent, e.getAttribute('aria-checked') === 'true' && e.firstChild.textContent === '✓', e.disabled, e.getAttribute('role')]), MENU);
const openMenu = async (page) => { await page.click(`${DOC} .try-panel .try-bar .tb-more-btn`); await page.waitFor((m) => !document.querySelector(m).hidden, [MENU], { what: 'the menu open' }); };
const item = (page, value) => page.click(`${MENU} [data-value="${value}"]`);
// the look of an item (its computed style), the hover's left out
const LOOK = ['display', 'height', 'paddingLeft', 'paddingRight', 'borderTopWidth', 'borderTopStyle', 'borderRadius', 'fontFamily', 'fontSize', 'fontWeight',
  'color', 'backgroundColor', 'backgroundImage', 'cursor', 'textAlign', 'whiteSpace'];
const look = (page, sel) => page.eval((s, l) => { const e = document.querySelector(s), c = getComputedStyle(e); return { classes: e.classList.contains('tb-menu-item'), ...Object.fromEntries(l.map((k) => [k, c[k]])) }; }, sel, LOOK);

uiTest('#2846 Try it\'s ⋮ menu: menu items as the other viewers\', When hidden with a ✓ that follows, the keyboard, in Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuMenu', board: 'basys2', files: { 'basys2/src/cnt.vhd': COUNTER, 'basys2/src/ops.bool.json': OPS }, top: 'cnt' });
  await page.setViewport(1440, 900);
  await page.openProject('EmuMenu');
  await page.eval(() => localStorage.removeItem('silinx.emulator.hidden'));
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('basys2/src/cnt.vhd'));
  await tryOwnOnBench(page);

  // menu items, never form fields: a title and checkable items, the current option checked
  assert.equal(await page.eval((m) => document.querySelectorAll(`${m} :is(select, input, label)`).length, MENU), 0, 'no form field');
  assert.deepEqual(await entries(page), ['When hidden', ['Pause', true, false, 'menuitemradio'], ['Keep running', false, false, 'menuitemradio']]);
  assert.equal(await page.eval((m) => document.querySelector(m).getAttribute('role'), MENU), 'menu');

  // the keyboard: opened, ↓ to the first item, ↓ (Pause, Keep running), Home, End, ↓ wraps, ↑ wraps; Enter chooses
  await openMenu(page);
  const focused = () => page.eval(() => document.activeElement?.dataset.value ?? null);
  await page.key('ArrowDown');
  assert.equal(await focused(), 'pause');
  await page.key('ArrowDown');
  assert.equal(await focused(), 'run');
  await page.key('Home');
  assert.equal(await focused(), 'pause');
  await page.key('End');
  assert.equal(await focused(), 'run');
  await page.key('Home');
  await page.key('ArrowUp');
  assert.equal(await focused(), 'run', '↑ from the first: the last');
  await page.key('Enter');
  assert.equal(await page.eval((m) => document.querySelector(m).hidden, MENU), true, 'chosen: the menu closed');
  assert.equal(await page.eval(() => localStorage.getItem('silinx.emulator.hidden')), 'run');
  assert.deepEqual(await entries(page), ['When hidden', ['Pause', false, false, 'menuitemradio'], ['Keep running', true, false, 'menuitemradio']], 'the ✓ follows');
  await openMenu(page);
  await page.key('Escape');
  assert.equal(await page.eval((m) => document.querySelector(m).hidden, MENU), true, 'Esc closes');

  // Keep running: it runs while the page is hidden; Pause: held (its time stands still, its Run button still Pause)
  const setHidden = (on) => page.eval((h) => {
    if (h) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  const time = () => page.eval((d) => window.SilinxApp.findDoc(d).circuitEditor.sim().time, BENCH_DOC);
  await setHidden(true);
  const t0 = await time();
  await page.waitFor((d, t) => window.SilinxApp.findDoc(d).circuitEditor.sim().time > t + 1e6, [BENCH_DOC, t0], { what: 'Keep running: on while hidden', timeout: 30000 });
  await setHidden(false);
  await openMenu(page);
  await item(page, 'pause');
  await setHidden(true);
  // (held: its time the same twice, 500 ms apart, once the run in flight is in)
  let t1 = await time();
  for (let k = 0; k < 20; k++) { await new Promise((r) => setTimeout(r, 500)); const t2 = await time(); if (t2 === t1) break; t1 = t2; }
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await time(), t1, 'Pause: held while hidden');
  assert.match(await page.eval((d) => document.querySelector(`${d} .try-panel .sysemu-run`).textContent, DOC), /Pause/, 'held, not paused');
  await setHidden(false);

  // the look: the class and the computed style of the Boolean algebra's menu items (open, the mouse elsewhere)
  await openMenu(page);
  await page.eval((m) => document.activeElement?.blur(), MENU);
  const emuLook = await look(page, `${MENU} [data-value="run"]`);
  await page.key('Escape');
  await page.eval(() => window.SilinxApp.openTt('basys2/src/ops.bool.json'));
  await page.waitFor(() => window.Silinx.active?.id === 'tt:basys2/src/ops.bool.json' && document.querySelector('.doc:not([hidden]) .tt-editor'), [], { what: 'truth table editor' });
  await page.click(`${DOC} .tt-toolbar .tb-more-btn`);
  const ttLook = await look(page, `${DOC} .tt-toolbar .tb-more-menu .tt-menu-item`);
  await page.key('Escape');
  assert.deepEqual(emuLook, ttLook);
  assert.equal(emuLook.classes, true);

  // in Portuguese: the title, the items, their tips
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('tt:basys2/src/ops.bool.json')));
  await page.eval((d) => window.SilinxApp.S.docs.find((x) => x.id === d).tab.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })), BENCH_DOC);
  await page.eval(TEXTS);
  await openMenu(page);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en');
  const en = await page.eval((m) => window.__uiTexts(document.querySelector(m)), MENU);
  await setLang('pt');
  const pt = await page.eval((m) => window.__uiTexts(document.querySelector(m)), MENU);
  for (const t of ['Quando oculto', 'Pausa', 'Continuar a executar'])
    assert.ok(pt.includes(t), `${t}: ${pt.join(' | ')}`);
  assert.deepEqual(untranslated(en, pt), []);
  await setLang('en');
  await page.key('Escape');
  await page.eval(() => localStorage.removeItem('silinx.emulator.hidden'));
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
  assert.deepEqual(page.dialogs, []);
}, { timeout: 240000 });

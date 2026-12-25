// UI: Try it while it is not seen (#719; #8051 phase 6b: the Board Emulator's test moved to Try it; on the bench's drawing
// since #8372): running, it asks for at most one animation frame a displayed frame and no timer; held (another document
// tab active, the page hidden: its time stopped, its Run button still Pause) or paused, it asks for none; its bar's ⋮
// When hidden (#8476), in Portuguese. (Held and on again, Keep running:
// test/ui/system-emu.test.js's #5276; its status line rewritten twice a second at most, #1106: test/ui/try-status.test.js.)
// A paused Try it's page asks for no animation frame when the workspace is redrawn (#6228).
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

const ED = '.doc:not([hidden])', BAR = `${ED} .try-panel`;
const now = (page) => page.eval((d) => window.SilinxApp.findDoc(d).circuitEditor.sim().time, BENCH_DOC);   // (ns)
// (its Run button: Pause while it runs, held or not; Run once paused)
const running = (page) => page.eval((d) => /Pause/.test(window.SilinxApp.findDoc(d).el.querySelector('.try-panel .sysemu-run').textContent), BENCH_DOC);
// the board's time, once the run in flight (its worker's) is in: the same twice, 300 ms apart
async function settledNow(page) {
  for (let t = await now(page); ;) {
    await new Promise((r) => setTimeout(r, 300));
    const t2 = await now(page);
    if (t2 === t) return t;
    t = t2;
  }
}
async function advances(page, what) {
  const t = await now(page);
  await page.waitFor((d, t0) => window.SilinxApp.findDoc(d).circuitEditor.sim().time > t0 + 1e6, [BENCH_DOC, t], { what, timeout: 30000 });
}
// the page hidden (another browser tab, a minimised window) or shown again
const setHidden = (page, on) => page.eval((h) => {
  if (h) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  else delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
}, on);
// another document tab active (the HDL file's), or Try it's again
const activate = (page, id) => page.eval((i, d) => window.SilinxApp.S.docs.find((x) => (i ? x.id === i : x.id !== d)).tab
  .dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })), id, BENCH_DOC);
// the timers and animation frames the page asks for in `ms`
const timers = (page, ms) => page.eval(async (t) => {
  const n = { timeout: 0, interval: 0, raf: 0 };
  const o = { setTimeout: window.setTimeout, setInterval: window.setInterval, requestAnimationFrame: window.requestAnimationFrame };
  window.setTimeout = function (...a) { n.timeout++; return o.setTimeout.apply(this, a); };
  window.setInterval = function (...a) { n.interval++; return o.setInterval.apply(this, a); };
  window.requestAnimationFrame = function (...a) { n.raf++; return o.requestAnimationFrame.apply(this, a); };
  await new Promise((r) => o.setTimeout.call(window, r, t));
  Object.assign(window, o);
  return n;
}, ms);
/** The project's counter on the Basys2 in Try it, running (its source opened first, another document tab). */
async function tryCounter(page, name) {
  await makeProject(env, { name, board: 'basys2', files: { 'basys2/src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true, 'every port is on a board resource');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/cnt.vhd'));
  await tryOwnOnBench(page);
  await advances(page, 'running');
}

uiTest('Try it: at most one animation frame a displayed frame while running, no timer; none while held behind another document tab, hidden or paused; When hidden in Portuguese (#719)', E, async (page) => {
  await page.eval(async () => (await import('/js/when-hidden.js')).setHiddenPref('pause'));
  await tryCounter(page, 'EmuHidden');
  // running: its frames by requestAnimationFrame (60 a second here), no interval, hardly a timer
  const run = await timers(page, 1000);
  assert.ok(run.raf > 10 && run.raf <= 130, `${run.raf} animation frames in 1 s`);
  assert.equal(run.interval, 0);
  assert.ok(run.timeout <= 2, `${run.timeout} timers in 1 s`);

  // its document tab not the active one: held, no timer; active again: on
  await activate(page, null);
  await settledNow(page);
  assert.equal(await running(page), true, 'held, not paused');
  assert.deepEqual(await timers(page, 500), { timeout: 0, interval: 0, raf: 0 }, 'no timer while held');
  await activate(page, BENCH_DOC);
  await advances(page, 'running again');

  // the page hidden: held, no timer; shown: on again
  await setHidden(page, true);
  await settledNow(page);
  assert.equal(await running(page), true, 'held, not paused');
  assert.deepEqual(await timers(page, 500), { timeout: 0, interval: 0, raf: 0 }, 'no timer while hidden');
  await setHidden(page, false);
  await advances(page, 'running when shown again');

  // paused (Pause): no timer
  await page.click(`${BAR} .sysemu-run`, { text: '⏸ Pause' });
  await settledNow(page);
  assert.equal(await running(page), false, 'paused');
  assert.deepEqual(await timers(page, 500), { timeout: 0, interval: 0, raf: 0 }, 'no timer while paused');

  // in Portuguese: When hidden, in its bar's menu (opened, #2666, #8476)
  await page.eval(TEXTS);
  await page.click(`${BAR} .try-bar .tb-more-btn`);
  const setLang = (l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
  await setLang('en');
  const en = await page.eval((e) => window.__uiTexts(document.querySelector(`${e} .try-bar .tb-more`)), BAR);
  await setLang('pt');
  const pt = await page.eval((e) => window.__uiTexts(document.querySelector(`${e} .try-bar .tb-more`)), BAR);
  for (const t of ['Quando oculto', 'Pausa', 'Continuar a executar', '@O que o emulador e cada Experimentar fazem enquanto não estão à vista (outro separador do navegador, uma janela minimizada, outro separador de documento): pausa, e continuam onde estavam quando voltam a ser mostrados, ou continuam a executar'])
    assert.ok(pt.includes(t), `${t}: ${pt.join(' | ')}`);
  assert.deepEqual(untranslated(en, pt, [/^\d+ k?Hz$/]), []);
  await page.key('Escape');
  await setLang('en');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), [], 'no warnings');
  assert.deepEqual(page.dialogs, []);
}, { timeout: 240000 });

uiTest('#6228 a paused Try it\'s page asks for no animation frame: the workspace\'s redraws (its status line, an element redrawn) ask for none', E, async (page) => {
  await tryCounter(page, 'EmuRaf');
  await page.click(`${BAR} .sysemu-run`, { text: '⏸ Pause' });
  await settledNow(page);
  // the frames asked for while the workspace is redrawn as a paused Try it's page is (#6228: the message centre's)
  const framesWhile = (what) => page.eval(async (w, e) => {
    let n = 0;
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = function (...a) { n++; return raf.apply(this, a); };
    const line = document.querySelector(`${e} .doc-status`);
    for (let i = 0; i < 5; i++) {
      if (w === 'text') line.textContent += '';
      else { const g = document.createElement('span'); line.append(g); await new Promise((r) => setTimeout(r, 20)); g.remove(); }
      await new Promise((r) => setTimeout(r, 40));
    }
    window.requestAnimationFrame = raf;
    return n;
  }, what, ED);
  assert.equal(await framesWhile('text'), 0, 'its status line rewritten: no frame');
  assert.equal(await framesWhile('element'), 0, 'an element redrawn: no frame');
  assert.deepEqual(await timers(page, 500), { timeout: 0, interval: 0, raf: 0 }, 'no timer while paused');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), [], 'no warnings');
  assert.deepEqual(page.dialogs, []);
}, { timeout: 240000 });

// UI: the modules outside a board shown or hidden (web/js/emulator-modules.js, #2522; Try it's since #8051 phase 6): the
// iCEBreaker's modules on its Pmods drawn alone. (Try it's VGA monitor, and a board with no module: test/ui/try-modules.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BOARDS } from '../../server/devices.js';
import { tryOwnOnBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const COUNTER = `library ieee; use ieee.std_logic_1164.all;
entity cnt is port (clk : in std_logic; led : out std_logic_vector(7 downto 0)); end cnt;
architecture rtl of cnt is begin led <= (others => clk); end rtl;
`;
const forget = (page) => page.eval(async () => {
  const { prefKey } = await import('/js/prefs.js');
  for (const id of ['vga', 'display', 'switches']) localStorage.removeItem(prefKey(`silinx.emulator.module.${id}`));
});
const toggles = (page, root) => page.eval((r) => [...document.querySelectorAll(`${r} [data-module-toggle]`)].map((c) => [c.dataset.moduleToggle, c.getAttribute('aria-checked') === 'true', c.textContent.replace(/^✓/, '')]), root);   // (checkable menu items, #2846)
const toggle = (page, root, id) => page.eval((r, i) => document.querySelector(`${r} [data-module-toggle="${i}"]`).click(), root, id);

// the iCEBreaker with its Pmod modules, drawn alone (the boards' style in place: a Basys2's Try it, on the bench's
// drawing since #8372, run first)
const ICE = BOARDS.find((x) => x.id === 'icebreaker');
const mountAlone = (page) => page.eval(async (b) => {
  const [{ mountBoardParts }, { mountEmuModules }, { h }] = await Promise.all([import('/js/emulator-board.js'), import('/js/emulator-modules.js'), import('/js/dom.js')]);
  document.querySelector('#alone')?.remove();
  const main = h('div', { id: 'alone', style: { position: 'fixed', left: '0', top: '0', zIndex: '1000', background: '#fff' } });
  const menu = h('div', {});
  main.append(h('div', { id: 'alone-bar' }, menu));
  document.body.append(main);
  mountBoardParts({
    board: b, title: '', after() {}, bitFor: () => undefined, compiled: () => false, hasLcd: false, inVal: new Map(), knobEnd: () => 0,
    lcdView: () => null, main, manual: [], period: 83333, powered: () => true, refresh() {}, resLabel: {},
    resOf: (n) => b.resources.find((r) => r.name === n), runCycles() {}, running: () => false, setInputBit() {}, setPower() {},
    sim: {}, tip: (res, k = 0) => `${res}${k}`, wiring: { bits: [], clocks: [] }, setKnobEnd() {}, setLcdView() {},
  });
  window.__changed = 0;
  mountEmuModules({ main, menu, changed: () => { window.__changed++; } });
}, ICE);

uiTest('#2522 the iCEBreaker\'s modules: each hidden alone with its wires and parts, none shown gives the room back and the board stays usable; remembered when mounted again', E, async (page) => {
  await forget(page);
  await makeProject(env, { name: 'EmuModIce', board: 'basys2', files: { 'basys2/src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject('EmuModIce');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await tryOwnOnBench(page);
  await mountAlone(page);
  assert.deepEqual(await toggles(page, '#alone'), [['display', true, 'Display'], ['switches', true, 'Switches']]);
  const state = () => page.eval(() => ({
    an: document.querySelector('#alone [data-part="an0"]').offsetHeight > 0,
    sw: document.querySelector('#alone [data-part="sw0"]').offsetHeight > 0,
    breadboard: getComputedStyle(document.querySelector('#alone g[data-module="display"]')).display !== 'none',
    module: getComputedStyle(document.querySelector('#alone g[data-module="switches"]')).display !== 'none',
    h: document.querySelector('#alone .emu-pcb').offsetHeight,
    power: Math.round(document.querySelector('#alone [data-part="power"]').getBoundingClientRect().top - document.querySelector('#alone .emu-pcb').getBoundingClientRect().top),
  }));
  const all = await state();
  assert.deepEqual([all.an, all.sw, all.breadboard, all.module, all.h], [true, true, true, true, 493 + 190]);
  await toggle(page, '#alone', 'display');
  const noDisp = await state();
  assert.deepEqual([noDisp.an, noDisp.sw, noDisp.breadboard, noDisp.module, noDisp.h, noDisp.power], [false, true, false, true, 493 + 190, all.power]);
  await toggle(page, '#alone', 'switches');
  const none = await state();
  assert.deepEqual([none.an, none.sw, none.breadboard, none.module, none.h, none.power], [false, false, false, false, 493, all.power - 190]);
  assert.equal(await page.eval(() => window.__changed), 2);
  // each control left is what is at its centre (the drawing moved up does not cover them)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#alone .emu-btn, #alone .emu-power')].filter((c) => {
    const r = c.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !(at === c || c.contains(at));
  }).map((c) => c.title)), []);
  // remembered
  await mountAlone(page);
  assert.deepEqual((await toggles(page, '#alone')).map((t) => t[1]), [false, false]);
  assert.equal((await state()).h, 493);
  await page.eval(() => document.querySelector('#alone').remove());
  await forget(page);
});

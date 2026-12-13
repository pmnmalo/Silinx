// UI (#8135: the Board Emulator's #2522 in Try it): Try it's modules outside its board (the VGA monitor) in its toolbar's
// menu, a checkable item each under "Show": hidden, its box gone and the choice remembered, the design going on; shown
// again; once only after a Power cycle (its boards built again); in Portuguese. A board with no module outside it: no
// item, no "Show". No warnings.
// (The Board Emulator's own test, test/ui/emulator-modules.test.js, goes with it: #8051 phase 6.)
import fs from 'node:fs';
import path from 'node:path';
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';

const VGA_UCF = `NET "clk" LOC = "B8"; NET "hsync" LOC = "J14"; NET "vsync" LOC = "K13";
NET "red<0>" LOC = "C14"; NET "red<1>" LOC = "D13"; NET "red<2>" LOC = "F13";
NET "green<0>" LOC = "F14"; NET "green<1>" LOC = "G13"; NET "green<2>" LOC = "G14";
NET "blue<0>" LOC = "H13"; NET "blue<1>" LOC = "J13";
NET "sw<0>" LOC = "P11"; NET "sw<1>" LOC = "L3"; NET "sw<2>" LOC = "K3"; NET "sw<3>" LOC = "B4";
NET "sw<4>" LOC = "G3"; NET "sw<5>" LOC = "F3"; NET "sw<6>" LOC = "E2"; NET "sw<7>" LOC = "N3";
`;
const COUNTER = `library ieee; use ieee.std_logic_1164.all;
entity cnt is port (clk : in std_logic; led : out std_logic_vector(7 downto 0)); end cnt;
architecture rtl of cnt is begin led <= (others => clk); end rtl;
`;
const tryIt = async (page) => {
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .sys-emu-board`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it running', timeout: 120000 });
};
const forget = (page) => page.eval(async () => { const { prefKey } = await import('/js/prefs.js'); localStorage.removeItem(prefKey('silinx.emulator.module.vga')); });
const toggles = (page) => page.eval((e) => [...document.querySelectorAll(`${e} .asm-toolbar [data-module-toggle]`)].map((c) => [c.dataset.moduleToggle, c.getAttribute('aria-checked') === 'true', c.textContent.replace(/^✓/, '')]), EMU);
const toggle = (page) => page.eval((e) => document.querySelector(`${e} .asm-toolbar [data-module-toggle="vga"]`).click(), EMU);
const menuText = (page) => page.eval((e) => document.querySelector(`${e} .asm-toolbar .tb-more-menu`).textContent, EMU);
const seen = (page) => page.eval((e) => document.querySelector(`${e} .emu-vga`).offsetHeight > 0, EMU);
const now = (page) => page.eval(() => window.Silinx.active.emulator.state().now);
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}

uiTest('#8135 Try it\'s VGA monitor hidden and shown again from its toolbar\'s menu: the design goes on, the choice remembered, once after a Power cycle, in Portuguese', E, async (page) => {
  const bars = fs.readFileSync(path.join(ROOT, 'test/fixtures/compiled-sim/vga_bars.vhd'), 'utf8');
  await makeProject(env, { name: 'TryModVga', board: 'basys2', top: 'vga_bars', constraints: 'basys2/constraints/vga.ucf', files: { 'basys2/src/vga_bars.vhd': bars, 'basys2/constraints/vga.ucf': VGA_UCF } });
  await page.openProject('TryModVga');
  await forget(page);
  await tryIt(page);
  assert.deepEqual(await toggles(page), [['vga', true, 'VGA monitor']]);
  assert.match(await menuText(page), /Show/);
  assert.equal(await seen(page), true);
  // hidden: the box gone, the choice kept, the board's time goes on
  await toggle(page);
  assert.equal(await seen(page), false);
  assert.deepEqual(await toggles(page), [['vga', false, 'VGA monitor']]);
  assert.equal(await page.eval(async () => localStorage.getItem((await import('/js/prefs.js')).prefKey('silinx.emulator.module.vga'))), 'hidden');
  const t0 = await now(page);
  await page.waitFor((t) => window.Silinx.active.emulator.state().now > t, [t0], { what: 'the design running hidden' });
  // a Power cycle: its boards built again, the item once, still hidden (remembered)
  await page.eval((e) => document.querySelector(`${e} .sysemu-restart`).click(), EMU);
  await page.waitFor((e) => document.querySelector(`${e} .emu-vga`) && window.Silinx.active.emulator.state().running, [EMU], { what: 'powered again', timeout: 120000 });
  assert.deepEqual(await toggles(page), [['vga', false, 'VGA monitor']]);
  assert.equal((await menuText(page)).match(/Show/g).length, 1);
  assert.equal(await seen(page), false);
  // shown again
  await toggle(page);
  assert.equal(await seen(page), true);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((e) => [...document.querySelectorAll(`${e} .asm-toolbar [data-module-toggle]`)].some((c) => /Monitor VGA/.test(c.textContent)), [EMU], { what: 'Portuguese' });
  assert.match(await menuText(page), /Mostrar/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await forget(page);
  await noWarnings(page);
}, { timeout: 300000 });

uiTest('#8135 Try it on a board with no module outside it: no item, no "Show"', E, async (page) => {
  await makeProject(env, { name: 'TryModNone', board: 'basys2', files: { 'basys2/src/cnt.vhd': COUNTER }, top: 'cnt' });
  await page.openProject('TryModNone');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await tryIt(page);
  assert.deepEqual(await toggles(page), []);
  assert.doesNotMatch(await menuText(page), /Show/);
  await noWarnings(page);
}, { timeout: 180000 });

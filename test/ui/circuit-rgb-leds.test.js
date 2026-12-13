// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8363): a board's RGB LEDs drawn on the bench from its places (web/js/emulator-arty-a7.js artyA7Places, its LD3..LD0's
// red, green and blue), and lit there by the bench's Try it: the Arty A7 with a design that puts BTN2..BTN0 on LD0 (its
// blue, green, red): at rest none lit, BTN0 held on the drawing its red, BTN2 its blue; stopped, dark. In Portuguese too: the
// same drawing. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const DESIGN = `library ieee; use ieee.std_logic_1164.all;
entity rgb is
  port (btn : in std_logic_vector(3 downto 0); led0_rgb, led1_rgb, led2_rgb, led3_rgb : out std_logic_vector(2 downto 0));
end rgb;
architecture rtl of rgb is
begin
  led0_rgb <= btn(2 downto 0); led1_rgb <= "000"; led2_rgb <= "000"; led3_rgb <= "000";
end rtl;
`;
const ART = (fpga) => `${ED} [data-kind="part"][data-id="${fpga}"]`;
const colours = (page, fpga) => page.eval((s) => ['red', 'green', 'blue'].map((c) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-${c}`).length), ART(fpga));
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

async function openBench(page, name) {
  await makeProject(env, { name, board: 'arty-a7', device: resolveBoard('arty-a7').device, files: { 'src/rgb.vhd': DESIGN }, top: 'rgb' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  const fpga = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type.startsWith('fpga-')).id);
  // (its 4 LEDs and its RGB LEDs' 12, drawn once its drawing has loaded)
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led`).length === 16, [ART(fpga)], { what: 'its 16 LEDs drawn', timeout: 30000 });
  return fpga;
}
const hold = (page, fpga, k) => page.eval((s, x) => document.querySelector(`${s} [data-input="bd-btn"][data-res="btn"][data-lever="${x}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), ART(fpga), k);
const letGo = (page) => page.eval((ed) => document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), ED);

uiTest('#8363 the Arty A7\'s RGB LEDs on the bench: drawn from its places, lit by the bench\'s Try it (BTN0 its red, BTN2 its blue); stopped, dark', E, async (page) => {
  const fpga = await openBench(page, 'RgbBench');
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((s) => document.querySelectorAll(`${s} [data-input="bd-btn"]`).length > 0, [ART(fpga)], { what: 'its buttons', timeout: 120000 });
  // (its boards running: their time past 0, before a button is pressed)
  await page.waitFor((ed) => Number(document.querySelector(`${ed} .circ-time`)?.textContent.match(/\d+/)?.[0] ?? 0) > 0, [ED], { what: 'its boards running', timeout: 120000 });
  assert.deepEqual(await colours(page, fpga), [0, 0, 0]);
  await hold(page, fpga, 0);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on.circ-bd-red`).length === 1, [ART(fpga)], { what: 'LD0\'s red lit', timeout: 60000 });
  await letGo(page);
  await hold(page, fpga, 2);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on.circ-bd-blue`).length === 1, [ART(fpga)], { what: 'LD0\'s blue lit', timeout: 60000 });
  await letGo(page);
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual(await colours(page, fpga), [0, 0, 0]);
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#8363 the RGB LEDs on the bench in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'RgbBenchPt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
}, { timeout: 240000 });

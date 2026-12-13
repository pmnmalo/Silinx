// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8364): the DE0-CV's KEY4 (FPGA_RESET, RESET_N) a button of its places, drawn on the bench and pressed there in the
// bench's Try it: a design that lights LEDR0 while RESET_N is low; at rest dark, KEY4 held on the drawing lit, let go dark.
// In Portuguese too: the same drawing. No warnings.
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
entity rst is
  port (reset_n : in std_logic; led : out std_logic_vector(9 downto 0));
end rst;
architecture rtl of rst is
begin
  led <= (0 => not reset_n, others => '0');
end rtl;
`;
const ART = (fpga) => `${ED} [data-kind="part"][data-id="${fpga}"]`;
const lit = (page, fpga) => page.eval((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length, ART(fpga));
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

async function openBench(page, name) {
  await makeProject(env, { name, board: 'de0-cv', device: resolveBoard('de0-cv').device, files: { 'src/rst.vhd': DESIGN }, top: 'rst' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  const fpga = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type.startsWith('fpga-')).id);
  // (KEY3..KEY0 and KEY4, once its drawing has loaded)
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-btn`).length === 5, [ART(fpga)], { what: 'its five keys drawn', timeout: 30000 });
  return fpga;
}

uiTest('#8364 the DE0-CV\'s KEY4 (RESET_N) on the bench: drawn, held in the bench\'s Try it, LEDR0 lit while it is', E, async (page) => {
  const fpga = await openBench(page, 'De0cvKey4');
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((s) => !!document.querySelector(`${s} [data-input="bd-btn"][data-res="reset_n"]`), [ART(fpga)], { what: 'KEY4 an input', timeout: 120000 });
  // (its boards running: their time past 0, before KEY4 is pressed)
  await page.waitFor((ed) => Number(document.querySelector(`${ed} .circ-time`)?.textContent.match(/\d+/)?.[0] ?? 0) > 0, [ED], { what: 'its boards running', timeout: 120000 });
  assert.equal(await lit(page, fpga), 0);
  await page.eval((s) => document.querySelector(`${s} [data-input="bd-btn"][data-res="reset_n"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })), ART(fpga));
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length === 1, [ART(fpga)], { what: 'LEDR0 lit', timeout: 60000 });
  await page.eval((ed) => document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), ED);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length === 0, [ART(fpga)], { what: 'LEDR0 dark', timeout: 60000 });
  await page.click(`${ED} .circ-sim-btn`);
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#8364 the DE0-CV\'s KEY4 on the bench in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'De0cvKey4Pt');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
}, { timeout: 240000 });

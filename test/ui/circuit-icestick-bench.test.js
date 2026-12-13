// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8365): the iCEstick a part of the bench: a new project on it has its board on its bench (not its chip), drawn as the
// board alone (its LEDs D1..D5, its J1, J3 and Pmod J2 pins), its + VGA the same drawing; the bench's Try it lights the LEDs
// its design drives (D1, D3 and D5), dark again once stopped. In Portuguese too: the same drawing. No warnings.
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
entity stick is
  port (led : out std_logic_vector(4 downto 0));
end stick;
architecture rtl of stick is
begin
  led <= "10101";
end rtl;
`;
const ART = (fpga) => `${ED} [data-kind="part"][data-id="${fpga}"]`;
const lit = (page, fpga) => page.eval((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length, ART(fpga));
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

async function openBench(page, name, board = 'icestick') {
  await makeProject(env, { name, board, device: resolveBoard(board).device, files: { 'src/stick.vhd': DESIGN }, top: 'stick' });
  await page.openProject(name);
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  const parts = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));
  assert.deepEqual(parts, [`fpga-${board}`], 'its board on its bench, not its chip');
  const fpga = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts[0].id);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led`).length === 5, [ART(fpga)], { what: 'its five LEDs drawn', timeout: 30000 });
  return fpga;
}

uiTest('#8365 the iCEstick on the bench: its board drawn, its LEDs lit by the bench\'s Try it', E, async (page) => {
  const fpga = await openBench(page, 'StickBench');
  assert.match(await page.eval((s) => document.querySelector(s).textContent, ART(fpga)), /iCE40HX1K/);
  assert.equal(await lit(page, fpga), 0);
  await page.waitFor((ed) => { const b = document.querySelector(`${ed} .circ-sim-btn`); return b && !b.disabled; }, [ED], { what: 'Try it enabled', timeout: 30000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length === 3, [ART(fpga)], { what: 'D1, D3 and D5 lit', timeout: 120000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((s) => document.querySelectorAll(`${s} .circ-bd-led.circ-bd-on`).length === 0, [ART(fpga)], { what: 'dark once stopped', timeout: 60000 });
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#8365 the iCEstick + VGA on the bench, in Portuguese: the iCEstick\'s drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'StickBenchPt', 'icestick-vga');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
}, { timeout: 240000 });
